import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
  bigint,
} from 'drizzle-orm/pg-core';
import { ACTOR_TYPES, AUDIT_OUTCOMES, OUTBOX_STATUSES, oneOf, tstz } from './_shared.ts';
import { organization, user } from './identity.ts';
import { project } from './projects.ts';

/**
 * Auditoria de seguridad append-only (DA-10, ST-13). `asserta_app` solo tiene SELECT/INSERT y un
 * trigger (0001) rechaza UPDATE/DELETE/TRUNCATE salvo DELETE del rol de purga. El `diff` nunca
 * contiene valores economicos (solo `field` y `economic = true`; importes en `economic_history`).
 */
export const auditEvent = pgTable(
  'audit_event',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organization.id),
    projectId: uuid('project_id').references(() => project.id),
    actorType: text('actor_type').notNull(),
    actorId: uuid('actor_id').references(() => user.id),
    actorTid: uuid('actor_tid'),
    actorOid: uuid('actor_oid'),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    outcome: text('outcome').notNull(),
    occurredAt: tstz('occurred_at').notNull().defaultNow(),
    correlationId: uuid('correlation_id').notNull(),
    revision: bigint('revision', { mode: 'number' }),
    diff: jsonb('diff'),
  },
  (t) => [
    index('audit_event_target_idx').on(t.projectId, t.targetType, t.targetId, t.occurredAt),
    index('audit_event_org_time_idx').on(t.orgId, t.occurredAt),
    check('audit_event_diff_safe', sql`public.asserta_valid_audit_diff("diff")`),
    check('audit_event_outcome', oneOf('outcome', AUDIT_OUTCOMES)),
    check('audit_event_actor_type', oneOf('actor_type', ACTOR_TYPES)),
    check(
      'audit_event_user_actor_identity',
      sql`"actor_type" <> 'user' OR ("actor_id" IS NOT NULL AND "actor_tid" IS NOT NULL AND "actor_oid" IS NOT NULL)`,
    ),
  ],
);

/** Se escribe en la misma transaccion que la mutacion (ADR-010). */
export const outboxEvent = pgTable(
  'outbox_event',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organization.id),
    projectId: uuid('project_id').references(() => project.id),
    eventType: text('event_type').notNull(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    payload: jsonb('payload')
      .notNull()
      .default(sql`'{}'::jsonb`),
    correlationId: uuid('correlation_id').notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    availableAt: tstz('available_at').notNull().defaultNow(),
    processedAt: tstz('processed_at'),
    lastError: text('last_error'),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('outbox_event_pending_idx')
      .on(t.availableAt)
      .where(sql`"status" = 'pending'`),
    check('outbox_event_payload_safe', sql`public.asserta_valid_outbox_payload("payload")`),
    check('outbox_event_status', oneOf('status', OUTBOX_STATUSES)),
    check('outbox_event_attempts', sql`"attempts" >= 0`),
  ],
);

export const idempotencyRecord = pgTable(
  'idempotency_record',
  {
    actorId: uuid('actor_id')
      .notNull()
      .references(() => user.id),
    operation: text('operation').notNull(),
    key: text('key').notNull(),
    requestHash: text('request_hash').notNull(),
    resultRef: text('result_ref'),
    createdAt: tstz('created_at').notNull().defaultNow(),
    expiresAt: tstz('expires_at').notNull(),
  },
  (t) => [
    primaryKey({ name: 'idempotency_record_pk', columns: [t.actorId, t.operation, t.key] }),
    index('idempotency_record_expiry_idx').on(t.expiresAt),
    check('idempotency_record_expiry', sql`"expires_at" > "created_at"`),
  ],
);
