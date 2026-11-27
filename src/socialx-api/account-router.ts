/**
 * SocialX Account Control & Enforcement API routes.
 *
 * All endpoints enforce granular RBAC permissions server-side from the signed
 * assertion token, execute real state transitions + session invalidation, and
 * write to the SocialX audit log automatically.
 */
import { z } from "zod";
import { ENFORCEMENT_ACTIONS, type EnforcementAction } from "@/contracts/accounts";
import type { RouteDefinition } from "./router";
import * as accounts from "./account-service";

const noBody = z.object({}).passthrough();

const blockSchema = z.object({
  reason: z.string().min(3, "A block reason of at least 3 characters is required").max(1000),
  internalNote: z.string().max(2000).optional(),
  durationHours: z.number().int().min(1).max(87600).nullable().optional(),
  isPermanent: z.boolean().optional(),
  enforcementPolicy: z.record(z.string(), z.boolean()).optional(),
});

const tempSuspendSchema = z.object({
  reason: z.string().min(3, "A suspension reason is required").max(1000),
  internalNote: z.string().max(2000).optional(),
  durationHours: z.number().int().min(1, "Duration must be at least 1 hour").max(8760),
});

const permanentBanSchema = z.object({
  reason: z.string().min(3, "A ban reason is required").max(1000),
  internalNote: z.string().max(2000).optional(),
  confirmPermanent: z.literal(true, { error: "Explicit confirmation is required for a permanent ban" }),
});

const featureRestrictionSchema = z.object({
  features: z
    .array(z.enum(["posting", "photo_uploads", "video_uploads", "comments", "messaging", "sharing"]))
    .min(1, "Select at least one feature to restrict"),
  reason: z.string().min(3, "A restriction reason is required").max(1000),
  internalNote: z.string().max(2000).optional(),
  durationHours: z.number().int().min(1).max(87600).nullable().optional(),
});

const unblockSchema = z.object({
  reason: z.string().max(1000).optional(),
  internalNote: z.string().max(2000).optional(),
});

const enforceCheckSchema = z.object({
  action: z.enum(ENFORCEMENT_ACTIONS),
  sessionId: z.string().uuid().optional(),
});

const platformActionSchema = z.object({
  userId: z.string().uuid(),
  sessionId: z.string().uuid().optional(),
});

function mutation(
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
  effect: Record<string, unknown> = {},
) {
  return { ok: true as const, action, targetType, targetId, summary, effect };
}

export const ACCOUNT_ROUTES: RouteDefinition[] = [
  {
    method: "GET",
    path: "accounts/summary",
    permission: "accounts:read",
    mutating: false,
    summary: "Real-time counts of active, blocked, suspended, banned, feature-restricted, and reported SocialX accounts.",
    bodySchema: noBody,
    handler: () => accounts.getAccountSummary(),
  },
  {
    method: "GET",
    path: "accounts/restrictions/history",
    permission: "accounts:history:read",
    mutating: false,
    summary: "Paginated account block, suspension, permanent ban, feature restriction, expiration, and unblock history.",
    bodySchema: noBody,
    handler: ({ request }) => accounts.listRestrictionHistory(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "accounts",
    permission: "accounts:read",
    mutating: false,
    summary: "Searchable, filterable, server-paginated registry of all SocialX accounts.",
    bodySchema: noBody,
    handler: ({ request }) => accounts.listAccounts(request.nextUrl.searchParams),
  },
  {
    method: "GET",
    path: "accounts/:id",
    permission: "accounts:read",
    mutating: false,
    summary: "Full account details, active sessions, restriction history, and live backend enforcement matrix.",
    bodySchema: noBody,
    handler: ({ params }) => accounts.getAccountDetail(params.id),
  },
  {
    method: "POST",
    path: "accounts/:id/block",
    permission: "accounts:block",
    mutating: true,
    summary: "Block an eligible SocialX user account (24h, 3d, 7d, 30d, custom, or permanent), invalidating active sessions.",
    bodySchema: blockSchema,
    handler: async ({ params, body, ctx }) => {
      const input = blockSchema.parse(body);
      const result = await accounts.blockAccount(params.id, input, ctx);
      return mutation(
        "account.block",
        "account",
        result.user.id,
        `Blocked @${result.user.username}${result.record.isPermanent ? " permanently" : ` for ${result.record.durationHours}h`} (${result.sessionsInvalidated} session(s) invalidated)`,
        {
          status: result.user.status,
          restrictionId: result.record.id,
          expiresAt: result.record.expiresAt,
          sessionsInvalidated: result.sessionsInvalidated,
          reason: input.reason,
        },
      );
    },
  },
  {
    method: "POST",
    path: "accounts/:id/suspend",
    permission: "accounts:block",
    mutating: true,
    summary: "Temporarily suspend a SocialX account until an expiration timestamp, invalidating active sessions.",
    bodySchema: tempSuspendSchema,
    handler: async ({ params, body, ctx }) => {
      const input = tempSuspendSchema.parse(body);
      const result = await accounts.temporarySuspendAccount(params.id, input, ctx);
      return mutation(
        "account.suspend",
        "account",
        result.user.id,
        `Temporarily suspended @${result.user.username} for ${input.durationHours}h (${result.sessionsInvalidated} session(s) invalidated)`,
        {
          status: result.user.status,
          restrictionId: result.record.id,
          expiresAt: result.record.expiresAt,
          sessionsInvalidated: result.sessionsInvalidated,
          reason: input.reason,
        },
      );
    },
  },
  {
    method: "POST",
    path: "accounts/:id/ban",
    permission: "accounts:ban",
    mutating: true,
    summary: "Permanently ban a SocialX account until explicitly reversed by an authorized administrator.",
    bodySchema: permanentBanSchema,
    handler: async ({ params, body, ctx }) => {
      const input = permanentBanSchema.parse(body);
      const result = await accounts.permanentlyBanAccount(params.id, input, ctx);
      return mutation(
        "account.ban",
        "account",
        result.user.id,
        `Permanently banned @${result.user.username} (${result.sessionsInvalidated} session(s) invalidated)`,
        {
          status: result.user.status,
          restrictionId: result.record.id,
          sessionsInvalidated: result.sessionsInvalidated,
          reason: input.reason,
        },
      );
    },
  },
  {
    method: "POST",
    path: "accounts/:id/restrict-features",
    permission: "accounts:restrict_features",
    mutating: true,
    summary: "Restrict selected platform features (posting, photo/video uploads, comments, messaging, sharing) without blocking the full account.",
    bodySchema: featureRestrictionSchema,
    handler: async ({ params, body, ctx }) => {
      const input = featureRestrictionSchema.parse(body);
      const result = await accounts.restrictAccountFeatures(params.id, input, ctx);
      return mutation(
        "account.restrict_features",
        "account",
        result.user.id,
        `Restricted ${input.features.join(", ")} for @${result.user.username}`,
        {
          status: result.user.status,
          restrictedFeatures: result.user.restrictedFeatures,
          restrictionId: result.record.id,
          expiresAt: result.record.expiresAt,
        },
      );
    },
  },
  {
    method: "POST",
    path: "accounts/:id/unblock",
    permission: "accounts:unblock",
    mutating: true,
    summary: "Unblock account and lift active restrictions without restoring content independently removed by moderation.",
    bodySchema: unblockSchema,
    handler: async ({ params, body, ctx }) => {
      const input = unblockSchema.parse(body);
      const result = await accounts.unblockAccount(params.id, input, ctx);
      return mutation(
        "account.unblock",
        "account",
        result.user.id,
        `Unblocked @${result.user.username} (${result.liftedCount} restriction(s) lifted)`,
        {
          status: result.user.status,
          liftedCount: result.liftedCount,
          previousBlock: result.previousBlock,
        },
      );
    },
  },
  {
    method: "POST",
    path: "accounts/:id/enforce-check",
    permission: "accounts:read",
    mutating: false,
    summary: "Verify real SocialX backend enforcement for a specific user action (login, post, uploads, comment, like, share, message).",
    bodySchema: enforceCheckSchema,
    handler: async ({ params, body }) => {
      const input = enforceCheckSchema.parse(body);
      try {
        const res = await accounts.enforcePlatformAction({
          userId: params.id,
          action: input.action,
          sessionId: input.sessionId,
        });
        return {
          ...res,
          httpStatus: 200,
          code: "allowed",
          message: "Action permitted by SocialX backend.",
        };
      } catch (err: any) {
        return {
          allowed: false,
          httpStatus: err?.status ?? 403,
          code: err?.code ?? "restricted",
          message: err?.message ?? "Account restricted",
          action: input.action,
          ...(err?.extra ?? {}),
        };
      }
    },
  },
  {
    method: "POST",
    path: "platform/actions/:action",
    permission: "accounts:read",
    mutating: false,
    summary: "Real SocialX platform action enforcement gate — returns HTTP 403/401 when the account or session is restricted.",
    bodySchema: platformActionSchema,
    handler: async ({ params, body }) => {
      const input = platformActionSchema.parse(body);
      const action = params.action as EnforcementAction;
      if (!ENFORCEMENT_ACTIONS.includes(action)) {
        const { ApiFailure } = await import("./policy");
        throw new ApiFailure(400, "invalid_action", `Unsupported platform action "${params.action}"`);
      }
      return accounts.enforcePlatformAction({
        userId: input.userId,
        action,
        sessionId: input.sessionId,
      });
    },
  },
];
