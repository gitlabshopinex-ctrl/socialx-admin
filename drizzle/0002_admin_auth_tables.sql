CREATE TABLE IF NOT EXISTS "admin_users" (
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

CREATE UNIQUE INDEX IF NOT EXISTS "admin_users_email_idx"
	ON "admin_users" USING btree ("email");

CREATE TABLE IF NOT EXISTS "admin_sessions" (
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
	"revoked_reason" text,
	CONSTRAINT "admin_sessions_admin_id_admin_users_id_fk"
		FOREIGN KEY ("admin_id") REFERENCES "admin_users"("id") ON DELETE CASCADE
);

DO $$
BEGIN
	IF EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'admin_sessions_admin_id_fkey'
			AND conrelid = 'public.admin_sessions'::regclass
	) AND NOT EXISTS (
		SELECT 1 FROM pg_constraint
		WHERE conname = 'admin_sessions_admin_id_admin_users_id_fk'
			AND conrelid = 'public.admin_sessions'::regclass
	) THEN
		ALTER TABLE public.admin_sessions
			RENAME CONSTRAINT admin_sessions_admin_id_fkey
			TO admin_sessions_admin_id_admin_users_id_fk;
	END IF;
END $$;

CREATE INDEX IF NOT EXISTS "admin_sessions_admin_idx"
	ON "admin_sessions" USING btree ("admin_id");

CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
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

CREATE INDEX IF NOT EXISTS "admin_audit_created_idx"
	ON "admin_audit_logs" USING btree ("created_at");

CREATE TABLE IF NOT EXISTS "admin_login_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"ip" text NOT NULL,
	"success" boolean DEFAULT false NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "admin_login_attempts_idx"
	ON "admin_login_attempts" USING btree ("email", "created_at");
