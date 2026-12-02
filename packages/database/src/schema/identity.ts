import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { APPROVAL_STATUSES, oneOf, tstz } from './_shared.ts';

export const organization = pgTable(
  'organization',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entraTenantId: uuid('entra_tenant_id').notNull().unique(),
    timezone: text('timezone').notNull(),
    currency: text('currency').notNull().default('EUR'),
    settings: jsonb('settings')
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  () => [check('organization_currency_eur', sql`"currency" = 'EUR'`)],
);

/** Identidad por (tid, oid), nunca por email (ADR-004). */
export const user = pgTable(
  'user',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organization.id),
    tid: uuid('tid').notNull(),
    oid: uuid('oid').notNull(),
    displayName: text('display_name').notNull(),
    upn: text('upn').notNull(),
    active: boolean('active').notNull().default(true),
    lastGraphCheckAt: tstz('last_graph_check_at'),
    anonymizedAt: tstz('anonymized_at'),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [unique('user_tid_oid_uq').on(t.tid, t.oid)],
);

/** Sesion opaca revocable (ADR-004): solo se guarda el hash del identificador. */
export const session = pgTable(
  'session',
  {
    idHash: text('id_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id),
    createdAt: tstz('created_at').notNull().defaultNow(),
    lastSeenAt: tstz('last_seen_at').notNull().defaultNow(),
    expiresAt: tstz('expires_at').notNull(),
    revokedAt: tstz('revoked_at'),
  },
  (t) => [
    index('session_user_revoked_idx').on(t.userId, t.revokedAt),
    check('session_id_hash_hex', sql`"id_hash" ~ '^[0-9a-f]{64}$'`),
    check('session_expiry_after_creation', sql`"expires_at" > "created_at"`),
  ],
);

export const team = pgTable(
  'team',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organization.id),
    name: text('name').notNull(),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [unique('team_org_name_uq').on(t.orgId, t.name)],
);

/** Sin autoasignacion: `user_id <> added_by` (ST-04, EP-12). */
export const teamMember = pgTable(
  'team_member',
  {
    teamId: uuid('team_id')
      .notNull()
      .references(() => team.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id),
    addedBy: uuid('added_by')
      .notNull()
      .references(() => user.id),
    approvalStatus: text('approval_status').notNull().default('pending'),
    approvedBy: uuid('approved_by').references(() => user.id),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'team_member_pk', columns: [t.teamId, t.userId] }),
    check('team_member_no_self_add', sql`"user_id" <> "added_by"`),
    check(
      'team_member_approver_distinct',
      sql`"approved_by" IS NULL OR "approved_by" NOT IN ("user_id", "added_by")`,
    ),
    check('team_member_approval_status', oneOf('approval_status', APPROVAL_STATUSES)),
  ],
);
