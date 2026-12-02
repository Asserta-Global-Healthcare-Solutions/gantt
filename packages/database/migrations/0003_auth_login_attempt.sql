CREATE TABLE "auth_login_attempt" (
	"id_hash" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "auth_login_attempt_hash" CHECK ("auth_login_attempt"."id_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "auth_login_attempt_expiry" CHECK ("auth_login_attempt"."expires_at" > "auth_login_attempt"."created_at"),
	CONSTRAINT "auth_login_attempt_consumed" CHECK ("auth_login_attempt"."consumed_at" IS NULL OR ("auth_login_attempt"."consumed_at" >= "auth_login_attempt"."created_at" AND "auth_login_attempt"."consumed_at" < "auth_login_attempt"."expires_at"))
);
--> statement-breakpoint
CREATE INDEX "auth_login_attempt_expiry_idx" ON "auth_login_attempt" USING btree ("expires_at");
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON auth_login_attempt TO asserta_app;
