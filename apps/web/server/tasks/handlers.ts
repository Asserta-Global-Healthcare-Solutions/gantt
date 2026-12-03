import { TASK_STATUSES, TASK_PRIORITIES, SCHEDULE_MODES } from '@asserta/contracts';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { TaskServiceError } from '@asserta/database/tasks';
import type { AuthRuntime } from '../auth/handlers.ts';
import { AuthenticationError, checkMutationCsrf, readSessionCookie } from '../auth/session.ts';
const uuid = z
    .string()
    .uuid()
    .transform((value) => value.toLowerCase()),
  revision = z
    .number()
    .int()
    .min(1)
    .max(Number.MAX_SAFE_INTEGER - 1),
  integer = z.number().int().min(0).max(2147483647),
  date = z.string().length(10).nullable();
const patch = z
  .object({
    expectedRevision: revision,
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(4000).nullable().optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    progress: z.number().int().min(0).max(100).optional(),
    responsibleUserId: uuid.nullable().optional(),
    collaboratorIds: z
      .array(uuid)
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
    durationDays: integer.nullable().optional(),
    estimatedEffortMinutes: integer.nullable().optional(),
    scheduleMode: z.enum(SCHEDULE_MODES).optional(),
    fixedStart: date.optional(),
    notBefore: date.optional(),
    deadline: date.optional(),
    actualStart: date.optional(),
    actualFinish: date.optional(),
    remainingDurationDays: integer.nullable().optional(),
    remainingAsOf: date.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).some((key) => key !== 'expectedRevision'));
const move = z
  .object({ expectedRevision: revision, parentId: uuid.nullable(), beforeId: uuid.nullable() })
  .strict();
export type TaskHttpOperation = 'list' | 'get' | 'patch' | 'move';
const methods: Record<TaskHttpOperation, string> = {
  list: 'GET',
  get: 'GET',
  patch: 'PATCH',
  move: 'POST',
};
async function readBody(request: Request): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    throw new SyntaxError('JSON required');
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError('JSON required');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 16384) {
        await reader.cancel();
        throw new SyntaxError('Body limit');
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
function defined<T extends object>(value: T): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };
}
export function createTaskHandlers(resolve: () => Promise<AuthRuntime | null>) {
  return {
    async handle(
      request: Request,
      operation: TaskHttpOperation,
      projectId?: string,
      taskId?: string,
    ) {
      const correlationId = randomUUID();
      const respond = (status: number, value: unknown) =>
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
          return respond(405, { code: 'METHOD_NOT_ALLOWED', correlationId });
        runtime = await resolve();
        if (!runtime?.tasks) return respond(503, { code: 'TASKS_UNAVAILABLE', correlationId });
        const token = readSessionCookie(request.headers.get('cookie')),
          session = await runtime.sessions(correlationId, null).validate(token);
        await runtime.checkDirectory(session.userId, session.createdAt, correlationId);
        if (request.method !== 'GET') {
          if (!token) throw new AuthenticationError('UNAUTHENTICATED');
          checkMutationCsrf(request, token, runtime.appOrigin);
        }
        const service = runtime.tasks(session.userId, correlationId),
          pid = uuid.parse(projectId);
        let result: unknown;
        if (operation === 'list') result = await service.list(pid);
        else if (operation === 'get') result = await service.get(pid, uuid.parse(taskId));
        else if (operation === 'patch') {
          const { expectedRevision, ...changes } = defined(patch.parse(await readBody(request)));
          result = await service.patch(pid, uuid.parse(taskId), expectedRevision, changes);
        } else {
          const input = move.parse(await readBody(request));
          result = await service.move(
            pid,
            uuid.parse(taskId),
            input.expectedRevision,
            input.parentId,
            input.beforeId,
          );
        }
        return respond(200, result);
      } catch (error) {
        if (error instanceof TaskServiceError)
          return respond(error.status, { code: error.code, correlationId });
        if (error instanceof AuthenticationError)
          return respond(error.code === 'CSRF_REJECTED' ? 403 : 401, {
            code: error.code,
            correlationId,
          });
        if (runtime !== null && (error instanceof z.ZodError || error instanceof SyntaxError))
          return respond(400, { code: 'INVALID_REQUEST', correlationId });
        runtime?.operationalError('TASKS_UNAVAILABLE', correlationId);
        return respond(503, { code: 'TASKS_UNAVAILABLE', correlationId });
      }
    },
  };
}
