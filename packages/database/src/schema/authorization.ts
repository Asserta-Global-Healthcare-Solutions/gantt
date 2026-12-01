import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  CAPABILITIES,
  GRANT_ORIGINS,
  PRINCIPAL_TYPES,
  REQUEST_STATUSES,
  SCOPE_TYPES,
  oneOf,
  tstz,
} from './_shared.ts';
import { user } from './identity.ts';
import { project } from './projects.ts';

/**
 * Sustituye a `user_role` (CH-08). `principal_id` y `scope_id` son polimorficos: su existencia y la
 * regla de equipo destinatario las valida un trigger (0001).
 */
export const accessGrant = pgTable(
  'access_grant',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    principalType: text('principal_type').notNull(),
    principalId: uuid('principal_id').notNull(),
    capability: text('capability').notNull(),
    scopeType: text('scope_type').notNull(),
    scopeId: uuid('scope_id').notNull(),
    includesRestricted: boolean('includes_restricted').notNull().default(false),
    delegable: boolean('delegable').notNull().default(false),
    derivedFromGrantId: uuid('derived_from_grant_id'),
    origin: text('origin').notNull().default('standard'),
    grantedBy: uuid('granted_by')
      .notNull()
      .references(() => user.id),
    approvedBy: uuid('approved_by').references(() => user.id),
    reason: text('reason').notNull(),
    validFrom: tstz('valid_from').notNull().defaultNow(),
    expiresAt: tstz('expires_at'),
    revokedAt: tstz('revoked_at'),
    revokedBy: uuid('revoked_by').references(() => user.id),
  },
  (t) => [
    foreignKey({
      name: 'access_grant_derived_fk',
      columns: [t.derivedFromGrantId],
      foreignColumns: [t.id],
    }),
    index('access_grant_principal_idx').on(t.principalType, t.principalId),
    index('access_grant_scope_idx').on(t.scopeType, t.scopeId),
    check('access_grant_principal_type', oneOf('principal_type', PRINCIPAL_TYPES)),
    check('access_grant_capability', oneOf('capability', CAPABILITIES)),
    check('access_grant_scope_type', oneOf('scope_type', SCOPE_TYPES)),
    check('access_grant_origin', oneOf('origin', GRANT_ORIGINS)),
    // ST-04: prohibida la autoasignacion.
    check(
      'access_grant_no_self_grant',
      sql`"principal_type" <> 'user' OR "principal_id" <> "granted_by"`,
    ),
    check(
      'access_grant_approver_not_grantor',
      sql`"approved_by" IS NULL OR "approved_by" <> "granted_by"`,
    ),
    check(
      'access_grant_approver_not_principal',
      sql`"principal_type" <> 'user' OR "approved_by" IS NULL OR "approved_by" <> "principal_id"`,
    ),
    // Break-glass: temporal (<= 72 h) y aprobado por un tercero; nunca crea project_member.
    check(
      'access_grant_break_glass',
      sql`"origin" <> 'break_glass' OR ("expires_at" IS NOT NULL AND "approved_by" IS NOT NULL AND "expires_at" <= "valid_from" + interval '72 hours')`,
    ),
    check(
      'access_grant_expiry_after_start',
      sql`"expires_at" IS NULL OR "expires_at" > "valid_from"`,
    ),
    check(
      'access_grant_not_self_derived',
      sql`"derived_from_grant_id" IS NULL OR "derived_from_grant_id" <> "id"`,
    ),
    check('access_grant_revocation', sql`"revoked_by" IS NULL OR "revoked_at" IS NOT NULL`),
  ],
);

/** Peticion de acceso excepcional (break-glass, CH-08): sin autoaprobacion. */
export const accessRequest = pgTable(
  'access_request',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => project.id),
    requesterId: uuid('requester_id')
      .notNull()
      .references(() => user.id),
    capability: text('capability').notNull(),
    reason: text('reason').notNull(),
    durationHours: integer('duration_hours').notNull(),
    status: text('status').notNull().default('pending'),
    approverId: uuid('approver_id').references(() => user.id),
    decidedAt: tstz('decided_at'),
    grantId: uuid('grant_id').references(() => accessGrant.id),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('access_request_project_status_idx').on(t.projectId, t.status),
    check('access_request_capability', oneOf('capability', CAPABILITIES)),
    check('access_request_status', oneOf('status', REQUEST_STATUSES)),
    check('access_request_duration', sql`"duration_hours" BETWEEN 1 AND 72`),
    check(
      'access_request_no_self_approval',
      sql`"approver_id" IS NULL OR "approver_id" <> "requester_id"`,
    ),
    check(
      'access_request_decision_consistency',
      sql`("status" = 'pending' AND "approver_id" IS NULL AND "decided_at" IS NULL AND "grant_id" IS NULL)
        OR ("status" IN ('cancelled', 'expired'))
        OR ("status" = 'denied' AND "approver_id" IS NOT NULL AND "decided_at" IS NOT NULL AND "grant_id" IS NULL)
        OR ("status" = 'approved' AND "approver_id" IS NOT NULL AND "decided_at" IS NOT NULL AND "grant_id" IS NOT NULL)`,
    ),
  ],
);
