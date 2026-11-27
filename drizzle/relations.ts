import { relations } from "drizzle-orm/relations";
import { sxUsers, sxAccountRestrictions, sxConversations, sxChatMessages, sxPosts, sxGroupMembershipEvents, sxChatRestrictions, sxLikes, sxMessageReports, sxMessages, sxNotifications, sxReports, sxConversationParticipants, sxStories, sxMedia, sxComments, sxUserSessions, sxViolations, sxWarnings, sxVerificationRequests, adminUsers, adminSessions, sxWebsites, sxWebsiteRequests } from "./schema";

export const sxAccountRestrictionsRelations = relations(sxAccountRestrictions, ({one}) => ({
	sxUser: one(sxUsers, {
		fields: [sxAccountRestrictions.userId],
		references: [sxUsers.id]
	}),
}));

export const sxUsersRelations = relations(sxUsers, ({many}) => ({
	sxAccountRestrictions: many(sxAccountRestrictions),
	sxChatMessages: many(sxChatMessages),
	sxPosts: many(sxPosts),
	sxGroupMembershipEvents_actorId: many(sxGroupMembershipEvents, {
		relationName: "sxGroupMembershipEvents_actorId_sxUsers_id"
	}),
	sxGroupMembershipEvents_userId: many(sxGroupMembershipEvents, {
		relationName: "sxGroupMembershipEvents_userId_sxUsers_id"
	}),
	sxChatRestrictions: many(sxChatRestrictions),
	sxLikes: many(sxLikes),
	sxMessageReports_reportedUserId: many(sxMessageReports, {
		relationName: "sxMessageReports_reportedUserId_sxUsers_id"
	}),
	sxMessageReports_reporterId: many(sxMessageReports, {
		relationName: "sxMessageReports_reporterId_sxUsers_id"
	}),
	sxMessages_recipientId: many(sxMessages, {
		relationName: "sxMessages_recipientId_sxUsers_id"
	}),
	sxMessages_senderId: many(sxMessages, {
		relationName: "sxMessages_senderId_sxUsers_id"
	}),
	sxNotifications: many(sxNotifications),
	sxReports: many(sxReports),
	sxConversationParticipants: many(sxConversationParticipants),
	sxStories: many(sxStories),
	sxConversations: many(sxConversations),
	sxComments: many(sxComments),
	sxMedias: many(sxMedia),
	sxUserSessions: many(sxUserSessions),
	sxViolations: many(sxViolations),
	sxWarnings: many(sxWarnings),
	sxVerificationRequests: many(sxVerificationRequests),
}));

export const sxChatMessagesRelations = relations(sxChatMessages, ({one, many}) => ({
	sxConversation: one(sxConversations, {
		fields: [sxChatMessages.conversationId],
		references: [sxConversations.id]
	}),
	sxUser: one(sxUsers, {
		fields: [sxChatMessages.senderId],
		references: [sxUsers.id]
	}),
	sxMessageReports: many(sxMessageReports),
	sxViolations: many(sxViolations),
}));

export const sxConversationsRelations = relations(sxConversations, ({one, many}) => ({
	sxChatMessages: many(sxChatMessages),
	sxGroupMembershipEvents: many(sxGroupMembershipEvents),
	sxMessageReports: many(sxMessageReports),
	sxConversationParticipants: many(sxConversationParticipants),
	sxUser: one(sxUsers, {
		fields: [sxConversations.creatorId],
		references: [sxUsers.id]
	}),
}));

export const sxPostsRelations = relations(sxPosts, ({one, many}) => ({
	sxUser: one(sxUsers, {
		fields: [sxPosts.authorId],
		references: [sxUsers.id]
	}),
	sxLikes: many(sxLikes),
	sxComments: many(sxComments),
	sxMedias: many(sxMedia),
	sxViolations: many(sxViolations),
}));

export const sxGroupMembershipEventsRelations = relations(sxGroupMembershipEvents, ({one}) => ({
	sxUser_actorId: one(sxUsers, {
		fields: [sxGroupMembershipEvents.actorId],
		references: [sxUsers.id],
		relationName: "sxGroupMembershipEvents_actorId_sxUsers_id"
	}),
	sxConversation: one(sxConversations, {
		fields: [sxGroupMembershipEvents.conversationId],
		references: [sxConversations.id]
	}),
	sxUser_userId: one(sxUsers, {
		fields: [sxGroupMembershipEvents.userId],
		references: [sxUsers.id],
		relationName: "sxGroupMembershipEvents_userId_sxUsers_id"
	}),
}));

export const sxChatRestrictionsRelations = relations(sxChatRestrictions, ({one}) => ({
	sxUser: one(sxUsers, {
		fields: [sxChatRestrictions.userId],
		references: [sxUsers.id]
	}),
}));

export const sxLikesRelations = relations(sxLikes, ({one}) => ({
	sxPost: one(sxPosts, {
		fields: [sxLikes.postId],
		references: [sxPosts.id]
	}),
	sxUser: one(sxUsers, {
		fields: [sxLikes.userId],
		references: [sxUsers.id]
	}),
}));

export const sxMessageReportsRelations = relations(sxMessageReports, ({one}) => ({
	sxConversation: one(sxConversations, {
		fields: [sxMessageReports.conversationId],
		references: [sxConversations.id]
	}),
	sxChatMessage: one(sxChatMessages, {
		fields: [sxMessageReports.messageId],
		references: [sxChatMessages.id]
	}),
	sxUser_reportedUserId: one(sxUsers, {
		fields: [sxMessageReports.reportedUserId],
		references: [sxUsers.id],
		relationName: "sxMessageReports_reportedUserId_sxUsers_id"
	}),
	sxUser_reporterId: one(sxUsers, {
		fields: [sxMessageReports.reporterId],
		references: [sxUsers.id],
		relationName: "sxMessageReports_reporterId_sxUsers_id"
	}),
}));

export const sxMessagesRelations = relations(sxMessages, ({one}) => ({
	sxUser_recipientId: one(sxUsers, {
		fields: [sxMessages.recipientId],
		references: [sxUsers.id],
		relationName: "sxMessages_recipientId_sxUsers_id"
	}),
	sxUser_senderId: one(sxUsers, {
		fields: [sxMessages.senderId],
		references: [sxUsers.id],
		relationName: "sxMessages_senderId_sxUsers_id"
	}),
}));

export const sxNotificationsRelations = relations(sxNotifications, ({one}) => ({
	sxUser: one(sxUsers, {
		fields: [sxNotifications.userId],
		references: [sxUsers.id]
	}),
}));

export const sxReportsRelations = relations(sxReports, ({one}) => ({
	sxUser: one(sxUsers, {
		fields: [sxReports.reporterId],
		references: [sxUsers.id]
	}),
}));

export const sxConversationParticipantsRelations = relations(sxConversationParticipants, ({one}) => ({
	sxConversation: one(sxConversations, {
		fields: [sxConversationParticipants.conversationId],
		references: [sxConversations.id]
	}),
	sxUser: one(sxUsers, {
		fields: [sxConversationParticipants.userId],
		references: [sxUsers.id]
	}),
}));

export const sxStoriesRelations = relations(sxStories, ({one}) => ({
	sxUser: one(sxUsers, {
		fields: [sxStories.authorId],
		references: [sxUsers.id]
	}),
	sxMedia: one(sxMedia, {
		fields: [sxStories.mediaId],
		references: [sxMedia.id]
	}),
}));

export const sxMediaRelations = relations(sxMedia, ({one, many}) => ({
	sxStories: many(sxStories),
	sxUser: one(sxUsers, {
		fields: [sxMedia.ownerId],
		references: [sxUsers.id]
	}),
	sxPost: one(sxPosts, {
		fields: [sxMedia.postId],
		references: [sxPosts.id]
	}),
	sxViolations: many(sxViolations),
}));

export const sxCommentsRelations = relations(sxComments, ({one, many}) => ({
	sxUser: one(sxUsers, {
		fields: [sxComments.authorId],
		references: [sxUsers.id]
	}),
	sxPost: one(sxPosts, {
		fields: [sxComments.postId],
		references: [sxPosts.id]
	}),
	sxViolations: many(sxViolations),
}));

export const sxUserSessionsRelations = relations(sxUserSessions, ({one}) => ({
	sxUser: one(sxUsers, {
		fields: [sxUserSessions.userId],
		references: [sxUsers.id]
	}),
}));

export const sxViolationsRelations = relations(sxViolations, ({one, many}) => ({
	sxComment: one(sxComments, {
		fields: [sxViolations.commentId],
		references: [sxComments.id]
	}),
	sxMedia: one(sxMedia, {
		fields: [sxViolations.mediaId],
		references: [sxMedia.id]
	}),
	sxChatMessage: one(sxChatMessages, {
		fields: [sxViolations.messageId],
		references: [sxChatMessages.id]
	}),
	sxPost: one(sxPosts, {
		fields: [sxViolations.postId],
		references: [sxPosts.id]
	}),
	sxUser: one(sxUsers, {
		fields: [sxViolations.userId],
		references: [sxUsers.id]
	}),
	sxWarnings: many(sxWarnings),
}));

export const sxWarningsRelations = relations(sxWarnings, ({one}) => ({
	sxUser: one(sxUsers, {
		fields: [sxWarnings.userId],
		references: [sxUsers.id]
	}),
	sxViolation: one(sxViolations, {
		fields: [sxWarnings.violationId],
		references: [sxViolations.id]
	}),
}));

export const sxVerificationRequestsRelations = relations(sxVerificationRequests, ({one}) => ({
	sxUser: one(sxUsers, {
		fields: [sxVerificationRequests.userId],
		references: [sxUsers.id]
	}),
}));

export const adminSessionsRelations = relations(adminSessions, ({one}) => ({
	adminUser: one(adminUsers, {
		fields: [adminSessions.adminId],
		references: [adminUsers.id]
	}),
}));

export const adminUsersRelations = relations(adminUsers, ({many}) => ({
	adminSessions: many(adminSessions),
}));

export const sxWebsiteRequestsRelations = relations(sxWebsiteRequests, ({one}) => ({
	sxWebsite: one(sxWebsites, {
		fields: [sxWebsiteRequests.websiteId],
		references: [sxWebsites.id]
	}),
}));

export const sxWebsitesRelations = relations(sxWebsites, ({many}) => ({
	sxWebsiteRequests: many(sxWebsiteRequests),
}));