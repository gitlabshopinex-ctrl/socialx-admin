/**
 * SocialX Chat Control Center API routes.
 *
 * Every route declares the permission SocialX enforces from the signed
 * assertion token. Message content is reachable through exactly one route
 * (`GET chat/messages/:id/review`) which is gated by `chat:content:review`,
 * a matching report id and a written justification.
 */
import { z } from "zod";
import { ApiFailure, loadSettings, type AdminContext } from "./policy";
import type { RouteDefinition } from "./router";
import * as chat from "./chat-service";

const noBody = z.object({}).passthrough();

const messagingSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().min(5, "A reason of at least 5 characters is required").max(500),
});
const restrictSchema = z.object({
  kind: z.enum(["restricted", "disabled", "rate_limited"]).default("restricted"),
  reason: z.string().min(5, "A reason of at least 5 characters is required").max(500),
  hours: z.number().int().min(0).max(8760).optional(),
  rateLimitPerMinute: z.number().int().min(1).max(600).optional(),
});
const groupStatusSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().min(5).max(500),
});
const reportDecisionSchema = z.object({
  action: z.enum(["review", "resolve", "dismiss", "escalate"]),
  note: z.string().max(2000).optional(),
});
const noteSchema = z.object({ note: z.string().min(2).max(2000) });
const removeMessageSchema = z.object({
  reason: z.string().min(5).max(500),
  reportId: z.string().uuid("reportId must be a valid UUID").optional(),
  directModeration: z.boolean().optional(),
});
const restoreMessageSchema = z.object({ reason: z.string().min(5).max(500) });
const globalMessagingSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().min(5).max(500),
});
const chatSettingsPatchSchema = z
  .object({
    messagingEnabled: z.boolean(),
    individualEnabled: z.boolean(),
    groupEnabled: z.boolean(),
    attachmentsEnabled: z.boolean(),
    allowedFileTypes: z.string().min(3).max(1000),
    maxAttachmentMb: z.number().int().min(1).max(2048),
    spamProtectionEnabled: z.boolean(),
    spamThreshold: z.number().int().min(0).max(100),
    messageRateLimitPerMinute: z.number().int().min(1).max(10000),
    reportsEnabled: z.boolean(),
    notificationsEnabled: z.boolean(),
    encryptionEnabled: z.boolean(),
  })
  .partial();

function mutation(action: string, targetType: string, targetId: string, summary: string, effect: Record<string, unknown> = {}) {
  return { ok: true as const, action, targetType, targetId, summary, effect };
}

export const CHAT_ROUTES: RouteDefinition[] = [
  {
    method: "GET",
    path: "chat/overview",
    permission: "chat:read",
    mutating: false,
    summary: "Chat overview statistics and time series for the selected date range.",
    bodySchema: noBody,
    handler: ({ request }) => chat.chatOverview(request.nextUrl.searchParams),
  },
  /* ---------------------------- accounts ---------------------------- */
  {
    method: "GET",
    path: "chat/accounts",
    permission: "chat:accounts:read",
    mutating: false,
    summary: "Chat-enabled accounts with conversation counts and restriction status.",
    bodySchema: noBody,
    handler: ({ request }) => chat.listChatAccounts(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "chat/accounts/:id",
    permission: "chat:accounts:read",
    mutating: false,
    summary: "Chat account metadata, restriction history, reports and moderation history.",
    bodySchema: noBody,
    handler: ({ params }) => chat.getChatAccount(params.id),
  },
  {
    method: "POST",
    path: "chat/accounts/:id/messaging",
    permission: "chat:accounts:write",
    mutating: true,
    summary: "Enable or disable messaging for a single account.",
    bodySchema: messagingSchema,
    handler: async ({ params, body, ctx }) => {
      const input = messagingSchema.parse(body);
      const user = await chat.setAccountMessaging(params.id, input.enabled, input.reason, ctx);
      return mutation(
        "chat.account.messaging",
        "chat_account",
        user.id,
        `Messaging ${input.enabled ? "enabled" : "disabled"} for @${user.username}`,
        { chatEnabled: user.chatEnabled, chatStatus: user.chatStatus, reason: input.reason },
      );
    },
  },
  {
    method: "POST",
    path: "chat/accounts/:id/restrict",
    permission: "chat:restrict",
    mutating: true,
    summary: "Apply a temporary or permanent messaging restriction to an account.",
    bodySchema: restrictSchema,
    handler: async ({ params, body, ctx }) => {
      const input = restrictSchema.parse(body);
      const restriction = await chat.restrictAccount(params.id, input, ctx);
      return mutation(
        "chat.account.restrict",
        "chat_account",
        params.id,
        `Messaging ${restriction.kind} for account${input.hours ? ` (${input.hours}h)` : ""}`,
        { restrictionId: restriction.id, kind: restriction.kind, expiresAt: restriction.expiresAt, reason: input.reason },
      );
    },
  },
  {
    method: "POST",
    path: "chat/accounts/:id/unrestrict",
    permission: "chat:restrict",
    mutating: true,
    summary: "Lift every active messaging restriction on an account.",
    bodySchema: noBody,
    handler: async ({ params, ctx }) => {
      const result = await chat.liftAccountRestrictions(params.id, ctx);
      return mutation("chat.account.unrestrict", "chat_account", params.id, `Lifted ${result.lifted} restriction(s)`, result);
    },
  },
  /* -------------------------- conversations ------------------------- */
  {
    method: "GET",
    path: "chat/conversations",
    permission: "chat:conversations:read",
    mutating: false,
    summary: "Conversation metadata index (individual and group). Never returns message bodies.",
    bodySchema: noBody,
    handler: ({ request }) => chat.listConversations(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "chat/conversations/:id",
    permission: "chat:conversations:read",
    mutating: false,
    summary: "Conversation metadata, participants, group membership history, report history and moderation history.",
    bodySchema: noBody,
    handler: ({ params }) => chat.getConversationDetail(params.id),
  },
  {
    method: "GET",
    path: "chat/conversations/:id/messages",
    permission: "chat:messages:read",
    mutating: true,
    summary:
      "Complete chronological message history for a conversation (Super Admin only). Requires an access reason, refuses encrypted conversations, and logs every access.",
    bodySchema: noBody,
    handler: async ({ params, request, ctx }) => {
      const result = await chat.getConversationMessages(params.id, request.nextUrl.searchParams, ctx);
      return {
        ...result,
        action: "chat.conversation.messages",
        targetType: "chat_conversation",
        targetId: params.id,
        summary: `Accessed message history (${result.data.length} messages)`,
        effect: {
          conversationId: params.id,
          accessId: result.accessId,
          count: result.data.length,
          page: result.pagination.page,
        },
      };
    },
  },
  {
    method: "GET",
    path: "chat/messages/search",
    permission: "chat:messages:read",
    mutating: true,
    summary:
      "Advanced server-side search across all non-encrypted conversations and messages (Super Admin only). Requires an access reason and logs every search.",
    bodySchema: noBody,
    handler: async ({ request, ctx }) => {
      const result = await chat.searchMessages(request.nextUrl.searchParams, ctx);
      return {
        ...result,
        action: "chat.messages.search",
        targetType: "chat_messages",
        targetId: "*",
        summary: `Searched messages (${result.pagination.total} matches)`,
        effect: {
          accessId: result.accessId,
          total: result.pagination.total,
          encryptedExcludedCount: result.encryptedExcludedCount,
        },
      };
    },
  },
  {
    method: "GET",
    path: "chat/users/:id/history",
    permission: "chat:accounts:read",
    mutating: false,
    summary:
      "User chat history: conversations, group memberships, counts, activity, reports, restrictions, and (for Super Admins with includeMessages=true & reason) available messages.",
    bodySchema: noBody,
    handler: ({ params, request, ctx }) => chat.getUserChatHistory(params.id, request.nextUrl.searchParams, ctx),
  },
  /* ----------------------------- groups ----------------------------- */
  {
    method: "GET",
    path: "chat/groups",
    permission: "chat:groups:read",
    mutating: false,
    summary: "Group chat metadata index.",
    bodySchema: noBody,
    handler: ({ request }) => {
      const params = request.nextUrl.searchParams;
      params.set("type", "group");
      return chat.listConversations(params);
    },
  },
  {
    method: "POST",
    path: "chat/groups/:id/status",
    permission: "chat:groups:write",
    mutating: true,
    summary: "Disable or re-enable a group chat.",
    bodySchema: groupStatusSchema,
    handler: async ({ params, body, ctx }) => {
      const input = groupStatusSchema.parse(body);
      const group = await chat.setGroupStatus(params.id, input.enabled, input.reason, ctx);
      return mutation(
        "chat.group.status",
        "chat_group",
        group.id,
        `Group ${input.enabled ? "re-enabled" : "disabled"}: ${group.name ?? group.id}`,
        { status: group.status, reason: input.reason, conversationId: group.id },
      );
    },
  },
  /* ----------------------------- reports ---------------------------- */
  {
    method: "GET",
    path: "chat/reports",
    permission: "chat:reports:read",
    mutating: false,
    summary: "Reported messages queue. Metadata only — content requires restricted review.",
    bodySchema: noBody,
    handler: ({ request }) => chat.listMessageReports(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "chat/reports/:id",
    permission: "chat:reports:read",
    mutating: false,
    summary: "Single message report with internal moderation notes.",
    bodySchema: noBody,
    handler: ({ params }) => chat.getMessageReport(params.id),
  },
  {
    method: "POST",
    path: "chat/reports/:id/decide",
    permission: "chat:reports:resolve",
    mutating: true,
    summary: "Review, resolve, dismiss or escalate a message report.",
    bodySchema: reportDecisionSchema,
    handler: async ({ params, body, ctx }) => {
      const input = reportDecisionSchema.parse(body);
      const report = await chat.decideMessageReport(params.id, input, ctx);
      return mutation(
        `chat.report.${input.action}`,
        "chat_report",
        report.id,
        `Message report ${report.status.replace("_", " ")}`,
        { status: report.status, conversationId: report.conversationId, messageId: report.messageId },
      );
    },
  },
  {
    method: "POST",
    path: "chat/reports/:id/note",
    permission: "chat:reports:resolve",
    mutating: true,
    summary: "Append an internal moderation note to a message report.",
    bodySchema: noteSchema,
    handler: async ({ params, body, ctx }) => {
      const input = noteSchema.parse(body);
      const report = await chat.addReportNote(params.id, input.note, ctx);
      return mutation("chat.report.note", "chat_report", report.id, "Internal moderation note added", {
        conversationId: report.conversationId,
      });
    },
  },
  /* ------------------- restricted content review -------------------- */
  {
    method: "GET",
    path: "chat/messages/:id/review",
    permission: "chat:content:review",
    // Marked mutating so the router writes an audit entry in addition to the
    // dedicated content-access record written by the service.
    mutating: true,
    summary:
      "Restricted review of a REPORTED message. Requires reportId + justification (>=20 chars); refuses encrypted conversations; logs every access.",
    bodySchema: noBody,
    handler: async ({ params, request, ctx }) => {
      const search = request.nextUrl.searchParams;
      const reportId = search.get("reportId") ?? "";
      const justification = search.get("justification") ?? "";
      if (!reportId) {
        throw new ApiFailure(400, "report_required", "A reportId is required to open reported message content");
      }
      const reviewed = await chat.reviewMessageContent(params.id, { reportId, justification }, ctx);
      return {
        ...reviewed,
        action: "chat.content.review",
        targetType: "chat_message",
        targetId: params.id,
        summary: `Reviewed reported message content (report ${reportId})`,
        effect: { conversationId: reviewed.conversation.id, reportId, justification, contextMessages: reviewed.context.length },
      };
    },
  },
  {
    method: "POST",
    path: "chat/messages/:id/remove",
    permission: "chat:moderate",
    mutating: true,
    summary: "Remove a reported message. Requires the matching report id; preserves the moderation record.",
    bodySchema: removeMessageSchema,
    handler: async ({ params, body, ctx }) => {
      const input = removeMessageSchema.parse(body);
      const message = await chat.removeMessage(params.id, input, ctx);
      return mutation("chat.message.remove", "chat_message", message.id, "Reported message removed", {
        status: message.status,
        reason: input.reason,
        conversationId: message.conversationId,
        reportId: input.reportId,
      });
    },
  },
  {
    method: "POST",
    path: "chat/messages/:id/restore",
    permission: "chat:moderate",
    mutating: true,
    summary: "Restore a previously removed message.",
    bodySchema: restoreMessageSchema,
    handler: async ({ params, body, ctx }) => {
      const input = restoreMessageSchema.parse(body);
      const message = await chat.restoreMessage(params.id, input.reason, ctx);
      return mutation("chat.message.restore", "chat_message", message.id, "Message restored", {
        status: message.status,
        conversationId: message.conversationId,
      });
    },
  },
  /* --------------------------- moderation --------------------------- */
  {
    method: "GET",
    path: "chat/moderation",
    permission: "chat:reports:read",
    mutating: false,
    summary: "Spam, link and delivery signals computed from message metadata (no bodies).",
    bodySchema: noBody,
    handler: ({ request }) => chat.moderationSignals(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "chat/moderation/history",
    permission: "chat:reports:read",
    mutating: false,
    summary: "Chat moderation decision history recorded by SocialX.",
    bodySchema: noBody,
    handler: ({ request }) => chat.moderationHistory(request.nextUrl.searchParams),
  },
  /* -------------------------- restrictions -------------------------- */
  {
    method: "GET",
    path: "chat/restrictions",
    permission: "chat:restrict",
    mutating: false,
    summary: "Restriction history with reason, administrator, duration and status.",
    bodySchema: noBody,
    handler: ({ request }) => chat.listRestrictions(request.nextUrl.searchParams),
  },
  {
    method: "POST",
    path: "chat/restrictions/global",
    permission: "chat:settings:write",
    mutating: true,
    summary: "Enable or disable messaging platform-wide.",
    bodySchema: globalMessagingSchema,
    handler: async ({ body, ctx }) => {
      const input = globalMessagingSchema.parse(body);
      const settings = await chat.setGlobalMessaging(input.enabled, input.reason, ctx);
      return mutation(
        input.enabled ? "chat.global.enable" : "chat.global.disable",
        "chat_settings",
        "global",
        `Messaging ${input.enabled ? "enabled" : "disabled"} platform-wide`,
        { messagingEnabled: settings.messagingEnabled, reason: input.reason },
      );
    },
  },
  /* ---------------------------- settings ---------------------------- */
  {
    method: "GET",
    path: "chat/settings",
    permission: "chat:settings:read",
    mutating: false,
    summary: "Current SocialX chat settings.",
    bodySchema: noBody,
    handler: async () => {
      const settings = await chat.getChatSettings();
      return { ...settings, updatedAt: settings.updatedAt.toISOString() };
    },
  },
  {
    method: "PATCH",
    path: "chat/settings",
    permission: "chat:settings:write",
    mutating: true,
    summary: "Patch SocialX chat settings. Enforced by the SocialX backend.",
    bodySchema: chatSettingsPatchSchema,
    handler: async ({ body, ctx }) => {
      const patch = chatSettingsPatchSchema.parse(body);
      const settings = await chat.patchChatSettings(patch as Record<string, unknown>, ctx);
      return mutation(
        "chat.settings.patch",
        "chat_settings",
        "global",
        `Updated ${Object.keys(patch).join(", ") || "no chat settings"}`,
        { settings: { ...settings, updatedAt: settings.updatedAt.toISOString() } },
      );
    },
  },
  /* ------------------------- activity + audit ----------------------- */
  {
    method: "GET",
    path: "chat/activity",
    permission: "chat:read",
    mutating: false,
    summary: "Chat activity events with ids and timestamps. No message content.",
    bodySchema: noBody,
    handler: ({ request }) => chat.listActivity(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "chat/audit-logs",
    permission: "chat:audit:read",
    mutating: false,
    summary: "SocialX audit trail for chat administrative actions.",
    bodySchema: noBody,
    handler: ({ request }) => chat.chatAuditLogs(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "chat/content-access",
    permission: "chat:audit:read",
    mutating: false,
    summary: "Immutable log of every administrator access to private message content.",
    bodySchema: noBody,
    handler: ({ request }) => chat.listContentAccess(request.nextUrl.searchParams),
  },
];

void loadSettings;
void ({} as AdminContext);
