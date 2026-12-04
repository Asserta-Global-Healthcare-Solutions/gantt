import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  CONFLICT_KINDS,
  DEPENDENCY_TYPES,
  SCHEDULE_MODES,
  TASK_KINDS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  oneOf,
  tstz,
} from './_shared.ts';
import { user } from './identity.ts';
import { project } from './projects.ts';

/**
 * Sin `requestedStart` (E-11). CHECK de engine-contract 1.1.1 (docs/f0/AP-004 §4.1). El esfuerzo
 * estimado nunca se sobrescribe por asignaciones. `UNIQUE(id, project_id)` habilita las FK
 * compuestas que impiden cruces de proyecto.
 */
export const task = pgTable(
  'task',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => project.id),
    parentId: uuid('parent_id'),
    kind: text('kind').notNull(),
    /** Indexacion fraccionaria lexicografica generada en servidor (comparar con COLLATE "C"). */
    sortKey: text('sort_key').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status').notNull().default('pendiente'),
    priority: text('priority').notNull().default('normal'),
    progress: integer('progress').default(0),
    responsibleUserId: uuid('responsible_user_id').references(() => user.id),
    durationDays: integer('duration_days'),
    estimatedEffortMinutes: integer('estimated_effort_minutes'),
    scheduleMode: text('schedule_mode').notNull().default('auto'),
    notBefore: date('not_before', { mode: 'string' }),
    fixedStart: date('fixed_start', { mode: 'string' }),
    deadline: date('deadline', { mode: 'string' }),
    computedStart: date('computed_start', { mode: 'string' }),
    computedEndExclusive: date('computed_end_exclusive', { mode: 'string' }),
    actualStart: date('actual_start', { mode: 'string' }),
    actualFinish: date('actual_finish', { mode: 'string' }),
    remainingDurationDays: integer('remaining_duration_days'),
    remainingAsOf: date('remaining_as_of', { mode: 'string' }),
    revision: bigint('revision', { mode: 'number' }).notNull().default(1),
    archivedAt: tstz('archived_at'),
    createdAt: tstz('created_at').notNull().defaultNow(),
    updatedAt: tstz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    unique('task_id_project_uq').on(t.id, t.projectId),
    foreignKey({
      name: 'task_parent_project_fk',
      columns: [t.parentId, t.projectId],
      foreignColumns: [t.id, t.projectId],
    }),
    index('task_project_parent_sort_idx').on(t.projectId, t.parentId, t.sortKey),
    check('task_kind', oneOf('kind', TASK_KINDS)),
    check('task_status', oneOf('status', TASK_STATUSES)),
    check('task_priority', oneOf('priority', TASK_PRIORITIES)),
    check('task_schedule_mode', oneOf('schedule_mode', SCHEDULE_MODES)),
    check('task_progress_range', sql`"progress" BETWEEN 0 AND 100`),
    check(
      'task_leaf_derivatives',
      sql`"kind" = 'group' OR ("progress" IS NOT NULL AND "computed_start" IS NOT NULL AND "computed_end_exclusive" IS NOT NULL)`,
    ),
    check(
      'task_boundary_pair',
      sql`("computed_start" IS NULL) = ("computed_end_exclusive" IS NULL)`,
    ),
    check('task_not_own_parent', sql`"parent_id" IS NULL OR "parent_id" <> "id"`),
    // engine-contract 1.1.1 (§4.1)
    check(
      'task_actual_start_needs_started',
      sql`"actual_start" IS NULL OR "status" <> 'pendiente'`,
    ),
    check('task_actual_finish_needs_done', sql`"actual_finish" IS NULL OR "status" = 'completada'`),
    check(
      'task_milestone_status',
      sql`"kind" <> 'milestone' OR "status" IN ('pendiente', 'completada')`,
    ),
    check(
      'task_actual_order',
      sql`"actual_start" IS NULL OR "actual_finish" IS NULL OR "actual_finish" >= "actual_start"`,
    ),
    check('task_computed_order', sql`"computed_end_exclusive" >= "computed_start"`),
    check(
      'task_durations_non_negative',
      sql`COALESCE("duration_days", 0) >= 0 AND COALESCE("estimated_effort_minutes", 0) >= 0 AND COALESCE("remaining_duration_days", 0) >= 0`,
    ),
  ],
);

/** `UNIQUE(task_id, user_id)` y FK compuesta `(task_id, project_id)` (CH-05). */
export const taskCollaborator = pgTable(
  'task_collaborator',
  {
    taskId: uuid('task_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id),
    projectId: uuid('project_id').notNull(),
  },
  (t) => [
    primaryKey({ name: 'task_collaborator_pk', columns: [t.taskId, t.userId] }),
    foreignKey({
      name: 'task_collaborator_task_project_fk',
      columns: [t.taskId, t.projectId],
      foreignColumns: [task.id, task.projectId],
    }),
    index('task_collaborator_user_idx').on(t.userId),
  ],
);

export const taskDependency = pgTable(
  'task_dependency',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id').notNull(),
    predecessorId: uuid('predecessor_id').notNull(),
    successorId: uuid('successor_id').notNull(),
    type: text('type').notNull(),
    lagDays: integer('lag_days').notNull().default(0),
    archivedAt: tstz('archived_at'),
  },
  (t) => [
    unique('task_dependency_id_project_uq').on(t.id, t.projectId),
    unique('task_dependency_edge_uq').on(t.predecessorId, t.successorId, t.type),
    foreignKey({
      name: 'task_dependency_predecessor_fk',
      columns: [t.predecessorId, t.projectId],
      foreignColumns: [task.id, task.projectId],
    }),
    foreignKey({
      name: 'task_dependency_successor_fk',
      columns: [t.successorId, t.projectId],
      foreignColumns: [task.id, task.projectId],
    }),
    index('task_dependency_successor_idx').on(t.successorId),
    check('task_dependency_type', oneOf('type', DEPENDENCY_TYPES)),
    check('task_dependency_not_self', sql`"predecessor_id" <> "successor_id"`),
  ],
);

/** Derivada del snapshot y reconstruible (CH-02). */
export const scheduleConflict = pgTable(
  'schedule_conflict',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id').notNull(),
    revision: bigint('revision', { mode: 'number' }).notNull(),
    dependencyId: uuid('dependency_id').notNull(),
    successorId: uuid('successor_id').notNull(),
    kind: text('kind').notNull(),
    requiredDate: date('required_date', { mode: 'string' }).notNull(),
    actualDate: date('actual_date', { mode: 'string' }).notNull(),
    deficitDays: integer('deficit_days').notNull(),
    acknowledgedBy: uuid('acknowledged_by').references(() => user.id),
    acknowledgedAt: tstz('acknowledged_at'),
  },
  (t) => [
    unique('schedule_conflict_revision_dependency_uq').on(t.projectId, t.revision, t.dependencyId),
    foreignKey({
      name: 'schedule_conflict_dependency_fk',
      columns: [t.dependencyId, t.projectId],
      foreignColumns: [taskDependency.id, taskDependency.projectId],
    }),
    foreignKey({
      name: 'schedule_conflict_successor_fk',
      columns: [t.successorId, t.projectId],
      foreignColumns: [task.id, task.projectId],
    }),
    check('schedule_conflict_kind', oneOf('kind', CONFLICT_KINDS)),
    check('schedule_conflict_deficit', sql`"deficit_days" > 0`),
    check(
      'schedule_conflict_ack_pair',
      sql`("acknowledged_by" IS NULL) = ("acknowledged_at" IS NULL)`,
    ),
  ],
);
