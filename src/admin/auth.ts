/**
 * Admin Console identity + session layer.
 *
 * Independent from SocialX user accounts: an ordinary SocialX user cannot log in
 * here because credentials live in `admin_users` (separate table, separate hash
 * format) and every request is re-checked against `admin_sessions`.
 */
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { and, asc, desc, eq, gte, gt, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminAuditLogs, adminLoginAttempts, adminOtpChallenges, adminSessions, adminUsers } from "@/db/schema";
import { permissionsForRole, type AdminRole, type Permission } from "@/contracts/rbac";
import { adminConfig } from "./config";

const SCRYPT_N = 16384;
const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: 8, p: 1 });
  return `scrypt$${SCRYPT_N}$${salt}$${derived.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "scrypt") return false;
  const cost = Number.parseInt(parts[1], 10);
  const derived = crypto.scryptSync(password, parts[2], SCRYPT_KEYLEN, { N: cost, r: 8, p: 1 });
  const expected = Buffer.from(parts[3], "hex");
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export type AdminIdentity = {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  permissions: Permission[];
};

export type ResolvedSession = {
  sessionId: string;
  admin: AdminIdentity;
  csrfToken: string;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
};

export class AuthFailure extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "127.0.0.1";
}

/* ----------------------------- login ----------------------------- */

export async function recordLoginAttempt(email: string, ip: string, success: boolean, reason?: string) {
  await db.insert(adminLoginAttempts).values({ email: email.toLowerCase(), ip, success, reason });
}

export async function isLoginBlocked(email: string, ip: string): Promise<boolean> {
  const since = new Date(Date.now() - adminConfig.loginWindowMinutes * 60_000);
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(adminLoginAttempts)
    .where(
      and(
        gte(adminLoginAttempts.createdAt, since),
        eq(adminLoginAttempts.success, false),
        sql`(${adminLoginAttempts.email} = ${email.toLowerCase()} or ${adminLoginAttempts.ip} = ${ip})`,
      ),
    );
  return (rows[0]?.n ?? 0) >= adminConfig.loginMaxAttempts;
}

const OTP_TTL_MS = 5 * 60_000;
const OTP_RESEND_MS = 60_000;
const OTP_MAX_SENDS_PER_HOUR = 3;
const OTP_MAX_ATTEMPTS = 5;

function configuredAdminPhone(): { local: string; e164: string } {
  const local = (process.env.ADMIN_PHONE_NUMBER ?? "01409514273").replace(/\s/g, "");
  const digits = local.replace(/\D/g, "");
  const national = digits.startsWith("880") ? digits.slice(3) : digits.startsWith("0") ? digits : `0${digits}`;
  if (!/^01[3-9]\d{8}$/.test(national)) {
    throw new AuthFailure(503, "otp_phone_not_configured", "The administrator phone number is not configured correctly");
  }
  return { local: national, e164: `+880${national.slice(1)}` };
}

function otpHash(challengeId: string, code: string): string {
  return crypto.createHmac("sha256", adminConfig.sessionSecret).update(`${challengeId}:${code}`).digest("hex");
}

function sameHash(left: string, right: string): boolean {
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function requestAdminOtp(request: Request) {
  const { local, e164 } = configuredAdminPhone();
  const apiKey = process.env.NISHCHIT_API_KEY?.trim();
  if (!apiKey) throw new AuthFailure(503, "otp_provider_not_configured", "SMS verification is not configured");

  const ip = clientIp(request);
  const now = new Date();
  const sinceHour = new Date(now.getTime() - 60 * 60_000);
  const recent = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(adminOtpChallenges)
    .where(and(eq(adminOtpChallenges.phone, local), gte(adminOtpChallenges.createdAt, sinceHour)));
  if ((recent[0]?.n ?? 0) >= OTP_MAX_SENDS_PER_HOUR) {
    throw new AuthFailure(429, "otp_send_limit", "Too many codes requested. Try again later.");
  }
  const recentFromIp = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(adminOtpChallenges)
    .where(and(eq(adminOtpChallenges.ip, ip), gte(adminOtpChallenges.createdAt, sinceHour)));
  if ((recentFromIp[0]?.n ?? 0) >= 10) {
    throw new AuthFailure(429, "otp_ip_send_limit", "Too many verification requests from this connection. Try again later.");
  }

  const latest = await db
    .select({ createdAt: adminOtpChallenges.createdAt })
    .from(adminOtpChallenges)
    .where(eq(adminOtpChallenges.phone, local))
    .orderBy(desc(adminOtpChallenges.createdAt))
    .limit(1);
  if (latest[0] && now.getTime() - latest[0].createdAt.getTime() < OTP_RESEND_MS) {
    throw new AuthFailure(429, "otp_resend_wait", "Wait before requesting another code.");
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const [challenge] = await db
    .insert(adminOtpChallenges)
    .values({
      phone: local,
      codeHash: "pending",
      ip,
      expiresAt: new Date(now.getTime() + OTP_TTL_MS),
    })
    .returning({ id: adminOtpChallenges.id });
  await db
    .update(adminOtpChallenges)
    .set({ codeHash: otpHash(challenge.id, code) })
    .where(eq(adminOtpChallenges.id, challenge.id));

  try {
    const response = await fetch("https://api.nishchit.tech/v1/messages", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        "idempotency-key": `admin-otp-${challenge.id}`,
      },
      body: JSON.stringify({
        to: e164,
        body: `Your SocialX Admin OTP is ${code}`,
        reference: challenge.id,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const responseText = await response.text();
    let providerResponse: unknown;
    try {
      providerResponse = responseText ? JSON.parse(responseText) : undefined;
    } catch {
      providerResponse = undefined;
    }
    if (!response.ok) {
      await db.delete(adminOtpChallenges).where(eq(adminOtpChallenges.id, challenge.id));
      const providerCode =
        typeof providerResponse === "object" && providerResponse !== null && "code" in providerResponse && typeof providerResponse.code === "string"
          ? providerResponse.code
          : undefined;
      console.error("[admin-otp] Nishchit rejected SMS", { status: response.status, providerCode });
      if (response.status === 401 || response.status === 403) {
        throw new AuthFailure(503, "otp_provider_auth", "Nishchit rejected the API key. Check that the Cloudflare secret is current and has SMS permission.");
      }
      if (response.status === 400 || response.status === 422) {
        throw new AuthFailure(502, "otp_provider_request", "Nishchit rejected the SMS request. Check the sender setup and destination number format.");
      }
      throw new AuthFailure(502, "otp_provider_rejected", "Nishchit could not accept the SMS right now. Try again shortly.");
    }
  } catch (error) {
    if (error instanceof AuthFailure) throw error;
    await db.delete(adminOtpChallenges).where(eq(adminOtpChallenges.id, challenge.id));
    console.error("[admin-otp] Nishchit request failed", { name: error instanceof Error ? error.name : typeof error });
    throw new AuthFailure(502, "otp_provider_unreachable", "Could not reach Nishchit. Try again shortly.");
  }

  return {
    ok: true,
    expiresInSeconds: OTP_TTL_MS / 1000,
    resendAfterSeconds: OTP_RESEND_MS / 1000,
    phone: `${local.slice(0, 3)}••••${local.slice(-3)}`,
  };
}

async function createAdminSession(admin: typeof adminUsers.$inferSelect, request: Request) {
  const ip = clientIp(request);
  await db
    .update(adminUsers)
    .set({ failedAttempts: 0, lastLoginAt: new Date(), updatedAt: new Date() })
    .where(eq(adminUsers.id, admin.id));

  const sessionToken = crypto.randomBytes(32).toString("hex");
  const csrfToken = crypto.randomBytes(24).toString("hex");
  const now = new Date();
  const inserted = await db
    .insert(adminSessions)
    .values({
      adminId: admin.id,
      tokenHash: sha256(sessionToken),
      csrfTokenHash: sha256(csrfToken),
      ip,
      userAgent: request.headers.get("user-agent") ?? "unknown",
      createdAt: now,
      lastSeenAt: now,
      idleExpiresAt: new Date(now.getTime() + adminConfig.idleTtlMinutes * 60_000),
      absoluteExpiresAt: new Date(now.getTime() + adminConfig.absoluteTtlMinutes * 60_000),
    })
    .returning();

  await writeAdminAudit({
    adminId: admin.id,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: "auth.login",
    method: "POST",
    resource: "/admin-api/auth/verify-otp",
    ip,
    userAgent: request.headers.get("user-agent") ?? "unknown",
    status: 200,
  });

  const cookieValue = `${inserted[0].id}.${sessionToken}`;
  const store = await cookies();
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    new URL(request.url).protocol.replace(":", "");
  const secure = proto === "https" || process.env.FORCE_SECURE_COOKIES === "true";
  store.set(adminConfig.sessionCookie, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: adminConfig.absoluteTtlMinutes * 60,
  });
  store.set(adminConfig.csrfCookie, csrfToken, {
    httpOnly: false,
    sameSite: "strict",
    secure,
    path: "/",
    maxAge: adminConfig.absoluteTtlMinutes * 60,
  });

  const identity: AdminIdentity = {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role as AdminRole,
    permissions: permissionsForRole(admin.role as AdminRole),
  };
  return { admin: identity, session: { idleExpiresAt: inserted[0].idleExpiresAt, absoluteExpiresAt: inserted[0].absoluteExpiresAt } };
}

export async function verifyAdminOtp(codeInput: string, request: Request) {
  const { local } = configuredAdminPhone();
  const code = codeInput.trim();
  const ip = clientIp(request);
  if (!/^\d{6}$/.test(code)) {
    await recordLoginAttempt(local, ip, false, "invalid_otp_format");
    throw new AuthFailure(400, "invalid_otp", "Enter the six-digit verification code.");
  }
  if (await isLoginBlocked(local, ip)) {
    await recordLoginAttempt(local, ip, false, "rate_limited");
    throw new AuthFailure(429, "rate_limited", "Too many failed attempts. Try again later.");
  }

  const now = new Date();
  const [challenge] = await db
    .select()
    .from(adminOtpChallenges)
    .where(and(eq(adminOtpChallenges.phone, local), isNull(adminOtpChallenges.consumedAt), gt(adminOtpChallenges.expiresAt, now)))
    .orderBy(desc(adminOtpChallenges.createdAt))
    .limit(1);
  if (!challenge || challenge.attempts >= OTP_MAX_ATTEMPTS) {
    if (challenge) await db.update(adminOtpChallenges).set({ consumedAt: now }).where(eq(adminOtpChallenges.id, challenge.id));
    await recordLoginAttempt(local, ip, false, "otp_expired");
    throw new AuthFailure(401, "otp_expired", "The code expired. Request a new one.");
  }

  const [attempted] = await db
    .update(adminOtpChallenges)
    .set({ attempts: sql`${adminOtpChallenges.attempts} + 1` })
    .where(and(eq(adminOtpChallenges.id, challenge.id), isNull(adminOtpChallenges.consumedAt), lt(adminOtpChallenges.attempts, OTP_MAX_ATTEMPTS)))
    .returning({ attempts: adminOtpChallenges.attempts });
  if (!attempted || !sameHash(challenge.codeHash, otpHash(challenge.id, code))) {
    if (attempted?.attempts >= OTP_MAX_ATTEMPTS) {
      await db.update(adminOtpChallenges).set({ consumedAt: now }).where(eq(adminOtpChallenges.id, challenge.id));
    }
    await recordLoginAttempt(local, ip, false, "bad_otp");
    throw new AuthFailure(401, "invalid_otp", "The verification code is incorrect or expired.");
  }

  const [consumed] = await db
    .update(adminOtpChallenges)
    .set({ consumedAt: now })
    .where(and(eq(adminOtpChallenges.id, challenge.id), isNull(adminOtpChallenges.consumedAt)))
    .returning({ id: adminOtpChallenges.id });
  if (!consumed) throw new AuthFailure(401, "otp_expired", "The code has already been used.");

  const [admin] = await db
    .select()
    .from(adminUsers)
    .where(and(eq(adminUsers.role, "super_admin"), eq(adminUsers.status, "active")))
    .orderBy(asc(adminUsers.createdAt))
    .limit(1);
  if (!admin) throw new AuthFailure(403, "admin_unavailable", "No active Super Admin account is configured.");

  await recordLoginAttempt(local, ip, true, "otp_ok");
  return createAdminSession(admin, request);
}
/* ---------------------------- sessions --------------------------- */

export async function readSession(_request?: Request): Promise<ResolvedSession | null> {
  const store = await cookies();
  const raw = store.get(adminConfig.sessionCookie)?.value;
  if (!raw) return null;
  const [sessionId, token] = raw.split(".");
  if (!sessionId || !token) return null;
  const rows = await db
    .select()
    .from(adminSessions)
    .where(and(eq(adminSessions.id, sessionId), eq(adminSessions.tokenHash, sha256(token))))
    .limit(1);
  const session = rows[0];
  if (!session || session.revokedAt) return null;
  const now = new Date();
  if (session.idleExpiresAt < now || session.absoluteExpiresAt < now) {
    await db
      .update(adminSessions)
      .set({ revokedAt: now, revokedReason: session.absoluteExpiresAt < now ? "expired_absolute" : "expired_idle" })
      .where(eq(adminSessions.id, session.id));
    return null;
  }
  const adminRows = await db.select().from(adminUsers).where(eq(adminUsers.id, session.adminId)).limit(1);
  const admin = adminRows[0];
  if (!admin || admin.status !== "active") return null;

  const nextIdle = new Date(now.getTime() + adminConfig.idleTtlMinutes * 60_000);
  await db
    .update(adminSessions)
    .set({ lastSeenAt: now, idleExpiresAt: nextIdle > session.absoluteExpiresAt ? session.absoluteExpiresAt : nextIdle })
    .where(eq(adminSessions.id, session.id));

  return {
    sessionId: session.id,
    admin: {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role as AdminRole,
      permissions: permissionsForRole(admin.role as AdminRole),
    },
    csrfToken: store.get(adminConfig.csrfCookie)?.value ?? "",
    idleExpiresAt: session.idleExpiresAt,
    absoluteExpiresAt: session.absoluteExpiresAt,
  };
}

export async function requireSession(request: Request): Promise<ResolvedSession> {
  const session = await readSession(request);
  if (!session) throw new AuthFailure(401, "session_expired", "Administrator session is missing or has expired");
  return session;
}

/* ----------------------- open access (no login) ------------------ */

export type Access = ResolvedSession & { openAccess: boolean };

/**
 * Whether the console skips its login form entirely.
 * ADMIN_OPEN_ACCESS defaults to false; set it to true only for isolated demos.
 */
export function openAccessEnabled(): boolean {
  const value = (process.env.ADMIN_OPEN_ACCESS ?? "false").trim().toLowerCase();
  return ["true", "1", "yes", "on"].includes(value);
}

/** The administrator identity open access acts as. */
export function openAccessEmail(): string {
  return (process.env.ADMIN_OPEN_ACCESS_EMAIL ?? "socialxadmin@gmail.com").trim().toLowerCase();
}

async function loadOpenAccessIdentity(): Promise<AdminIdentity> {
  const email = openAccessEmail();
  const rows = await db.select().from(adminUsers).where(eq(adminUsers.email, email)).limit(1);
  let admin = rows[0];
  if (!admin || admin.status !== "active") {
    const fallback = await db
      .select()
      .from(adminUsers)
      .where(and(eq(adminUsers.role, "super_admin"), eq(adminUsers.status, "active")))
      .limit(1);
    admin = fallback[0];
  }
  const role: AdminRole = (admin?.role as AdminRole) ?? "super_admin";
  return {
    id: admin?.id ?? "open-access",
    email: admin?.email ?? email,
    name: admin?.name ?? "Open Access Super Admin",
    role,
    permissions: permissionsForRole(role),
  };
}

/**
 * Resolve access for an incoming request.
 *
 * With open access enabled the console acts as the designated Super Admin with
 * no login screen and no session expiry. The SocialX API is unaffected: it
 * still requires a signed assertion token and still enforces every permission,
 * so a browser still cannot reach SocialX data on its own.
 */
export async function resolveAccess(request?: Request): Promise<Access | null> {
  const session = await readSession(request);
  if (session) return { ...session, openAccess: false };
  if (!openAccessEnabled()) return null;
  const admin = await loadOpenAccessIdentity();
  const farFuture = new Date(Date.now() + adminConfig.absoluteTtlMinutes * 60_000);
  return {
    sessionId: "open-access",
    admin,
    csrfToken: "",
    idleExpiresAt: farFuture,
    absoluteExpiresAt: farFuture,
    openAccess: true,
  };
}

export async function requireAccess(request: Request): Promise<Access> {
  const access = await resolveAccess(request);
  if (!access) throw new AuthFailure(401, "session_expired", "Administrator session is missing or has expired");
  return access;
}

export function assertCsrf(request: Request, session: ResolvedSession) {
  if (!session.csrfToken) {
    throw new AuthFailure(403, "csrf_missing", "CSRF token missing from the Admin Console session");
  }
  const header = request.headers.get("x-admin-csrf");
  const expected = sha256(session.csrfToken);
  if (!header) {
    throw new AuthFailure(403, "csrf_missing", "Mutating requests must carry the x-admin-csrf header");
  }
  const provided = sha256(header);
  if (provided.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) {
    throw new AuthFailure(403, "csrf_invalid", "CSRF token mismatch");
  }
}

export async function logout(request: Request) {
  const session = await readSession(request);
  const store = await cookies();
  if (session) {
    await db
      .update(adminSessions)
      .set({ revokedAt: new Date(), revokedReason: "logout" })
      .where(eq(adminSessions.id, session.sessionId));
    await writeAdminAudit({
      adminId: session.admin.id,
      adminEmail: session.admin.email,
      adminRole: session.admin.role,
      action: "auth.logout",
      method: "POST",
      resource: "/admin-api/auth/logout",
      ip: clientIp(request),
      userAgent: request.headers.get("user-agent") ?? "unknown",
      status: 200,
    });
  }
  store.delete(adminConfig.sessionCookie);
  store.delete(adminConfig.csrfCookie);
}

export async function revokeAllSessions(adminId: string, reason: string) {
  await db
    .update(adminSessions)
    .set({ revokedAt: new Date(), revokedReason: reason })
    .where(and(eq(adminSessions.adminId, adminId)));
}

/* ------------------------------ audit ---------------------------- */

export async function writeAdminAudit(entry: {
  adminId?: string | null;
  adminEmail?: string | null;
  adminRole?: string | null;
  action: string;
  method: string;
  resource: string;
  socialxEndpoint?: string | null;
  httpStatus?: number | null;
  targetType?: string | null;
  targetId?: string | null;
  payload?: Record<string, unknown> | null;
  durationMs?: number | null;
  ip?: string | null;
  userAgent?: string | null;
  status: number;
}) {
  await db.insert(adminAuditLogs).values({
    adminId: entry.adminId ?? null,
    adminEmail: entry.adminEmail ?? null,
    adminRole: entry.adminRole ?? null,
    action: entry.action,
    method: entry.method,
    resource: entry.resource,
    socialxEndpoint: entry.socialxEndpoint ?? null,
    httpStatus: entry.httpStatus ?? entry.status,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    payload: entry.payload ?? null,
    durationMs: entry.durationMs ?? null,
    ip: entry.ip ?? null,
    userAgent: entry.userAgent ?? null,
  });
}

export async function listAdminAuditLogs(params: URLSearchParams) {
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(100, Number.parseInt(params.get("pageSize") ?? "25", 10) || 25);
  const q = params.get("q");
  const rows = await db
    .select()
    .from(adminAuditLogs)
    .where(q ? sql`${adminAuditLogs.action} ilike ${`%${q}%`} or ${adminAuditLogs.adminEmail} ilike ${`%${q}%`}` : undefined)
    .orderBy(desc(adminAuditLogs.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const totalRows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(adminAuditLogs)
    .where(q ? sql`${adminAuditLogs.action} ilike ${`%${q}%`} or ${adminAuditLogs.adminEmail} ilike ${`%${q}%`}` : undefined);
  const total = totalRows[0]?.n ?? 0;
  const totalPages = Math.ceil(total / pageSize);
  return {
    data: rows,
    pagination: { page, pageSize, total, totalPages, hasNext: page < totalPages, hasPrevious: page > 1 },
  };
}

/* ----------------------- admin user management ------------------- */

export async function listAdminUsers() {
  const rows = await db.select().from(adminUsers).orderBy(desc(adminUsers.createdAt));
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role as AdminRole,
    status: row.status,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
    permissions: permissionsForRole(row.role as AdminRole),
  }));
}

export async function createAdminUser(input: { email: string; name: string; password: string; role: AdminRole }) {
  const email = input.email.trim().toLowerCase();
  const existing = await db.select().from(adminUsers).where(eq(adminUsers.email, email)).limit(1);
  if (existing.length > 0) throw new AuthFailure(409, "conflict", "An administrator with that email already exists");
  const inserted = await db
    .insert(adminUsers)
    .values({ email, name: input.name.trim(), passwordHash: hashPassword(input.password), role: input.role })
    .returning();
  return inserted[0];
}

export async function updateAdminUser(
  id: string,
  patch: { role?: AdminRole; status?: string; password?: string; name?: string },
) {
  const rows = await db.select().from(adminUsers).where(eq(adminUsers.id, id)).limit(1);
  if (rows.length === 0) throw new AuthFailure(404, "not_found", "Administrator not found");
  const current = rows[0];
  const demotingSuper = current.role === "super_admin" && patch.role && patch.role !== "super_admin";
  const disablingSuper = current.role === "super_admin" && current.status === "active" && patch.status === "disabled";
  if (demotingSuper || disablingSuper) {
    const activeSupers = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(adminUsers)
      .where(and(eq(adminUsers.role, "super_admin"), eq(adminUsers.status, "active")));
    if ((activeSupers[0]?.n ?? 0) <= 1) {
      throw new AuthFailure(
        409,
        "last_super_admin",
        "Cannot disable or demote the last active Super Admin account",
      );
    }
  }
  const next: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.role) next.role = patch.role;
  if (patch.status) next.status = patch.status;
  if (patch.name) next.name = patch.name.trim();
  if (patch.password) next.passwordHash = hashPassword(patch.password);
  const updated = await db.update(adminUsers).set(next).where(eq(adminUsers.id, id)).returning();
  if (patch.role || patch.status === "disabled" || patch.password) {
    await revokeAllSessions(id, patch.password ? "password_reset" : patch.status === "disabled" ? "account_disabled" : "role_changed");
  }
  return updated[0];
}
