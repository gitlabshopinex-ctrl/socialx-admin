/**
 * Shared contract for the SocialX website registry (two-key API integration).
 */
import { z } from "zod";
import { paginated } from "./rbac";

export const WebsiteStatusEnum = z.enum(["active", "revoked"]);
export type WebsiteStatus = z.infer<typeof WebsiteStatusEnum>;

export const WebsiteSchema = z.object({
  id: z.string(),
  name: z.string(),
  origin: z.string(),
  apiKeyPrefix: z.string(),
  status: WebsiteStatusEnum,
  permissions: z.array(z.string()),
  permissionsCount: z.number(),
  createdBy: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastUsedAt: z.string().nullable().optional(),
  requestCount: z.number(),
});
export type Website = z.infer<typeof WebsiteSchema>;

export const WebsiteDetailSchema = z.object({
  website: WebsiteSchema,
  recentRequests: z.array(
    z.object({
      id: z.string(),
      method: z.string(),
      path: z.string(),
      permission: z.string().nullable().optional(),
      httpStatus: z.number(),
      errorCode: z.string().nullable().optional(),
      ip: z.string().nullable().optional(),
      createdAt: z.string(),
    }),
  ),
  activityStats: z.object({
    total: z.number(),
    byDay: z.array(z.object({ day: z.string(), count: z.number() })),
    byPermission: z.array(z.object({ permission: z.string(), count: z.number() })),
  }),
});
export type WebsiteDetail = z.infer<typeof WebsiteDetailSchema>;

export const WebsiteSummarySchema = z.object({
  total: z.number(),
  active: z.number(),
  revoked: z.number(),
  totalRequests: z.number(),
  requestsLast24h: z.number(),
});

export const websitePageSchema = paginated(WebsiteSchema);
export type WebsiteSummary = z.infer<typeof WebsiteSummarySchema>;

/* ------------------------------------------------------------------ */
/* Live connection status contract                                     */
/* ------------------------------------------------------------------ */

export const ConnectionProbeResultSchema = z.object({
  path: z.string(),
  method: z.string(),
  permission: z.string().nullable(),
  mutating: z.boolean(),
  summary: z.string(),
  status: z.enum(["working", "not_working", "not_permitted"]),
  httpStatus: z.number(),
  errorCode: z.string().nullable(),
  latencyMs: z.number(),
  probedAt: z.string(),
});
export type ConnectionProbeResult = z.infer<typeof ConnectionProbeResultSchema>;

export const ConnectionStatusSchema = z.object({
  website: WebsiteSchema,
  connection: z.object({
    connected: z.boolean(),
    status: z.enum(["connected", "revoked", "idle"]),
    lastUsedAt: z.string().nullable(),
    totalRequests: z.number(),
    requestsLast24h: z.number(),
    successfulRequests: z.number(),
    failedRequests: z.number(),
    failureRate: z.number(),
    avgLatencyMs: z.number(),
  }),
  permissions: z.object({
    granted: z.array(z.string()),
    notGranted: z.array(z.string()),
    grantedCount: z.number(),
    notGrantedCount: z.number(),
    totalAvailable: z.number(),
    coveragePercent: z.number(),
  }),
  endpoints: z.object({
    working: z.array(ConnectionProbeResultSchema),
    notWorking: z.array(ConnectionProbeResultSchema),
    notPermitted: z.array(ConnectionProbeResultSchema),
    totals: z.object({
      working: z.number(),
      notWorking: z.number(),
      notPermitted: z.number(),
      total: z.number(),
    }),
  }),
  recentFailures: z.array(
    z.object({
      id: z.string(),
      method: z.string(),
      path: z.string(),
      permission: z.string().nullable(),
      httpStatus: z.number(),
      errorCode: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  requestTimeline: z.array(
    z.object({ day: z.string(), success: z.number(), failure: z.number() }),
  ),
  probedAt: z.string(),
});
export type ConnectionStatus = z.infer<typeof ConnectionStatusSchema>;
