import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ProjectServiceError } from '@asserta/database/projects';
import type { AuthRuntime } from '../auth/handlers.ts';
import { AuthenticationError, checkMutationCsrf, readSessionCookie } from '../auth/session.ts';
const uuid = z.string().uuid();
const revision = z
  .number()
  .int()
  .min(1)
  .max(Number.MAX_SAFE_INTEGER - 1);
const text = z.string().trim().min(1).max(200);
const status = z.enum(['borrador', 'activo', 'en_pausa', 'completado']);
const properties = {
  code: z.string().trim().min(1).max(40),
  name: text,
  clientLabel: text.nullable(),
  teamId: uuid.nullable(),
  visibility: z.enum(['standard', 'restricted']),
  startDate: z.string().length(10),
  deadline: z.string().length(10).nullable(),
  calendarVersionId: uuid,
};
const create = z
  .object({
    ...properties,
    clientLabel: properties.clientLabel.optional(),
    teamId: properties.teamId.optional(),
    deadline: properties.deadline.optional(),
  })
  .strict();
const patch = z
  .object(properties)
  .partial()
  .extend({
    expectedRevision: revision,
    status: status.optional(),
    confirmAccessChange: z.boolean().optional(),
  })
  .strict()
  .refine((value) =>
    Object.keys(value).some((key) => key !== 'expectedRevision' && key !== 'confirmAccessChange'),
  );
const archived = z.object({ expectedRevision: revision }).strict();
const restored = archived.extend({ status: status.optional() }).strict();
const member = z
  .object({
    userId: uuid,
    role: z.enum(['manager', 'member', 'viewer']),
    expectedRevision: revision,
  })
  .strict();
const removal = archived
  .extend({ responsibleReplacement: z.object({ userId: uuid.nullable() }).strict().optional() })
  .strict();
const transfer = archived.extend({ userId: uuid }).strict();
export type ProjectHttpOperation =
  | 'list'
  | 'create'
  | 'get'
  | 'patch'
  | 'archive'
  | 'restore'
  | 'members'
  | 'changeMember'
  | 'removeMember'
  | 'transferOwnership';
const methods: Record<ProjectHttpOperation, string> = {
  list: 'GET',
  create: 'POST',
  get: 'GET',
  patch: 'PATCH',
  archive: 'POST',
  restore: 'POST',
  members: 'GET',
  changeMember: 'PUT',
  removeMember: 'DELETE',
  transferOwnership: 'POST',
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
      if (size > 4096) {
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
export function createProjectHandlers(resolve: () => Promise<AuthRuntime | null>) {
  return {
    async handle(
      request: Request,
      operation: ProjectHttpOperation,
      projectId?: string,
      userId?: string,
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
        if (!runtime?.projects)
          return respond(503, { code: 'PROJECTS_UNAVAILABLE', correlationId });
        const token = readSessionCookie(request.headers.get('cookie'));
        const session = await runtime.sessions(correlationId, null).validate(token);
        await runtime.checkDirectory(session.userId, session.createdAt, correlationId);
        if (request.method !== 'GET') {
          if (!token) throw new AuthenticationError('UNAUTHENTICATED');
          checkMutationCsrf(request, token, runtime.appOrigin);
        }
        const service = runtime.projects(session.userId, correlationId);
        let result: unknown;
        switch (operation) {
          case 'list':
            result = await service.list();
            break;
          case 'create':
            result = await service.create(defined(create.parse(await readBody(request))));
            break;
          case 'get':
            result = await service.get(uuid.parse(projectId));
            break;
          case 'patch':
            result = await service.patch(
              uuid.parse(projectId),
              defined(patch.parse(await readBody(request))),
            );
            break;
          case 'archive':
            result = await service.setArchived(
              uuid.parse(projectId),
              archived.parse(await readBody(request)).expectedRevision,
              true,
            );
            break;
          case 'restore': {
            const input = restored.parse(await readBody(request));
            result = await service.setArchived(
              uuid.parse(projectId),
              input.expectedRevision,
              false,
              input.status,
            );
            break;
          }
          case 'members':
            result = await service.members(uuid.parse(projectId));
            break;
          case 'changeMember':
            result = await service.changeMember(
              uuid.parse(projectId),
              member.parse(await readBody(request)),
            );
            break;
          case 'removeMember':
            result = await service.changeMember(
              uuid.parse(projectId),
              { ...defined(removal.parse(await readBody(request))), userId: uuid.parse(userId) },
              true,
            );
            break;
          case 'transferOwnership':
            result = await service.transferOwnership(
              uuid.parse(projectId),
              transfer.parse(await readBody(request)),
            );
            break;
        }
        return respond(operation === 'create' ? 201 : 200, result);
      } catch (error) {
        if (error instanceof ProjectServiceError)
          return respond(error.status, { code: error.code, correlationId });
        if (error instanceof AuthenticationError)
          return respond(error.code === 'CSRF_REJECTED' ? 403 : 401, {
            code: error.code,
            correlationId,
          });
        if (runtime !== null && (error instanceof z.ZodError || error instanceof SyntaxError))
          return respond(400, { code: 'INVALID_REQUEST', correlationId });
        runtime?.operationalError('PROJECTS_UNAVAILABLE', correlationId);
        return respond(503, { code: 'PROJECTS_UNAVAILABLE', correlationId });
      }
    },
  };
}
