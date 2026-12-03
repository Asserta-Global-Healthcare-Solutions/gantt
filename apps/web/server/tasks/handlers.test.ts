import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { TaskServiceError } from '@asserta/database/tasks';
import { createTaskHandlers } from './handlers.ts';
import type { AuthRuntime } from '../auth/handlers.ts';
import { SessionService, csrfForSession, hashSessionId } from '../auth/session.ts';
import { LoginFlowStore } from '../auth/login-flow.ts';
const actor = '11111111-1111-4111-8111-111111111111',
  project = '22222222-2222-4222-8222-222222222222',
  task = '33333333-3333-4333-8333-333333333333';
function fixture() {
  const now = Date.UTC(2026, 11, 3),
    token = randomBytes(32).toString('base64url');
  const sessions = new SessionService(
    {
      find: async (hash) =>
        hash === hashSessionId(token)
          ? {
              idHash: hash,
              userId: actor,
              createdAt: now,
              lastSeenAt: now,
              expiresAt: now + 28800000,
              revokedAt: null,
              userActive: true,
            }
          : null,
      createReplacing: vi.fn(),
      touchActive: async () => true,
      revoke: vi.fn(),
      revokeAll: vi.fn(),
    },
    { absoluteMs: 28800000, idleMs: 1800000 },
    () => now,
  );
  const service = {
    list: vi.fn(async () => ({ projectId: project, revision: 1, tasks: [] })),
    get: vi.fn(async () => ({ projectId: project, revision: 1, task: { id: task } })),
    patch: vi.fn(async () => ({ projectId: project, taskId: task, revision: 2 })),
    move: vi.fn(async () => ({ projectId: project, taskId: task, revision: 2 })),
  };
  const tasks = vi.fn(() => service as unknown as ReturnType<NonNullable<AuthRuntime['tasks']>>),
    checkDirectory = vi.fn(async () => {}),
    operationalError = vi.fn();
  const runtime: AuthRuntime = {
    tasks,
    appOrigin: 'https://app.example.invalid',
    absoluteMs: 28800000,
    clock: () => now,
    flows: new LoginFlowStore(
      { create: vi.fn(), consume: async () => false },
      randomBytes(32),
      () => now,
    ),
    oidc: { begin: vi.fn(), finish: vi.fn() },
    sessions: () => sessions,
    admit: async () => ({ id: actor, displayName: 'Synthetic' }),
    profile: async () => null,
    checkDirectory,
    auditFailure: vi.fn(),
    operationalError,
  };
  const request = (
    method = 'GET',
    body?: unknown,
    options: { token?: boolean; csrf?: boolean; origin?: string } = {},
  ) =>
    new Request(runtime.appOrigin + '/api/v1/projects/' + project + '/tasks/' + task, {
      method,
      headers: {
        ...(options.token === false ? {} : { cookie: '__Host-asserta_sid=' + token }),
        origin: options.origin ?? runtime.appOrigin,
        ...(options.csrf === false ? {} : { 'x-asserta-csrf': csrfForSession(token) }),
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return {
    runtime,
    service,
    tasks,
    checkDirectory,
    operationalError,
    request,
    handlers: createTaskHandlers(async () => runtime),
  };
}
describe('AP-014.1 HTTP authority, schemas and errors', () => {
  it('reads with validated identity, Graph and no-store', async () => {
    const f = fixture(),
      r = await f.handlers.handle(f.request(), 'list', project);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(f.tasks).toHaveBeenCalledWith(actor, expect.any(String));
    expect(f.checkDirectory).toHaveBeenCalledWith(actor, expect.any(Number), expect.any(String));
  });
  it('missing cookie401 and failed Graph503 never reach task service', async () => {
    const f = fixture();
    expect(
      (await f.handlers.handle(f.request('GET', undefined, { token: false }), 'list', project))
        .status,
    ).toBe(401);
    f.checkDirectory.mockRejectedValueOnce(new Error('private-error'));
    expect((await f.handlers.handle(f.request(), 'list', project)).status).toBe(503);
    expect(f.tasks).not.toHaveBeenCalled();
  });
  it.each([{ csrf: false }, { origin: 'https://foreign.example.invalid' }])(
    'mutations require origin/CSRF %j',
    async (options) => {
      const f = fixture();
      expect(
        (
          await f.handlers.handle(
            f.request('PATCH', { expectedRevision: 1, progress: 20 }, options),
            'patch',
            project,
            task,
          )
        ).status,
      ).toBe(403);
      expect(f.service.patch).not.toHaveBeenCalled();
    },
  );
  it('passes only explicit patch fields and current project revision', async () => {
    const f = fixture();
    expect(
      (
        await f.handlers.handle(
          f.request('PATCH', {
            expectedRevision: 1,
            responsibleUserId: null,
            collaboratorIds: [],
            description: null,
          }),
          'patch',
          project,
          task,
        )
      ).status,
    ).toBe(200);
    expect(f.service.patch).toHaveBeenCalledWith(project, task, 1, {
      responsibleUserId: null,
      collaboratorIds: [],
      description: null,
    });
  });
  it.each([
    'computedStart',
    'computedEndExclusive',
    'inputHash',
    'actorId',
    'orgId',
    'projectId',
    'id',
    'kind',
    'sortKey',
    'parentId',
    'role',
    'requiresPreview',
    'capabilityOverrides',
  ])('rejects forged %s', async (field) => {
    const f = fixture();
    expect(
      (
        await f.handlers.handle(
          f.request('PATCH', { expectedRevision: 1, progress: 20, [field]: actor }),
          'patch',
          project,
          task,
        )
      ).status,
    ).toBe(400);
    expect(f.service.patch).not.toHaveBeenCalled();
  });
  it.each([
    {},
    { progress: 20 },
    { expectedRevision: 1 },
    { expectedRevision: 0, progress: 20 },
    { expectedRevision: 1, progress: 1.5 },
    { expectedRevision: 1, estimatedEffortMinutes: -1 },
    { expectedRevision: 1, collaboratorIds: [actor, actor] },
  ])('rejects invalid patch %j', async (body) => {
    const f = fixture();
    expect((await f.handlers.handle(f.request('PATCH', body), 'patch', project, task)).status).toBe(
      400,
    );
    expect(f.service.patch).not.toHaveBeenCalled();
  });
  it('move uses explicit target/position and never accepts a computed key', async () => {
    const f = fixture();
    expect(
      (
        await f.handlers.handle(
          f.request('POST', { expectedRevision: 1, parentId: null, beforeId: null }),
          'move',
          project,
          task,
        )
      ).status,
    ).toBe(200);
    expect(f.service.move).toHaveBeenCalledWith(project, task, 1, null, null);
    expect(
      (
        await f.handlers.handle(
          f.request('POST', { expectedRevision: 1, parentId: null, beforeId: null, sortKey: 'V' }),
          'move',
          project,
          task,
        )
      ).status,
    ).toBe(400);
  });
  it.each([403, 404, 409, 422] as const)(
    'preserves service status %i without exception contents',
    async (status) => {
      const f = fixture();
      f.service.get.mockRejectedValueOnce(new TaskServiceError(status, 'SAFE_CODE'));
      const r = await f.handlers.handle(f.request(), 'get', project, task);
      expect(r.status).toBe(status);
      expect(await r.json()).toMatchObject({
        code: 'SAFE_CODE',
        correlationId: expect.any(String),
      });
    },
  );
  it('bad UUID, oversized body and unsupported method cannot mutate', async () => {
    const f = fixture();
    expect((await f.handlers.handle(f.request(), 'get', project, 'invalid')).status).toBe(400);
    expect(
      (
        await f.handlers.handle(
          f.request('PATCH', { expectedRevision: 1, description: 'x'.repeat(20000) }),
          'patch',
          project,
          task,
        )
      ).status,
    ).toBe(400);
    expect((await f.handlers.handle(f.request(), 'patch', project, task)).status).toBe(405);
    expect(f.service.patch).not.toHaveBeenCalled();
  });
  it('unknown error is sanitized503', async () => {
    const f = fixture();
    f.service.get.mockRejectedValueOnce(new Error('private-error-body'));
    const r = await f.handlers.handle(f.request(), 'get', project, task);
    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain('private-error-body');
  });
});

it('AP-014 UUID aliases normalize before lookup and collaborator duplicate checking', async () => {
  const f = fixture(),
    upper = 'ABCDEF12-3456-4789-8ABC-DEF012345678',
    lower = upper.toLowerCase();
  expect((await f.handlers.handle(f.request(), 'get', upper, task)).status).toBe(200);
  expect(f.service.get).toHaveBeenCalledWith(lower, task);
  expect(
    (
      await f.handlers.handle(
        f.request('PATCH', { expectedRevision: 1, responsibleUserId: upper }),
        'patch',
        project,
        task,
      )
    ).status,
  ).toBe(200);
  expect(f.service.patch).toHaveBeenCalledWith(project, task, 1, { responsibleUserId: lower });
  expect(
    (
      await f.handlers.handle(
        f.request('PATCH', { expectedRevision: 1, collaboratorIds: [upper, lower] }),
        'patch',
        project,
        task,
      )
    ).status,
  ).toBe(400);
});
