/**
 * SocialX Bad Activities & Policy Violations API routes
 */
import { z } from "zod";
import type { RouteDefinition } from "./router";
import * as violations from "./violation-service";
import * as accounts from "./account-service";

const noBody = z.object({}).passthrough();

const warningSchema = z.object({
  message: z.string().min(5).max(2000),
  policyViolated: z.string().min(3).max(500),
  violationId: z.string().uuid().optional(),
  relatedPostId: z.string().optional(),
});

const ban7dSchema = z.object({
  reason: z.string().min(3).max(2000),
  internalNote: z.string().max(2000).optional(),
});

const ban10dSchema = z.object({
  reason: z.string().min(3).max(2000),
  internalNote: z.string().max(2000).optional(),
});

const permanentBanSchema = z.object({
  reason: z.string().min(3).max(2000),
  internalNote: z.string().max(2000).optional(),
  confirmPermanent: z.literal(true),
});

const suspendSchema = z.object({
  reason: z.string().min(3).max(2000),
  internalNote: z.string().max(2000).optional(),
  durationHours: z.number().int().min(1).max(8760).optional(),
});

const unbanSchema = z.object({
  reason: z.string().max(2000).optional(),
  internalNote: z.string().max(2000).optional(),
});

function mutation(action: string, targetType: string, targetId: string, summary: string, effect: Record<string, unknown> = {}) {
  return { ok: true as const, action, targetType, targetId, summary, effect };
}

export const VIOLATION_ROUTES: RouteDefinition[] = [
  {
    method: "GET",
    path: "violations/summary",
    permission: "violations:read",
    mutating: false,
    summary: "Aggregated counts of violating accounts by violation category and current ban type.",
    bodySchema: noBody,
    handler: () => violations.getViolationsSummary(),
  },
  {
    method: "GET",
    path: "violations/accounts",
    permission: "violations:read",
    mutating: false,
    summary: "Paginated list of SocialX accounts with at least one policy violation.",
    bodySchema: noBody,
    handler: ({ request }) => violations.listViolatingAccounts(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "violations/accounts/:id",
    permission: "violations:read",
    mutating: false,
    summary: "Full violating account detail: timeline, evidence, warnings, bans, sessions, enforcement matrix.",
    bodySchema: noBody,
    handler: ({ params }) => violations.getViolatingAccountDetail(params.id),
  },
  {
    method: "GET",
    path: "violations/:id",
    permission: "violations:read",
    mutating: false,
    summary: "Single violation record with related evidence (post, media, comment, message, report).",
    bodySchema: noBody,
    handler: ({ params }) => violations.getViolationDetail(params.id),
  },
  {
    method: "POST",
    path: "violations/accounts/:id/warning",
    permission: "violations:write",
    mutating: true,
    summary: "Send a policy warning to a violating account. Preserved in warning history.",
    bodySchema: warningSchema,
    handler: async ({ params, body, ctx }) => {
      const input = warningSchema.parse(body);
      const warning = await violations.sendWarning(params.id, input, ctx);
      return mutation("violation.warning", "account", params.id, `Warning sent to account (${warning.policyViolated})`, {
        warningId: warning.id,
        userId: params.id,
      });
    },
  },
  {
    method: "POST",
    path: "violations/accounts/:id/suspend",
    permission: "violations:ban",
    mutating: true,
    summary: "Temporarily suspend a violating account.",
    bodySchema: suspendSchema,
    handler: async ({ params, body, ctx }) => {
      const input = suspendSchema.parse(body);
      const result = await accounts.temporarySuspendAccount(
        params.id,
        { reason: input.reason, internalNote: input.internalNote, durationHours: input.durationHours ?? 72 },
        ctx,
      );
      return mutation("violation.suspend", "account", result.user.id, `Suspended account @${result.user.username}`, {
        status: result.user.status,
        durationHours: input.durationHours ?? 72,
      });
    },
  },
  {
    method: "POST",
    path: "violations/accounts/:id/ban-7d",
    permission: "violations:ban",
    mutating: true,
    summary: "Ban violating account for exactly 7 days (168 hours). Auto-expires.",
    bodySchema: ban7dSchema,
    handler: async ({ params, body, ctx }) => {
      const input = ban7dSchema.parse(body);
      const result = await accounts.blockAccount(
        params.id,
        { reason: input.reason, internalNote: input.internalNote, durationHours: 168, isPermanent: false },
        ctx,
      );
      return mutation("violation.ban_7d", "account", result.user.id, `Banned @${result.user.username} for 7 days`, {
        status: result.user.status,
        expiresAt: result.record.expiresAt,
        reason: input.reason,
      });
    },
  },
  {
    method: "POST",
    path: "violations/accounts/:id/ban-10d",
    permission: "violations:ban",
    mutating: true,
    summary: "Ban violating account for exactly 10 days (240 hours). Auto-expires.",
    bodySchema: ban10dSchema,
    handler: async ({ params, body, ctx }) => {
      const input = ban10dSchema.parse(body);
      const result = await accounts.blockAccount(
        params.id,
        { reason: input.reason, internalNote: input.internalNote, durationHours: 240, isPermanent: false },
        ctx,
      );
      return mutation("violation.ban_10d", "account", result.user.id, `Banned @${result.user.username} for 10 days`, {
        status: result.user.status,
        expiresAt: result.record.expiresAt,
        reason: input.reason,
      });
    },
  },
  {
    method: "POST",
    path: "violations/accounts/:id/ban-permanent",
    permission: "accounts:ban",
    mutating: true,
    summary: "Permanently ban a violating account. Requires explicit confirmation.",
    bodySchema: permanentBanSchema,
    handler: async ({ params, body, ctx }) => {
      const input = permanentBanSchema.parse(body);
      const result = await accounts.permanentlyBanAccount(
        params.id,
        { reason: input.reason, internalNote: input.internalNote, confirmPermanent: true },
        ctx,
      );
      return mutation("violation.ban_permanent", "account", result.user.id, `Permanently banned @${result.user.username}`, {
        status: result.user.status,
        isPermanent: true,
      });
    },
  },
  {
    method: "POST",
    path: "violations/accounts/:id/unban",
    permission: "violations:ban",
    mutating: true,
    summary: "Unban a blocked/banned account and lift active restrictions without restoring moderation-removed content.",
    bodySchema: unbanSchema,
    handler: async ({ params, body, ctx }) => {
      const input = unbanSchema.parse(body);
      const result = await accounts.unblockAccount(params.id, { reason: input.reason, internalNote: input.internalNote }, ctx);
      return mutation("violation.unban", "account", result.user.id, `Unbanned @${result.user.username} (${result.liftedCount} lifted)`, {
        status: result.user.status,
        liftedCount: result.liftedCount,
      });
    },
  },
];
