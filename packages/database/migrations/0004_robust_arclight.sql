CREATE TABLE "auth_directory_state" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"sessions_valid_from_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_directory_state" ADD CONSTRAINT "auth_directory_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON auth_directory_state TO asserta_app;
