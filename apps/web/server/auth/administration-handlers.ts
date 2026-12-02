import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AdministrationError } from '@asserta/database/auth';
import type { AuthRuntime } from './handlers.ts';
import { AuthenticationError, checkMutationCsrf, readSessionCookie } from './session.ts';
const uuid = z.string().uuid();
const profile = z
  .object({
    oid: uuid,
    displayName: z.string().trim().min(1).max(200),
    upn: z.string().trim().min(1).max(320),
  })
  .strict();
const teamName = z.object({ name: z.string().trim().min(1).max(200) }).strict();
const active = z.object({ active: z.boolean() }).strict();
const member = z.object({ userId: uuid }).strict();
type Operation =
  | 'listUsers'
  | 'upsertUser'
  | 'setUserActive'
  | 'revokeUserSessions'
  | 'listTeams'
  | 'createTeam'
  | 'renameTeam'
  | 'addTeamMember'
  | 'removeTeamMember';
const methods: Record<Operation, string> = {
  listUsers: 'GET',
  upsertUser: 'POST',
  setUserActive: 'PATCH',
  revokeUserSessions: 'POST',
  listTeams: 'GET',
  createTeam: 'POST',
  renameTeam: 'PATCH',
  addTeamMember: 'POST',
  removeTeamMember: 'DELETE',
};
async function body(request: Request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))
    throw new SyntaxError('JSON required');
  // Limite antes del parseo, tambien para peticiones chunked sin Content-Length.
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError('Body required');
  let length = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 4096) {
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
export function createAdministrationHandlers(resolve: () => Promise<AuthRuntime | null>) {
  return {
    async handle(request: Request, operation: Operation, targetId?: string, memberId?: string) {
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
        if (!runtime?.administration) return response(503, { code: 'ADMINISTRATION_UNAVAILABLE' });
        const token = readSessionCookie(request.headers.get('cookie'));
        const session = await runtime.sessions(correlationId, null).validate(token);
        await runtime.checkDirectory(session.userId, session.createdAt, correlationId);
        if (request.method !== 'GET') {
          if (!token) throw new AuthenticationError('UNAUTHENTICATED');
          checkMutationCsrf(request, token, runtime.appOrigin);
        }
        const service = runtime.administration(session.userId, correlationId);
        let result: unknown;
        switch (operation) {
          case 'listUsers':
            result = await service.listUsers();
            break;
          case 'upsertUser':
            result = await service.upsertUser(profile.parse(await body(request)));
            break;
          case 'setUserActive':
            result = await service.setUserActive(
              uuid.parse(targetId),
              active.parse(await body(request)).active,
            );
            break;
          case 'revokeUserSessions':
            await service.revokeUserSessions(uuid.parse(targetId));
            result = { ok: true };
            break;
          case 'listTeams':
            result = await service.listTeams();
            break;
          case 'createTeam':
            result = await service.createTeam(teamName.parse(await body(request)).name);
            break;
          case 'renameTeam':
            result = await service.renameTeam(
              uuid.parse(targetId),
              teamName.parse(await body(request)).name,
            );
            break;
          case 'addTeamMember':
            await service.addTeamMember(
              uuid.parse(targetId),
              member.parse(await body(request)).userId,
            );
            result = { ok: true };
            break;
          case 'removeTeamMember':
            await service.removeTeamMember(uuid.parse(targetId), uuid.parse(memberId));
            result = { ok: true };
            break;
        }
        return response(200, result);
      } catch (error) {
        if (error instanceof AdministrationError)
          return response(
            error.code === 'NOT_FOUND'
              ? 404
              : error.code === 'FORBIDDEN' || error.code === 'SELF_MEMBERSHIP'
                ? 403
                : 409,
            { code: error.code, correlationId },
          );
        if (error instanceof AuthenticationError)
          return response(error.code === 'CSRF_REJECTED' ? 403 : 401, {
            code: error.code,
            correlationId,
          });
        if (runtime !== null && (error instanceof z.ZodError || error instanceof SyntaxError))
          return response(400, { code: 'INVALID_REQUEST', correlationId });
        runtime?.operationalError('ADMINISTRATION_UNAVAILABLE', correlationId);
        return response(503, { code: 'ADMINISTRATION_UNAVAILABLE', correlationId });
      }
    },
  };
}
