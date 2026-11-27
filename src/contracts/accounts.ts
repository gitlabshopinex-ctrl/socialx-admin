/**
 * Shared Zod contract for SocialX Account Control, Blocking, Suspension,
 * Permanent Ban, Feature Restrictions, Session Invalidation & Enforcement.
 */
import { z } from "zod";
import { paginated } from "./rbac";

export const RESTRICTED_FEATURES = [
  { key: "posting", label: "Posting", description: "Prevent creating new posts" },
  { key: "photo_uploads", label: "Photo uploads", description: "Prevent uploading photos" },
  { key: "video_uploads", label: "Video uploads", description: "Prevent uploading videos & Shorts" },
  { key: "comments", label: "Comments", description: "Prevent commenting on posts" },
  { key: "messaging", label: "Messaging", description: "Prevent sending direct or group messages" },
  { key: "sharing", label: "Sharing", description: "Prevent liking and sharing content" },
] as const;

export type RestrictedFeatureKey = (typeof RESTRICTED_FEATURES)[number]["key"];

export const ENFORCEMENT_ACTIONS = [
  "login",
  "post",
  "photo_upload",
  "video_upload",
  "short_upload",
  "story_upload",
  "comment",
  "like",
  "share",
  "message",
] as const;

export type EnforcementAction = (typeof ENFORCEMENT_ACTIONS)[number];

export const ActiveAccountRestrictionSchema = z.object({
  id: z.string(),
  actionType: z.string(),
  reason: z.string(),
  internalNote: z.string().nullable().optional(),
  durationHours: z.number().nullable().optional(),
  isPermanent: z.boolean(),
  restrictedFeatures: z.array(z.string()),
  adminId: z.string(),
  adminEmail: z.string().nullable().optional(),
  startsAt: z.string(),
  expiresAt: z.string().nullable().optional(),
  sessionsInvalidated: z.number(),
  createdAt: z.string(),
});
export type ActiveAccountRestriction = z.infer<typeof ActiveAccountRestrictionSchema>;

export const AccountRecordSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  email: z.string(),
  phone: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  status: z.enum(["active", "blocked", "suspended", "banned", "deleted"]),
  suspensionReason: z.string().nullable().optional(),
  restrictionMessage: z.string().nullable().optional(),
  suspendedUntil: z.string().nullable().optional(),
  restrictedFeatures: z.array(z.string()),
  sessionVersion: z.number(),
  activeSessionsCount: z.number(),
  verified: z.boolean(),
  verifiedTier: z.string().nullable().optional(),
  accountType: z.string(),
  followersCount: z.number(),
  followingCount: z.number(),
  postsCount: z.number(),
  reportsCount: z.number(),
  chatStatus: z.string(),
  activeRestriction: ActiveAccountRestrictionSchema.nullable().optional(),
  lastActiveAt: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type AccountRecord = z.infer<typeof AccountRecordSchema>;

export const AccountRestrictionHistorySchema = z.object({
  id: z.string(),
  userId: z.string(),
  user: z
    .object({
      id: z.string(),
      username: z.string(),
      displayName: z.string(),
      avatarUrl: z.string().nullable().optional(),
      status: z.string(),
    })
    .nullable()
    .optional(),
  actionType: z.string(),
  reason: z.string(),
  internalNote: z.string().nullable().optional(),
  durationHours: z.number().nullable().optional(),
  isPermanent: z.boolean(),
  restrictedFeatures: z.array(z.string()),
  enforcementPolicy: z.record(z.string(), z.boolean()).nullable().optional(),
  previousStatus: z.string(),
  newStatus: z.string(),
  adminId: z.string(),
  adminEmail: z.string().nullable().optional(),
  adminRole: z.string().nullable().optional(),
  startsAt: z.string(),
  expiresAt: z.string().nullable().optional(),
  status: z.string(),
  unblockedBy: z.string().nullable().optional(),
  unblockedById: z.string().nullable().optional(),
  unblockedAt: z.string().nullable().optional(),
  unblockReason: z.string().nullable().optional(),
  sessionsInvalidated: z.number(),
  createdAt: z.string(),
});
export type AccountRestrictionHistory = z.infer<typeof AccountRestrictionHistorySchema>;

export const AccountSessionSchema = z.object({
  id: z.string(),
  device: z.string(),
  ip: z.string().nullable().optional(),
  status: z.string(),
  revokedAt: z.string().nullable().optional(),
  revokedReason: z.string().nullable().optional(),
  lastActiveAt: z.string(),
  createdAt: z.string(),
});

export const AccountSummarySchema = z.object({
  total: z.number(),
  active: z.number(),
  blocked: z.number(),
  suspended: z.number(),
  banned: z.number(),
  featureRestricted: z.number(),
  verified: z.number(),
  reported: z.number(),
  activeSessions: z.number(),
  restrictionsLast24h: z.number(),
});
export type AccountSummary = z.infer<typeof AccountSummarySchema>;

export const EnforcementVerdictSchema = z.object({
  action: z.string(),
  allowed: z.boolean(),
  httpStatus: z.number(),
  code: z.string(),
  message: z.string(),
  expiresAt: z.string().nullable().optional(),
});
export type EnforcementVerdict = z.infer<typeof EnforcementVerdictSchema>;

export const AccountDetailSchema = z.object({
  account: AccountRecordSchema,
  sessions: z.array(AccountSessionSchema),
  history: z.array(AccountRestrictionHistorySchema),
  enforcementMatrix: z.array(EnforcementVerdictSchema),
  removedModerationPostsCount: z.number(),
});
export type AccountDetail = z.infer<typeof AccountDetailSchema>;

export const accountsPage = paginated(AccountRecordSchema);
export const accountHistoryPage = paginated(AccountRestrictionHistorySchema);
