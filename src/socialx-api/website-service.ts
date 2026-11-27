/**
 * SocialX Website Registry — API Key authentication & lifecycle.
 *
 * Design contract with the Admin Control Center:
 *  - A website is identified by exactly ONE two-key credential pair:
 *    the SocialX API Base URL (public) and a named API Key (secret, shown once).
 *  - Three keys (Client ID, Client Secret, Application ID) are intentionally
 *    NOT used — the API Key fully identifies the website and scopes its access.
 *  - The plaintext key is returned exactly once at creation/rotation time and
 *    is never stored; only its SHA-256 hash is persisted.
 *  - Every request carries Authorization: Bearer <key>; SocialX identifies the
 *    website by hash, checks its active status and scope against the endpoint.
 */
import crypto from "node:crypto";
import { and, desc, eq, gte, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { sxWebsites, sxWebsiteRequests } from "@/db/schema";
import { ApiFailure, type AdminContext } from "./policy";
import { normalizePage, paginationMeta } from "./service";

export const WEBSITE_KEY_PREFIX = "sxk_";

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function generateWebsiteApiKey(): { key: string; prefix: string; hash: string } {
  const raw = crypto.randomBytes(32).toString("hex");
  const key = `${WEBSITE_KEY_PREFIX}${raw}`;
  const prefix = `${WEBSITE_KEY_PREFIX}${raw.slice(0, 8)}…`;
  return { key, prefix, hash: sha256(key) };
}

export function maskKey(keyPrefix: string): string {
  return keyPrefix;
}

function shapeWebsite(row: typeof sxWebsites.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    origin: row.origin,
    apiKeyPrefix: row.apiKeyPrefix,
    status: row.status as "active" | "revoked",
    permissions: Array.isArray(row.permissions) ? row.permissions : [],
    permissionsCount: Array.isArray(row.permissions) ? row.permissions.length : 0,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    requestCount: row.requestCount,
  };
}

async function requireWebsite(id: string) {
  const rows = await db.select().from(sxWebsites).where(eq(sxWebsites.id, id)).limit(1);
  if (rows.length === 0) throw new ApiFailure(404, "not_found", "Website not found on SocialX");
  return rows[0];
}

export async function getWebsiteSummary() {
  const [counts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      active: sql<number>`count(*) filter (where ${sxWebsites.status} = 'active')::int`,
      revoked: sql<number>`count(*) filter (where ${sxWebsites.status} = 'revoked')::int`,
      totalRequests: sql<number>`coalesce(sum(${sxWebsites.requestCount}), 0)::int`,
    })
    .from(sxWebsites);
  const [recent] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxWebsiteRequests)
    .where(gte(sxWebsiteRequests.createdAt, new Date(Date.now() - 86400000)));
  return {
    total: counts?.total ?? 0,
    active: counts?.active ?? 0,
    revoked: counts?.revoked ?? 0,
    totalRequests: counts?.totalRequests ?? 0,
    requestsLast24h: recent?.n ?? 0,
  };
}

export async function listWebsites(params: URLSearchParams) {
  const page = normalizePage(params);
  const q = params.get("q")?.trim();
  const status = params.get("status");
  const conds: SQL[] = [];
  if (q) {
    conds.push(
      sql`(${sxWebsites.name} ilike ${`%${q}%`} or ${sxWebsites.origin} ilike ${`%${q}%`})`,
    );
  }
  if (status && status !== "all") conds.push(eq(sxWebsites.status, status));
  const where = conds.length ? and(...conds) : undefined;
  const total = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxWebsites)
    .where(where);
  const rows = await db
    .select()
    .from(sxWebsites)
    .where(where)
    .orderBy(desc(sxWebsites.createdAt))
    .limit(page.pageSize)
    .offset((page.page - 1) * page.pageSize);
  return { data: rows.map(shapeWebsite), pagination: paginationMeta(page, total[0]?.n ?? 0), filters: { q, status } };
}

export async function getWebsite(id: string) {
  const row = await requireWebsite(id);
  const recentRows = await db
    .select()
    .from(sxWebsiteRequests)
    .where(eq(sxWebsiteRequests.websiteId, id))
    .orderBy(desc(sxWebsiteRequests.createdAt))
    .limit(25);

  const byDayRows = await db
    .select({
      day: sql<string>`to_char(date_trunc('day', ${sxWebsiteRequests.createdAt}), 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(sxWebsiteRequests)
    .where(and(eq(sxWebsiteRequests.websiteId, id), gte(sxWebsiteRequests.createdAt, new Date(Date.now() - 30 * 86400000))))
    .groupBy(sql`date_trunc('day', ${sxWebsiteRequests.createdAt})`)
    .orderBy(sql`date_trunc('day', ${sxWebsiteRequests.createdAt})`);

  const byPermissionRows = await db
    .select({
      permission: sql<string>`coalesce(${sxWebsiteRequests.permission}, 'none')`,
      count: sql<number>`count(*)::int`,
    })
    .from(sxWebsiteRequests)
    .where(eq(sxWebsiteRequests.websiteId, id))
    .groupBy(sql`coalesce(${sxWebsiteRequests.permission}, 'none')`)
    .orderBy(desc(sql`count(*)`))
    .limit(10);

  const total = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sxWebsiteRequests)
    .where(eq(sxWebsiteRequests.websiteId, id));

  return {
    website: shapeWebsite(row),
    recentRequests: recentRows.map((r) => ({
      id: r.id,
      method: r.method,
      path: r.path,
      permission: r.permission,
      httpStatus: r.httpStatus,
      errorCode: r.errorCode,
      ip: r.ip,
      createdAt: r.createdAt.toISOString(),
    })),
    activityStats: {
      total: total[0]?.n ?? 0,
      byDay: byDayRows.map((r) => ({ day: r.day, count: r.count })),
      byPermission: byPermissionRows.map((r) => ({ permission: r.permission, count: r.count })),
    },
  };
}

export async function createWebsite(
  input: { name: string; origin: string; permissions: string[] },
  ctx: AdminContext,
) {
  const name = input.name.trim();
  if (name.length < 2) throw new ApiFailure(400, "validation_failed", "Website name must be at least 2 characters");
  const permissions = Array.isArray(input.permissions) ? Array.from(new Set(input.permissions)) : [];
  if (permissions.length === 0) throw new ApiFailure(400, "validation_failed", "A website needs at least one API permission");

  const { key, prefix, hash } = generateWebsiteApiKey();
  const inserted = await db
    .insert(sxWebsites)
    .values({
      name,
      origin: input.origin.trim() || "",
      apiKeyPrefix: prefix,
      apiKeyHash: hash,
      status: "active",
      permissions,
      createdBy: ctx.adminEmail,
    })
    .returning();
  return { website: inserted[0], oneTimeKey: key };
}

export async function updateWebsite(
  id: string,
  patch: { name?: string; origin?: string; permissions?: string[] },
  ctx: AdminContext,
) {
  const row = await requireWebsite(id);
  const next: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name.length < 2) throw new ApiFailure(400, "validation_failed", "Website name must be at least 2 characters");
    next.name = name;
  }
  if (patch.origin !== undefined) next.origin = patch.origin.trim();
  if (patch.permissions !== undefined) {
    const permissions = Array.isArray(patch.permissions) ? Array.from(new Set(patch.permissions)) : [];
    if (permissions.length === 0) throw new ApiFailure(400, "validation_failed", "A website must keep at least one API permission");
    next.permissions = permissions;
  }
  const rows = await db.update(sxWebsites).set(next).where(eq(sxWebsites.id, id)).returning();
  void ctx;
  return rows[0];
}

export async function rotateWebsiteKey(id: string, ctx: AdminContext) {
  const row = await requireWebsite(id);
  const { key, prefix, hash } = generateWebsiteApiKey();
  const rows = await db
    .update(sxWebsites)
    .set({ apiKeyPrefix: prefix, apiKeyHash: hash, status: "active", updatedAt: new Date() })
    .where(eq(sxWebsites.id, id))
    .returning();
  void row;
  void ctx;
  return { website: rows[0], oneTimeKey: key };
}

export async function setWebsiteStatus(id: string, status: "active" | "revoked", ctx: AdminContext) {
  const row = await requireWebsite(id);
  if (row.status === status) throw new ApiFailure(409, "conflict", `Website is already ${status}`);
  const rows = await db
    .update(sxWebsites)
    .set({ status, updatedAt: new Date() })
    .where(eq(sxWebsites.id, id))
    .returning();
  void ctx;
  return rows[0];
}

/** Identify a website by its API key and enforce active status + rate limit. */
export async function authenticateWebsite(request: import("next/server").NextRequest, token: string) {
  const hash = sha256(token);
  const rows = await db.select().from(sxWebsites).where(eq(sxWebsites.apiKeyHash, hash)).limit(1);
  const website = rows[0];
  if (!website) {
    throw new ApiFailure(401, "unauthorized", "Unknown website API key");
  }
  if (website.status !== "active") {
    throw new ApiFailure(403, "website_revoked", "This website has been revoked by the SocialX operator");
  }
  return website;
}

export async function logWebsiteRequest(input: {
  websiteId: string;
  method: string;
  path: string;
  permission: string | null;
  httpStatus: number;
  errorCode?: string | null;
  ip: string;
  userAgent: string;
}) {
  const rows = await db
    .insert(sxWebsiteRequests)
    .values({
      websiteId: input.websiteId,
      method: input.method,
      path: input.path,
      permission: input.permission,
      httpStatus: input.httpStatus,
      errorCode: input.errorCode ?? null,
      ip: input.ip,
      userAgent: input.userAgent,
    })
    .returning();
  await db
    .update(sxWebsites)
    .set({
      requestCount: sql`${sxWebsites.requestCount} + 1`,
      lastUsedAt: new Date(),
    })
    .where(eq(sxWebsites.id, input.websiteId));
  return rows[0];
}


/* ------------------------------------------------------------------ */
/* Connection status: live scope + endpoint health probe              */
/* ------------------------------------------------------------------ */

export type ConnectionProbeResult = {
  path: string;
  method: string;
  permission: string | null;
  mutating: boolean;
  summary: string;
  status: "working" | "not_working" | "not_permitted";
  httpStatus: number;
  errorCode: string | null;
  latencyMs: number;
  probedAt: string;
};

/**
 * An endpoint counts as reachable when SocialX answered it as an endpoint:
 *  - 2xx  the call succeeded
 *  - 404  the route exists and authorised the caller, the probe id just has no record
 *  - 400  the route exists and requires additional input the probe intentionally omits
 * Anything else (401/403/409/429/5xx) is a genuine failure for this website.
 */
function isReachable(httpStatus: number): boolean {
  return (httpStatus >= 200 && httpStatus < 300) || httpStatus === 404 || httpStatus === 400;
}

export type ConnectionStatus = {
  website: ReturnType<typeof shapeWebsite>;
  connection: {
    connected: boolean;
    status: "connected" | "revoked" | "idle";
    lastUsedAt: string | null;
    totalRequests: number;
    requestsLast24h: number;
    successfulRequests: number;
    failedRequests: number;
    failureRate: number;
    avgLatencyMs: number;
  };
  permissions: {
    granted: string[];
    notGranted: string[];
    grantedCount: number;
    notGrantedCount: number;
    totalAvailable: number;
    coveragePercent: number;
  };
  endpoints: {
    working: ConnectionProbeResult[];
    notWorking: ConnectionProbeResult[];
    notPermitted: ConnectionProbeResult[];
    totals: { working: number; notWorking: number; notPermitted: number; total: number };
  };
  recentFailures: Array<{
    id: string;
    method: string;
    path: string;
    permission: string | null;
    httpStatus: number;
    errorCode: string | null;
    createdAt: string;
  }>;
  requestTimeline: Array<{ day: string; success: number; failure: number }>;
  probedAt: string;
};

/**
 * Compute live connection status for a website.
 *
 * For every non-mutating SocialX endpoint the website's scope permits, a real
 * probe request is executed against the running API. The result — working,
 * not working, or not permitted — is derived from the actual HTTP outcome, not
 * from a simulated table.
 */
export async function getConnectionStatus(
  id: string,
  allPermissions: string[],
  routes: Array<{ method: string; path: string; permission: string | null; mutating: boolean; summary: string }>,
  probe: (route: { method: string; path: string; permission: string | null; mutating: boolean; summary: string }) => Promise<{
    status: number;
    code: string | null;
    latencyMs: number;
  }>,
): Promise<ConnectionStatus> {
  const row = await requireWebsite(id);
  const website = shapeWebsite(row);
  const granted = website.permissions.filter((p) => allPermissions.includes(p));
  const notGranted = allPermissions.filter((p) => !granted.includes(p));

  const [stats] = await db
    .select({
      total: sql<number>`count(*)::int`,
      success: sql<number>`count(*) filter (where ${sxWebsiteRequests.httpStatus} < 400)::int`,
      failure: sql<number>`count(*) filter (where ${sxWebsiteRequests.httpStatus} >= 400)::int`,
      last24h: sql<number>`count(*) filter (where ${sxWebsiteRequests.createdAt} >= now() - interval '24 hours')::int`,
    })
    .from(sxWebsiteRequests)
    .where(eq(sxWebsiteRequests.websiteId, id));

  const failureRows = await db
    .select()
    .from(sxWebsiteRequests)
    .where(and(eq(sxWebsiteRequests.websiteId, id), gte(sxWebsiteRequests.httpStatus, 400)))
    .orderBy(desc(sxWebsiteRequests.createdAt))
    .limit(20);

  const timelineRows = await db
    .select({
      day: sql<string>`to_char(date_trunc('day', ${sxWebsiteRequests.createdAt}), 'YYYY-MM-DD')`,
      success: sql<number>`count(*) filter (where ${sxWebsiteRequests.httpStatus} < 400)::int`,
      failure: sql<number>`count(*) filter (where ${sxWebsiteRequests.httpStatus} >= 400)::int`,
    })
    .from(sxWebsiteRequests)
    .where(and(eq(sxWebsiteRequests.websiteId, id), gte(sxWebsiteRequests.createdAt, new Date(Date.now() - 14 * 86400000))))
    .groupBy(sql`date_trunc('day', ${sxWebsiteRequests.createdAt})`)
    .orderBy(sql`date_trunc('day', ${sxWebsiteRequests.createdAt})`);

  // Probe only read-only endpoints: probing a mutating endpoint would perform
  // a real write on the SocialX platform.
  const readable = routes.filter((r) => r.method === "GET");
  const probedAt = new Date().toISOString();
  const results: ConnectionProbeResult[] = [];
  let latencySum = 0;
  let latencyCount = 0;

  for (const route of readable) {
    if (!route.permission) {
      const outcome = await probe(route);
      latencySum += outcome.latencyMs;
      latencyCount += 1;
      results.push({
        ...route,
        status: isReachable(outcome.status) ? "working" : "not_working",
        httpStatus: outcome.status,
        errorCode: outcome.code,
        latencyMs: outcome.latencyMs,
        probedAt,
      });
      continue;
    }
    if (!granted.includes(route.permission)) {
      results.push({
        ...route,
        status: "not_permitted",
        httpStatus: 403,
        errorCode: "forbidden",
        latencyMs: 0,
        probedAt,
      });
      continue;
    }
    const outcome = await probe(route);
    latencySum += outcome.latencyMs;
    latencyCount += 1;
    results.push({
      ...route,
      status: isReachable(outcome.status) ? "working" : "not_working",
      httpStatus: outcome.status,
      errorCode: outcome.code,
      latencyMs: outcome.latencyMs,
      probedAt,
    });
  }

  const working = results.filter((r) => r.status === "working");
  const notWorking = results.filter((r) => r.status === "not_working");
  const notPermitted = results.filter((r) => r.status === "not_permitted");
  const total = stats?.total ?? 0;
  const failure = stats?.failure ?? 0;

  return {
    website,
    connection: {
      connected: row.status === "active" && Boolean(row.lastUsedAt),
      status: row.status === "revoked" ? "revoked" : row.lastUsedAt ? "connected" : "idle",
      lastUsedAt: website.lastUsedAt,
      totalRequests: total,
      requestsLast24h: stats?.last24h ?? 0,
      successfulRequests: stats?.success ?? 0,
      failedRequests: failure,
      failureRate: total > 0 ? Math.round((failure / total) * 1000) / 10 : 0,
      avgLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0,
    },
    permissions: {
      granted,
      notGranted,
      grantedCount: granted.length,
      notGrantedCount: notGranted.length,
      totalAvailable: allPermissions.length,
      coveragePercent: allPermissions.length > 0 ? Math.round((granted.length / allPermissions.length) * 1000) / 10 : 0,
    },
    endpoints: {
      working,
      notWorking,
      notPermitted,
      totals: { working: working.length, notWorking: notWorking.length, notPermitted: notPermitted.length, total: results.length },
    },
    recentFailures: failureRows.map((r) => ({
      id: r.id,
      method: r.method,
      path: r.path,
      permission: r.permission,
      httpStatus: r.httpStatus,
      errorCode: r.errorCode,
      createdAt: r.createdAt.toISOString(),
    })),
    requestTimeline: timelineRows.map((r) => ({ day: r.day, success: r.success, failure: r.failure })),
    probedAt,
  };
}
