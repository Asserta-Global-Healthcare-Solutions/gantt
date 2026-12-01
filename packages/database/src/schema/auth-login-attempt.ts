import { sql } from 'drizzle-orm';
import { check, index, pgTable, text } from 'drizzle-orm/pg-core';
import { tstz } from './_shared.ts';

/** Estado tecnico transitorio del protocolo OIDC; no contiene tokens, claims ni PKCE en claro. */
export const authLoginAttempt = pgTable(
  'auth_login_attempt',
  {
    idHash: text('id_hash').primaryKey(),
    createdAt: tstz('created_at').notNull(),
    expiresAt: tstz('expires_at').notNull(),
    consumedAt: tstz('consumed_at'),
  },
  (t) => [
    index('auth_login_attempt_expiry_idx').on(t.expiresAt),
    check('auth_login_attempt_hash', sql`${t.idHash} ~ '^[0-9a-f]{64}$'`),
    check('auth_login_attempt_expiry', sql`${t.expiresAt} > ${t.createdAt}`),
    check(
      'auth_login_attempt_consumed',
      sql`${t.consumedAt} IS NULL OR (${t.consumedAt} >= ${t.createdAt} AND ${t.consumedAt} < ${t.expiresAt})`,
    ),
  ],
);
