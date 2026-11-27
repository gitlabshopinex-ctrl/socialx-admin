/**
 * Zod schemas describing the real SocialX API contract (v1).
 * The Admin Console validates every SocialX response against these schemas
 * before it renders anything (API response validation requirement).
 */
import { z } from "zod";
import { paginated } from "./rbac";

export const isoDate = z.string();

export const SocialxUserSchema = z.object({
  id: z.string(),
  username: z.string(),
  email: z.string(),
  phone: z.string().nullable().optional(),
  displayName: z.string(),
  avatarUrl: z.string().nullable().optional(),
  status: z.enum(["active", "blocked", "suspended", "banned", "deleted"]),
  suspensionReason: z.string().nullable().optional(),
  restrictionMessage: z.string().nullable().optional(),
  suspendedUntil: isoDate.nullable().optional(),
  restrictedFeatures: z.array(z.string()).optional(),
  verified: z.boolean(),
  verifiedTier: z.string().nullable().optional(),
  accountType: z.string(),
  followersCount: z.number(),
  followingCount: z.number(),
  postsCount: z.number(),
  reportsCount: z.number(),
  storageBytes: z.number(),
  lastActiveAt: isoDate.nullable().optional(),
  createdAt: isoDate,
});
export type SocialxUser = z.infer<typeof SocialxUserSchema>;

export const SocialxPostSchema = z.object({
  id: z.string(),
  author: z.object({ id: z.string(), username: z.string(), displayName: z.string() }),
  type: z.enum(["text", "photo", "video", "short"]),
  caption: z.string(),
  status: z.enum(["published", "pending_review", "approved", "rejected", "removed", "archived"]),
  visibility: z.string(),
  moderationScore: z.number(),
  isSensitive: z.boolean(),
  likeCount: z.number(),
  commentCount: z.number(),
  shareCount: z.number(),
  viewCount: z.number(),
  removedReason: z.string().nullable().optional(),
  createdAt: isoDate,
});
export type SocialxPost = z.infer<typeof SocialxPostSchema>;

export const SocialxMediaSchema = z.object({
  id: z.string(),
  kind: z.enum(["photo", "video", "short", "audio"]),
  url: z.string(),
  thumbnailUrl: z.string().nullable().optional(),
  mimeType: z.string(),
  sizeBytes: z.number(),
  durationSeconds: z.number().nullable().optional(),
  status: z.enum(["processing", "ready", "blocked", "removed"]),
  owner: z.object({ id: z.string(), username: z.string(), displayName: z.string() }),
  createdAt: isoDate,
});
export type SocialxMedia = z.infer<typeof SocialxMediaSchema>;

export const SocialxStorySchema = z.object({
  id: z.string(),
  caption: z.string().nullable().optional(),
  status: z.enum(["active", "expired", "removed"]),
  viewCount: z.number(),
  flagCount: z.number(),
  expiresAt: isoDate,
  author: z.object({ id: z.string(), username: z.string(), displayName: z.string() }),
  createdAt: isoDate,
});
export type SocialxStory = z.infer<typeof SocialxStorySchema>;

export const SocialxCommentSchema = z.object({
  id: z.string(),
  body: z.string(),
  status: z.enum(["visible", "hidden", "removed"]),
  likeCount: z.number(),
  flagged: z.boolean(),
  post: z.object({ id: z.string(), caption: z.string() }),
  author: z.object({ id: z.string(), username: z.string(), displayName: z.string() }),
  createdAt: isoDate,
});
export type SocialxComment = z.infer<typeof SocialxCommentSchema>;

export const SocialxReportSchema = z.object({
  id: z.string(),
  targetType: z.enum(["post", "comment", "user", "story"]),
  targetId: z.string(),
  targetLabel: z.string().nullable().optional(),
  reason: z.string(),
  details: z.string().nullable().optional(),
  status: z.enum(["open", "in_review", "resolved", "dismissed", "escalated"]),
  priority: z.enum(["low", "medium", "high", "critical"]),
  assignedTo: z.string().nullable().optional(),
  resolutionNote: z.string().nullable().optional(),
  resolvedAt: isoDate.nullable().optional(),
  reporter: z
    .object({ id: z.string(), username: z.string(), displayName: z.string() })
    .nullable()
    .optional(),
  createdAt: isoDate,
});
export type SocialxReport = z.infer<typeof SocialxReportSchema>;

export const SocialxVerificationRequestSchema = z.object({
  id: z.string(),
  requestedTier: z.enum(["blue", "gold"]),
  status: z.enum(["pending", "approved", "rejected"]),
  documentUrl: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  reviewedBy: z.string().nullable().optional(),
  reviewedAt: isoDate.nullable().optional(),
  user: z.object({
    id: z.string(),
    username: z.string(),
    displayName: z.string(),
    followersCount: z.number(),
    verified: z.boolean(),
  }),
  createdAt: isoDate,
});
export type SocialxVerificationRequest = z.infer<typeof SocialxVerificationRequestSchema>;

export const SocialxNotificationSchema = z.object({
  id: z.string(),
  audience: z.string(),
  title: z.string(),
  body: z.string(),
  kind: z.enum(["system", "announcement", "moderation", "warning"]),
  severity: z.enum(["info", "warning", "critical"]),
  deliveredCount: z.number(),
  readCount: z.number(),
  sentBy: z.string().nullable().optional(),
  createdAt: isoDate,
});
export type SocialxNotification = z.infer<typeof SocialxNotificationSchema>;

export const PlatformSettingsSchema = z.object({
  maintenanceMode: z.boolean(),
  maintenanceMessage: z.string(),
  registrationEnabled: z.boolean(),
  postsEnabled: z.boolean(),
  photoUploadsEnabled: z.boolean(),
  videoUploadsEnabled: z.boolean(),
  shortsEnabled: z.boolean(),
  storiesEnabled: z.boolean(),
  commentsEnabled: z.boolean(),
  likesEnabled: z.boolean(),
  sharingEnabled: z.boolean(),
  messagingEnabled: z.boolean(),
  notificationsEnabled: z.boolean(),
  autoModerationEnabled: z.boolean(),
  autoModerationThreshold: z.number(),
  maxUploadMb: z.number(),
  emergencyLockdown: z.boolean(),
  lockdownReason: z.string().nullable().optional(),
  updatedAt: isoDate,
  updatedBy: z.string().nullable().optional(),
});
export type PlatformSettings = z.infer<typeof PlatformSettingsSchema>;

export const StatsOverviewSchema = z.object({
  totals: z.object({
    users: z.number(),
    activeUsers: z.number(),
    suspendedUsers: z.number(),
    verifiedUsers: z.number(),
    posts: z.number(),
    pendingReview: z.number(),
    removedContent: z.number(),
    comments: z.number(),
    stories: z.number(),
    openReports: z.number(),
    criticalReports: z.number(),
    notifications: z.number(),
  }),
  content: z.object({
    photos: z.number(),
    videos: z.number(),
    shorts: z.number(),
    bytesStored: z.number(),
  }),
  growth: z.object({ signupsLast24h: z.number(), postsLast24h: z.number(), reportsLast24h: z.number() }),
  signupSeries: z.array(z.object({ day: z.string(), count: z.number() })),
  reportSeries: z.array(z.object({ status: z.string(), count: z.number() })),
  topFlagged: z.array(z.object({ id: z.string(), caption: z.string(), moderationScore: z.number() })),
  health: z.object({
    maintenanceMode: z.boolean(),
    emergencyLockdown: z.boolean(),
    disabledFeatures: z.array(z.string()),
    apiVersion: z.string(),
    uptimeSeconds: z.number(),
  }),
});
export type StatsOverview = z.infer<typeof StatsOverviewSchema>;

export const StorageSummarySchema = z.object({
  totalBytes: z.number(),
  quotaBytes: z.number(),
  byKind: z.array(z.object({ kind: z.string(), bytes: z.number(), objects: z.number() })),
  topConsumers: z.array(
    z.object({ id: z.string(), username: z.string(), displayName: z.string(), bytes: z.number() }),
  ),
  removedBytes: z.number(),
});
export type StorageSummary = z.infer<typeof StorageSummarySchema>;

export const AuditLogSchema = z.object({
  id: z.string(),
  actorId: z.string(),
  actorEmail: z.string().nullable().optional(),
  actorRole: z.string().nullable().optional(),
  action: z.string(),
  method: z.string(),
  path: z.string(),
  targetType: z.string().nullable().optional(),
  targetId: z.string().nullable().optional(),
  summary: z.string(),
  metadata: z.unknown().nullable().optional(),
  ip: z.string().nullable().optional(),
  createdAt: isoDate,
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

export const MutationResultSchema = z.object({
  ok: z.literal(true),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  summary: z.string(),
  effect: z.record(z.string(), z.unknown()).optional(),
});
export type MutationResult = z.infer<typeof MutationResultSchema>;

export const PolicySchema = z.object({
  apiVersion: z.string(),
  roles: z.record(z.string(), z.array(z.string())),
  rateLimit: z.object({ windowSeconds: z.number(), maxRequests: z.number() }),
});

export const usersPage = paginated(SocialxUserSchema);
export const postsPage = paginated(SocialxPostSchema);
export const mediaPage = paginated(SocialxMediaSchema);
export const storiesPage = paginated(SocialxStorySchema);
export const commentsPage = paginated(SocialxCommentSchema);
export const reportsPage = paginated(SocialxReportSchema);
export const verificationPage = paginated(SocialxVerificationRequestSchema);
export const notificationsPage = paginated(SocialxNotificationSchema);
export const auditPage = paginated(AuditLogSchema);
