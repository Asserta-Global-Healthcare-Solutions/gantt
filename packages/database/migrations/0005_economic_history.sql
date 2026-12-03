CREATE TABLE "economic_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"target_type" text NOT NULL,
	"target_id" uuid NOT NULL,
	"field" text NOT NULL,
	"old_value" numeric,
	"new_value" numeric,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"actor_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revision" bigint,
	"correlation_id" uuid NOT NULL,
	CONSTRAINT "economic_history_target_type" CHECK ("target_type" IN ('project', 'task', 'rate_version', 'time_entry', 'budget', 'expense')),
	CONSTRAINT "economic_history_project_target" CHECK ("target_type" <> 'project' OR "target_id" = "project_id"),
	CONSTRAINT "economic_history_currency_eur" CHECK ("currency" = 'EUR'),
	CONSTRAINT "economic_history_old_value_exact" CHECK ("old_value" IS NULL OR (
  "old_value" NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
  AND (("old_value" = trunc("old_value", 2) AND abs("old_value") < 1000000000000)
    OR ("old_value" = trunc("old_value", 4) AND abs("old_value") < 10000000000)))),
	CONSTRAINT "economic_history_new_value_exact" CHECK ("new_value" IS NULL OR (
  "new_value" NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
  AND (("new_value" = trunc("new_value", 2) AND abs("new_value") < 1000000000000)
    OR ("new_value" = trunc("new_value", 4) AND abs("new_value") < 10000000000)))),
	CONSTRAINT "economic_history_has_value" CHECK ("old_value" IS NOT NULL OR "new_value" IS NOT NULL),
	CONSTRAINT "economic_history_revision_positive" CHECK ("revision" IS NULL OR "revision" >= 1),
	CONSTRAINT "economic_history_field_present" CHECK (length(btrim("field")) BETWEEN 1 AND 64)
);
--> statement-breakpoint
ALTER TABLE "economic_history" ADD CONSTRAINT "economic_history_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "economic_history" ADD CONSTRAINT "economic_history_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "economic_history_target_idx" ON "economic_history" USING btree ("project_id","target_type","target_id","occurred_at");
--> statement-breakpoint
-- AP-012: actor y recurso pertenecen al mismo proyecto/organizacion. Las tablas de costes
-- de F4 se validaran en sus servicios al existir; task y project ya tienen integridad comprobable.
CREATE FUNCTION economic_history_integrity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.project_id IS NULL OR NEW.actor_id IS NULL THEN
    RETURN NEW; -- NOT NULL/FK de columnas informa la violacion concreta.
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.project p
    JOIN public."user" actor ON actor.org_id = p.org_id
    WHERE p.id = NEW.project_id AND actor.id = NEW.actor_id
  ) THEN
    RAISE EXCEPTION 'economic_history: actor o proyecto inexistente o de otra organizacion'
      USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'economic_history_actor_project_org';
  END IF;
  IF NEW.target_type = 'task' AND NEW.target_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.task t WHERE t.id = NEW.target_id AND t.project_id = NEW.project_id
  ) THEN
    RAISE EXCEPTION 'economic_history: tarea inexistente o de otro proyecto'
      USING ERRCODE = 'foreign_key_violation', CONSTRAINT = 'economic_history_task_project';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER economic_history_integrity BEFORE INSERT ON economic_history
  FOR EACH ROW EXECUTE FUNCTION economic_history_integrity();

--> statement-breakpoint
-- Append-only para app y migrator. DELETE de purge solo mediante proceso aprobado futuro (P-35).
CREATE FUNCTION economic_history_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_user = 'asserta_purge' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'economic_history es append-only (%)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER economic_history_append_only BEFORE UPDATE OR DELETE ON economic_history
  FOR EACH ROW EXECUTE FUNCTION economic_history_append_only();
CREATE TRIGGER economic_history_no_truncate BEFORE TRUNCATE ON economic_history
  FOR EACH STATEMENT EXECUTE FUNCTION economic_history_append_only();

--> statement-breakpoint
REVOKE ALL ON economic_history FROM PUBLIC;
GRANT SELECT, INSERT ON economic_history TO asserta_app;
GRANT SELECT, DELETE ON economic_history TO asserta_purge;
