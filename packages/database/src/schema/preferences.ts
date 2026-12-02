import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  DENSITIES,
  NIL_UUID,
  PANEL_MODES,
  THEMES,
  VIEW_KEYS,
  ZOOMS,
  oneOf,
  tstz,
} from './_shared.ts';
import { user } from './identity.ts';
import { project } from './projects.ts';

/**
 * Preferencias globales (RF-34, DA-18). Las columnas de preferencia son NULL = "valor por defecto de
 * la aplicacion" (no se inventan valores aqui). Acceso unicamente por el propio `user_id`.
 */
export const userPreference = pgTable(
  'user_preference',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => user.id),
    schemaVersion: integer('schema_version').notNull().default(1),
    theme: text('theme'),
    density: text('density'),
    defaultZoom: text('default_zoom'),
    navCollapsed: boolean('nav_collapsed'),
    panelMode: text('panel_mode'),
    panelWidthPx: integer('panel_width_px'),
    taskColWidthPx: integer('task_col_width_px'),
    revision: integer('revision').notNull().default(1),
    updatedAt: tstz('updated_at').notNull().defaultNow(),
  },
  () => [
    check('user_preference_schema_version', sql`"schema_version" = 1`),
    check('user_preference_theme', sql`"theme" IS NULL OR ${oneOf('theme', THEMES)}`),
    check('user_preference_density', sql`"density" IS NULL OR ${oneOf('density', DENSITIES)}`),
    check(
      'user_preference_default_zoom',
      sql`"default_zoom" IS NULL OR ${oneOf('default_zoom', ZOOMS)}`,
    ),
    check(
      'user_preference_panel_mode',
      sql`"panel_mode" IS NULL OR ${oneOf('panel_mode', PANEL_MODES)}`,
    ),
    check(
      'user_preference_panel_width',
      sql`"panel_width_px" IS NULL OR "panel_width_px" BETWEEN 300 AND 560`,
    ),
    check(
      'user_preference_task_col_width',
      sql`"task_col_width_px" IS NULL OR "task_col_width_px" BETWEEN 140 AND 420`,
    ),
    check('user_preference_revision', sql`"revision" >= 1`),
  ],
);

/** Catalogo cerrado de columnas por vista (sin almacen KV arbitrario). Se amplia por INSERT. */
export const viewColumnCatalog = pgTable(
  'view_column_catalog',
  {
    viewKey: text('view_key').notNull(),
    columnKey: text('column_key').notNull(),
    /** Columna economica: se filtra por `financial.read` en el servicio. */
    economic: boolean('economic').notNull().default(false),
  },
  (t) => [
    primaryKey({ name: 'view_column_catalog_pk', columns: [t.viewKey, t.columnKey] }),
    check('view_column_catalog_view_key', oneOf('view_key', VIEW_KEYS)),
  ],
);

/** `visible_columns`/`column_order` se validan contra el catalogo con un trigger (0002). */
export const userViewPreference = pgTable(
  'user_view_preference',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id),
    projectId: uuid('project_id').references(() => project.id, { onDelete: 'cascade' }),
    viewKey: text('view_key').notNull(),
    schemaVersion: integer('schema_version').notNull().default(1),
    zoom: text('zoom'),
    visibleColumns: text('visible_columns').array(),
    columnOrder: text('column_order').array(),
    revision: integer('revision').notNull().default(1),
    updatedAt: tstz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('user_view_preference_scope_uq').on(
      t.userId,
      sql`coalesce(${t.projectId}, '${sql.raw(NIL_UUID)}'::uuid)`,
      t.viewKey,
    ),
    check('user_view_preference_view_key', oneOf('view_key', VIEW_KEYS)),
    check('user_view_preference_zoom', sql`"zoom" IS NULL OR ${oneOf('zoom', ZOOMS)}`),
    check('user_view_preference_schema_version', sql`"schema_version" = 1`),
    check('user_view_preference_revision', sql`"revision" >= 1`),
  ],
);
