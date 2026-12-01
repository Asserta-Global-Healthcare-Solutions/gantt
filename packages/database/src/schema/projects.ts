import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  index,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  MEMBER_ORIGINS,
  PROJECT_ROLES,
  PROJECT_STATUSES,
  VISIBILITIES,
  oneOf,
  tstz,
  xid8,
} from './_shared.ts';
import { calendarVersion } from './calendars.ts';
import { organization, team, user } from './identity.ts';

/**
 * El propietario NO se duplica aqui: es el `project_member` con `role = 'owner'`.
 * `created_by` y `created_xid` son inmutables (trigger en 0001).
 */
export const project = pgTable(
  'project',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organization.id),
    code: text('code').notNull(),
    name: text('name').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => user.id),
    createdXid: xid8('created_xid')
      .notNull()
      .default(sql`pg_current_xact_id()`),
    clientLabel: text('client_label'),
    teamId: uuid('team_id').references(() => team.id),
    visibility: text('visibility').notNull().default('standard'),
    status: text('status').notNull().default('borrador'),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    deadline: date('deadline', { mode: 'string' }),
    calendarVersionId: uuid('calendar_version_id')
      .notNull()
      .references(() => calendarVersion.id),
    revision: bigint('revision', { mode: 'number' }).notNull().default(1),
    /** FK a `baseline` cuando exista la tabla (ticket de lineas base). */
    activeBaselineId: uuid('active_baseline_id'),
    createdAt: tstz('created_at').notNull().defaultNow(),
    archivedAt: tstz('archived_at'),
  },
  (t) => [
    unique('project_org_code_uq').on(t.orgId, t.code),
    index('project_team_idx').on(t.teamId),
    check('project_visibility', oneOf('visibility', VISIBILITIES)),
    check('project_status', oneOf('status', PROJECT_STATUSES)),
    check('project_revision_positive', sql`"revision" >= 1`),
    check('project_deadline_after_start', sql`"deadline" IS NULL OR "deadline" >= "start_date"`),
  ],
);

/**
 * `added_by`/`updated_by` los fija un trigger desde `current_setting('app.actor_id')` (0001): el
 * servicio no puede falsearlos. Sin `capabilityOverrides` (EP-12): toda excepcion es un access_grant.
 */
export const projectMember = pgTable(
  'project_member',
  {
    projectId: uuid('project_id')
      .notNull()
      .references(() => project.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id),
    role: text('role').notNull(),
    origin: text('origin').notNull(),
    addedBy: uuid('added_by')
      .notNull()
      .references(() => user.id),
    updatedBy: uuid('updated_by')
      .notNull()
      .references(() => user.id),
    approvedBy: uuid('approved_by').references(() => user.id),
    createdAt: tstz('created_at').notNull().defaultNow(),
    updatedAt: tstz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'project_member_pk', columns: [t.projectId, t.userId] }),
    index('project_member_user_idx').on(t.userId),
    // Como maximo una `project_creation` por proyecto (ademas del constraint trigger de 0001).
    uniqueIndex('project_member_creation_uq')
      .on(t.projectId)
      .where(sql`"origin" = 'project_creation'`),
    check('project_member_role', oneOf('role', PROJECT_ROLES)),
    check('project_member_origin', oneOf('origin', MEMBER_ORIGINS)),
    check(
      'project_member_no_self_add',
      sql`"user_id" <> "added_by" OR "origin" = 'project_creation'`,
    ),
    check(
      'project_member_no_self_update',
      sql`"user_id" <> "updated_by" OR "origin" = 'project_creation'`,
    ),
    check(
      'project_member_creation_is_owner',
      sql`"origin" <> 'project_creation' OR "role" = 'owner'`,
    ),
  ],
);
