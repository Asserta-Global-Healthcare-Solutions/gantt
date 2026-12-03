import { sql } from 'drizzle-orm';
import { bigint, check, index, numeric, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { oneOf, tstz } from './_shared.ts';
import { project } from './projects.ts';
import { user } from './identity.ts';

// El historial conserva ambos dominios fuente sin redondear: importes14,2 y tarifas14,4.
// numeric sin typmod es el tipo especifico del modelo05; no cambia el rango de negocio.
const representable = (column: string) =>
  sql.raw(`"${column}" IS NULL OR (
  "${column}" NOT IN ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
  AND (("${column}" = trunc("${column}", 2) AND abs("${column}") < 1000000000000)
    OR ("${column}" = trunc("${column}", 4) AND abs("${column}") < 10000000000)))`);

export const economicHistory = pgTable(
  'economic_history',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => project.id),
    targetType: text('target_type').notNull(),
    targetId: uuid('target_id').notNull(),
    field: text('field').notNull(),
    oldValue: numeric('old_value'),
    newValue: numeric('new_value'),
    currency: text('currency').notNull().default('EUR'),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => user.id),
    occurredAt: tstz('occurred_at').notNull().defaultNow(),
    revision: bigint('revision', { mode: 'number' }),
    correlationId: uuid('correlation_id').notNull(),
  },
  (t) => [
    index('economic_history_target_idx').on(t.projectId, t.targetType, t.targetId, t.occurredAt),
    check(
      'economic_history_target_type',
      oneOf('target_type', ['project', 'task', 'rate_version', 'time_entry', 'budget', 'expense']),
    ),
    check(
      'economic_history_project_target',
      sql`"target_type" <> 'project' OR "target_id" = "project_id"`,
    ),
    check('economic_history_currency_eur', sql`"currency" = 'EUR'`),
    check('economic_history_old_value_exact', representable('old_value')),
    check('economic_history_new_value_exact', representable('new_value')),
    check('economic_history_has_value', sql`"old_value" IS NOT NULL OR "new_value" IS NOT NULL`),
    check('economic_history_revision_positive', sql`"revision" IS NULL OR "revision" >= 1`),
    check('economic_history_field_present', sql`length(btrim("field")) BETWEEN 1 AND 64`),
  ],
);
