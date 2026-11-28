import { NextRequest } from "next/server";
import { z } from "zod";
import {
  AuthFailure,
  assertCsrf,
  clientIp,
  createAdminUser,
  listAdminAuditLogs,
  listAdminUsers,
  logout,
  requestAdminOtp,
  readSession,
  requireAccess,
  resolveAccess,
  updateAdminUser,
  verifyAdminOtp,
  writeAdminAudit,
} from "@/admin/auth";
import { SocialxApiError, permissionForEndpoint, socialxRequest } from "@/admin/socialx-client";

export const dynamic = "force-dynamic";

const verifyOtpSchema = z.object({ code: z.string().length(6) });
const createAdminSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2),
  password: z.string().min(10),
  role: z.enum(["super_admin", "admin", "moderator", "support"]),
});
const updateAdminSchema = z.object({
  role: z.enum(["super_admin", "admin", "moderator", "support"]).optional(),
  status: z.enum(["active", "disabled"]).optional(),
  password: z.string().min(10).optional(),
  name: z.string().min(2).optional(),
});

const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

/**
 * Exact-origin CORS / CSRF guard for the Admin Console API.
 *
 * The allowed set is built from the request URL origin, the real forwarded host
 * (x-forwarded-host / host + x-forwarded-proto) and the configured
 * ADMIN_ALLOWED_ORIGIN list. A deployment behind a proxy or a custom domain adds
 * its exact public origin to ADMIN_ALLOWED_ORIGIN.
 */
function allowedOrigins(request: NextRequest): string[] {
  const list = new Set<string>();
  const add = (value?: string | null) => {
    if (!value) return;
    try {
      list.add(new URL(value).origin);
    } catch {
      /* ignore malformed candidates */
    }
  };
  add(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? (process.env.FORCE_SECURE_COOKIES === "true" ? "https" : "http");
  if (host) add(`${proto}://${host}`);
  const configured = process.env.ADMIN_ALLOWED_ORIGIN;
  if (configured) {
    for (const value of configured.split(",")) add(value.trim());
  }
  return [...list];
}

function originAllowed(request: NextRequest, origin: string | null): boolean {
  if (!origin) return false;
  const allowed = allowedOrigins(request);
  if (allowed.includes(origin)) return true;
  // Same host behind a different scheme (http behind an https terminator, etc.)
  try {
    const originHost = new URL(origin).host;
    return allowed.some((candidate) => {
      try {
        return new URL(candidate).host === originHost;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

/** Exact-origin CORS: the Admin Console API only answers its own deployment. */
function corsGuard(request: NextRequest): Response | null {
  const origin = request.headers.get("origin");
  const permitted = originAllowed(request, origin);
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: permitted ? 204 : 403,
      headers: permitted
        ? {
            "access-control-allow-origin": origin as string,
            "access-control-allow-credentials": "true",
            "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
            "access-control-allow-headers": "content-type,x-admin-csrf",
          }
        : {},
    });
  }
  if (!origin) return null; // same-origin server-side fetches and server components
  if (!permitted) {
    return Response.json(
      { error: { code: "forbidden_origin", message: "Origin is not permitted for the Admin Console API" } },
      { status: 403, headers: JSON_HEADERS },
    );
  }
  return null;
}

function fail(error: unknown) {
  if (error instanceof AuthFailure) {
    return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers: JSON_HEADERS });
  }
  if (error instanceof SocialxApiError) {
    return Response.json(
      {
        error: {
          code: error.code,
          message: error.message,
          requiredPermission: error.requiredPermission,
          missing: error.missing,
          socialxStatus: error.status,
        },
      },
      { status: error.status === 502 || error.status === 504 ? 502 : error.status, headers: JSON_HEADERS },
    );
  }
  if (error instanceof z.ZodError) {
    return Response.json({ error: { code: "validation_failed", message: "Invalid request", missing: error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) } }, { status: 400, headers: JSON_HEADERS });
  }
  console.error("[admin-api]", error);
  if (error instanceof Error && error.message === "DATABASE_URL is required") {
    return Response.json(
      { error: { code: "database_not_configured", message: "DATABASE_URL is missing from the Cloudflare Worker environment." } },
      { status: 503, headers: JSON_HEADERS },
    );
  }
  if (error instanceof Error && /admin_otp_challenges.*does not exist/i.test(error.message)) {
    return Response.json(
      { error: { code: "otp_migration_required", message: "The database is missing the OTP table. Apply drizzle/0001_admin_otp_challenges.sql and redeploy." } },
      { status: 503, headers: JSON_HEADERS },
    );
  }
  return Response.json({ error: { code: "internal_error", message: "Admin Console backend error. Check the Cloudflare Worker logs for the request ID and database/provider error." } }, { status: 500, headers: JSON_HEADERS });
}

async function handle(request: NextRequest, segments: string[]): Promise<Response> {
  const started = Date.now();
  const cors = corsGuard(request);
  if (cors) return cors;
  const method = request.method.toUpperCase();
  const origin = new URL(request.url).origin;
  const [root, ...rest] = segments;
  const path = `/${segments.join("/")}`;

  try {
    /* ------------------------- authentication ------------------------- */
    if (root === "auth") {
      const action = rest[0];
      if (method === "POST" && action === "request-otp") {
        const result = await requestAdminOtp(request);
        return Response.json(result, { headers: JSON_HEADERS });
      }
      if (method === "POST" && action === "verify-otp") {
        const body = verifyOtpSchema.parse(await request.json());
        const result = await verifyAdminOtp(body.code, request);
        return Response.json(result, { headers: JSON_HEADERS });
      }
      if (method === "POST" && action === "logout") {
        await logout(request);
        return Response.json({ ok: true }, { headers: JSON_HEADERS });
      }
      if (method === "GET" && action === "session") {
        const access = await resolveAccess(request);
        if (!access) {
          return Response.json({ error: { code: "session_expired", message: "Not signed in" } }, { status: 401, headers: JSON_HEADERS });
        }
        return Response.json(
          {
            admin: access.admin,
            idleExpiresAt: access.idleExpiresAt,
            absoluteExpiresAt: access.absoluteExpiresAt,
            openAccess: access.openAccess,
          },
          { headers: JSON_HEADERS },
        );
      }
      if (method === "GET" && action === "policy") {
        const session = await requireAccess(request);
        const policy = await socialxRequest<Record<string, unknown>>({ method: "GET", path: "policy", admin: session.admin, origin });
        return Response.json({ policy, localPermissions: session.admin.permissions }, { headers: JSON_HEADERS });
      }
      return Response.json({ error: { code: "not_found", message: "Unknown auth endpoint" } }, { status: 404, headers: JSON_HEADERS });
    }

    /* --------------------- SocialX proxy (all data) ------------------- */
    if (root === "socialx") {
      const session = await requireAccess(request);
      const mutating = method !== "GET";
      // CSRF only applies to cookie-authenticated sessions. Open access has no
      // session cookie to forge, and the exact-origin guard still applies.
      if (mutating && !session.openAccess) assertCsrf(request, session);
      const socialxPath = rest.join("/");
      if (!socialxPath) {
        return Response.json({ error: { code: "not_found", message: "Missing SocialX endpoint" } }, { status: 404, headers: JSON_HEADERS });
      }
      const permission = permissionForEndpoint(method, socialxPath);
      if (permission && !session.admin.permissions.includes(permission)) {
        await writeAdminAudit({
          adminId: session.admin.id,
          adminEmail: session.admin.email,
          adminRole: session.admin.role,
          action: "authorization.denied",
          method,
          resource: path,
          socialxEndpoint: socialxPath,
          httpStatus: 403,
          ip: clientIp(request),
          userAgent: request.headers.get("user-agent"),
          payload: { requiredPermission: permission },
          status: 403,
        });
        return Response.json(
          { error: { code: "forbidden", message: `Your role (${session.admin.role}) is not permitted to call ${permission}`, requiredPermission: permission } },
          { status: 403, headers: JSON_HEADERS },
        );
      }
      let body: unknown = undefined;
      if (mutating) {
        const text = await request.text();
        body = text ? JSON.parse(text) : {};
      }
      const result = await socialxRequest({
        method: method as "GET" | "POST" | "PATCH" | "DELETE",
        path: socialxPath,
        admin: session.admin,
        body,
        origin,
        query: Object.fromEntries(request.nextUrl.searchParams.entries()),
      });
      if (mutating) {
        await writeAdminAudit({
          adminId: session.admin.id,
          adminEmail: session.admin.email,
          adminRole: session.admin.role,
          action: (result as { action?: string })?.action ?? `${method} ${socialxPath}`,
          method,
          resource: path,
          socialxEndpoint: socialxPath,
          httpStatus: 200,
          targetType: (result as { targetType?: string })?.targetType,
          targetId: (result as { targetId?: string })?.targetId,
          payload: (result as { effect?: Record<string, unknown> })?.effect,
          durationMs: Date.now() - started,
          ip: clientIp(request),
          userAgent: request.headers.get("user-agent"),
          status: 200,
        });
      }
      return Response.json(result, { headers: JSON_HEADERS });
    }

    /* ------------------------ admin management ------------------------ */
    if (root === "admins") {
      const session = await requireAccess(request);
      if (method === "GET") {
        if (!session.admin.permissions.includes("admins:read")) {
          throw new AuthFailure(403, "forbidden", "Your role cannot view administrator accounts");
        }
        const [admins, policy] = await Promise.all([
          listAdminUsers(),
          socialxRequest<Record<string, unknown>>({ method: "GET", path: "policy", admin: session.admin, origin }),
        ]);
        return Response.json({ admins, policy }, { headers: JSON_HEADERS });
      }
      if (method === "POST") {
        if (!session.admin.permissions.includes("admins:write") || session.admin.role !== "super_admin") {
          throw new AuthFailure(403, "forbidden", "Only a Super Admin can create administrators");
        }
        if (!session.openAccess) assertCsrf(request, session);
        const input = createAdminSchema.parse(await request.json());
        const created = await createAdminUser(input);
        await writeAdminAudit({
          adminId: session.admin.id,
          adminEmail: session.admin.email,
          adminRole: session.admin.role,
          action: "admin.create",
          method,
          resource: path,
          targetType: "admin_user",
          targetId: created.id,
          payload: { email: created.email, role: created.role },
          durationMs: Date.now() - started,
          ip: clientIp(request),
          userAgent: request.headers.get("user-agent"),
          status: 201,
        });
        return Response.json({ ok: true, admin: { id: created.id, email: created.email, role: created.role } }, { status: 201, headers: JSON_HEADERS });
      }
      if (method === "PATCH") {
        if (!session.admin.permissions.includes("admins:write") || session.admin.role !== "super_admin") {
          throw new AuthFailure(403, "forbidden", "Only a Super Admin can modify administrators");
        }
        if (!session.openAccess) assertCsrf(request, session);
        const id = rest[0];
        if (!id) throw new AuthFailure(400, "invalid_request", "Administrator id is required");
        const input = updateAdminSchema.parse(await request.json());
        if (id === session.admin.id && (input.status === "disabled" || (input.role && input.role !== "super_admin"))) {
          throw new AuthFailure(409, "conflict", "You cannot demote or disable your own Super Admin account");
        }
        const updated = await updateAdminUser(id, input);
        await writeAdminAudit({
          adminId: session.admin.id,
          adminEmail: session.admin.email,
          adminRole: session.admin.role,
          action: "admin.update",
          method,
          resource: path,
          targetType: "admin_user",
          targetId: id,
          payload: { ...input, password: input.password ? "[redacted]" : undefined },
          durationMs: Date.now() - started,
          ip: clientIp(request),
          userAgent: request.headers.get("user-agent"),
          status: 200,
        });
        return Response.json({ ok: true, admin: { id: updated.id, email: updated.email, role: updated.role, status: updated.status } }, { headers: JSON_HEADERS });
      }
      throw new AuthFailure(405, "method_not_allowed", "Unsupported method for administrators");
    }

    /* --------------------------- local audit -------------------------- */
    if (root === "audit") {
      const session = await requireAccess(request);
      if (!session.admin.permissions.includes("audit:read")) {
        throw new AuthFailure(403, "forbidden", "Your role cannot read the audit trail");
      }
      const logs = await listAdminAuditLogs(request.nextUrl.searchParams);
      return Response.json(logs, { headers: JSON_HEADERS });
    }

    return Response.json({ error: { code: "not_found", message: `Unknown Admin Console endpoint ${path}` } }, { status: 404, headers: JSON_HEADERS });
  } catch (error) {
    return fail(error);
  }
}

async function route(request: NextRequest, context: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await context.params;
  return handle(request, path);
}

export const GET = route;
export const POST = route;
export const PATCH = route;
export const DELETE = route;
export const OPTIONS = route;
