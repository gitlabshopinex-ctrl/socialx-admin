/**
 * SocialX platform API — request authorization + enforcement.
 *
 * Every administrative request must carry a short-lived (60s) HS256 assertion
 * token minted by the Super Admin Control Center backend. The token carries the
 * admin identity and role; SocialX independently resolves the permission for
 * the requested endpoint and refuses the request when the role lacks it.
 *
 * Nothing here trusts headers, query params or client-provided role strings.
 */
import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { sxAuditLogs, sxPlatformSettings } from "@/db/schema";
import { verifyJwt } from "@/lib/jwt";
import {
  AssertionClaimsSchema,
  isAdminRole,
  roleHasPermission,
  type AdminRole,
  type Permission,
} from "@/contracts/rbac";
import { socialxAudience, socialxIssuer, socialxSigningSecret } from "@/lib/secrets";
import { authenticateWebsite, logWebsiteRequest, WEBSITE_KEY_PREFIX } from "./website-service";

export const ASSERTION_TTL_SECONDS = 60;

export class ApiFailure extends Error {
  status: number;
  code: string;
  extra?: Record<string, unknown>;
  constructor(status: number, code: string, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
const RATE_WINDOW_SECONDS = 60;
const RATE_MAX_REQUESTS = 300;

export function checkRateLimit(subject: string, windowSeconds = RATE_WINDOW_SECONDS, max = RATE_MAX_REQUESTS) {
  const now = Date.now();
  const bucket = buckets.get(subject);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(subject, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { remaining: max - 1, resetAt: now + windowSeconds * 1000, limited: false };
  }
  bucket.count += 1;
  if (bucket.count > max) return { remaining: 0, resetAt: bucket.resetAt, limited: true };
  return { remaining: max - bucket.count, resetAt: bucket.resetAt, limited: false };
}

export type AdminContext = {
  adminId: string;
  adminEmail: string;
  role: AdminRole | "website";
  /** "admin" = Admin Console / SocialX operator; "website" = a third-party website (API key). */
  type: "admin" | "website";
  /** Website: the exact permission list granted to this website. */
  scope?: string[];
  /** Website: the registered website name for audit metadata. */
  websiteName?: string;
  ip: string;
  userAgent: string;
  requestId: string;
};

export function bearerToken(request: NextRequest): string {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) {
    throw new ApiFailure(401, "unauthorized", "Missing bearer assertion token");
  }
  return match[1];
}

export function authenticateAdmin(request: NextRequest): Omit<AdminContext, "type" | "scope" | "websiteName"> {
  const token = bearerToken(request);
  const result = verifyJwt(token, socialxSigningSecret(), {
    issuer: socialxIssuer(),
    audience: socialxAudience(),
    clockToleranceSeconds: 2,
  });
  if (!result.ok) {
    throw new ApiFailure(401, "unauthorized", `Assertion token rejected: ${result.reason}`);
  }
  const parsed = AssertionClaimsSchema.safeParse(result.payload);
  if (!parsed.success) {
    throw new ApiFailure(401, "unauthorized", "Assertion token claims are invalid");
  }
  const claims = parsed.data;
  const limit = checkRateLimit(claims.sub);
  if (limit.limited) {
    throw new ApiFailure(429, "rate_limited", "Administrative rate limit exceeded for this admin session");
  }
  return {
    adminId: claims.sub,
    adminEmail: claims.email,
    role: claims.role,
    ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
    userAgent: request.headers.get("user-agent") ?? "unknown",
    requestId: claims.jti,
  };
}

export function authorize(ctx: AdminContext, permission: Permission): void {
  if (ctx.type === "website") {
    const scope = ctx.scope ?? [];
    if (!scope.includes(permission)) {
      throw new ApiFailure(403, "forbidden", `Website "${ctx.websiteName ?? ctx.adminEmail}" is not permitted to use "${permission}"`, {
        requiredPermission: permission,
      });
    }
    return;
  }
  if (!isAdminRole(ctx.role) || !roleHasPermission(ctx.role, permission)) {
    throw new ApiFailure(403, "forbidden", `Role "${ctx.role}" lacks permission "${permission}"`, {
      requiredPermission: permission,
    });
  }
}

/**
 * Single authentication entrypoint for every SocialX request.
 * Two supported credentials:
 *  - Admin Console: a short-lived HS256 assertion token (JWT)
 *  - Third-party website (or future clients): a named API key (`sxk_…`)
 */
export async function authenticateRequest(request: import("next/server").NextRequest): Promise<AdminContext> {
  const token = bearerToken(request);
  if (token.startsWith(WEBSITE_KEY_PREFIX)) {
    return authenticateWebsiteContext(request, token);
  }
  return { ...authenticateAdmin(request), type: "admin" } satisfies AdminContext;
}

async function authenticateWebsiteContext(request: import("next/server").NextRequest, token: string): Promise<AdminContext> {
  const website = await authenticateWebsite(request, token);
  const limit = checkRateLimit(`website:${website.id}`, 60, 120);
  if (limit.limited) {
    throw new ApiFailure(429, "rate_limited", `Website "${website.name}" has exceeded its rate limit`);
  }
  return {
    adminId: website.id,
    adminEmail: website.name,
    role: "website",
    type: "website",
    scope: Array.isArray(website.permissions) ? website.permissions : [],
    websiteName: website.name,
    ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
    userAgent: request.headers.get("user-agent") ?? "unknown",
    requestId: `site-${website.id.slice(0, 8)}-${Date.now()}`,
  };
}

/** Platform settings used for global enforcement. */
export async function loadSettings() {
  const rows = await db.select().from(sxPlatformSettings).where(eq(sxPlatformSettings.id, "global")).limit(1);
  if (rows.length > 0) return rows[0];
  const inserted = await db.insert(sxPlatformSettings).values({ id: "global" }).returning();
  return inserted[0];
}

const BYPASS_WRITE_PERMISSIONS: Permission[] = [
  "settings:write",
  "features:write",
  "emergency:execute",
  // Chat safety & audited investigation controls must remain usable during an incident.
  "chat:settings:write",
  "chat:restrict",
  "chat:content:review",
  "chat:messages:read",
];

/**
 * Global enforcement: while emergency lockdown or maintenance mode is active the
 * SocialX backend refuses every mutating administrative action except the ones
 * needed to lift the restriction. This is what makes the feature switches real.
 */
export async function enforceGlobalState(ctx: AdminContext, permission: Permission, mutating: boolean) {
  if (!mutating) return;
  if (BYPASS_WRITE_PERMISSIONS.includes(permission)) return;
  const settings = await loadSettings();
  if (settings.emergencyLockdown) {
    throw new ApiFailure(503, "emergency_lockdown", "SocialX is under emergency lockdown; write operations are blocked", {
      lockdownReason: settings.lockdownReason,
    });
  }
  if (settings.maintenanceMode) {
    throw new ApiFailure(503, "maintenance_mode", "SocialX is in maintenance mode; write operations are blocked");
  }
  void ctx;
}

export async function auditSocialxAction(params: {
  ctx: AdminContext;
  action: string;
  method: string;
  path: string;
  summary: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  status: number;
}) {
  await db.insert(sxAuditLogs).values({
    actorId: params.ctx.adminId,
    actorEmail: params.ctx.adminEmail,
    actorRole: params.ctx.role === "website" ? `website:${params.ctx.websiteName ?? params.ctx.adminEmail}` : params.ctx.role,
    action: params.action,
    method: params.method,
    path: params.path,
    targetType: params.targetType ?? null,
    targetId: params.targetId ?? null,
    summary: params.summary,
    metadata: { ...(params.metadata ?? {}), status: params.status, requestId: params.ctx.requestId },
    ip: params.ctx.ip,
    userAgent: params.ctx.userAgent,
  });
}

export async function findSettingRow() {
  const rows = await db
    .select()
    .from(sxPlatformSettings)
    .where(and(eq(sxPlatformSettings.id, "global")))
    .limit(1);
  return rows[0] ?? null;
}

export function jsonError(failure: ApiFailure) {
  return Response.json(
    {
      error: { code: failure.code, message: failure.message, ...(failure.extra ?? {}) },
      requestId: undefined,
    },
    { status: failure.status },
  );
}
