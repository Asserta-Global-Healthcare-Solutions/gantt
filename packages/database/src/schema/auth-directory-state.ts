import { pgTable, uuid } from 'drizzle-orm/pg-core';
import { tstz } from './_shared.ts';
import { user } from './identity.ts';

/** Marca monotona de revocacion Graph: evita crear tarde una sesion anterior al corte. */
export const authDirectoryState = pgTable('auth_directory_state', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => user.id),
  sessionsValidFromAt: tstz('sessions_valid_from_at').notNull(),
});
