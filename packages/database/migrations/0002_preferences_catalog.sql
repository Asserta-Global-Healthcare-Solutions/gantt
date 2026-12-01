-- AP-008 · 0002 · Catalogo cerrado de columnas por vista y validacion de user_view_preference (RF-34).
-- Catalogo PROVISIONAL: las columnas definitivas las fijan AP-015b/AP-024; se amplia con INSERT
-- (expand-only, sin DDL). Las columnas economicas se filtran por financial.read en el servicio.

INSERT INTO view_column_catalog (view_key, column_key, economic) VALUES
  ('gantt', 'wbs', false), ('gantt', 'name', false), ('gantt', 'status', false),
  ('gantt', 'priority', false), ('gantt', 'progress', false), ('gantt', 'responsible', false),
  ('gantt', 'duration', false), ('gantt', 'start', false), ('gantt', 'end', false),
  ('gantt', 'deadline', false), ('gantt', 'effort', false), ('gantt', 'cost', true),
  ('table', 'wbs', false), ('table', 'name', false), ('table', 'status', false),
  ('table', 'priority', false), ('table', 'progress', false), ('table', 'responsible', false),
  ('table', 'duration', false), ('table', 'start', false), ('table', 'end', false),
  ('table', 'deadline', false), ('table', 'effort', false), ('table', 'cost', true),
  ('board', 'name', false), ('board', 'status', false), ('board', 'priority', false),
  ('board', 'progress', false), ('board', 'responsible', false), ('board', 'deadline', false),
  ('projects', 'code', false), ('projects', 'name', false), ('projects', 'client', false),
  ('projects', 'team', false), ('projects', 'status', false), ('projects', 'owner', false),
  ('projects', 'start', false), ('projects', 'deadline', false), ('projects', 'progress', false),
  ('portfolio', 'project', false), ('portfolio', 'status', false), ('portfolio', 'health', false),
  ('portfolio', 'progress', false), ('portfolio', 'deadline', false), ('portfolio', 'budget', true),
  ('resources', 'resource', false), ('resources', 'team', false), ('resources', 'capacity', false),
  ('resources', 'load', false),
  ('timesheets', 'task', false), ('timesheets', 'project', false), ('timesheets', 'date', false),
  ('timesheets', 'minutes', false), ('timesheets', 'status', false)
ON CONFLICT DO NOTHING;

-- Un array de columnas es valido si no es NULL ni vacio, sin duplicados ni NULL y todas son del catalogo.
CREATE FUNCTION view_columns_valid(p_view text, p_cols text[]) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT cardinality(p_cols) >= 1
     AND cardinality(p_cols) = (SELECT count(DISTINCT c) FROM unnest(p_cols) AS c)
     AND NOT EXISTS (
       SELECT 1 FROM unnest(p_cols) AS c
       WHERE c IS NULL OR NOT EXISTS (
         SELECT 1 FROM view_column_catalog k WHERE k.view_key = p_view AND k.column_key = c
       )
     )
$$;

CREATE FUNCTION user_view_preference_validate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.visible_columns IS NOT NULL AND NOT view_columns_valid(NEW.view_key, NEW.visible_columns) THEN
    RAISE EXCEPTION 'visibleColumns fuera del catalogo de la vista % (o vacio/duplicado)', NEW.view_key
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.column_order IS NOT NULL AND NOT view_columns_valid(NEW.view_key, NEW.column_order) THEN
    RAISE EXCEPTION 'columnOrder fuera del catalogo de la vista % (o vacio/duplicado)', NEW.view_key
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER user_view_preference_validate
  BEFORE INSERT OR UPDATE OF view_key, visible_columns, column_order ON user_view_preference
  FOR EACH ROW EXECUTE FUNCTION user_view_preference_validate();
