import { sql } from 'drizzle-orm';
import { check, date, integer, pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';
import { tstz, xid8 } from './_shared.ts';
import { organization, user } from './identity.ts';

export const calendar = pgTable(
  'calendar',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organization.id),
    name: text('name').notNull(),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [unique('calendar_org_name_uq').on(t.orgId, t.name)],
);

/** Instantanea inmutable (CH-04, sin `validFrom`). La inmutabilidad la impone un trigger (0001). */
export const calendarVersion = pgTable(
  'calendar_version',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    calendarId: uuid('calendar_id')
      .notNull()
      .references(() => calendar.id),
    version: integer('version').notNull(),
    timezone: text('timezone').notNull(),
    /** Minutos laborables por dia de la semana [L, M, X, J, V, S, D]. */
    weekdayMinutes: integer('weekday_minutes').array().notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: tstz('created_at').notNull().defaultNow(),
    /** Transaccion de creacion: las excepciones solo se insertan en ella (inmutabilidad). */
    createdXid: xid8('created_xid')
      .notNull()
      .default(sql`pg_current_xact_id()`),
  },
  (t) => [
    unique('calendar_version_calendar_version_uq').on(t.calendarId, t.version),
    check('calendar_version_positive', sql`"version" >= 1`),
    check(
      'calendar_version_weekday_minutes',
      sql`cardinality("weekday_minutes") = 7 AND array_ndims("weekday_minutes") = 1 AND array_lower("weekday_minutes", 1) = 1 AND array_position("weekday_minutes", NULL) IS NULL AND 0 <= ALL("weekday_minutes") AND 1440 >= ALL("weekday_minutes")`,
    ),
  ],
);

export const calendarException = pgTable(
  'calendar_exception',
  {
    calendarVersionId: uuid('calendar_version_id')
      .notNull()
      .references(() => calendarVersion.id),
    date: date('date', { mode: 'string' }).notNull(),
    availableMinutes: integer('available_minutes').notNull(),
    reasonCode: text('reason_code').notNull(),
  },
  (t) => [
    primaryKey({ name: 'calendar_exception_pk', columns: [t.calendarVersionId, t.date] }),
    check('calendar_exception_minutes', sql`"available_minutes" BETWEEN 0 AND 1440`),
  ],
);
