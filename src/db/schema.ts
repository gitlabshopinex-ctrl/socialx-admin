import { pgTable, index, uuid, text, integer, jsonb, timestamp, boolean, foreignKey, bigint, uniqueIndex } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"



export const adminAuditLogs = pgTable("admin_audit_logs", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	adminId: uuid("admin_id"),
	adminEmail: text("admin_email"),
	adminRole: text("admin_role"),
	action: text().notNull(),
	method: text().notNull(),
	resource: text().notNull(),
	socialxEndpoint: text("socialx_endpoint"),
	httpStatus: integer("http_status"),
	targetType: text("target_type"),
	targetId: text("target_id"),
	payload: jsonb(),
	durationMs: integer("duration_ms"),
	ip: text(),
	userAgent: text("user_agent"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("admin_audit_created_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
]);

export const adminLoginAttempts = pgTable("admin_login_attempts", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	email: text().notNull(),
	ip: text().notNull(),
	success: boolean().default(false).notNull(),
	reason: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("admin_login_attempts_idx").using("btree", table.email.asc().nullsLast().op("text_ops"), table.createdAt.asc().nullsLast().op("text_ops")),
]);

export const adminOtpChallenges = pgTable("admin_otp_challenges", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	phone: text().notNull(),
	codeHash: text("code_hash").notNull(),
	ip: text().notNull(),
	attempts: integer().default(0).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'date' }).notNull(),
	consumedAt: timestamp("consumed_at", { withTimezone: true, mode: 'date' }),
}, (table) => [
	index("admin_otp_phone_created_idx").using("btree", table.phone.asc().nullsLast().op("text_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	index("admin_otp_ip_created_idx").using("btree", table.ip.asc().nullsLast().op("text_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
]);

export const sxAccountRestrictions = pgTable("sx_account_restrictions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	actionType: text("action_type").notNull(),
	reason: text().notNull(),
	internalNote: text("internal_note"),
	durationHours: integer("duration_hours"),
	isPermanent: boolean("is_permanent").default(false).notNull(),
	restrictedFeatures: jsonb("restricted_features").default([]).notNull(),
	enforcementPolicy: jsonb("enforcement_policy"),
	previousStatus: text("previous_status").notNull(),
	newStatus: text("new_status").notNull(),
	adminId: text("admin_id").notNull(),
	adminEmail: text("admin_email"),
	adminRole: text("admin_role"),
	startsAt: timestamp("starts_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'date' }),
	status: text().default('active').notNull(),
	unblockedBy: text("unblocked_by"),
	unblockedById: text("unblocked_by_id"),
	unblockedAt: timestamp("unblocked_at", { withTimezone: true, mode: 'date' }),
	unblockReason: text("unblock_reason"),
	sessionsInvalidated: integer("sessions_invalidated").default(0).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_account_restrictions_created_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	index("sx_account_restrictions_user_idx").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_account_restrictions_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxChatMessages = pgTable("sx_chat_messages", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	conversationId: uuid("conversation_id").notNull(),
	senderId: uuid("sender_id").notNull(),
	body: text().notNull(),
	kind: text().default('text').notNull(),
	status: text().default('delivered').notNull(),
	deliveryError: text("delivery_error"),
	attachmentUrl: text("attachment_url"),
	attachmentMimeType: text("attachment_mime_type"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	attachmentSizeBytes: bigint("attachment_size_bytes", { mode: "number" }),
	containsLink: boolean("contains_link").default(false).notNull(),
	spamScore: integer("spam_score").default(0).notNull(),
	removedReason: text("removed_reason"),
	moderatedBy: text("moderated_by"),
	moderatedAt: timestamp("moderated_at", { withTimezone: true, mode: 'date' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	replyToId: uuid("reply_to_id"),
	originalBody: text("original_body"),
	editedAt: timestamp("edited_at", { withTimezone: true, mode: 'date' }),
	deletedAt: timestamp("deleted_at", { withTimezone: true, mode: 'date' }),
	readAt: timestamp("read_at", { withTimezone: true, mode: 'date' }),
	readByCount: integer("read_by_count").default(0).notNull(),
	attachmentName: text("attachment_name"),
}, (table) => [
	index("sx_chat_messages_conv_idx").using("btree", table.conversationId.asc().nullsLast().op("timestamptz_ops"), table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	index("sx_chat_messages_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.conversationId],
			foreignColumns: [sxConversations.id],
			name: "sx_chat_messages_conversation_id_sx_conversations_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.senderId],
			foreignColumns: [sxUsers.id],
			name: "sx_chat_messages_sender_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxAuditLogs = pgTable("sx_audit_logs", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	actorId: text("actor_id").notNull(),
	actorEmail: text("actor_email"),
	actorRole: text("actor_role"),
	action: text().notNull(),
	method: text().notNull(),
	path: text().notNull(),
	targetType: text("target_type"),
	targetId: text("target_id"),
	summary: text().notNull(),
	metadata: jsonb(),
	ip: text(),
	userAgent: text("user_agent"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_audit_created_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
]);

export const sxChatActivityLogs = pgTable("sx_chat_activity_logs", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	event: text().notNull(),
	conversationId: uuid("conversation_id"),
	messageId: uuid("message_id"),
	userId: uuid("user_id"),
	actorId: text("actor_id"),
	metadata: jsonb(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_chat_activity_created_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	index("sx_chat_activity_event_idx").using("btree", table.event.asc().nullsLast().op("text_ops")),
]);

export const sxChatContentAccess = pgTable("sx_chat_content_access", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	adminId: text("admin_id").notNull(),
	adminEmail: text("admin_email"),
	adminRole: text("admin_role"),
	reportId: uuid("report_id"),
	conversationId: uuid("conversation_id"),
	messageId: uuid("message_id"),
	justification: text().notNull(),
	contextMessages: integer("context_messages").default(0).notNull(),
	attachmentsIncluded: boolean("attachments_included").default(false).notNull(),
	ip: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	accessType: text("access_type").default('reported_review').notNull(),
	accessedRange: text("accessed_range"),
}, (table) => [
	index("sx_chat_content_access_created_idx").using("btree", table.createdAt.asc().nullsLast().op("timestamptz_ops")),
]);

export const adminUsers = pgTable("admin_users", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	email: text().notNull(),
	name: text().notNull(),
	passwordHash: text("password_hash").notNull(),
	role: text().default('support').notNull(),
	status: text().default('active').notNull(),
	lastLoginAt: timestamp("last_login_at", { withTimezone: true, mode: 'date' }),
	failedAttempts: integer("failed_attempts").default(0).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("admin_users_email_idx").using("btree", table.email.asc().nullsLast().op("text_ops")),
]);

export const sxChatSettings = pgTable("sx_chat_settings", {
	id: text().default('global').primaryKey().notNull(),
	messagingEnabled: boolean("messaging_enabled").default(true).notNull(),
	individualEnabled: boolean("individual_enabled").default(true).notNull(),
	groupEnabled: boolean("group_enabled").default(true).notNull(),
	attachmentsEnabled: boolean("attachments_enabled").default(true).notNull(),
	allowedFileTypes: text("allowed_file_types").default('image/jpeg,image/png,image/webp,video/mp4,application/pdf').notNull(),
	maxAttachmentMb: integer("max_attachment_mb").default(25).notNull(),
	spamProtectionEnabled: boolean("spam_protection_enabled").default(true).notNull(),
	spamThreshold: integer("spam_threshold").default(70).notNull(),
	messageRateLimitPerMinute: integer("message_rate_limit_per_minute").default(60).notNull(),
	reportsEnabled: boolean("reports_enabled").default(true).notNull(),
	notificationsEnabled: boolean("notifications_enabled").default(true).notNull(),
	encryptionEnabled: boolean("encryption_enabled").default(false).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	updatedBy: text("updated_by"),
});

export const sxPosts = pgTable("sx_posts", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	authorId: uuid("author_id").notNull(),
	type: text().default('text').notNull(),
	caption: text().notNull(),
	body: text(),
	visibility: text().default('public').notNull(),
	status: text().default('published').notNull(),
	moderationScore: integer("moderation_score").default(0).notNull(),
	moderationNote: text("moderation_note"),
	isSensitive: boolean("is_sensitive").default(false).notNull(),
	likeCount: integer("like_count").default(0).notNull(),
	commentCount: integer("comment_count").default(0).notNull(),
	shareCount: integer("share_count").default(0).notNull(),
	viewCount: integer("view_count").default(0).notNull(),
	language: text().default('en').notNull(),
	removedReason: text("removed_reason"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_posts_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops")),
	index("sx_posts_type_idx").using("btree", table.type.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.authorId],
			foreignColumns: [sxUsers.id],
			name: "sx_posts_author_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxGroupMembershipEvents = pgTable("sx_group_membership_events", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	conversationId: uuid("conversation_id").notNull(),
	userId: uuid("user_id").notNull(),
	actorId: uuid("actor_id"),
	event: text().notNull(),
	role: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_group_membership_conv_idx").using("btree", table.conversationId.asc().nullsLast().op("timestamptz_ops"), table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	foreignKey({
			columns: [table.actorId],
			foreignColumns: [sxUsers.id],
			name: "sx_group_membership_events_actor_id_sx_users_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.conversationId],
			foreignColumns: [sxConversations.id],
			name: "sx_group_membership_events_conversation_id_sx_conversations_id_"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_group_membership_events_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxChatRestrictions = pgTable("sx_chat_restrictions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id"),
	scope: text().default('user').notNull(),
	kind: text().default('restricted').notNull(),
	reason: text().notNull(),
	adminId: text("admin_id").notNull(),
	adminEmail: text("admin_email"),
	durationHours: integer("duration_hours"),
	rateLimitPerMinute: integer("rate_limit_per_minute"),
	startsAt: timestamp("starts_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'date' }),
	status: text().default('active').notNull(),
	liftedBy: text("lifted_by"),
	liftedAt: timestamp("lifted_at", { withTimezone: true, mode: 'date' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_chat_restrictions_user_idx").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_chat_restrictions_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxLikes = pgTable("sx_likes", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	postId: uuid("post_id").notNull(),
	userId: uuid("user_id").notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("sx_likes_unique_idx").using("btree", table.postId.asc().nullsLast().op("uuid_ops"), table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.postId],
			foreignColumns: [sxPosts.id],
			name: "sx_likes_post_id_sx_posts_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_likes_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxMessageReports = pgTable("sx_message_reports", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	messageId: uuid("message_id").notNull(),
	conversationId: uuid("conversation_id").notNull(),
	reporterId: uuid("reporter_id"),
	reportedUserId: uuid("reported_user_id"),
	reason: text().notNull(),
	category: text().default('other').notNull(),
	details: text(),
	status: text().default('pending').notNull(),
	priority: text().default('medium').notNull(),
	assignedTo: text("assigned_to"),
	resolutionNote: text("resolution_note"),
	internalNotes: jsonb("internal_notes").default([]).notNull(),
	reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: 'date' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_message_reports_category_idx").using("btree", table.category.asc().nullsLast().op("text_ops")),
	index("sx_message_reports_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.conversationId],
			foreignColumns: [sxConversations.id],
			name: "sx_message_reports_conversation_id_sx_conversations_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.messageId],
			foreignColumns: [sxChatMessages.id],
			name: "sx_message_reports_message_id_sx_chat_messages_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.reportedUserId],
			foreignColumns: [sxUsers.id],
			name: "sx_message_reports_reported_user_id_sx_users_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.reporterId],
			foreignColumns: [sxUsers.id],
			name: "sx_message_reports_reporter_id_sx_users_id_fk"
		}).onDelete("set null"),
]);

export const sxMessages = pgTable("sx_messages", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	senderId: uuid("sender_id").notNull(),
	recipientId: uuid("recipient_id").notNull(),
	body: text().notNull(),
	status: text().default('delivered').notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	sizeBytes: bigint("size_bytes", { mode: "number" }).default(0).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.recipientId],
			foreignColumns: [sxUsers.id],
			name: "sx_messages_recipient_id_sx_users_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.senderId],
			foreignColumns: [sxUsers.id],
			name: "sx_messages_sender_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxNotifications = pgTable("sx_notifications", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	audience: text().default('all').notNull(),
	userId: uuid("user_id"),
	title: text().notNull(),
	body: text().notNull(),
	kind: text().default('system').notNull(),
	severity: text().default('info').notNull(),
	deliveredCount: integer("delivered_count").default(0).notNull(),
	readCount: integer("read_count").default(0).notNull(),
	sentBy: text("sent_by"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_notifications_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxReports = pgTable("sx_reports", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	reporterId: uuid("reporter_id"),
	targetType: text("target_type").notNull(),
	targetId: uuid("target_id").notNull(),
	targetLabel: text("target_label"),
	reason: text().notNull(),
	details: text(),
	status: text().default('open').notNull(),
	priority: text().default('medium').notNull(),
	assignedTo: text("assigned_to"),
	resolutionNote: text("resolution_note"),
	resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: 'date' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_reports_priority_idx").using("btree", table.priority.asc().nullsLast().op("text_ops")),
	index("sx_reports_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.reporterId],
			foreignColumns: [sxUsers.id],
			name: "sx_reports_reporter_id_sx_users_id_fk"
		}).onDelete("set null"),
]);

export const sxPlatformSettings = pgTable("sx_platform_settings", {
	id: text().default('global').primaryKey().notNull(),
	maintenanceMode: boolean("maintenance_mode").default(false).notNull(),
	maintenanceMessage: text("maintenance_message").default('SocialX is briefly offline for scheduled maintenance.').notNull(),
	registrationEnabled: boolean("registration_enabled").default(true).notNull(),
	postsEnabled: boolean("posts_enabled").default(true).notNull(),
	photoUploadsEnabled: boolean("photo_uploads_enabled").default(true).notNull(),
	videoUploadsEnabled: boolean("video_uploads_enabled").default(true).notNull(),
	shortsEnabled: boolean("shorts_enabled").default(true).notNull(),
	storiesEnabled: boolean("stories_enabled").default(true).notNull(),
	commentsEnabled: boolean("comments_enabled").default(true).notNull(),
	likesEnabled: boolean("likes_enabled").default(true).notNull(),
	sharingEnabled: boolean("sharing_enabled").default(true).notNull(),
	messagingEnabled: boolean("messaging_enabled").default(true).notNull(),
	notificationsEnabled: boolean("notifications_enabled").default(true).notNull(),
	autoModerationEnabled: boolean("auto_moderation_enabled").default(true).notNull(),
	autoModerationThreshold: integer("auto_moderation_threshold").default(70).notNull(),
	maxUploadMb: integer("max_upload_mb").default(512).notNull(),
	emergencyLockdown: boolean("emergency_lockdown").default(false).notNull(),
	lockdownReason: text("lockdown_reason"),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	updatedBy: text("updated_by"),
});

export const sxConversationParticipants = pgTable("sx_conversation_participants", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	conversationId: uuid("conversation_id").notNull(),
	userId: uuid("user_id").notNull(),
	role: text().default('member').notNull(),
	joinedAt: timestamp("joined_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	leftAt: timestamp("left_at", { withTimezone: true, mode: 'date' }),
}, (table) => [
	uniqueIndex("sx_conv_participant_idx").using("btree", table.conversationId.asc().nullsLast().op("uuid_ops"), table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.conversationId],
			foreignColumns: [sxConversations.id],
			name: "sx_conversation_participants_conversation_id_sx_conversations_i"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_conversation_participants_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxStories = pgTable("sx_stories", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	authorId: uuid("author_id").notNull(),
	mediaId: uuid("media_id"),
	caption: text(),
	status: text().default('active').notNull(),
	viewCount: integer("view_count").default(0).notNull(),
	flagCount: integer("flag_count").default(0).notNull(),
	expiresAt: timestamp("expires_at", { withTimezone: true, mode: 'date' }).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.authorId],
			foreignColumns: [sxUsers.id],
			name: "sx_stories_author_id_sx_users_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.mediaId],
			foreignColumns: [sxMedia.id],
			name: "sx_stories_media_id_sx_media_id_fk"
		}).onDelete("set null"),
]);

export const sxConversations = pgTable("sx_conversations", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	type: text().default('individual').notNull(),
	name: text(),
	avatarUrl: text("avatar_url"),
	creatorId: uuid("creator_id"),
	status: text().default('active').notNull(),
	disabledReason: text("disabled_reason"),
	memberCount: integer("member_count").default(0).notNull(),
	messageCount: integer("message_count").default(0).notNull(),
	reportCount: integer("report_count").default(0).notNull(),
	encrypted: boolean().default(false).notNull(),
	lastActivityAt: timestamp("last_activity_at", { withTimezone: true, mode: 'date' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_conversations_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops")),
	index("sx_conversations_type_idx").using("btree", table.type.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.creatorId],
			foreignColumns: [sxUsers.id],
			name: "sx_conversations_creator_id_sx_users_id_fk"
		}).onDelete("set null"),
]);

export const sxComments = pgTable("sx_comments", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	postId: uuid("post_id").notNull(),
	authorId: uuid("author_id").notNull(),
	parentId: uuid("parent_id"),
	body: text().notNull(),
	status: text().default('visible').notNull(),
	likeCount: integer("like_count").default(0).notNull(),
	flagged: boolean().default(false).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_comments_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.authorId],
			foreignColumns: [sxUsers.id],
			name: "sx_comments_author_id_sx_users_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.postId],
			foreignColumns: [sxPosts.id],
			name: "sx_comments_post_id_sx_posts_id_fk"
		}).onDelete("cascade"),
]);

export const sxMedia = pgTable("sx_media", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	ownerId: uuid("owner_id").notNull(),
	postId: uuid("post_id"),
	kind: text().notNull(),
	url: text().notNull(),
	thumbnailUrl: text("thumbnail_url"),
	mimeType: text("mime_type").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	sizeBytes: bigint("size_bytes", { mode: "number" }).default(0).notNull(),
	durationSeconds: integer("duration_seconds"),
	width: integer(),
	height: integer(),
	status: text().default('ready').notNull(),
	checksum: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_media_kind_idx").using("btree", table.kind.asc().nullsLast().op("text_ops")),
	index("sx_media_owner_idx").using("btree", table.ownerId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.ownerId],
			foreignColumns: [sxUsers.id],
			name: "sx_media_owner_id_sx_users_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.postId],
			foreignColumns: [sxPosts.id],
			name: "sx_media_post_id_sx_posts_id_fk"
		}).onDelete("cascade"),
]);

export const sxUserSessions = pgTable("sx_user_sessions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	device: text().notNull(),
	ip: text(),
	status: text().default('active').notNull(),
	revokedAt: timestamp("revoked_at", { withTimezone: true, mode: 'date' }),
	revokedReason: text("revoked_reason"),
	lastActiveAt: timestamp("last_active_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_user_sessions_user_idx").using("btree", table.userId.asc().nullsLast().op("text_ops"), table.status.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_user_sessions_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxViolations = pgTable("sx_violations", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	category: text().notNull(),
	severity: text().default('high').notNull(),
	targetType: text("target_type").notNull(),
	targetId: text("target_id").notNull(),
	title: text().notNull(),
	description: text().notNull(),
	evidenceUrl: text("evidence_url"),
	evidenceThumbnailUrl: text("evidence_thumbnail_url"),
	evidenceType: text("evidence_type").default('text').notNull(),
	isSensitive: boolean("is_sensitive").default(false).notNull(),
	isIllegal: boolean("is_illegal").default(false).notNull(),
	postId: uuid("post_id"),
	mediaId: uuid("media_id"),
	commentId: uuid("comment_id"),
	messageId: uuid("message_id"),
	reportId: uuid("report_id"),
	aiModerationScore: integer("ai_moderation_score"),
	aiModerationResult: text("ai_moderation_result"),
	userReportReason: text("user_report_reason"),
	userReportDetails: text("user_report_details"),
	moderatorNote: text("moderator_note"),
	status: text().default('confirmed').notNull(),
	reviewedBy: text("reviewed_by"),
	reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: 'date' }),
	violationDate: timestamp("violation_date", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_violations_category_idx").using("btree", table.category.asc().nullsLast().op("text_ops")),
	index("sx_violations_created_idx").using("btree", table.violationDate.asc().nullsLast().op("timestamptz_ops")),
	index("sx_violations_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.commentId],
			foreignColumns: [sxComments.id],
			name: "sx_violations_comment_id_sx_comments_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.mediaId],
			foreignColumns: [sxMedia.id],
			name: "sx_violations_media_id_sx_media_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.messageId],
			foreignColumns: [sxChatMessages.id],
			name: "sx_violations_message_id_sx_chat_messages_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.postId],
			foreignColumns: [sxPosts.id],
			name: "sx_violations_post_id_sx_posts_id_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_violations_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxWarnings = pgTable("sx_warnings", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	violationId: uuid("violation_id"),
	message: text().notNull(),
	relatedPostId: text("related_post_id"),
	policyViolated: text("policy_violated").notNull(),
	adminId: text("admin_id").notNull(),
	adminEmail: text("admin_email"),
	adminRole: text("admin_role"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_warnings_user_idx").using("btree", table.userId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_warnings_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.violationId],
			foreignColumns: [sxViolations.id],
			name: "sx_warnings_violation_id_sx_violations_id_fk"
		}).onDelete("set null"),
]);

export const sxWebsites = pgTable("sx_websites", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	name: text().notNull(),
	origin: text().default('').notNull(),
	apiKeyPrefix: text("api_key_prefix").notNull(),
	apiKeyHash: text("api_key_hash").notNull(),
	status: text().default('active').notNull(),
	permissions: jsonb().default([]).notNull(),
	createdBy: text("created_by"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: 'date' }),
	requestCount: integer("request_count").default(0).notNull(),
}, (table) => [
	uniqueIndex("sx_websites_key_hash_idx").using("btree", table.apiKeyHash.asc().nullsLast().op("text_ops")),
	index("sx_websites_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops")),
]);

export const sxVerificationRequests = pgTable("sx_verification_requests", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	userId: uuid("user_id").notNull(),
	requestedTier: text("requested_tier").default('blue').notNull(),
	status: text().default('pending').notNull(),
	documentUrl: text("document_url"),
	note: text(),
	reviewedBy: text("reviewed_by"),
	reviewedAt: timestamp("reviewed_at", { withTimezone: true, mode: 'date' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.userId],
			foreignColumns: [sxUsers.id],
			name: "sx_verification_requests_user_id_sx_users_id_fk"
		}).onDelete("cascade"),
]);

export const adminSessions = pgTable("admin_sessions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	adminId: uuid("admin_id").notNull(),
	tokenHash: text("token_hash").notNull(),
	csrfTokenHash: text("csrf_token_hash").notNull(),
	ip: text(),
	userAgent: text("user_agent"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	lastSeenAt: timestamp("last_seen_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	idleExpiresAt: timestamp("idle_expires_at", { withTimezone: true, mode: 'date' }).notNull(),
	absoluteExpiresAt: timestamp("absolute_expires_at", { withTimezone: true, mode: 'date' }).notNull(),
	revokedAt: timestamp("revoked_at", { withTimezone: true, mode: 'date' }),
	revokedReason: text("revoked_reason"),
}, (table) => [
	index("admin_sessions_admin_idx").using("btree", table.adminId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.adminId],
			foreignColumns: [adminUsers.id],
			name: "admin_sessions_admin_id_admin_users_id_fk"
		}).onDelete("cascade"),
]);

export const sxUsers = pgTable("sx_users", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	username: text().notNull(),
	email: text().notNull(),
	displayName: text("display_name").notNull(),
	avatarUrl: text("avatar_url"),
	bio: text(),
	country: text(),
	status: text().default('active').notNull(),
	suspensionReason: text("suspension_reason"),
	suspendedUntil: timestamp("suspended_until", { withTimezone: true, mode: 'date' }),
	verified: boolean().default(false).notNull(),
	verifiedTier: text("verified_tier"),
	accountType: text("account_type").default('user').notNull(),
	followersCount: integer("followers_count").default(0).notNull(),
	followingCount: integer("following_count").default(0).notNull(),
	postsCount: integer("posts_count").default(0).notNull(),
	reportsCount: integer("reports_count").default(0).notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	storageBytes: bigint("storage_bytes", { mode: "number" }).default(0).notNull(),
	lastActiveAt: timestamp("last_active_at", { withTimezone: true, mode: 'date' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
	chatEnabled: boolean("chat_enabled").default(true).notNull(),
	chatStatus: text("chat_status").default('active').notNull(),
	conversationCount: integer("conversation_count").default(0).notNull(),
	messageCount: integer("message_count").default(0).notNull(),
	lastMessageAt: timestamp("last_message_at", { withTimezone: true, mode: 'date' }),
	phone: text(),
	restrictionMessage: text("restriction_message"),
	restrictedFeatures: jsonb("restricted_features").default([]).notNull(),
	sessionVersion: integer("session_version").default(1).notNull(),
}, (table) => [
	uniqueIndex("sx_users_email_idx").using("btree", table.email.asc().nullsLast().op("text_ops")),
	index("sx_users_status_idx").using("btree", table.status.asc().nullsLast().op("text_ops")),
	uniqueIndex("sx_users_username_idx").using("btree", table.username.asc().nullsLast().op("text_ops")),
]);

export const sxWebsiteRequests = pgTable("sx_website_requests", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	websiteId: uuid("website_id").notNull(),
	method: text().notNull(),
	path: text().notNull(),
	permission: text(),
	httpStatus: integer("http_status").default(200).notNull(),
	errorCode: text("error_code"),
	ip: text(),
	userAgent: text("user_agent"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
}, (table) => [
	index("sx_website_requests_website_idx").using("btree", table.websiteId.asc().nullsLast().op("timestamptz_ops"), table.createdAt.asc().nullsLast().op("timestamptz_ops")),
	foreignKey({
			columns: [table.websiteId],
			foreignColumns: [sxWebsites.id],
			name: "sx_website_requests_website_id_sx_websites_id_fk"
		}).onDelete("cascade"),
]);
