CREATE TABLE IF NOT EXISTS "admin_otp_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"code_hash" text NOT NULL,
	"ip" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone
);

CREATE INDEX IF NOT EXISTS "admin_otp_phone_created_idx"
	ON "admin_otp_challenges" USING btree ("phone" text_ops, "created_at" DESC);

CREATE INDEX IF NOT EXISTS "admin_otp_ip_created_idx"
	ON "admin_otp_challenges" USING btree ("ip" text_ops, "created_at" DESC);
