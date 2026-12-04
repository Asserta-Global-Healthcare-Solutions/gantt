ALTER TABLE "task" ALTER COLUMN "progress" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "task" ALTER COLUMN "computed_start" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "task" ALTER COLUMN "computed_end_exclusive" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "task_dependency" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_leaf_derivatives" CHECK ("kind" = 'group' OR ("progress" IS NOT NULL AND "computed_start" IS NOT NULL AND "computed_end_exclusive" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "task" ADD CONSTRAINT "task_boundary_pair" CHECK (("computed_start" IS NULL) = ("computed_end_exclusive" IS NULL));
--> statement-breakpoint
-- AP-021: closed schedule-mode and dependency-type audit enums.
-- AP-012: closed, immutable payload validators. Unknown fields fail closed.
CREATE OR REPLACE FUNCTION public.asserta_valid_audit_diff(input jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE item jsonb; val jsonb; field text; kind text; side text; n numeric;
  catalog CONSTANT jsonb := '{"name":"metadata","code":"metadata","archivedAt":"metadata","sortKey":"metadata","collaboratorIds":"metadata","description":"metadata","comment.body":"metadata","reason":"metadata","displayName":"metadata","upn":"metadata","clientLabel":"metadata","note":"metadata","amount":"economic","rate.amount":"economic","rateSnapshot":"economic","costSnapshot":"economic","budget.amount":"economic","expense.amount":"economic","status":"status","approvalStatus":"approvalStatus","priority":"priority","visibility":"visibility","role":"role","userId":"uuid","teamId":"uuid","projectId":"uuid","taskId":"uuid","parentId":"uuid","responsibleUserId":"uuid","calendarVersionId":"uuid","activeBaselineId":"uuid","predecessorId":"uuid","successorId":"uuid","resourceId":"uuid","grantId":"uuid","startDate":"date","deadline":"date","notBefore":"date","fixedStart":"date","actualStart":"date","actualFinish":"date","remainingAsOf":"date","computedStart":"date","computedEndExclusive":"date","progress":"progress","durationDays":"nonNegativeInteger","remainingDurationDays":"nonNegativeInteger","estimatedEffortMinutes":"nonNegativeInteger","revision":"nonNegativeInteger","lagDays":"integer","scheduleMode":"scheduleMode","dependencyType":"dependencyType","active":"boolean"}';
  enums CONSTANT jsonb := '{"scheduleMode":["auto","manual"],"dependencyType":["FS","SS","FF","SF"],"status":["borrador","activo","en_pausa","completado","archivado","pendiente","en_curso","bloqueada","completada","pending","approved","rejected"],"approvalStatus":["pending","approved","rejected"],"priority":["baja","normal","alta","urgente"],"visibility":["standard","restricted"],"role":["owner","manager","member","viewer"]}';
BEGIN
  IF input IS NULL THEN RETURN true; END IF;
  IF jsonb_typeof(input) <> 'array' THEN RETURN false; END IF;
  FOR item IN SELECT jsonb_array_elements(input) LOOP
    IF jsonb_typeof(item) <> 'object' OR jsonb_typeof(item->'field') IS DISTINCT FROM 'string' THEN RETURN false; END IF;
    field := item->>'field'; kind := catalog->>field;
    IF kind IS NULL THEN RETURN false; END IF;
    IF kind = 'economic' THEN
      IF item <> jsonb_build_object('field',field,'economic',true) THEN RETURN false; END IF;
      CONTINUE;
    END IF;
    IF kind = 'metadata' THEN
      IF item <> jsonb_build_object('field',field) THEN RETURN false; END IF;
      CONTINUE;
    END IF;
    IF item - ARRAY['field','before','after'] <> '{}'::jsonb THEN RETURN false; END IF;
    FOREACH side IN ARRAY ARRAY['before','after'] LOOP
      IF NOT item ? side THEN CONTINUE; END IF;
      val := item->side;
      IF val = 'null'::jsonb THEN CONTINUE; END IF;
      IF enums ? kind THEN
        IF jsonb_typeof(val) <> 'string' OR NOT (enums->kind) @> jsonb_build_array(val) THEN RETURN false; END IF;
      ELSIF kind = 'uuid' THEN
        IF jsonb_typeof(val) <> 'string' OR (item->>side) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
      ELSIF kind = 'date' THEN
        IF jsonb_typeof(val) <> 'string' OR (item->>side) !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR substring(item->>side,1,4) = '0000' THEN RETURN false; END IF;
        PERFORM (item->>side)::date;
      ELSIF kind = 'boolean' THEN
        IF jsonb_typeof(val) <> 'boolean' THEN RETURN false; END IF;
      ELSIF kind IN ('integer','nonNegativeInteger','progress') THEN
        IF jsonb_typeof(val) <> 'number' THEN RETURN false; END IF;
        n := (item->>side)::numeric;
        IF n <> trunc(n) OR abs(n) > 9007199254740991 OR (kind <> 'integer' AND n < 0) OR (kind = 'progress' AND n > 100) THEN RETURN false; END IF;
      ELSE RETURN false;
      END IF;
    END LOOP;
  END LOOP;
  RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
