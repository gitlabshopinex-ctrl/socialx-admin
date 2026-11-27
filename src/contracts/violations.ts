/**
 * Shared Zod contract for Bad Activities & Policy Violations.
 */
import { z } from "zod";
import { paginated } from "./rbac";

export const VIOLATION_CATEGORIES = [
  { key: "obscene_post", label: "অশ্লীল পোস্ট", labelEn: "Obscene Post", icon: "image" },
  { key: "banned_video", label: "নিষিদ্ধ ভিডিও", labelEn: "Banned Video", icon: "video" },
  { key: "abuse", label: "গালিগালাজ", labelEn: "Abuse / Profanity", icon: "comment" },
  { key: "threat", label: "হুমকি", labelEn: "Threat", icon: "alert" },
  { key: "blackmail", label: "ব্ল্যাকমেইল", labelEn: "Blackmail", icon: "shield" },
  { key: "harassment", label: "হয়রানি", labelEn: "Harassment", icon: "users" },
  { key: "fraud", label: "প্রতারণা", labelEn: "Fraud / Scam", icon: "link" },
  { key: "fake_account", label: "Fake Account", labelEn: "Fake Account", icon: "user" },
  { key: "spam", label: "Spam", labelEn: "Spam", icon: "mail" },
  { key: "hate_speech", label: "Hate Speech", labelEn: "Hate Speech", icon: "flag" },
  { key: "repeated", label: "Repeated Violations", labelEn: "Repeated", icon: "repeat" },
] as const;

export type ViolationCategoryKey = (typeof VIOLATION_CATEGORIES)[number]["key"];

export const BAN_TYPES = [
  { key: "warning", label: "Warning", hours: 0 },
  { key: "suspend", label: "Suspend", hours: 72 },
  { key: "ban_7d", label: "7 Days Ban", hours: 168 },
  { key: "ban_10d", label: "10 Days Ban", hours: 240 },
  { key: "permanent_ban", label: "Permanent Ban", hours: null },
] as const;

export const ViolationSchema = z.object({
  id: z.string(),
  userId: z.string(),
  category: z.string(),
  severity: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  title: z.string(),
  description: z.string(),
  evidenceUrl: z.string().nullable().optional(),
  evidenceThumbnailUrl: z.string().nullable().optional(),
  evidenceType: z.string(),
  isSensitive: z.boolean(),
  isIllegal: z.boolean(),
  postId: z.string().nullable().optional(),
  mediaId: z.string().nullable().optional(),
  commentId: z.string().nullable().optional(),
  messageId: z.string().nullable().optional(),
  reportId: z.string().nullable().optional(),
  aiModerationScore: z.number().nullable().optional(),
  aiModerationResult: z.string().nullable().optional(),
  userReportReason: z.string().nullable().optional(),
  userReportDetails: z.string().nullable().optional(),
  moderatorNote: z.string().nullable().optional(),
  status: z.string(),
  violationDate: z.string(),
  createdAt: z.string(),
});

export type Violation = z.infer<typeof ViolationSchema>;

export const ViolatingAccountSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  email: z.string(),
  phone: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  status: z.string(),
  suspensionReason: z.string().nullable().optional(),
  suspendedUntil: z.string().nullable().optional(),
  restrictedFeatures: z.array(z.string()),
  verified: z.boolean(),
  verifiedTier: z.string().nullable().optional(),
  accountType: z.string(),
  followersCount: z.number(),
  reportsCount: z.number(),
  createdAt: z.string(),
  // violation-specific aggregates
  violationCategory: z.string(), // primary / most frequent
  violationCount: z.number(),
  lastViolationDate: z.string().nullable().optional(),
  lastViolationCategory: z.string().nullable().optional(),
  warningCount: z.number(),
  banCount: z.number(),
  currentBanType: z.string().nullable().optional(), // active restriction actionType
  currentBanUntil: z.string().nullable().optional(),
  activeRestrictionId: z.string().nullable().optional(),
});

export type ViolatingAccount = z.infer<typeof ViolatingAccountSchema>;

export const WarningSchema = z.object({
  id: z.string(),
  userId: z.string(),
  violationId: z.string().nullable().optional(),
  message: z.string(),
  relatedPostId: z.string().nullable().optional(),
  policyViolated: z.string(),
  adminId: z.string(),
  adminEmail: z.string().nullable().optional(),
  createdAt: z.string(),
});

export const TimelineItemSchema = z.object({
  id: z.string(),
  type: z.enum(["violation", "warning", "ban", "unban", "expired", "feature_restriction"]),
  title: z.string(),
  description: z.string(),
  category: z.string().nullable().optional(),
  targetType: z.string().nullable().optional(),
  targetId: z.string().nullable().optional(),
  adminEmail: z.string().nullable().optional(),
  date: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

export const ViolatingAccountDetailSchema = z.object({
  account: ViolatingAccountSchema,
  violations: z.array(ViolationSchema),
  warnings: z.array(WarningSchema),
  bans: z.array(
    z.object({
      id: z.string(),
      actionType: z.string(),
      reason: z.string(),
      internalNote: z.string().nullable().optional(),
      durationHours: z.number().nullable().optional(),
      isPermanent: z.boolean(),
      adminEmail: z.string().nullable().optional(),
      adminRole: z.string().nullable().optional(),
      status: z.string(),
      startsAt: z.string(),
      expiresAt: z.string().nullable().optional(),
      unblockedBy: z.string().nullable().optional(),
      unblockedAt: z.string().nullable().optional(),
      createdAt: z.string(),
    }),
  ),
  timeline: z.array(TimelineItemSchema),
  activeRestriction: z
    .object({
      id: z.string(),
      actionType: z.string(),
      reason: z.string(),
      expiresAt: z.string().nullable().optional(),
      isPermanent: z.boolean(),
    })
    .nullable()
    .optional(),
  sessions: z.array(
    z.object({
      id: z.string(),
      device: z.string(),
      status: z.string(),
      ip: z.string().nullable().optional(),
      lastActiveAt: z.string(),
    }),
  ),
  enforcementMatrix: z.array(
    z.object({
      action: z.string(),
      allowed: z.boolean(),
      httpStatus: z.number(),
      code: z.string(),
      message: z.string(),
    }),
  ),
});

export type ViolatingAccountDetail = z.infer<typeof ViolatingAccountDetailSchema>;

export const ViolatingAccountsSummarySchema = z.object({
  totalViolators: z.number(),
  obscene: z.number(),
  bannedVideo: z.number(),
  harassment: z.number(),
  threatBlackmail: z.number(),
  fraud: z.number(),
  fakeAccount: z.number(),
  banned7d: z.number(),
  banned10d: z.number(),
  permanentlyBanned: z.number(),
  warned: z.number(),
  activeBans: z.number(),
});

export const violatingAccountsPage = paginated(ViolatingAccountSchema);
export const violatingAccountsListSchema = violatingAccountsPage.extend({
  summary: ViolatingAccountsSummarySchema,
});
export type ViolatingAccountsList = z.infer<typeof violatingAccountsListSchema>;
export const violationsPage = paginated(ViolationSchema);
