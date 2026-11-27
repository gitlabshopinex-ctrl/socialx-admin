/**
 * Zod contract for the SocialX Chat Control Center API.
 * The Admin Console validates every chat response against these schemas.
 *
 * PRIVACY: no schema in this file exposes a message body except
 * `ReviewedMessageSchema`, which is only returned by the restricted
 * reported-content review endpoint.
 */
import { z } from "zod";
import { paginated } from "./rbac";

export const ChatParticipantSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable().optional(),
  role: z.string(),
  accountStatus: z.string(),
  chatStatus: z.string(),
  joinedAt: z.string(),
  leftAt: z.string().nullable().optional(),
});
export type ChatParticipant = z.infer<typeof ChatParticipantSchema>;

export const ChatAccountSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable().optional(),
  accountStatus: z.string(),
  chatEnabled: z.boolean(),
  chatStatus: z.enum(["active", "restricted", "disabled"]),
  conversationCount: z.number(),
  messageCount: z.number(),
  reportCount: z.number(),
  activeRestriction: z
    .object({
      id: z.string(),
      kind: z.string(),
      reason: z.string(),
      expiresAt: z.string().nullable().optional(),
      adminEmail: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  lastMessageAt: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type ChatAccount = z.infer<typeof ChatAccountSchema>;

export const ChatConversationSchema = z.object({
  id: z.string(),
  type: z.enum(["individual", "group"]),
  name: z.string().nullable().optional(),
  avatarUrl: z.string().nullable().optional(),
  status: z.enum(["active", "disabled", "archived"]),
  disabledReason: z.string().nullable().optional(),
  memberCount: z.number(),
  messageCount: z.number(),
  reportCount: z.number(),
  encrypted: z.boolean(),
  participants: z.array(ChatParticipantSchema),
  creator: z
    .object({ id: z.string(), username: z.string(), displayName: z.string() })
    .nullable()
    .optional(),
  lastActivityAt: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type ChatConversation = z.infer<typeof ChatConversationSchema>;

export const ChatMessageReportSchema = z.object({
  id: z.string(),
  messageId: z.string(),
  conversationId: z.string(),
  conversationType: z.string(),
  reason: z.string(),
  category: z.enum(["spam", "abuse", "harassment", "malicious_link", "threat", "scam", "other"]),
  details: z.string().nullable().optional(),
  status: z.enum(["pending", "under_review", "resolved", "dismissed", "escalated"]),
  priority: z.enum(["low", "medium", "high", "critical"]),
  assignedTo: z.string().nullable().optional(),
  resolutionNote: z.string().nullable().optional(),
  internalNotes: z.array(
    z.object({ author: z.string(), note: z.string(), createdAt: z.string() }),
  ),
  messageStatus: z.string(),
  messageKind: z.string(),
  hasAttachment: z.boolean(),
  spamScore: z.number(),
  containsLink: z.boolean(),
  messageCreatedAt: z.string(),
  reporter: z
    .object({ id: z.string(), username: z.string(), displayName: z.string() })
    .nullable()
    .optional(),
  reportedUser: z
    .object({ id: z.string(), username: z.string(), displayName: z.string(), chatStatus: z.string() })
    .nullable()
    .optional(),
  reviewedAt: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type ChatMessageReport = z.infer<typeof ChatMessageReportSchema>;

export const ChatRestrictionSchema = z.object({
  id: z.string(),
  scope: z.enum(["user", "global"]),
  kind: z.enum(["restricted", "disabled", "rate_limited"]),
  reason: z.string(),
  adminId: z.string(),
  adminEmail: z.string().nullable().optional(),
  durationHours: z.number().nullable().optional(),
  rateLimitPerMinute: z.number().nullable().optional(),
  status: z.enum(["active", "lifted", "expired"]),
  startsAt: z.string(),
  expiresAt: z.string().nullable().optional(),
  liftedBy: z.string().nullable().optional(),
  liftedAt: z.string().nullable().optional(),
  user: z
    .object({ id: z.string(), username: z.string(), displayName: z.string() })
    .nullable()
    .optional(),
  createdAt: z.string(),
});
export type ChatRestriction = z.infer<typeof ChatRestrictionSchema>;

export const ChatSettingsSchema = z.object({
  messagingEnabled: z.boolean(),
  individualEnabled: z.boolean(),
  groupEnabled: z.boolean(),
  attachmentsEnabled: z.boolean(),
  allowedFileTypes: z.string(),
  maxAttachmentMb: z.number(),
  spamProtectionEnabled: z.boolean(),
  spamThreshold: z.number(),
  messageRateLimitPerMinute: z.number(),
  reportsEnabled: z.boolean(),
  notificationsEnabled: z.boolean(),
  encryptionEnabled: z.boolean(),
  updatedAt: z.string(),
  updatedBy: z.string().nullable().optional(),
});
export type ChatSettings = z.infer<typeof ChatSettingsSchema>;

export const ChatActivitySchema = z.object({
  id: z.string(),
  event: z.string(),
  conversationId: z.string().nullable().optional(),
  messageId: z.string().nullable().optional(),
  userId: z.string().nullable().optional(),
  actorId: z.string().nullable().optional(),
  username: z.string().nullable().optional(),
  metadata: z.unknown().nullable().optional(),
  createdAt: z.string(),
});
export type ChatActivity = z.infer<typeof ChatActivitySchema>;

export const ChatContentAccessSchema = z.object({
  id: z.string(),
  adminId: z.string(),
  adminEmail: z.string().nullable().optional(),
  adminRole: z.string().nullable().optional(),
  accessType: z.string().optional(),
  reportId: z.string().nullable().optional(),
  conversationId: z.string().nullable().optional(),
  messageId: z.string().nullable().optional(),
  accessedRange: z.string().nullable().optional(),
  justification: z.string(),
  contextMessages: z.number(),
  attachmentsIncluded: z.boolean(),
  createdAt: z.string(),
});
export type ChatContentAccess = z.infer<typeof ChatContentAccessSchema>;

export const SeriesPointSchema = z.object({ label: z.string(), count: z.number() });

export const ChatOverviewSchema = z.object({
  range: z.object({ from: z.string(), to: z.string(), days: z.number(), preset: z.string() }),
  totals: z.object({
    chatEnabledAccounts: z.number(),
    accountsWithConversations: z.number(),
    individualConversations: z.number(),
    groupConversations: z.number(),
    messagesTotal: z.number(),
    messagesToday: z.number(),
    messagesInRange: z.number(),
    activeConversations: z.number(),
    reportedMessages: z.number(),
    pendingReports: z.number(),
    restrictedAccounts: z.number(),
    failedDeliveries: z.number(),
    removedMessages: z.number(),
    newConversationsInRange: z.number(),
    newChatAccountsInRange: z.number(),
  }),
  series: z.object({
    daily: z.array(SeriesPointSchema),
    weekly: z.array(SeriesPointSchema),
    monthly: z.array(SeriesPointSchema),
    newConversations: z.array(SeriesPointSchema),
    reportedMessages: z.array(SeriesPointSchema),
    accountGrowth: z.array(SeriesPointSchema),
  }),
  reportBreakdown: z.array(z.object({ category: z.string(), count: z.number() })),
  statusBreakdown: z.array(z.object({ status: z.string(), count: z.number() })),
  health: z.object({
    messagingEnabled: z.boolean(),
    groupEnabled: z.boolean(),
    individualEnabled: z.boolean(),
    encryptionEnabled: z.boolean(),
    activeGlobalRestriction: z.boolean(),
  }),
});
export type ChatOverview = z.infer<typeof ChatOverviewSchema>;

/** Returned ONLY by the restricted reported-content review endpoint. */
export const ReviewedMessageSchema = z.object({
  accessId: z.string(),
  report: ChatMessageReportSchema,
  conversation: z.object({
    id: z.string(),
    type: z.string(),
    name: z.string().nullable().optional(),
    encrypted: z.boolean(),
    memberCount: z.number(),
  }),
  message: z.object({
    id: z.string(),
    body: z.string(),
    kind: z.string(),
    status: z.string(),
    spamScore: z.number(),
    containsLink: z.boolean(),
    createdAt: z.string(),
    sender: z.object({
      id: z.string(),
      username: z.string(),
      displayName: z.string(),
      accountStatus: z.string(),
      chatStatus: z.string(),
    }),
    attachment: z
      .object({
        url: z.string(),
        mimeType: z.string().nullable().optional(),
        sizeBytes: z.number().nullable().optional(),
      })
      .nullable()
      .optional(),
  }),
  context: z.array(
    z.object({
      id: z.string(),
      body: z.string(),
      createdAt: z.string(),
      senderUsername: z.string(),
      isReported: z.boolean(),
    }),
  ),
  accessNotice: z.string(),
});
export type ReviewedMessage = z.infer<typeof ReviewedMessageSchema>;

export const GroupMembershipEventSchema = z.object({
  id: z.string(),
  event: z.string(),
  role: z.string().nullable().optional(),
  user: z.object({ id: z.string(), username: z.string(), displayName: z.string() }),
  actor: z
    .object({ id: z.string(), username: z.string(), displayName: z.string() })
    .nullable()
    .optional(),
  createdAt: z.string(),
});
export type GroupMembershipEvent = z.infer<typeof GroupMembershipEventSchema>;

export const ConversationDetailSchema = z.object({
  conversation: ChatConversationSchema,
  reports: z.array(ChatMessageReportSchema),
  membershipHistory: z.array(GroupMembershipEventSchema).optional(),
  moderationHistory: z.array(
    z.object({
      id: z.string(),
      action: z.string(),
      actorEmail: z.string().nullable().optional(),
      summary: z.string(),
      createdAt: z.string(),
    }),
  ),
  privacyNotice: z.string(),
});
export type ConversationDetail = z.infer<typeof ConversationDetailSchema>;

/** Complete message record returned ONLY to authorized Super Admins (`chat:messages:read`). */
export const ChatMessageFullSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  body: z.string(),
  originalBody: z.string().nullable().optional(),
  editedAt: z.string().nullable().optional(),
  deletedAt: z.string().nullable().optional(),
  kind: z.string(),
  status: z.string(),
  deliveryError: z.string().nullable().optional(),
  readAt: z.string().nullable().optional(),
  readByCount: z.number(),
  containsLink: z.boolean(),
  links: z.array(z.string()),
  spamScore: z.number(),
  removedReason: z.string().nullable().optional(),
  moderatedBy: z.string().nullable().optional(),
  moderatedAt: z.string().nullable().optional(),
  reportCount: z.number(),
  reportId: z.string().nullable().optional(),
  replyTo: z
    .object({
      id: z.string(),
      body: z.string(),
      senderUsername: z.string(),
      status: z.string(),
    })
    .nullable()
    .optional(),
  attachment: z
    .object({
      url: z.string(),
      name: z.string().nullable().optional(),
      mimeType: z.string().nullable().optional(),
      sizeBytes: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  sender: z.object({
    id: z.string(),
    username: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().nullable().optional(),
    accountStatus: z.string(),
    chatStatus: z.string(),
  }),
  createdAt: z.string(),
});
export type ChatMessageFull = z.infer<typeof ChatMessageFullSchema>;

export const ConversationMessagesResponseSchema = z.object({
  accessId: z.string(),
  conversation: z.object({
    id: z.string(),
    type: z.enum(["individual", "group"]),
    name: z.string().nullable().optional(),
    status: z.string(),
    encrypted: z.boolean(),
    memberCount: z.number(),
    messageCount: z.number(),
  }),
  data: z.array(ChatMessageFullSchema),
  pagination: z.object({
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
    totalPages: z.number(),
    hasNext: z.boolean(),
    hasPrevious: z.boolean(),
  }),
  accessNotice: z.string(),
});
export type ConversationMessagesResponse = z.infer<typeof ConversationMessagesResponseSchema>;

export const MessageSearchHitSchema = z.object({
  message: ChatMessageFullSchema,
  conversation: z.object({
    id: z.string(),
    type: z.enum(["individual", "group"]),
    name: z.string().nullable().optional(),
    status: z.string(),
    memberCount: z.number(),
    participants: z.array(z.object({ id: z.string(), username: z.string(), displayName: z.string() })),
  }),
});
export type MessageSearchHit = z.infer<typeof MessageSearchHitSchema>;

export const MessageSearchResponseSchema = z.object({
  accessId: z.string(),
  data: z.array(MessageSearchHitSchema),
  encryptedExcludedCount: z.number(),
  pagination: z.object({
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
    totalPages: z.number(),
    hasNext: z.boolean(),
    hasPrevious: z.boolean(),
  }),
  accessNotice: z.string(),
});
export type MessageSearchResponse = z.infer<typeof MessageSearchResponseSchema>;

export const UserChatHistorySchema = z.object({
  user: z.object({
    id: z.string(),
    username: z.string(),
    email: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().nullable().optional(),
    bio: z.string().nullable().optional(),
    country: z.string().nullable().optional(),
    status: z.string(),
    verified: z.boolean(),
    verifiedTier: z.string().nullable().optional(),
    accountType: z.string(),
    chatEnabled: z.boolean(),
    chatStatus: z.string(),
    followersCount: z.number(),
    followingCount: z.number(),
    postsCount: z.number(),
    storageBytes: z.number(),
    lastMessageAt: z.string().nullable().optional(),
    lastActiveAt: z.string().nullable().optional(),
    createdAt: z.string(),
  }),
  totals: z.object({
    conversations: z.number(),
    individualConversations: z.number(),
    groups: z.number(),
    messagesSent: z.number(),
    messagesReceived: z.number(),
    reportsAgainst: z.number(),
    reportsFiled: z.number(),
    activeRestrictions: z.number(),
  }),
  conversations: z.array(ChatConversationSchema),
  groups: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullable().optional(),
      avatarUrl: z.string().nullable().optional(),
      status: z.string(),
      memberCount: z.number(),
      messageCount: z.number(),
      role: z.string(),
      joinedAt: z.string(),
      leftAt: z.string().nullable().optional(),
      lastActivityAt: z.string().nullable().optional(),
    }),
  ),
  recentActivity: z.array(ChatActivitySchema),
  reports: z.array(ChatMessageReportSchema),
  restrictions: z.array(ChatRestrictionSchema),
  recentMessages: z.array(MessageSearchHitSchema).nullable().optional(),
  accessId: z.string().nullable().optional(),
});
export type UserChatHistory = z.infer<typeof UserChatHistorySchema>;

export const chatAccountsPage = paginated(ChatAccountSchema);
export const chatConversationsPage = paginated(ChatConversationSchema);
export const chatReportsPage = paginated(ChatMessageReportSchema);
export const chatRestrictionsPage = paginated(ChatRestrictionSchema);
export const chatActivityPage = paginated(ChatActivitySchema);
export const chatContentAccessPage = paginated(ChatContentAccessSchema);
export const chatModerationPage = paginated(
  z.object({
    id: z.string(),
    action: z.string(),
    actorEmail: z.string().nullable().optional(),
    summary: z.string(),
    targetType: z.string().nullable().optional(),
    targetId: z.string().nullable().optional(),
    createdAt: z.string(),
  }),
);
