import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CalendarError } from '@asserta/database/calendars';
import type { AuthRuntime } from '../auth/handlers.ts';
import { AuthenticationError, checkMutationCsrf, readSessionCookie } from '../auth/session.ts';
type Operation = 'list' | 'get' | 'getVersion' | 'create' | 'publish';
const methods = { list: 'GET', get: 'GET', getVersion: 'GET', create: 'POST', publish: 'POST' };
async function body(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    throw new SyntaxError('JSON required');
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError('Body required');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 1048576) {
        await reader.cancel();
        throw new SyntaxError('Body too large');
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
export function createCalendarHandlers(resolve: () => Promise<AuthRuntime | null>) {
  return {
    async handle(request: Request, operation: Operation, calendarId?: string, versionId?: string) {
      const correlationId = randomUUID();
      const response = (status: number, value: unknown) =>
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
        if (request.method !== methods[operation])
          return response(405, { code: 'METHOD_NOT_ALLOWED' });
        runtime = await resolve();
        if (!runtime?.calendars) return response(503, { code: 'CALENDARS_UNAVAILABLE' });
        const token = readSessionCookie(request.headers.get('cookie'));
        const session = await runtime.sessions(correlationId, null).validate(token);
        await runtime.checkDirectory(session.userId, session.createdAt, correlationId);
        if (request.method !== 'GET') {
          if (!token) throw new AuthenticationError('UNAUTHENTICATED');
          checkMutationCsrf(request, token, runtime.appOrigin);
        }
        const service = runtime.calendars(session.userId, correlationId);
        const id = () => z.string().uuid().parse(calendarId)?.toLowerCase();
        let result: unknown;
        switch (operation) {
          case 'list':
            result = await service.list();
            break;
          case 'get':
            result = await service.get(id());
            break;
          case 'getVersion':
            result = await service.getVersion(
              id(),
              z.string().uuid().parse(versionId).toLowerCase(),
            );
            break;
          case 'create':
            result = await service.create(await body(request));
            break;
          case 'publish':
            result = await service.publish(id(), await body(request));
            break;
        }
        return response(operation === 'create' || operation === 'publish' ? 201 : 200, result);
      } catch (error) {
        if (error instanceof CalendarError)
          return response(error.status, { code: error.code, correlationId });
        if (error instanceof AuthenticationError)
          return response(error.code === 'CSRF_REJECTED' ? 403 : 401, {
            code: error.code,
            correlationId,
          });
        if (runtime !== null && (error instanceof z.ZodError || error instanceof SyntaxError))
          return response(400, { code: 'INVALID_REQUEST', correlationId });
        runtime?.operationalError('CALENDARS_UNAVAILABLE', correlationId);
        return response(503, { code: 'CALENDARS_UNAVAILABLE', correlationId });
      }
    },
  };
}
