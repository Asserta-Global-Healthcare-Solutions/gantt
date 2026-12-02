-- AP-008 · 0001 · Constraints avanzadas, triggers y privilegios por rol (docs/05-MODELO-DATOS.md, ADR-004/008).
-- SQL escrito a mano: Drizzle no modela triggers ni GRANT. Los CHECK simples viven en el catalogo
-- Drizzle (0000_init). Requiere los roles de infrastructure/docker/init-roles.sql.
-- Expand-contract: esta migracion solo ANADE objetos; no elimina ni renombra nada.

-- 0. Los roles de BD deben existir: nunca se omiten GRANT en silencio.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'asserta_app')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'asserta_purge') THEN
    RAISE EXCEPTION 'Faltan los roles asserta_app/asserta_purge: ejecute infrastructure/docker/init-roles.sql antes de migrar';
  END IF;
END $$;

-- 1. Actor de la transaccion de servicio (SET LOCAL app.actor_id = '<uuid>').
CREATE FUNCTION asserta_actor_id() RETURNS uuid
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v text := nullif(current_setting('app.actor_id', true), '');
BEGIN
  IF v IS NULL THEN
    RAISE EXCEPTION 'app.actor_id no definido: use SET LOCAL en la transaccion de servicio'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN v::uuid;
END $$;

-- 2. project: id, org_id, created_by y created_xid inmutables.
CREATE FUNCTION project_immutable_origin() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_xid := pg_current_xact_id();
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.org_id <> OLD.org_id
     OR NEW.created_by <> OLD.created_by OR NEW.created_xid <> OLD.created_xid THEN
    RAISE EXCEPTION 'project.id, org_id, created_by y created_xid son inmutables'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER project_immutable_origin BEFORE INSERT OR UPDATE ON project
  FOR EACH ROW EXECUTE FUNCTION project_immutable_origin();

-- 3. project_member: added_by/updated_by los fija el trigger desde app.actor_id (no falseables).
CREATE FUNCTION project_member_set_actor() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  actor uuid := asserta_actor_id();
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.added_by := actor;
    NEW.updated_by := actor;
    NEW.created_at := now();
    NEW.updated_at := now();
  ELSE
    IF actor = OLD.user_id THEN
      RAISE EXCEPTION 'No se permite modificar la propia membresia' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.project_id <> OLD.project_id OR NEW.user_id <> OLD.user_id THEN
      RAISE EXCEPTION 'project_member: projectId y userId son inmutables'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.added_by := OLD.added_by;
    NEW.created_at := OLD.created_at;
    NEW.updated_by := actor;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER project_member_set_actor BEFORE INSERT OR UPDATE ON project_member
  FOR EACH ROW EXECUTE FUNCTION project_member_set_actor();

-- 4. project_creation: solo owner = project.created_by, en la MISMA transaccion que el INSERT del
--    proyecto (created_xid) y como maximo una por proyecto (indice unico parcial en 0000).
CREATE FUNCTION project_member_creation_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  p record;
BEGIN
  IF NEW.origin <> 'project_creation' THEN
    RETURN NULL;
  END IF;
  -- Actualizaciones que no cambian la identidad de la fila de creacion no se reevaluan.
  IF TG_OP = 'UPDATE' AND OLD.origin = 'project_creation'
     AND OLD.project_id = NEW.project_id AND OLD.user_id = NEW.user_id AND OLD.role = NEW.role THEN
    RETURN NULL;
  END IF;
  SELECT created_by, created_xid INTO p FROM project WHERE id = NEW.project_id;
  IF NOT FOUND OR NEW.role <> 'owner' OR NEW.user_id <> p.created_by
     OR p.created_xid <> pg_current_xact_id() THEN
    RAISE EXCEPTION 'project_creation solo para el owner = project.createdBy dentro de la transaccion de alta del proyecto'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER project_member_creation_guard
  AFTER INSERT OR UPDATE ON project_member
  DEFERRABLE INITIALLY IMMEDIATE
  FOR EACH ROW EXECUTE FUNCTION project_member_creation_guard();

-- 5. Proteger al ultimo owner (el servicio ademas serializa con SELECT ... FOR UPDATE, 05 §2 vii).
CREATE FUNCTION project_member_last_owner_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role = 'owner' AND (TG_OP = 'DELETE' OR NEW.role <> 'owner') THEN
    IF NOT EXISTS (
      SELECT 1 FROM project_member
      WHERE project_id = OLD.project_id AND role = 'owner' AND user_id <> OLD.user_id
    ) THEN
      RAISE EXCEPTION 'No se puede retirar ni degradar al ultimo owner del proyecto'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER project_member_last_owner_guard BEFORE UPDATE OF role OR DELETE ON project_member
  FOR EACH ROW EXECUTE FUNCTION project_member_last_owner_guard();

-- 6. access_grant: existencia de principal y alcance; equipo destinatario sin concedente/aprobador.
CREATE FUNCTION access_grant_integrity() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  scope_ok boolean;
BEGIN
  -- Los dominios invalidos los rechazan sus CHECK, antes de resolver referencias polimorficas.
  IF NEW.principal_type NOT IN ('user', 'team') OR NEW.scope_type NOT IN ('org', 'team', 'project') THEN
    RETURN NEW;
  END IF;
  IF NEW.principal_type = 'user' THEN
    IF NOT EXISTS (SELECT 1 FROM "user" WHERE id = NEW.principal_id) THEN
      RAISE EXCEPTION 'access_grant: el usuario destinatario no existe'
        USING ERRCODE = 'foreign_key_violation';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM team WHERE id = NEW.principal_id) THEN
      RAISE EXCEPTION 'access_grant: el equipo destinatario no existe'
        USING ERRCODE = 'foreign_key_violation';
    END IF;
    IF EXISTS (
      SELECT 1 FROM team_member
      WHERE team_id = NEW.principal_id AND user_id IN (NEW.granted_by, NEW.approved_by)
    ) THEN
      RAISE EXCEPTION 'access_grant: ni grantedBy ni approvedBy pueden pertenecer al equipo destinatario'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  scope_ok := CASE NEW.scope_type
    WHEN 'org' THEN EXISTS (SELECT 1 FROM organization WHERE id = NEW.scope_id)
    WHEN 'team' THEN EXISTS (SELECT 1 FROM team WHERE id = NEW.scope_id)
    ELSE EXISTS (SELECT 1 FROM project WHERE id = NEW.scope_id)
  END;
  IF NOT scope_ok THEN
    RAISE EXCEPTION 'access_grant: el alcance (scope) no existe'
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER access_grant_integrity
  BEFORE INSERT OR UPDATE
  ON access_grant
  FOR EACH ROW EXECUTE FUNCTION access_grant_integrity();

-- 7. team_member: nadie entra en un equipo del que es concedente/aprobador de una concesion vigente.
CREATE FUNCTION team_member_grant_conflict() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM access_grant g
    WHERE g.principal_type = 'team' AND g.principal_id = NEW.team_id AND g.revoked_at IS NULL
      AND NEW.user_id IN (g.granted_by, g.approved_by)
  ) THEN
    RAISE EXCEPTION 'team_member: la persona concedio o aprobo una concesion vigente a este equipo'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER team_member_grant_conflict BEFORE INSERT OR UPDATE OF team_id, user_id ON team_member
  FOR EACH ROW EXECUTE FUNCTION team_member_grant_conflict();

-- 8. audit_event append-only (DA-10, ST-13): ni UPDATE ni DELETE ni TRUNCATE; solo DELETE del rol de purga.
CREATE FUNCTION audit_event_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_user = 'asserta_purge' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_event es append-only (%)', TG_OP USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER audit_event_append_only BEFORE UPDATE OR DELETE ON audit_event
  FOR EACH ROW EXECUTE FUNCTION audit_event_append_only();
CREATE TRIGGER audit_event_no_truncate BEFORE TRUNCATE ON audit_event
  FOR EACH STATEMENT EXECUTE FUNCTION audit_event_append_only();

CREATE FUNCTION calendar_version_set_xid() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN
  NEW.created_xid := pg_current_xact_id();
  RETURN NEW;
END $$;
CREATE TRIGGER calendar_version_set_xid BEFORE INSERT ON calendar_version
  FOR EACH ROW EXECUTE FUNCTION calendar_version_set_xid();

-- 9. calendar_version inmutable (CH-04); las excepciones solo se insertan en la transaccion de la version.
CREATE FUNCTION calendar_snapshot_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% es una instantanea inmutable (%)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER calendar_version_immutable BEFORE UPDATE OR DELETE ON calendar_version
  FOR EACH ROW EXECUTE FUNCTION calendar_snapshot_immutable();
CREATE TRIGGER calendar_exception_immutable BEFORE UPDATE OR DELETE ON calendar_exception
  FOR EACH ROW EXECUTE FUNCTION calendar_snapshot_immutable();

CREATE FUNCTION calendar_exception_same_tx() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM calendar_version
    WHERE id = NEW.calendar_version_id AND created_xid = pg_current_xact_id()
  ) THEN
    RAISE EXCEPTION 'calendar_exception solo se inserta en la transaccion que crea su calendar_version'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER calendar_exception_same_tx BEFORE INSERT ON calendar_exception
  FOR EACH ROW EXECUTE FUNCTION calendar_exception_same_tx();

-- 10. Privilegios minimos (deny-by-default). Cada tabla nueva requiere su GRANT explicito en su
--     migracion (no se usan ALTER DEFAULT PRIVILEGES: una tabla append-only no puede heredar UPDATE).
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO asserta_app, asserta_purge;

GRANT SELECT, INSERT, UPDATE ON
  organization, "user", team, project, access_grant, access_request, task, outbox_event
  TO asserta_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  session, team_member, project_member, task_dependency, schedule_conflict,
  idempotency_record, user_preference, user_view_preference
  TO asserta_app;
GRANT SELECT, INSERT, DELETE ON task_collaborator TO asserta_app;
-- Instantaneas inmutables: sin UPDATE ni DELETE (ademas del trigger).
GRANT SELECT, INSERT ON calendar, calendar_version, calendar_exception TO asserta_app;
-- DA-10: solo SELECT/INSERT para la cuenta de aplicacion (ST-13).
GRANT SELECT, INSERT ON audit_event TO asserta_app;
GRANT SELECT ON view_column_catalog TO asserta_app;
-- Rol de purga (inactivo en runtime): solo lee y borra auditoria, via procedimiento aprobado.
GRANT SELECT, DELETE ON audit_event TO asserta_purge;
