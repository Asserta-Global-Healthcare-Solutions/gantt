import { createTasks } from '../tasks/service.ts';
import { createHome } from '../home/service.ts';
import { createHomeHandlers } from '../home/handlers.ts';
import { createPlans } from '../plan/service.ts';
import { createPlanHandlers } from '../plan/handlers.ts';
import { createCalendars } from '../calendars/service.ts';
import { createCalendarHandlers } from '../calendars/handlers.ts';
import { createTaskHandlers } from '../tasks/handlers.ts';
import { createProjectHandlers } from '../projects/handlers.ts';
import { createProjects } from '../projects/service.ts';
import { orgAdministratorIds } from '@asserta/authorization';
import { createAdministrationHandlers } from './administration-handlers.ts';
import pino from 'pino';
import {
  createAdministrationService,
  createDb,
  createPool,
  createSessionRepository,
  createLoginAttemptRepository,
  createDirectoryRepository,
  findEnabledLoginUser,
  getAuthOrganization,
  getEnabledAuthProfile,
  recordLoginFailure,
} from '@asserta/database/auth';
import { parseAuthConfiguration } from './auth-config.ts';
import type { AuthRuntime } from './handlers.ts';
import { createAuthHandlers } from './handlers.ts';
import { LoginFlowStore } from './login-flow.ts';
import { createEntraOidc, OidcRejectedError } from './oidc.ts';
import { DirectoryRevocation, GraphDirectory, GraphUntrustedResponseError } from './graph.ts';
import type { GraphPolicy } from './graph.ts';
import { AuthenticationError, SessionService } from './session.ts';

const logger = pino({ level: 'warn' });
let cached: Promise<AuthRuntime> | undefined;
async function resolveRuntime(): Promise<AuthRuntime | null> {
  const config = parseAuthConfiguration(process.env);
  if (!config) return null;
  if (cached) return cached;
  cached = (async () => {
    const pool = createPool(config.DATABASE_APP_URL);
    const db = createDb(pool);
    try {
      const organization = await getAuthOrganization(db, config.AUTH_OIDC_TENANT_ID);
      if (!organization) throw new Error('Configured organization missing');
      const clock = () => Date.now();
      const appOrigin = new URL(config.APP_BASE_URL).origin;
      let provider: ReturnType<typeof createEntraOidc> | undefined;
      const getProvider = () => {
        provider ??= createEntraOidc({
          tenantId: config.AUTH_OIDC_TENANT_ID,
          clientId: config.AUTH_OIDC_CLIENT_ID,
          clientSecret: config.AUTH_OIDC_CLIENT_SECRET,
          redirectUri: new URL('/api/v1/auth/callback', appOrigin),
        }).catch((error) => {
          provider = undefined;
          throw error;
        });
        return provider;
      };
      const directory = new GraphDirectory(async () => {
        try {
          return await (await getProvider()).graphAccessToken();
        } catch (error) {
          if (error instanceof OidcRejectedError) throw new GraphUntrustedResponseError();
          throw error;
        }
      });
      const policy: GraphPolicy =
        config.AUTH_GRAPH_OUTAGE_POLICY === 'bounded_grace'
          ? {
              mode: 'bounded_grace',
              intervalMs: config.AUTH_GRAPH_INTERVAL_SECONDS * 1000,
              graceMs: (config.AUTH_GRAPH_GRACE_SECONDS as number) * 1000,
            }
          : { mode: 'fail_closed', intervalMs: config.AUTH_GRAPH_INTERVAL_SECONDS * 1000 };
      const check = (userId: string, createdAt: number, force: boolean, correlationId: string) =>
        new DirectoryRevocation(
          directory,
          createDirectoryRepository(db, correlationId),
          policy,
          clock,
          () => logger.warn({ code: 'GRAPH_BOUNDED_GRACE', correlationId }),
        ).check(userId, createdAt, force);
      const sessions = (correlationId: string, actorId: string | null) =>
        new SessionService(
          createSessionRepository(db, { actorId, correlationId }),
          {
            absoluteMs: config.AUTH_SESSION_ABSOLUTE_SECONDS * 1000,
            idleMs: config.AUTH_SESSION_IDLE_SECONDS * 1000,
          },
          clock,
        );
      return {
        home: (actorId) => createHome(db, { orgId: organization.id, actorId }, clock),
        plans: (actorId, correlationId) =>
          createPlans(
            db,
            { orgId: organization.id, actorId, correlationId },
            clock,
            Buffer.from(config.AUTH_LOGIN_KEY_HEX, 'hex'),
            () =>
              logger.warn({
                code: 'PREVIEW_MISMATCH',
                metric: 'preview_mismatch',
                value: 1,
                correlationId,
              }),
          ),
        calendars: (actorId, correlationId) =>
          createCalendars(db, { orgId: organization.id, actorId, correlationId }, clock),
        tasks: (actorId, correlationId) =>
          createTasks(db, { orgId: organization.id, actorId, correlationId }, clock),
        projects: (actorId, correlationId) =>
          createProjects(db, { orgId: organization.id, actorId, correlationId }, clock),
        administration: (actorId, correlationId) =>
          createAdministrationService(
            db,
            { orgId: organization.id, actorId, correlationId },
            clock,
            orgAdministratorIds,
          ),
        appOrigin,
        clock,
        absoluteMs: config.AUTH_SESSION_ABSOLUTE_SECONDS * 1000,
        flows: new LoginFlowStore(
          createLoginAttemptRepository(db),
          Buffer.from(config.AUTH_LOGIN_KEY_HEX, 'hex'),
          clock,
        ),
        oidc: {
          begin: async () => (await getProvider()).begin(),
          finish: async (url, flow) => (await getProvider()).finish(url, flow),
        },
        sessions,
        admit: async (identity, authenticatedAt, correlationId) => {
          const profile = await findEnabledLoginUser(db, identity.tenantId, identity.objectId);
          if (!profile || profile.orgId !== organization.id)
            throw new AuthenticationError('UNAUTHENTICATED');
          await check(profile.id, authenticatedAt, true, correlationId);
          return { id: profile.id, displayName: profile.displayName };
        },
        profile: async (userId) =>
          getEnabledAuthProfile(db, userId, organization.id, config.AUTH_OIDC_TENANT_ID),
        checkDirectory: async (userId, createdAt, correlationId) =>
          check(userId, createdAt, false, correlationId),
        auditFailure: async (correlationId, outcome) =>
          recordLoginFailure(db, organization.id, correlationId, outcome),
        operationalError: (code, correlationId) => logger.error({ code, correlationId }),
      } satisfies AuthRuntime;
    } catch (error) {
      await pool.end();
      throw error;
    }
  })().catch((error) => {
    cached = undefined;
    throw error;
  });
  return cached;
}
export const authHandlers = createAuthHandlers(resolveRuntime);
export const administrationHandlers = createAdministrationHandlers(resolveRuntime);

export const projectHandlers = createProjectHandlers(resolveRuntime);

export const taskHandlers = createTaskHandlers(resolveRuntime);
export const calendarHandlers = createCalendarHandlers(resolveRuntime);
export const planHandlers = createPlanHandlers(resolveRuntime);
export const homeHandlers = createHomeHandlers(resolveRuntime);
