/**
 * Admin Console identity + session layer.
 *
 * Independent from SocialX user accounts: an ordinary SocialX user cannot log in
 * here because credentials live in `admin_users` (separate table, separate hash
 * format) and every request is re-checked against `admin_sessions`.
 */
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminAuditLogs, adminLoginAttempts, adminSessions, adminUsers } from "@/db/schema";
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

export async function login(email: string, password: string, request: Request) {
  const ip = clientIp(request);
  const normalized = email.trim().toLowerCase();
  if (await isLoginBlocked(normalized, ip)) {
    await recordLoginAttempt(normalized, ip, false, "rate_limited");
    throw new AuthFailure(
      429,
      "rate_limited",
      `Too many failed attempts. Login is locked for ${adminConfig.loginWindowMinutes} minutes.`,
    );
  }

  const rows = await db.select().from(adminUsers).where(eq(adminUsers.email, normalized)).limit(1);
  const admin = rows[0];
  const passwordOk = admin ? verifyPassword(password, admin.passwordHash) : false;
  if (!admin || !passwordOk || admin.status !== "active") {
    await recordLoginAttempt(normalized, ip, false, !admin ? "unknown_account" : admin.status !== "active" ? "disabled" : "bad_password");
    if (admin && passwordOk) {
      await db
        .update(adminUsers)
        .set({ failedAttempts: admin.failedAttempts + 1 })
        .where(eq(adminUsers.id, admin.id));
    }
    throw new AuthFailure(401, "invalid_credentials", "Invalid administrator credentials");
  }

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

  await recordLoginAttempt(normalized, ip, true, "ok");
  await writeAdminAudit({
    adminId: admin.id,
    adminEmail: admin.email,
    adminRole: admin.role,
    action: "auth.login",
    method: "POST",
    resource: "/admin-api/auth/login",
    ip,
    userAgent: request.headers.get("user-agent") ?? "unknown",
    status: 200,
  });

  const cookieValue = `${inserted[0].id}.${sessionToken}`;
  const store = await cookies();
  // Secure only when actually served over HTTPS (preview/proxy), so local HTTP
  // development and testing still receive the session cookie.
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
  // Double-submit CSRF token: readable by the Admin Console JS, verified server-side.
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
