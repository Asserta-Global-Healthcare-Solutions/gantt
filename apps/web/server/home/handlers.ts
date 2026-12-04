import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AuthRuntime } from '../auth/handlers.ts';
import { AuthenticationError, readSessionCookie } from '../auth/session.ts';
import { HomeServiceError } from '@asserta/database/home';
const query = z
  .object({
    q: z.string().max(120).default(''),
    status: z.enum(['open', 'all', 'completada']).default('open'),
  })
  .strict();
export function createHomeHandlers(resolve: () => Promise<AuthRuntime | null>) {
  return {
    async get(request: Request) {
      const correlationId = randomUUID(),
        response = (status: number, value: unknown) =>
          Response.json(value, {
            status,
            headers: {
              'Cache-Control': 'no-store',
              Pragma: 'no-cache',
              Vary: 'Cookie',
              'X-Correlation-Id': correlationId,
              'X-Content-Type-Options': 'nosniff',
            },
          });
      let runtime: AuthRuntime | null = null;
      try {
        if (request.method !== 'GET') return response(405, { code: 'METHOD_NOT_ALLOWED' });
        runtime = await resolve();
        if (!runtime?.home) return response(503, { code: 'HOME_UNAVAILABLE' });
        const session = await runtime
          .sessions(correlationId, null)
          .validate(readSessionCookie(request.headers.get('cookie')));
        await runtime.checkDirectory(session.userId, session.createdAt, correlationId);
        const entries = [...new URL(request.url).searchParams.entries()];
        if (new Set(entries.map(([k]) => k)).size !== entries.length)
          return response(400, { code: 'INVALID_REQUEST', correlationId });
        return response(
          200,
          await runtime.home(session.userId).get(query.parse(Object.fromEntries(entries))),
        );
      } catch (error) {
        if (error instanceof HomeServiceError)
          return response(error.status, { code: error.code, correlationId });
        if (error instanceof AuthenticationError)
          return response(401, { code: error.code, correlationId });
        if (runtime !== null && error instanceof z.ZodError)
          return response(400, { code: 'INVALID_REQUEST', correlationId });
        runtime?.operationalError('HOME_UNAVAILABLE', correlationId);
        return response(503, { code: 'HOME_UNAVAILABLE', correlationId });
      }
    },
  };
}
