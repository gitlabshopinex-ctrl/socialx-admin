/**
 * SocialX platform API v1 router (administrative surface).
 *
 * Each entry declares the exact permission SocialX requires. The permission is
 * resolved from the signed assertion token, never from the client.
 */
import { NextRequest } from "next/server";
import { z } from "zod";
import type { Permission } from "@/contracts/rbac";
import { PlatformSettingsSchema } from "@/contracts/api";
import {
  ApiFailure,
  authenticateRequest,
  auditSocialxAction,
  authorize,
  enforceGlobalState,
  jsonError,
  loadSettings,
  type AdminContext,
} from "./policy";
import { logWebsiteRequest } from "./website-service";
import * as svc from "./service";
import { CHAT_ROUTES } from "./chat-router";
import { ACCOUNT_ROUTES } from "./account-router";
import { VIOLATION_ROUTES } from "./violation-router";
import { WEBSITE_ROUTES } from "./website-router";

export type RouteDefinition = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  permission: Permission | null;
  mutating: boolean;
  summary: string;
  bodySchema?: z.ZodTypeAny;
  handler: (args: {
    ctx: AdminContext;
    params: Record<string, string>;
    request: NextRequest;
    body: unknown;
  }) => Promise<unknown>;
};

async function readJson(request: NextRequest): Promise<unknown> {
  const text = await request.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiFailure(400, "invalid_json", "Request body must be valid JSON");
  }
}

const noBody = z.object({}).passthrough();

const suspendSchema = z.object({
  reason: z.string().min(3, "A suspension reason is required").max(500),
  days: z.number().int().min(0).max(365).optional(),
  notifyUser: z.boolean().optional(),
});

const moderateSchema = z.object({ action: z.enum(["approve", "reject"]), note: z.string().max(500).optional() });
const removeSchema = z.object({ reason: z.string().min(3).max(500) });
const verifySchema = z.object({ verified: z.boolean(), tier: z.enum(["blue", "gold"]).optional() });
const messageSchema = z.object({ subject: z.string().min(1).max(200), message: z.string().min(1).max(4000) });
const commentSchema = z.object({ action: z.enum(["hide", "restore", "remove"]) });
const reportSchema = z.object({
  action: z.enum(["resolve", "dismiss", "escalate", "review"]),
  note: z.string().max(1000).optional(),
});
const verificationSchema = z.object({ approve: z.boolean(), note: z.string().max(1000).optional() });
const broadcastSchema = z.object({
  audience: z.enum(["all", "verified", "creators", "suspended", "user"]),
  userId: z.string().uuid().optional(),
  title: z.string().min(2).max(150),
  body: z.string().min(2).max(2000),
  kind: z.enum(["system", "announcement", "moderation", "warning"]).default("announcement"),
  severity: z.enum(["info", "warning", "critical"]).default("info"),
});
const settingsPatchSchema = PlatformSettingsSchema.partial().omit({ updatedAt: true, updatedBy: true });
const emergencySchema = z.object({ enabled: z.boolean(), reason: z.string().min(3).max(500) });

export const ROUTES: RouteDefinition[] = [
  {
    method: "GET",
    path: "policy",
    permission: null,
    mutating: false,
    summary: "Return the permission matrix SocialX enforces per admin role.",
    bodySchema: noBody,
    handler: async () => svc.getPolicy(),
  },
  {
    method: "GET",
    path: "stats/overview",
    permission: "stats:read",
    mutating: false,
    summary: "Platform-wide statistics for the dashboard.",
    bodySchema: noBody,
    handler: async () => svc.getStatsOverview(),
  },
  /* ------------------------------- users ------------------------------- */
  {
    method: "GET",
    path: "users",
    permission: "users:read",
    mutating: false,
    summary: "Paginated, searchable user directory.",
    bodySchema: noBody,
    handler: ({ request }) => svc.listUsers(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "users/:id",
    permission: "users:read",
    mutating: false,
    summary: "Single SocialX user profile.",
    bodySchema: noBody,
    handler: ({ params }) => svc.getUser(params.id),
  },
  {
    method: "POST",
    path: "users/:id/suspend",
    permission: "users:suspend",
    mutating: true,
    summary: "Suspend a user account and archive their published posts.",
    bodySchema: suspendSchema,
    handler: async ({ params, body, ctx }) => {
      const input = suspendSchema.parse(body);
      const user = await svc.suspendUser(params.id, input);
      return {
        ok: true as const,
        action: "user.suspend",
        targetType: "user",
        targetId: user.id,
        summary: `Suspended @${user.username}`,
        effect: { status: user.status, suspendedUntil: user.suspendedUntil, reason: user.suspensionReason },
      };
    },
  },
  {
    method: "POST",
    path: "users/:id/unsuspend",
    permission: "users:unsuspend",
    mutating: true,
    summary: "Lift a suspension and restore archived posts.",
    bodySchema: noBody,
    handler: async ({ params }) => {
      const user = await svc.unsuspendUser(params.id);
      return {
        ok: true as const,
        action: "user.unsuspend",
        targetType: "user",
        targetId: user.id,
        summary: `Restored @${user.username}`,
        effect: { status: user.status },
      };
    },
  },
  {
    method: "DELETE",
    path: "users/:id",
    permission: "users:delete",
    mutating: true,
    summary: "Permanently delete a SocialX account (GDPR erasure).",
    bodySchema: noBody,
    handler: async ({ params }) => {
      const user = await svc.deleteUser(params.id);
      return {
        ok: true as const,
        action: "user.delete",
        targetType: "user",
        targetId: user.id,
        summary: `Deleted account @${user.username}`,
        effect: { status: user.status },
      };
    },
  },
  {
    method: "POST",
    path: "users/:id/verification",
    permission: "users:verify",
    mutating: true,
    summary: "Grant or revoke a verification badge directly on a profile.",
    bodySchema: verifySchema,
    handler: async ({ params, body }) => {
      const input = verifySchema.parse(body);
      const user = await svc.setVerification(params.id, input);
      return {
        ok: true as const,
        action: "user.verification",
        targetType: "user",
        targetId: user.id,
        summary: `${input.verified ? "Granted" : "Revoked"} ${user.verifiedTier ?? "blue"} badge for @${user.username}`,
        effect: { verified: user.verified, tier: user.verifiedTier },
      };
    },
  },
  {
    method: "POST",
    path: "users/:id/message",
    permission: "users:message",
    mutating: true,
    summary: "Send an official platform message to a single user.",
    bodySchema: messageSchema,
    handler: async ({ params, body, ctx }) => {
      const input = messageSchema.parse(body);
      const settings = await loadSettings();
      if (!settings.notificationsEnabled) {
        throw new ApiFailure(409, "feature_disabled", "Notifications are globally disabled on SocialX");
      }
      const result = await svc.broadcastNotification({
        audience: "user",
        userId: params.id,
        title: input.subject,
        body: input.message,
        kind: "system",
        severity: "info",
        sentBy: ctx.adminEmail,
      });
      return {
        ok: true as const,
        action: "user.message",
        targetType: "user",
        targetId: params.id,
        summary: `Messaged user: ${input.subject}`,
        effect: { delivered: result.recipients },
      };
    },
  },
  /* ------------------------------ content ------------------------------ */
  {
    method: "GET",
    path: "posts",
    permission: "content:read",
    mutating: false,
    summary: "Paginated post index with moderation state.",
    bodySchema: noBody,
    handler: ({ request }) => svc.listPosts(request.nextUrl.searchParams),
  },
  {
    method: "POST",
    path: "posts/:id/moderate",
    permission: "content:moderate",
    mutating: true,
    summary: "Approve or reject a post (SocialX moderation pipeline).",
    bodySchema: moderateSchema,
    handler: async ({ params, body }) => {
      const input = moderateSchema.parse(body);
      const post = await svc.moderatePost(params.id, input.action, input.note);
      return {
        ok: true as const,
        action: `post.${input.action}`,
        targetType: "post",
        targetId: post.id,
        summary: `Post ${input.action}d`,
        effect: { status: post.status },
      };
    },
  },
  {
    method: "POST",
    path: "posts/:id/remove",
    permission: "content:delete",
    mutating: true,
    summary: "Remove a post from SocialX and cascade-delete its comments.",
    bodySchema: removeSchema,
    handler: async ({ params, body }) => {
      const input = removeSchema.parse(body);
      const post = await svc.removePost(params.id, input.reason);
      return {
        ok: true as const,
        action: "post.remove",
        targetType: "post",
        targetId: post.id,
        summary: `Removed post "${post.caption.slice(0, 60)}"`,
        effect: { status: post.status, reason: input.reason },
      };
    },
  },
  {
    method: "POST",
    path: "posts/:id/restore",
    permission: "content:restore",
    mutating: true,
    summary: "Restore a removed post.",
    bodySchema: noBody,
    handler: async ({ params }) => {
      const post = await svc.restorePost(params.id);
      return {
        ok: true as const,
        action: "post.restore",
        targetType: "post",
        targetId: post.id,
        summary: "Post restored",
        effect: { status: post.status },
      };
    },
  },
  {
    method: "GET",
    path: "media",
    permission: "content:read",
    mutating: false,
    summary: "Media library (photos, videos, shorts) with storage usage.",
    bodySchema: noBody,
    handler: ({ request }) => svc.listMedia(request.nextUrl.searchParams),
  },
  {
    method: "POST",
    path: "media/:id/remove",
    permission: "content:delete",
    mutating: true,
    summary: "Remove a media object and reclaim its storage bytes.",
    bodySchema: removeSchema,
    handler: async ({ params, body }) => {
      const input = removeSchema.parse(body);
      const media = await svc.removeMedia(params.id, input.reason);
      return {
        ok: true as const,
        action: "media.remove",
        targetType: "media",
        targetId: media.id,
        summary: `Removed ${media.kind} object`,
        effect: { status: media.status, reclaimedBytes: media.sizeBytes },
      };
    },
  },
  {
    method: "GET",
    path: "stories",
    permission: "content:read",
    mutating: false,
    summary: "Story index with expiry and flags.",
    bodySchema: noBody,
    handler: ({ request }) => svc.listStories(request.nextUrl.searchParams),
  },
  {
    method: "POST",
    path: "stories/:id/remove",
    permission: "content:delete",
    mutating: true,
    summary: "Remove a story from every follower feed.",
    bodySchema: removeSchema,
    handler: async ({ params, body }) => {
      removeSchema.parse(body);
      const story = await svc.removeStory(params.id, "removed by administration");
      return {
        ok: true as const,
        action: "story.remove",
        targetType: "story",
        targetId: story.id,
        summary: "Story removed",
        effect: { status: story.status },
      };
    },
  },
  {
    method: "POST",
    path: "stories/purge-expired",
    permission: "content:delete",
    mutating: true,
    summary: "Purge expired stories older than 7 days from storage.",
    bodySchema: noBody,
    handler: async () => {
      const result = await svc.purgeExpiredStories();
      return {
        ok: true as const,
        action: "story.purge",
        targetType: "story",
        targetId: "*",
        summary: `Purged ${result.removed} expired stories`,
        effect: result,
      };
    },
  },
  /* ----------------------------- comments ------------------------------ */
  {
    method: "GET",
    path: "comments",
    permission: "comments:read",
    mutating: false,
    summary: "Comment index with flags and moderation state.",
    bodySchema: noBody,
    handler: ({ request }) => svc.listComments(request.nextUrl.searchParams),
  },
  {
    method: "POST",
    path: "comments/:id/moderate",
    permission: "comments:moderate",
    mutating: true,
    summary: "Hide, restore or delete a comment.",
    bodySchema: commentSchema,
    handler: async ({ params, body }) => {
      const input = commentSchema.parse(body);
      const comment = await svc.moderateComment(params.id, input.action);
      return {
        ok: true as const,
        action: `comment.${input.action}`,
        targetType: "comment",
        targetId: comment.id,
        summary: `Comment ${input.action}d`,
        effect: { status: comment.status },
      };
    },
  },
  /* ------------------------------ reports ------------------------------ */
  {
    method: "GET",
    path: "reports",
    permission: "reports:read",
    mutating: false,
    summary: "Abuse reports raised inside the SocialX app.",
    bodySchema: noBody,
    handler: ({ request }) => svc.listReports(request.nextUrl.searchParams),
  },
  {
    method: "POST",
    path: "reports/:id/resolve",
    permission: "reports:resolve",
    mutating: true,
    summary: "Resolve, dismiss, escalate or claim a report.",
    bodySchema: reportSchema,
    handler: async ({ params, body, ctx }) => {
      const input = reportSchema.parse(body);
      const report = await svc.resolveReport(params.id, { ...input, adminEmail: ctx.adminEmail });
      return {
        ok: true as const,
        action: `report.${input.action}`,
        targetType: "report",
        targetId: report.id,
        summary: `Report ${input.action}d (${report.status})`,
        effect: { status: report.status, assignedTo: report.assignedTo },
      };
    },
  },
  /* ---------------------------- moderation ----------------------------- */
  {
    method: "GET",
    path: "moderation/queue",
    permission: "moderation:read",
    mutating: false,
    summary: "Auto-moderation queue ordered by risk score.",
    bodySchema: noBody,
    handler: ({ request }) => svc.getModerationQueue(request.nextUrl.searchParams),
  },
  /* --------------------------- verification ---------------------------- */
  {
    method: "GET",
    path: "verification-requests",
    permission: "verification:read",
    mutating: false,
    summary: "Identity verification requests submitted by creators.",
    bodySchema: noBody,
    handler: ({ request }) => svc.listVerificationRequests(request.nextUrl.searchParams),
  },
  {
    method: "POST",
    path: "verification-requests/:id/decide",
    permission: "verification:decide",
    mutating: true,
    summary: "Approve or reject a verification request (updates the profile badge).",
    bodySchema: verificationSchema,
    handler: async ({ params, body, ctx }) => {
      const input = verificationSchema.parse(body);
      const request2 = await svc.decideVerification(params.id, { ...input, adminEmail: ctx.adminEmail });
      return {
        ok: true as const,
        action: input.approve ? "verification.approve" : "verification.reject",
        targetType: "verification",
        targetId: request2.id,
        summary: `Verification ${input.approve ? "approved" : "rejected"}`,
        effect: { status: request2.status, tier: request2.requestedTier },
      };
    },
  },
  /* -------------------------- notifications ---------------------------- */
  {
    method: "GET",
    path: "notifications",
    permission: "notifications:read",
    mutating: false,
    summary: "Sent platform notifications and announcements.",
    bodySchema: noBody,
    handler: ({ request }) => svc.listNotifications(request.nextUrl.searchParams),
  },
  {
    method: "POST",
    path: "notifications/broadcast",
    permission: "notifications:send",
    mutating: true,
    summary: "Broadcast an announcement to an audience segment.",
    bodySchema: broadcastSchema,
    handler: async ({ body, ctx }) => {
      const input = broadcastSchema.parse(body);
      const settings = await loadSettings();
      if (!settings.notificationsEnabled) {
        throw new ApiFailure(409, "feature_disabled", "Notifications are globally disabled on SocialX");
      }
      const result = await svc.broadcastNotification({ ...input, sentBy: ctx.adminEmail });
      return {
        ok: true as const,
        action: "notification.broadcast",
        targetType: "notification",
        targetId: result.notification.id,
        summary: `Announcement delivered to ${result.recipients} recipients`,
        effect: { recipients: result.recipients, audience: input.audience },
      };
    },
  },
  {
    method: "DELETE",
    path: "notifications/:id",
    permission: "notifications:send",
    mutating: true,
    summary: "Retract a sent notification.",
    bodySchema: noBody,
    handler: async ({ params }) => {
      const notification = await svc.deleteNotification(params.id);
      return {
        ok: true as const,
        action: "notification.delete",
        targetType: "notification",
        targetId: notification.id,
        summary: `Retracted "${notification.title}"`,
        effect: {},
      };
    },
  },
  /* ------------------------------ storage ------------------------------ */
  {
    method: "GET",
    path: "storage",
    permission: "storage:read",
    mutating: false,
    summary: "Storage consumption broken down by media kind and top consumers.",
    bodySchema: noBody,
    handler: () => svc.getStorageSummary(),
  },
  {
    method: "POST",
    path: "storage/recalculate",
    permission: "settings:write",
    mutating: true,
    summary: "Recompute per-user storage usage from the media table.",
    bodySchema: noBody,
    handler: async () => {
      const result = await svc.recalculateStorage();
      return {
        ok: true as const,
        action: "storage.recalculate",
        targetType: "storage",
        targetId: "*",
        summary: `Recalculated storage for ${result.recalculatedUsers} users`,
        effect: result,
      };
    },
  },
  /* ----------------------------- settings ------------------------------ */
  {
    method: "GET",
    path: "settings",
    permission: "settings:read",
    mutating: false,
    summary: "Current SocialX platform settings and feature switches.",
    bodySchema: noBody,
    handler: async () => {
      const settings = await loadSettings();
      return { ...settings, updatedAt: settings.updatedAt.toISOString() };
    },
  },
  {
    method: "PATCH",
    path: "settings",
    permission: "settings:write",
    mutating: true,
    summary: "Patch platform settings and global feature switches.",
    bodySchema: settingsPatchSchema,
    handler: async ({ body, ctx }) => {
      const patch = settingsPatchSchema.parse(body);
      const settings = await loadSettings();
      const lockdownTurnedOff = settings.emergencyLockdown && patch.emergencyLockdown === false;
      if (lockdownTurnedOff && ctx.role !== "super_admin") {
        throw new ApiFailure(403, "forbidden", "Only a Super Admin can lift an emergency lockdown");
      }
      const updated = await (async () => {
        const { db } = await import("@/db");
        const { sxPlatformSettings } = await import("@/db/schema");
        const { eq } = await import("drizzle-orm");
        const rows = await db
          .update(sxPlatformSettings)
          .set({ ...patch, updatedAt: new Date(), updatedBy: ctx.adminEmail })
          .where(eq(sxPlatformSettings.id, "global"))
          .returning();
        return rows[0];
      })();
      return {
        ok: true as const,
        action: "settings.patch",
        targetType: "settings",
        targetId: "global",
        summary: `Updated ${Object.keys(patch).join(", ") || "no settings"}`,
        effect: { settings: { ...updated, updatedAt: updated.updatedAt.toISOString() } },
      };
    },
  },
  {
    method: "POST",
    path: "settings/emergency",
    permission: "emergency:execute",
    mutating: true,
    summary: "Engage or lift the platform-wide emergency lockdown kill switch.",
    bodySchema: emergencySchema,
    handler: async ({ body, ctx }) => {
      const input = emergencySchema.parse(body);
      const settings = await loadSettings();
      if (!input.enabled && !settings.emergencyLockdown) {
        throw new ApiFailure(409, "conflict", "Emergency lockdown is not engaged");
      }
      const { db } = await import("@/db");
      const { sxPlatformSettings } = await import("@/db/schema");
      const { eq } = await import("drizzle-orm");
      const rows = await db
        .update(sxPlatformSettings)
        .set({
          emergencyLockdown: input.enabled,
          lockdownReason: input.enabled ? input.reason : null,
          updatedAt: new Date(),
          updatedBy: ctx.adminEmail,
        })
        .where(eq(sxPlatformSettings.id, "global"))
        .returning();
      return {
        ok: true as const,
        action: input.enabled ? "emergency.engage" : "emergency.lift",
        targetType: "settings",
        targetId: "global",
        summary: input.enabled ? "Emergency lockdown engaged" : "Emergency lockdown lifted",
        effect: { emergencyLockdown: rows[0].emergencyLockdown, reason: rows[0].lockdownReason },
      };
    },
  },
  /* ------------------------------- audit ------------------------------- */
  {
    method: "GET",
    path: "audit-logs",
    permission: "audit:read",
    mutating: false,
    summary: "Server-side audit trail recorded by the SocialX backend.",
    bodySchema: noBody,
    handler: ({ request }) => svc.listAuditLogs(request.nextUrl.searchParams),
  },
  // ---- Chat Control Center (real SocialX chat APIs) ----
  ...CHAT_ROUTES,
  // ---- Account Control & Block/Ban Management ----
  ...ACCOUNT_ROUTES,
  ...VIOLATION_ROUTES,
  ...WEBSITE_ROUTES,
];

function matchRoute(method: string, segments: string[]) {
  for (const route of ROUTES) {
    if (route.method !== method) continue;
    const pattern = route.path.split("/");
    if (pattern.length !== segments.length) continue;
    const params: Record<string, string> = {};
    let matched = true;
    for (let i = 0; i < pattern.length; i += 1) {
      const part = pattern[i];
      if (part.startsWith(":")) {
        params[part.slice(1)] = decodeURIComponent(segments[i]);
      } else if (part !== segments[i]) {
        matched = false;
        break;
      }
    }
    if (matched) return { route, params };
  }
  return null;
}

export async function handleSocialxRequest(request: NextRequest, segments: string[]) {
  const started = Date.now();
  const method = request.method.toUpperCase();
  try {
    const match = matchRoute(method, segments);
    if (!match) {
      throw new ApiFailure(404, "route_not_found", `No SocialX API route for ${method} /${segments.join("/")}`);
    }
    const ctx = await authenticateRequest(request);
    if (match.route.permission) authorize(ctx, match.route.permission);
    await enforceGlobalState(ctx, match.route.permission ?? "settings:read", match.route.mutating);
    const body = ["POST", "PATCH", "PUT"].includes(method) ? await readJson(request) : {};
    if (match.route.bodySchema) {
      const parsed = match.route.bodySchema.safeParse(body);
      if (!parsed.success) {
        throw new ApiFailure(400, "validation_failed", "Request body failed validation", {
          missing: parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`),
        });
      }
    }
    const result = await match.route.handler({ ctx, params: match.params, request, body });
    if (match.route.mutating) {
      await auditSocialxAction({
        ctx,
        action: (result as { action?: string })?.action ?? `${method} ${match.route.path}`,
        method,
        path: `/socialx-api/v1/${segments.join("/")}`,
        summary: (result as { summary?: string })?.summary ?? "SocialX mutation",
        targetType: (result as { targetType?: string })?.targetType,
        targetId: (result as { targetId?: string })?.targetId,
        metadata: (result as { effect?: Record<string, unknown> })?.effect,
        status: 200,
      });
    }
    const response = Response.json(result, {
      status: 200,
      headers: {
        "x-socialx-api-version": "1.0.0",
        "x-ratelimit-remaining": String(299),
        "cache-control": "no-store",
      },
    });
    if (ctx.type === "website") {
      await logWebsiteRequest({
        websiteId: ctx.adminId,
        method,
        path: `/socialx-api/v1/${segments.join("/")}`,
        permission: match.route.permission ?? null,
        httpStatus: 200,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      }).catch(() => undefined);
    }
    return response;
  } catch (error) {
    if (error instanceof ApiFailure) {
      // Log failed website requests too (best-effort).
      try {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
        if (token?.startsWith("sxk_")) {
          const { authenticateWebsite } = await import("./website-service");
          const { db } = await import("@/db");
          const { sxWebsites } = await import("@/db/schema");
          const { eq } = await import("drizzle-orm");
          const crypto = await import("node:crypto");
          const hash = crypto.createHash("sha256").update(token).digest("hex");
          const rows = await db.select().from(sxWebsites).where(eq(sxWebsites.apiKeyHash, hash)).limit(1);
          const web = rows[0];
          if (web && web.status === "active") {
            await logWebsiteRequest({
              websiteId: web.id,
              method,
              path: `/socialx-api/v1/${segments.join("/")}`,
              permission: null,
              httpStatus: error.status,
              errorCode: error.code,
              ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown",
              userAgent: request.headers.get("user-agent") ?? "unknown",
            }).catch(() => undefined);
          }
        }
      } catch {
        /* logging must never break error handling */
      }
      return jsonError(error);
    }
    if (error instanceof z.ZodError) {
      return jsonError(new ApiFailure(400, "validation_failed", "Invalid request", { missing: error.issues.map((i) => i.message) }));
    }
    console.error("[socialx-api]", error);
    return jsonError(new ApiFailure(500, "internal_error", "SocialX API failed to complete the request"));
  } finally {
    void started;
  }
}
