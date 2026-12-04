import type { createTaskService } from '@asserta/database/tasks';
import type { createCalendarService } from '@asserta/database/calendars';
import type { createPlans } from '../plan/service.ts';
import type { createHome } from '../home/service.ts';
import type { createProjectService } from '@asserta/database/projects';
import type { createAdministrationService } from '@asserta/database/auth';
import { randomUUID } from 'node:crypto';
import { LoginFlowError, clearLoginCookie } from './login-flow.ts';
import type { LoginFlowStore } from './login-flow.ts';
import { OidcRejectedError } from './oidc.ts';
import type { OidcClient, OidcIdentity } from './oidc.ts';
import {
  AuthenticationError,
  checkMutationCsrf,
  csrfForSession,
  expiredSessionCookie,
  readSessionCookie,
  sessionCookie,
} from './session.ts';
import type { SessionService } from './session.ts';

export interface AuthProfile {
  id: string;
  displayName: string;
}
export interface AuthRuntime {
  home?: (actorId: string) => ReturnType<typeof createHome>;
  plans?: (actorId: string, correlationId: string) => ReturnType<typeof createPlans>;
  calendars?: (actorId: string, correlationId: string) => ReturnType<typeof createCalendarService>;
  tasks?: (actorId: string, correlationId: string) => ReturnType<typeof createTaskService>;
  projects?: (actorId: string, correlationId: string) => ReturnType<typeof createProjectService>;
  administration?: (
    actorId: string,
    correlationId: string,
  ) => ReturnType<typeof createAdministrationService>;
  appOrigin: string;
  absoluteMs: number;
  clock: () => number;
  flows: LoginFlowStore;
  oidc: Pick<OidcClient, 'begin' | 'finish'>;
  sessions: (correlationId: string, actorId: string | null) => SessionService;
  admit: (
    identity: OidcIdentity,
    authenticatedAt: number,
    correlationId: string,
  ) => Promise<AuthProfile>;
  profile: (userId: string) => Promise<AuthProfile | null>;
  checkDirectory: (userId: string, createdAt: number, correlationId: string) => Promise<void>;
  auditFailure: (correlationId: string, outcome: 'DENY' | 'ERROR') => Promise<void>;
  operationalError: (code: string, correlationId: string) => void;
}
function headers(correlationId: string) {
  return new Headers({
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    Vary: 'Cookie',
    'X-Content-Type-Options': 'nosniff',
    'X-Correlation-Id': correlationId,
  });
}
function json(status: number, body: unknown, correlationId: string) {
  const h = headers(correlationId);
  h.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers: h });
}
function errorResponse(error: unknown, correlationId: string) {
  const csrf = error instanceof AuthenticationError && error.code === 'CSRF_REJECTED';
  const rejected =
    error instanceof AuthenticationError ||
    error instanceof LoginFlowError ||
    error instanceof OidcRejectedError;
  return json(
    csrf ? 403 : rejected ? 401 : 503,
    {
      code: csrf ? 'CSRF_REJECTED' : rejected ? 'UNAUTHENTICATED' : 'AUTHENTICATION_UNAVAILABLE',
      correlationId,
    },
    correlationId,
  );
}
function unavailable(correlationId: string) {
  return json(503, { code: 'AUTHENTICATION_UNAVAILABLE', correlationId }, correlationId);
}
export function createAuthHandlers(resolve: () => Promise<AuthRuntime | null>) {
  return {
    async login(request: Request) {
      const correlationId = randomUUID();
      let runtime: AuthRuntime | null = null;
      try {
        if (request.method !== 'GET')
          return json(405, { code: 'METHOD_NOT_ALLOWED' }, correlationId);
        runtime = await resolve();
        if (!runtime) return unavailable(correlationId);
        const authorization = await runtime.oidc.begin();
        const started = await runtime.flows.begin(authorization.values);
        const h = headers(correlationId);
        h.set('Location', authorization.url.href);
        h.append('Set-Cookie', started.cookie);
        return new Response(null, { status: 302, headers: h });
      } catch (error) {
        if (runtime) runtime.operationalError('AUTH_LOGIN_UNAVAILABLE', correlationId);
        return errorResponse(error, correlationId);
      }
    },
    async callback(request: Request) {
      const correlationId = randomUUID();
      let runtime: AuthRuntime | null = null;
      try {
        if (request.method !== 'GET')
          return json(405, { code: 'METHOD_NOT_ALLOWED' }, correlationId);
        runtime = await resolve();
        if (!runtime) return unavailable(correlationId);
        const url = new URL(request.url);
        const flow = await runtime.flows.consume(
          request.headers.get('cookie'),
          url.searchParams.get('state'),
        );
        const identity = await runtime.oidc.finish(url, flow);
        const authenticatedAt = runtime.clock();
        const profile = await runtime.admit(identity, authenticatedAt, correlationId);
        const token = await runtime
          .sessions(correlationId, profile.id)
          .issue(profile.id, readSessionCookie(request.headers.get('cookie')), authenticatedAt);
        const h = headers(correlationId);
        h.set('Location', runtime.appOrigin + '/');
        const seconds = Math.floor((authenticatedAt + runtime.absoluteMs - runtime.clock()) / 1000);
        h.append('Set-Cookie', sessionCookie(token, seconds));
        h.append('Set-Cookie', clearLoginCookie());
        return new Response(null, { status: 303, headers: h });
      } catch (error) {
        let response = errorResponse(error, correlationId);
        if (runtime) {
          const denied = response.status === 401 || response.status === 403;
          try {
            await runtime.auditFailure(correlationId, denied ? 'DENY' : 'ERROR');
          } catch {
            runtime.operationalError('AUTH_AUDIT_FAILED', correlationId);
            response = unavailable(correlationId);
          }
          if (!denied) runtime.operationalError('AUTH_CALLBACK_UNAVAILABLE', correlationId);
        }
        response.headers.append('Set-Cookie', clearLoginCookie());
        return response;
      }
    },
    async me(request: Request) {
      const correlationId = randomUUID();
      try {
        const runtime = await resolve();
        if (!runtime) return unavailable(correlationId);
        const token = readSessionCookie(request.headers.get('cookie'));
        const state = await runtime.sessions(correlationId, null).validate(token);
        await runtime.checkDirectory(state.userId, state.createdAt, correlationId);
        const profile = await runtime.profile(state.userId);
        if (!profile || !token) throw new AuthenticationError('UNAUTHENTICATED');
        return json(
          200,
          {
            user: { id: profile.id, displayName: profile.displayName },
            csrfToken: csrfForSession(token),
          },
          correlationId,
        );
      } catch (error) {
        return errorResponse(error, correlationId);
      }
    },
    async logout(request: Request) {
      const correlationId = randomUUID();
      try {
        const runtime = await resolve();
        if (!runtime) return unavailable(correlationId);
        if (
          request.method !== 'POST' ||
          request.headers.get('origin') !== runtime.appOrigin ||
          request.headers.get('sec-fetch-site') === 'cross-site'
        )
          throw new AuthenticationError('CSRF_REJECTED');
        const token = readSessionCookie(request.headers.get('cookie'));
        let sessions = runtime.sessions(correlationId, null);
        if (token) {
          try {
            const state = await sessions.validate(token);
            sessions = runtime.sessions(correlationId, state.userId);
          } catch (error) {
            if (!(error instanceof AuthenticationError)) throw error;
            const h = headers(correlationId);
            h.append('Set-Cookie', expiredSessionCookie());
            return new Response(null, { status: 204, headers: h });
          }
          checkMutationCsrf(request, token, runtime.appOrigin);
          await sessions.revoke(token);
        }
        const h = headers(correlationId);
        h.append('Set-Cookie', expiredSessionCookie());
        return new Response(null, { status: 204, headers: h });
      } catch (error) {
        return errorResponse(error, correlationId);
      }
    },
  };
}
