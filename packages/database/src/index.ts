// @asserta/database: esquema Drizzle, migraciones SQL, semillas sinteticas y consultas (AP-008).
export const PACKAGE_NAME = '@asserta/database' as const;
export * from './schema/index.ts';
export { createDb, createPool, type Database } from './client.ts';
export { MIGRATIONS_FOLDER, runMigrations } from './migrate.ts';
export { seedSynthetic, sid, type SeedSummary } from './seeds/synthetic.ts';
export * from './queries/preferences.ts';
export { createSessionRepository, type SessionAuditContext } from './queries/auth-sessions.ts';
export {
  createLoginAttemptRepository,
  findEnabledLoginUser,
  recordLoginFailure,
} from './queries/auth-login.ts';
export { createDirectoryRepository } from './queries/auth-directory.ts';
export { getAuthOrganization, getEnabledAuthProfile } from './queries/auth-login.ts';
