import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { PlanServiceError } from '@asserta/database/plan';
import type { AuthRuntime } from '../auth/handlers.ts';
import { AuthenticationError, checkMutationCsrf, readSessionCookie } from '../auth/session.ts';
import { planPreviewSchema, planCommitSchema, idempotencyKeySchema } from './schema.ts';
async function body(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    throw new SyntaxError('JSON required');
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError('Body required');
  let length = 0;
  const chunks: Uint8Array[] = [];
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
export function createPlanHandlers(resolve: () => Promise<AuthRuntime | null>) {
  return {
    async handle(request: Request, operation: 'preview' | 'commit', projectId: string) {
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
        if (request.method !== 'POST') return response(405, { code: 'METHOD_NOT_ALLOWED' });
        runtime = await resolve();
        if (!runtime?.plans) return response(503, { code: 'PLAN_UNAVAILABLE' });
        const token = readSessionCookie(request.headers.get('cookie'));
        const session = await runtime.sessions(correlationId, null).validate(token);
        await runtime.checkDirectory(session.userId, session.createdAt, correlationId);
        if (!token) throw new AuthenticationError('UNAUTHENTICATED');
        checkMutationCsrf(request, token, runtime.appOrigin);
        const id = z.string().uuid().parse(projectId).toLowerCase(),
          service = runtime.plans(session.userId, correlationId);
        if (operation === 'preview') {
          const input = planPreviewSchema.parse(await body(request));
          return response(
            200,
            await service.preview(
              id,
              input.expectedRevision,
              input.change,
              input.clientSnapshotHash,
            ),
          );
        }
        const input = planCommitSchema.parse(await body(request)),
          key = idempotencyKeySchema.parse(request.headers.get('idempotency-key'));
        return response(
          200,
          await service.commit(
            id,
            input.expectedRevision,
            input.change,
            input.previewToken,
            input.acknowledgedConflicts,
            key,
          ),
        );
      } catch (error) {
        if (error instanceof PlanServiceError)
          return response(error.status, {
            code: error.code,
            correlationId,
            ...(error.details === undefined ? {} : { details: error.details }),
          });
        if (error instanceof AuthenticationError)
          return response(error.code === 'CSRF_REJECTED' ? 403 : 401, {
            code: error.code,
            correlationId,
          });
        if (runtime !== null && (error instanceof z.ZodError || error instanceof SyntaxError))
          return response(400, { code: 'INVALID_REQUEST', correlationId });
        runtime?.operationalError('PLAN_UNAVAILABLE', correlationId);
        return response(503, { code: 'PLAN_UNAVAILABLE', correlationId });
      }
    },
  };
}
