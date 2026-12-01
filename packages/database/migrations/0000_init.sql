CREATE TABLE "organization" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entra_tenant_id" uuid NOT NULL,
	"timezone" text NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_entra_tenant_id_unique" UNIQUE("entra_tenant_id"),
	CONSTRAINT "organization_currency_eur" CHECK ("currency" = 'EUR')
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "session_id_hash_hex" CHECK ("id_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "session_expiry_after_creation" CHECK ("expires_at" > "created_at")
);
--> statement-breakpoint
CREATE TABLE "team" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_org_name_uq" UNIQUE("org_id","name")
);
--> statement-breakpoint
CREATE TABLE "team_member" (
	"team_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"added_by" uuid NOT NULL,
	"approval_status" text DEFAULT 'pending' NOT NULL,
	"approved_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_member_pk" PRIMARY KEY("team_id","user_id"),
	CONSTRAINT "team_member_no_self_add" CHECK ("user_id" <> "added_by"),
	CONSTRAINT "team_member_approver_distinct" CHECK ("approved_by" IS NULL OR "approved_by" NOT IN ("user_id", "added_by")),
	CONSTRAINT "team_member_approval_status" CHECK ("approval_status" IN ('pending', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"tid" uuid NOT NULL,
	"oid" uuid NOT NULL,
	"display_name" text NOT NULL,
	"upn" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_graph_check_at" timestamp with time zone,
	"anonymized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_tid_oid_uq" UNIQUE("tid","oid")
);
--> statement-breakpoint
CREATE TABLE "calendar" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_org_name_uq" UNIQUE("org_id","name")
);
--> statement-breakpoint
CREATE TABLE "calendar_exception" (
	"calendar_version_id" uuid NOT NULL,
	"date" date NOT NULL,
	"available_minutes" integer NOT NULL,
	"reason_code" text NOT NULL,
	CONSTRAINT "calendar_exception_pk" PRIMARY KEY("calendar_version_id","date"),
	CONSTRAINT "calendar_exception_minutes" CHECK ("available_minutes" BETWEEN 0 AND 1440)
);
--> statement-breakpoint
CREATE TABLE "calendar_version" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"calendar_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"timezone" text NOT NULL,
	"weekday_minutes" integer[] NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_xid" "xid8" DEFAULT pg_current_xact_id() NOT NULL,
	CONSTRAINT "calendar_version_calendar_version_uq" UNIQUE("calendar_id","version"),
	CONSTRAINT "calendar_version_positive" CHECK ("version" >= 1),
	CONSTRAINT "calendar_version_weekday_minutes" CHECK (cardinality("weekday_minutes") = 7 AND array_ndims("weekday_minutes") = 1 AND array_lower("weekday_minutes", 1) = 1 AND array_position("weekday_minutes", NULL) IS NULL AND 0 <= ALL("weekday_minutes") AND 1440 >= ALL("weekday_minutes"))
);
--> statement-breakpoint
CREATE TABLE "project" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_xid" "xid8" DEFAULT pg_current_xact_id() NOT NULL,
	"client_label" text,
	"team_id" uuid,
	"visibility" text DEFAULT 'standard' NOT NULL,
	"status" text DEFAULT 'borrador' NOT NULL,
	"start_date" date NOT NULL,
	"deadline" date,
	"calendar_version_id" uuid NOT NULL,
	"revision" bigint DEFAULT 1 NOT NULL,
	"active_baseline_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "project_org_code_uq" UNIQUE("org_id","code"),
	CONSTRAINT "project_visibility" CHECK ("visibility" IN ('standard', 'restricted')),
	CONSTRAINT "project_status" CHECK ("status" IN ('borrador', 'activo', 'en_pausa', 'completado', 'archivado')),
	CONSTRAINT "project_revision_positive" CHECK ("revision" >= 1),
	CONSTRAINT "project_deadline_after_start" CHECK ("deadline" IS NULL OR "deadline" >= "start_date")
);
--> statement-breakpoint
CREATE TABLE "project_member" (
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"origin" text NOT NULL,
	"added_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"approved_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_member_pk" PRIMARY KEY("project_id","user_id"),
	CONSTRAINT "project_member_role" CHECK ("role" IN ('owner', 'manager', 'member', 'viewer')),
	CONSTRAINT "project_member_origin" CHECK ("origin" IN ('project_creation', 'membership_grant', 'ownership_transfer')),
	CONSTRAINT "project_member_no_self_add" CHECK ("user_id" <> "added_by" OR "origin" = 'project_creation'),
	CONSTRAINT "project_member_no_self_update" CHECK ("user_id" <> "updated_by" OR "origin" = 'project_creation'),
	CONSTRAINT "project_member_creation_is_owner" CHECK ("origin" <> 'project_creation' OR "role" = 'owner')
);
--> statement-breakpoint
CREATE TABLE "access_grant" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_type" text NOT NULL,
	"principal_id" uuid NOT NULL,
	"capability" text NOT NULL,
	"scope_type" text NOT NULL,
	"scope_id" uuid NOT NULL,
	"includes_restricted" boolean DEFAULT false NOT NULL,
	"delegable" boolean DEFAULT false NOT NULL,
	"derived_from_grant_id" uuid,
	"origin" text DEFAULT 'standard' NOT NULL,
	"granted_by" uuid NOT NULL,
	"approved_by" uuid,
	"reason" text NOT NULL,
	"valid_from" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	CONSTRAINT "access_grant_principal_type" CHECK ("principal_type" IN ('user', 'team')),
	CONSTRAINT "access_grant_capability" CHECK ("capability" IN ('platform.admin', 'project.create', 'project.read', 'portfolio.read', 'resource.capacity.read', 'financial.read', 'financial.write', 'project.export', 'audit.read', 'integration.manage', 'time.approve', 'membership.manage')),
	CONSTRAINT "access_grant_scope_type" CHECK ("scope_type" IN ('org', 'team', 'project')),
	CONSTRAINT "access_grant_origin" CHECK ("origin" IN ('standard', 'break_glass')),
	CONSTRAINT "access_grant_no_self_grant" CHECK ("principal_type" <> 'user' OR "principal_id" <> "granted_by"),
	CONSTRAINT "access_grant_approver_not_grantor" CHECK ("approved_by" IS NULL OR "approved_by" <> "granted_by"),
	CONSTRAINT "access_grant_approver_not_principal" CHECK ("principal_type" <> 'user' OR "approved_by" IS NULL OR "approved_by" <> "principal_id"),
	CONSTRAINT "access_grant_break_glass" CHECK ("origin" <> 'break_glass' OR ("expires_at" IS NOT NULL AND "approved_by" IS NOT NULL AND "expires_at" <= "valid_from" + interval '72 hours')),
	CONSTRAINT "access_grant_expiry_after_start" CHECK ("expires_at" IS NULL OR "expires_at" > "valid_from"),
	CONSTRAINT "access_grant_not_self_derived" CHECK ("derived_from_grant_id" IS NULL OR "derived_from_grant_id" <> "id"),
	CONSTRAINT "access_grant_revocation" CHECK ("revoked_by" IS NULL OR "revoked_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "access_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"requester_id" uuid NOT NULL,
	"capability" text NOT NULL,
	"reason" text NOT NULL,
	"duration_hours" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"approver_id" uuid,
	"decided_at" timestamp with time zone,
	"grant_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_request_capability" CHECK ("capability" IN ('platform.admin', 'project.create', 'project.read', 'portfolio.read', 'resource.capacity.read', 'financial.read', 'financial.write', 'project.export', 'audit.read', 'integration.manage', 'time.approve', 'membership.manage')),
	CONSTRAINT "access_request_status" CHECK ("status" IN ('pending', 'approved', 'denied', 'cancelled', 'expired')),
	CONSTRAINT "access_request_duration" CHECK ("duration_hours" BETWEEN 1 AND 72),
	CONSTRAINT "access_request_no_self_approval" CHECK ("approver_id" IS NULL OR "approver_id" <> "requester_id"),
	CONSTRAINT "access_request_decision_consistency" CHECK (("status" = 'pending' AND "approver_id" IS NULL AND "decided_at" IS NULL AND "grant_id" IS NULL)
        OR ("status" IN ('cancelled', 'expired'))
        OR ("status" = 'denied' AND "approver_id" IS NOT NULL AND "decided_at" IS NOT NULL AND "grant_id" IS NULL)
        OR ("status" = 'approved' AND "approver_id" IS NOT NULL AND "decided_at" IS NOT NULL AND "grant_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "schedule_conflict" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"revision" bigint NOT NULL,
	"dependency_id" uuid NOT NULL,
	"successor_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"required_date" date NOT NULL,
	"actual_date" date NOT NULL,
	"deficit_days" integer NOT NULL,
	"acknowledged_by" uuid,
	"acknowledged_at" timestamp with time zone,
	CONSTRAINT "schedule_conflict_revision_dependency_uq" UNIQUE("project_id","revision","dependency_id"),
	CONSTRAINT "schedule_conflict_kind" CHECK ("kind" IN ('MANUAL', 'FACT')),
	CONSTRAINT "schedule_conflict_deficit" CHECK ("deficit_days" > 0),
	CONSTRAINT "schedule_conflict_ack_pair" CHECK (("acknowledged_by" IS NULL) = ("acknowledged_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "task" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"parent_id" uuid,
	"kind" text NOT NULL,
	"sort_key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"responsible_user_id" uuid,
	"duration_days" integer,
	"estimated_effort_minutes" integer,
	"schedule_mode" text DEFAULT 'auto' NOT NULL,
	"not_before" date,
	"fixed_start" date,
	"deadline" date,
	"computed_start" date NOT NULL,
	"computed_end_exclusive" date NOT NULL,
	"actual_start" date,
	"actual_finish" date,
	"remaining_duration_days" integer,
	"remaining_as_of" date,
	"revision" bigint DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_id_project_uq" UNIQUE("id","project_id"),
	CONSTRAINT "task_kind" CHECK ("kind" IN ('group', 'task', 'milestone')),
	CONSTRAINT "task_status" CHECK ("status" IN ('pendiente', 'en_curso', 'bloqueada', 'completada')),
	CONSTRAINT "task_priority" CHECK ("priority" IN ('baja', 'normal', 'alta', 'urgente')),
	CONSTRAINT "task_schedule_mode" CHECK ("schedule_mode" IN ('auto', 'manual')),
	CONSTRAINT "task_progress_range" CHECK ("progress" BETWEEN 0 AND 100),
	CONSTRAINT "task_not_own_parent" CHECK ("parent_id" IS NULL OR "parent_id" <> "id"),
	CONSTRAINT "task_actual_start_needs_started" CHECK ("actual_start" IS NULL OR "status" <> 'pendiente'),
	CONSTRAINT "task_actual_finish_needs_done" CHECK ("actual_finish" IS NULL OR "status" = 'completada'),
	CONSTRAINT "task_milestone_status" CHECK ("kind" <> 'milestone' OR "status" IN ('pendiente', 'completada')),
	CONSTRAINT "task_actual_order" CHECK ("actual_start" IS NULL OR "actual_finish" IS NULL OR "actual_finish" >= "actual_start"),
	CONSTRAINT "task_computed_order" CHECK ("computed_end_exclusive" >= "computed_start"),
	CONSTRAINT "task_durations_non_negative" CHECK (COALESCE("duration_days", 0) >= 0 AND COALESCE("estimated_effort_minutes", 0) >= 0 AND COALESCE("remaining_duration_days", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "task_collaborator" (
	"task_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	CONSTRAINT "task_collaborator_pk" PRIMARY KEY("task_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "task_dependency" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"predecessor_id" uuid NOT NULL,
	"successor_id" uuid NOT NULL,
	"type" text NOT NULL,
	"lag_days" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "task_dependency_id_project_uq" UNIQUE("id","project_id"),
	CONSTRAINT "task_dependency_edge_uq" UNIQUE("predecessor_id","successor_id","type"),
	CONSTRAINT "task_dependency_type" CHECK ("type" IN ('FS', 'SS', 'FF', 'SF')),
	CONSTRAINT "task_dependency_not_self" CHECK ("predecessor_id" <> "successor_id")
);
--> statement-breakpoint
CREATE TABLE "audit_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid,
	"actor_type" text NOT NULL,
	"actor_id" uuid,
	"actor_tid" uuid,
	"actor_oid" uuid,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"outcome" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"correlation_id" uuid NOT NULL,
	"revision" bigint,
	"diff" jsonb,
	CONSTRAINT "audit_event_outcome" CHECK ("outcome" IN ('ALLOW', 'DENY', 'ERROR')),
	CONSTRAINT "audit_event_actor_type" CHECK ("actor_type" IN ('user', 'system', 'job')),
	CONSTRAINT "audit_event_user_actor_identity" CHECK ("actor_type" <> 'user' OR ("actor_id" IS NOT NULL AND "actor_tid" IS NOT NULL AND "actor_oid" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "idempotency_record" (
	"actor_id" uuid NOT NULL,
	"operation" text NOT NULL,
	"key" text NOT NULL,
	"request_hash" text NOT NULL,
	"result_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_record_pk" PRIMARY KEY("actor_id","operation","key"),
	CONSTRAINT "idempotency_record_expiry" CHECK ("expires_at" > "created_at")
);
--> statement-breakpoint
CREATE TABLE "outbox_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid,
	"event_type" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"correlation_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outbox_event_status" CHECK ("status" IN ('pending', 'done', 'dead')),
	CONSTRAINT "outbox_event_attempts" CHECK ("attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "user_preference" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"theme" text,
	"density" text,
	"default_zoom" text,
	"nav_collapsed" boolean,
	"panel_mode" text,
	"panel_width_px" integer,
	"task_col_width_px" integer,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preference_schema_version" CHECK ("schema_version" = 1),
	CONSTRAINT "user_preference_theme" CHECK ("theme" IS NULL OR "theme" IN ('light', 'dark')),
	CONSTRAINT "user_preference_density" CHECK ("density" IS NULL OR "density" IN ('estandar', 'compacta')),
	CONSTRAINT "user_preference_default_zoom" CHECK ("default_zoom" IS NULL OR "default_zoom" IN ('dia', 'semana', 'mes', 'anio')),
	CONSTRAINT "user_preference_panel_mode" CHECK ("panel_mode" IS NULL OR "panel_mode" IN ('dock', 'float', 'closed')),
	CONSTRAINT "user_preference_panel_width" CHECK ("panel_width_px" IS NULL OR "panel_width_px" BETWEEN 300 AND 560),
	CONSTRAINT "user_preference_task_col_width" CHECK ("task_col_width_px" IS NULL OR "task_col_width_px" BETWEEN 140 AND 420),
	CONSTRAINT "user_preference_revision" CHECK ("revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE "user_view_preference" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid,
	"view_key" text NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"zoom" text,
	"visible_columns" text[],
	"column_order" text[],
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_view_preference_view_key" CHECK ("view_key" IN ('gantt', 'table', 'board', 'home', 'projects', 'portfolio', 'resources', 'timesheets')),
	CONSTRAINT "user_view_preference_zoom" CHECK ("zoom" IS NULL OR "zoom" IN ('dia', 'semana', 'mes', 'anio')),
	CONSTRAINT "user_view_preference_schema_version" CHECK ("schema_version" = 1),
	CONSTRAINT "user_view_preference_revision" CHECK ("revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE "view_column_catalog" (
	"view_key" text NOT NULL,
	"column_key" text NOT NULL,
	"economic" boolean DEFAULT false NOT NULL,
	CONSTRAINT "view_column_catalog_pk" PRIMARY KEY("view_key","column_key"),
	CONSTRAINT "view_column_catalog_view_key" CHECK ("view_key" IN ('gantt', 'table', 'board', 'home', 'projects', 'portfolio', 'resources', 'timesheets'))
);
--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team" ADD CONSTRAINT "team_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_member" ADD CONSTRAINT "team_member_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_member" ADD CONSTRAINT "team_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_member" ADD CONSTRAINT "team_member_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_member" ADD CONSTRAINT "team_member_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar" ADD CONSTRAINT "calendar_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_exception" ADD CONSTRAINT "calendar_exception_calendar_version_id_calendar_version_id_fk" FOREIGN KEY ("calendar_version_id") REFERENCES "public"."calendar_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_version" ADD CONSTRAINT "calendar_version_calendar_id_calendar_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."calendar"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_version" ADD CONSTRAINT "calendar_version_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_calendar_version_id_calendar_version_id_fk" FOREIGN KEY ("calendar_version_id") REFERENCES "public"."calendar_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_member" ADD CONSTRAINT "project_member_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_member" ADD CONSTRAINT "project_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_member" ADD CONSTRAINT "project_member_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_member" ADD CONSTRAINT "project_member_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_member" ADD CONSTRAINT "project_member_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_grant" ADD CONSTRAINT "access_grant_granted_by_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_grant" ADD CONSTRAINT "access_grant_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_grant" ADD CONSTRAINT "access_grant_revoked_by_user_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_grant" ADD CONSTRAINT "access_grant_derived_fk" FOREIGN KEY ("derived_from_grant_id") REFERENCES "public"."access_grant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_request" ADD CONSTRAINT "access_request_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_request" ADD CONSTRAINT "access_request_requester_id_user_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_request" ADD CONSTRAINT "access_request_approver_id_user_id_fk" FOREIGN KEY ("approver_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_request" ADD CONSTRAINT "access_request_grant_id_access_grant_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."access_grant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_conflict" ADD CONSTRAINT "schedule_conflict_acknowledged_by_user_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_conflict" ADD CONSTRAINT "schedule_conflict_dependency_fk" FOREIGN KEY ("dependency_id","project_id") REFERENCES "public"."task_dependency"("id","project_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_conflict" ADD CONSTRAINT "schedule_conflict_successor_fk" FOREIGN KEY ("successor_id","project_id") REFERENCES "public"."task"("id","project_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_responsible_user_id_user_id_fk" FOREIGN KEY ("responsible_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_parent_project_fk" FOREIGN KEY ("parent_id","project_id") REFERENCES "public"."task"("id","project_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_collaborator" ADD CONSTRAINT "task_collaborator_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_collaborator" ADD CONSTRAINT "task_collaborator_task_project_fk" FOREIGN KEY ("task_id","project_id") REFERENCES "public"."task"("id","project_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_dependency" ADD CONSTRAINT "task_dependency_predecessor_fk" FOREIGN KEY ("predecessor_id","project_id") REFERENCES "public"."task"("id","project_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_dependency" ADD CONSTRAINT "task_dependency_successor_fk" FOREIGN KEY ("successor_id","project_id") REFERENCES "public"."task"("id","project_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_record" ADD CONSTRAINT "idempotency_record_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_event" ADD CONSTRAINT "outbox_event_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_event" ADD CONSTRAINT "outbox_event_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preference" ADD CONSTRAINT "user_preference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_view_preference" ADD CONSTRAINT "user_view_preference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_view_preference" ADD CONSTRAINT "user_view_preference_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_user_revoked_idx" ON "session" USING btree ("user_id","revoked_at");--> statement-breakpoint
CREATE INDEX "project_team_idx" ON "project" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "project_member_user_idx" ON "project_member" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_member_creation_uq" ON "project_member" USING btree ("project_id") WHERE "origin" = 'project_creation';--> statement-breakpoint
CREATE INDEX "access_grant_principal_idx" ON "access_grant" USING btree ("principal_type","principal_id");--> statement-breakpoint
CREATE INDEX "access_grant_scope_idx" ON "access_grant" USING btree ("scope_type","scope_id");--> statement-breakpoint
CREATE INDEX "access_request_project_status_idx" ON "access_request" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "task_project_parent_sort_idx" ON "task" USING btree ("project_id","parent_id","sort_key");--> statement-breakpoint
CREATE INDEX "task_collaborator_user_idx" ON "task_collaborator" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "task_dependency_successor_idx" ON "task_dependency" USING btree ("successor_id");--> statement-breakpoint
CREATE INDEX "audit_event_target_idx" ON "audit_event" USING btree ("project_id","target_type","target_id","occurred_at");--> statement-breakpoint
CREATE INDEX "audit_event_org_time_idx" ON "audit_event" USING btree ("org_id","occurred_at");--> statement-breakpoint
CREATE INDEX "idempotency_record_expiry_idx" ON "idempotency_record" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "outbox_event_pending_idx" ON "outbox_event" USING btree ("available_at") WHERE "status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "user_view_preference_scope_uq" ON "user_view_preference" USING btree ("user_id",coalesce("project_id", '00000000-0000-0000-0000-000000000000'::uuid),"view_key");