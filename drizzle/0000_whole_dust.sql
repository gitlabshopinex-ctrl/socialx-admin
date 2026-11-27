-- Current sql file was generated after introspecting the database
-- If you want to run this migration please uncomment this code before executing migrations
/*
CREATE TABLE "admin_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_id" uuid,
	"admin_email" text,
	"admin_role" text,
	"action" text NOT NULL,
	"method" text NOT NULL,
	"resource" text NOT NULL,
	"socialx_endpoint" text,
	"http_status" integer,
	"target_type" text,
	"target_id" text,
	"payload" jsonb,
	"duration_ms" integer,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_login_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"ip" text NOT NULL,
	"success" boolean DEFAULT false NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_account_restrictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"action_type" text NOT NULL,
	"reason" text NOT NULL,
	"internal_note" text,
	"duration_hours" integer,
	"is_permanent" boolean DEFAULT false NOT NULL,
	"restricted_features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"enforcement_policy" jsonb,
	"previous_status" text NOT NULL,
	"new_status" text NOT NULL,
	"admin_id" text NOT NULL,
	"admin_email" text,
	"admin_role" text,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"status" text DEFAULT 'active' NOT NULL,
	"unblocked_by" text,
	"unblocked_by_id" text,
	"unblocked_at" timestamp with time zone,
	"unblock_reason" text,
	"sessions_invalidated" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"body" text NOT NULL,
	"kind" text DEFAULT 'text' NOT NULL,
	"status" text DEFAULT 'delivered' NOT NULL,
	"delivery_error" text,
	"attachment_url" text,
	"attachment_mime_type" text,
	"attachment_size_bytes" bigint,
	"contains_link" boolean DEFAULT false NOT NULL,
	"spam_score" integer DEFAULT 0 NOT NULL,
	"removed_reason" text,
	"moderated_by" text,
	"moderated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reply_to_id" uuid,
	"original_body" text,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"read_by_count" integer DEFAULT 0 NOT NULL,
	"attachment_name" text
);
--> statement-breakpoint
CREATE TABLE "sx_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" text NOT NULL,
	"actor_email" text,
	"actor_role" text,
	"action" text NOT NULL,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"summary" text NOT NULL,
	"metadata" jsonb,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_chat_activity_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event" text NOT NULL,
	"conversation_id" uuid,
	"message_id" uuid,
	"user_id" uuid,
	"actor_id" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_chat_content_access" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_id" text NOT NULL,
	"admin_email" text,
	"admin_role" text,
	"report_id" uuid,
	"conversation_id" uuid,
	"message_id" uuid,
	"justification" text NOT NULL,
	"context_messages" integer DEFAULT 0 NOT NULL,
	"attachments_included" boolean DEFAULT false NOT NULL,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"access_type" text DEFAULT 'reported_review' NOT NULL,
	"accessed_range" text
);
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'support' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"last_login_at" timestamp with time zone,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_chat_settings" (
	"id" text PRIMARY KEY DEFAULT 'global' NOT NULL,
	"messaging_enabled" boolean DEFAULT true NOT NULL,
	"individual_enabled" boolean DEFAULT true NOT NULL,
	"group_enabled" boolean DEFAULT true NOT NULL,
	"attachments_enabled" boolean DEFAULT true NOT NULL,
	"allowed_file_types" text DEFAULT 'image/jpeg,image/png,image/webp,video/mp4,application/pdf' NOT NULL,
	"max_attachment_mb" integer DEFAULT 25 NOT NULL,
	"spam_protection_enabled" boolean DEFAULT true NOT NULL,
	"spam_threshold" integer DEFAULT 70 NOT NULL,
	"message_rate_limit_per_minute" integer DEFAULT 60 NOT NULL,
	"reports_enabled" boolean DEFAULT true NOT NULL,
	"notifications_enabled" boolean DEFAULT true NOT NULL,
	"encryption_enabled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "sx_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_id" uuid NOT NULL,
	"type" text DEFAULT 'text' NOT NULL,
	"caption" text NOT NULL,
	"body" text,
	"visibility" text DEFAULT 'public' NOT NULL,
	"status" text DEFAULT 'published' NOT NULL,
	"moderation_score" integer DEFAULT 0 NOT NULL,
	"moderation_note" text,
	"is_sensitive" boolean DEFAULT false NOT NULL,
	"like_count" integer DEFAULT 0 NOT NULL,
	"comment_count" integer DEFAULT 0 NOT NULL,
	"share_count" integer DEFAULT 0 NOT NULL,
	"view_count" integer DEFAULT 0 NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"removed_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_group_membership_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"actor_id" uuid,
	"event" text NOT NULL,
	"role" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_chat_restrictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"scope" text DEFAULT 'user' NOT NULL,
	"kind" text DEFAULT 'restricted' NOT NULL,
	"reason" text NOT NULL,
	"admin_id" text NOT NULL,
	"admin_email" text,
	"duration_hours" integer,
	"rate_limit_per_minute" integer,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"status" text DEFAULT 'active' NOT NULL,
	"lifted_by" text,
	"lifted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_likes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_message_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"message_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"reporter_id" uuid,
	"reported_user_id" uuid,
	"reason" text NOT NULL,
	"category" text DEFAULT 'other' NOT NULL,
	"details" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"assigned_to" text,
	"resolution_note" text,
	"internal_notes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sender_id" uuid NOT NULL,
	"recipient_id" uuid NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'delivered' NOT NULL,
	"size_bytes" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"audience" text DEFAULT 'all' NOT NULL,
	"user_id" uuid,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"kind" text DEFAULT 'system' NOT NULL,
	"severity" text DEFAULT 'info' NOT NULL,
	"delivered_count" integer DEFAULT 0 NOT NULL,
	"read_count" integer DEFAULT 0 NOT NULL,
	"sent_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid,
	"target_type" text NOT NULL,
	"target_id" uuid NOT NULL,
	"target_label" text,
	"reason" text NOT NULL,
	"details" text,
	"status" text DEFAULT 'open' NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"assigned_to" text,
	"resolution_note" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_platform_settings" (
	"id" text PRIMARY KEY DEFAULT 'global' NOT NULL,
	"maintenance_mode" boolean DEFAULT false NOT NULL,
	"maintenance_message" text DEFAULT 'SocialX is briefly offline for scheduled maintenance.' NOT NULL,
	"registration_enabled" boolean DEFAULT true NOT NULL,
	"posts_enabled" boolean DEFAULT true NOT NULL,
	"photo_uploads_enabled" boolean DEFAULT true NOT NULL,
	"video_uploads_enabled" boolean DEFAULT true NOT NULL,
	"shorts_enabled" boolean DEFAULT true NOT NULL,
	"stories_enabled" boolean DEFAULT true NOT NULL,
	"comments_enabled" boolean DEFAULT true NOT NULL,
	"likes_enabled" boolean DEFAULT true NOT NULL,
	"sharing_enabled" boolean DEFAULT true NOT NULL,
	"messaging_enabled" boolean DEFAULT true NOT NULL,
	"notifications_enabled" boolean DEFAULT true NOT NULL,
	"auto_moderation_enabled" boolean DEFAULT true NOT NULL,
	"auto_moderation_threshold" integer DEFAULT 70 NOT NULL,
	"max_upload_mb" integer DEFAULT 512 NOT NULL,
	"emergency_lockdown" boolean DEFAULT false NOT NULL,
	"lockdown_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "sx_conversation_participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sx_stories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_id" uuid NOT NULL,
	"media_id" uuid,
	"caption" text,
	"status" text DEFAULT 'active' NOT NULL,
	"view_count" integer DEFAULT 0 NOT NULL,
	"flag_count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text DEFAULT 'individual' NOT NULL,
	"name" text,
	"avatar_url" text,
	"creator_id" uuid,
	"status" text DEFAULT 'active' NOT NULL,
	"disabled_reason" text,
	"member_count" integer DEFAULT 0 NOT NULL,
	"message_count" integer DEFAULT 0 NOT NULL,
	"report_count" integer DEFAULT 0 NOT NULL,
	"encrypted" boolean DEFAULT false NOT NULL,
	"last_activity_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"parent_id" uuid,
	"body" text NOT NULL,
	"status" text DEFAULT 'visible' NOT NULL,
	"like_count" integer DEFAULT 0 NOT NULL,
	"flagged" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"post_id" uuid,
	"kind" text NOT NULL,
	"url" text NOT NULL,
	"thumbnail_url" text,
	"mime_type" text NOT NULL,
	"size_bytes" bigint DEFAULT 0 NOT NULL,
	"duration_seconds" integer,
	"width" integer,
	"height" integer,
	"status" text DEFAULT 'ready' NOT NULL,
	"checksum" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_user_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"device" text NOT NULL,
	"ip" text,
	"status" text DEFAULT 'active' NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text,
	"last_active_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_violations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"category" text NOT NULL,
	"severity" text DEFAULT 'high' NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"evidence_url" text,
	"evidence_thumbnail_url" text,
	"evidence_type" text DEFAULT 'text' NOT NULL,
	"is_sensitive" boolean DEFAULT false NOT NULL,
	"is_illegal" boolean DEFAULT false NOT NULL,
	"post_id" uuid,
	"media_id" uuid,
	"comment_id" uuid,
	"message_id" uuid,
	"report_id" uuid,
	"ai_moderation_score" integer,
	"ai_moderation_result" text,
	"user_report_reason" text,
	"user_report_details" text,
	"moderator_note" text,
	"status" text DEFAULT 'confirmed' NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"violation_date" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_warnings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"violation_id" uuid,
	"message" text NOT NULL,
	"related_post_id" text,
	"policy_violated" text NOT NULL,
	"admin_id" text NOT NULL,
	"admin_email" text,
	"admin_role" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_websites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"origin" text DEFAULT '' NOT NULL,
	"api_key_prefix" text NOT NULL,
	"api_key_hash" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"request_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_verification_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"requested_tier" text DEFAULT 'blue' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"document_url" text,
	"note" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"csrf_token_hash" text NOT NULL,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"idle_expires_at" timestamp with time zone NOT NULL,
	"absolute_expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text
);
--> statement-breakpoint
CREATE TABLE "sx_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"bio" text,
	"country" text,
	"status" text DEFAULT 'active' NOT NULL,
	"suspension_reason" text,
	"suspended_until" timestamp with time zone,
	"verified" boolean DEFAULT false NOT NULL,
	"verified_tier" text,
	"account_type" text DEFAULT 'user' NOT NULL,
	"followers_count" integer DEFAULT 0 NOT NULL,
	"following_count" integer DEFAULT 0 NOT NULL,
	"posts_count" integer DEFAULT 0 NOT NULL,
	"reports_count" integer DEFAULT 0 NOT NULL,
	"storage_bytes" bigint DEFAULT 0 NOT NULL,
	"last_active_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"chat_enabled" boolean DEFAULT true NOT NULL,
	"chat_status" text DEFAULT 'active' NOT NULL,
	"conversation_count" integer DEFAULT 0 NOT NULL,
	"message_count" integer DEFAULT 0 NOT NULL,
	"last_message_at" timestamp with time zone,
	"phone" text,
	"restriction_message" text,
	"restricted_features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"session_version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sx_website_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"website_id" uuid NOT NULL,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"permission" text,
	"http_status" integer DEFAULT 200 NOT NULL,
	"error_code" text,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sx_account_restrictions" ADD CONSTRAINT "sx_account_restrictions_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_chat_messages" ADD CONSTRAINT "sx_chat_messages_conversation_id_sx_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."sx_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_chat_messages" ADD CONSTRAINT "sx_chat_messages_sender_id_sx_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_posts" ADD CONSTRAINT "sx_posts_author_id_sx_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_group_membership_events" ADD CONSTRAINT "sx_group_membership_events_actor_id_sx_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."sx_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_group_membership_events" ADD CONSTRAINT "sx_group_membership_events_conversation_id_sx_conversations_id_" FOREIGN KEY ("conversation_id") REFERENCES "public"."sx_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_group_membership_events" ADD CONSTRAINT "sx_group_membership_events_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_chat_restrictions" ADD CONSTRAINT "sx_chat_restrictions_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_likes" ADD CONSTRAINT "sx_likes_post_id_sx_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."sx_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_likes" ADD CONSTRAINT "sx_likes_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_message_reports" ADD CONSTRAINT "sx_message_reports_conversation_id_sx_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."sx_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_message_reports" ADD CONSTRAINT "sx_message_reports_message_id_sx_chat_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."sx_chat_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_message_reports" ADD CONSTRAINT "sx_message_reports_reported_user_id_sx_users_id_fk" FOREIGN KEY ("reported_user_id") REFERENCES "public"."sx_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_message_reports" ADD CONSTRAINT "sx_message_reports_reporter_id_sx_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."sx_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_messages" ADD CONSTRAINT "sx_messages_recipient_id_sx_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_messages" ADD CONSTRAINT "sx_messages_sender_id_sx_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_notifications" ADD CONSTRAINT "sx_notifications_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_reports" ADD CONSTRAINT "sx_reports_reporter_id_sx_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."sx_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_conversation_participants" ADD CONSTRAINT "sx_conversation_participants_conversation_id_sx_conversations_i" FOREIGN KEY ("conversation_id") REFERENCES "public"."sx_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_conversation_participants" ADD CONSTRAINT "sx_conversation_participants_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_stories" ADD CONSTRAINT "sx_stories_author_id_sx_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_stories" ADD CONSTRAINT "sx_stories_media_id_sx_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."sx_media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_conversations" ADD CONSTRAINT "sx_conversations_creator_id_sx_users_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."sx_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_comments" ADD CONSTRAINT "sx_comments_author_id_sx_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_comments" ADD CONSTRAINT "sx_comments_post_id_sx_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."sx_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_media" ADD CONSTRAINT "sx_media_owner_id_sx_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_media" ADD CONSTRAINT "sx_media_post_id_sx_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."sx_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_user_sessions" ADD CONSTRAINT "sx_user_sessions_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_violations" ADD CONSTRAINT "sx_violations_comment_id_sx_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."sx_comments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_violations" ADD CONSTRAINT "sx_violations_media_id_sx_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."sx_media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_violations" ADD CONSTRAINT "sx_violations_message_id_sx_chat_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."sx_chat_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_violations" ADD CONSTRAINT "sx_violations_post_id_sx_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."sx_posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_violations" ADD CONSTRAINT "sx_violations_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_warnings" ADD CONSTRAINT "sx_warnings_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_warnings" ADD CONSTRAINT "sx_warnings_violation_id_sx_violations_id_fk" FOREIGN KEY ("violation_id") REFERENCES "public"."sx_violations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_verification_requests" ADD CONSTRAINT "sx_verification_requests_user_id_sx_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."sx_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_id_admin_users_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sx_website_requests" ADD CONSTRAINT "sx_website_requests_website_id_sx_websites_id_fk" FOREIGN KEY ("website_id") REFERENCES "public"."sx_websites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_audit_created_idx" ON "admin_audit_logs" USING btree ("created_at" timestamptz_ops);--> statement-breakpoint
CREATE INDEX "admin_login_attempts_idx" ON "admin_login_attempts" USING btree ("email" text_ops,"created_at" text_ops);--> statement-breakpoint
CREATE INDEX "sx_account_restrictions_created_idx" ON "sx_account_restrictions" USING btree ("created_at" timestamptz_ops);--> statement-breakpoint
CREATE INDEX "sx_account_restrictions_user_idx" ON "sx_account_restrictions" USING btree ("user_id" text_ops,"status" text_ops);--> statement-breakpoint
CREATE INDEX "sx_chat_messages_conv_idx" ON "sx_chat_messages" USING btree ("conversation_id" timestamptz_ops,"created_at" timestamptz_ops);--> statement-breakpoint
CREATE INDEX "sx_chat_messages_status_idx" ON "sx_chat_messages" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "sx_audit_created_idx" ON "sx_audit_logs" USING btree ("created_at" timestamptz_ops);--> statement-breakpoint
CREATE INDEX "sx_chat_activity_created_idx" ON "sx_chat_activity_logs" USING btree ("created_at" timestamptz_ops);--> statement-breakpoint
CREATE INDEX "sx_chat_activity_event_idx" ON "sx_chat_activity_logs" USING btree ("event" text_ops);--> statement-breakpoint
CREATE INDEX "sx_chat_content_access_created_idx" ON "sx_chat_content_access" USING btree ("created_at" timestamptz_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "admin_users_email_idx" ON "admin_users" USING btree ("email" text_ops);--> statement-breakpoint
CREATE INDEX "sx_posts_status_idx" ON "sx_posts" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "sx_posts_type_idx" ON "sx_posts" USING btree ("type" text_ops);--> statement-breakpoint
CREATE INDEX "sx_group_membership_conv_idx" ON "sx_group_membership_events" USING btree ("conversation_id" timestamptz_ops,"created_at" timestamptz_ops);--> statement-breakpoint
CREATE INDEX "sx_chat_restrictions_user_idx" ON "sx_chat_restrictions" USING btree ("user_id" text_ops,"status" text_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "sx_likes_unique_idx" ON "sx_likes" USING btree ("post_id" uuid_ops,"user_id" uuid_ops);--> statement-breakpoint
CREATE INDEX "sx_message_reports_category_idx" ON "sx_message_reports" USING btree ("category" text_ops);--> statement-breakpoint
CREATE INDEX "sx_message_reports_status_idx" ON "sx_message_reports" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "sx_reports_priority_idx" ON "sx_reports" USING btree ("priority" text_ops);--> statement-breakpoint
CREATE INDEX "sx_reports_status_idx" ON "sx_reports" USING btree ("status" text_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "sx_conv_participant_idx" ON "sx_conversation_participants" USING btree ("conversation_id" uuid_ops,"user_id" uuid_ops);--> statement-breakpoint
CREATE INDEX "sx_conversations_status_idx" ON "sx_conversations" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "sx_conversations_type_idx" ON "sx_conversations" USING btree ("type" text_ops);--> statement-breakpoint
CREATE INDEX "sx_comments_status_idx" ON "sx_comments" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "sx_media_kind_idx" ON "sx_media" USING btree ("kind" text_ops);--> statement-breakpoint
CREATE INDEX "sx_media_owner_idx" ON "sx_media" USING btree ("owner_id" uuid_ops);--> statement-breakpoint
CREATE INDEX "sx_user_sessions_user_idx" ON "sx_user_sessions" USING btree ("user_id" text_ops,"status" text_ops);--> statement-breakpoint
CREATE INDEX "sx_violations_category_idx" ON "sx_violations" USING btree ("category" text_ops);--> statement-breakpoint
CREATE INDEX "sx_violations_created_idx" ON "sx_violations" USING btree ("violation_date" timestamptz_ops);--> statement-breakpoint
CREATE INDEX "sx_violations_user_idx" ON "sx_violations" USING btree ("user_id" uuid_ops);--> statement-breakpoint
CREATE INDEX "sx_warnings_user_idx" ON "sx_warnings" USING btree ("user_id" uuid_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "sx_websites_key_hash_idx" ON "sx_websites" USING btree ("api_key_hash" text_ops);--> statement-breakpoint
CREATE INDEX "sx_websites_status_idx" ON "sx_websites" USING btree ("status" text_ops);--> statement-breakpoint
CREATE INDEX "admin_sessions_admin_idx" ON "admin_sessions" USING btree ("admin_id" uuid_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "sx_users_email_idx" ON "sx_users" USING btree ("email" text_ops);--> statement-breakpoint
CREATE INDEX "sx_users_status_idx" ON "sx_users" USING btree ("status" text_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "sx_users_username_idx" ON "sx_users" USING btree ("username" text_ops);--> statement-breakpoint
CREATE INDEX "sx_website_requests_website_idx" ON "sx_website_requests" USING btree ("website_id" timestamptz_ops,"created_at" timestamptz_ops);
*/