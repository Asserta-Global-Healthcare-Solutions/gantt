import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { ProjectServiceError } from '@asserta/database/projects';
import { createProjectHandlers } from './handlers.ts';
import type { AuthRuntime } from '../auth/handlers.ts';
import { SessionService, csrfForSession, hashSessionId } from '../auth/session.ts';
import { LoginFlowStore } from '../auth/login-flow.ts';
const actor = '11111111-1111-4111-8111-111111111111',
  target = '22222222-2222-4222-8222-222222222222';
const createBody = {
  code: 'SYN',
  name: 'Synthetic',
  visibility: 'restricted',
  startDate: '2026-11-30',
  calendarVersionId: target,
};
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
    list: vi.fn(async () => []),
    get: vi.fn(async () => ({ id: target })),
    create: vi.fn(async () => ({ id: target, revision: 1 })),
    patch: vi.fn(async () => ({ id: target, revision: 2 })),
    setArchived: vi.fn(async () => ({ id: target, revision: 2 })),
    members: vi.fn(async () => []),
    changeMember: vi.fn(async () => ({ id: target, revision: 2 })),
    transferOwnership: vi.fn(async () => ({ id: target, revision: 2 })),
  };
  const projects = vi.fn(
      () => service as unknown as ReturnType<NonNullable<AuthRuntime['projects']>>,
    ),
    checkDirectory = vi.fn(async () => {}),
    operationalError = vi.fn();
  const runtime: AuthRuntime = {
    projects,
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
    new Request(runtime.appOrigin + '/api/v1/projects', {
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
    projects,
    checkDirectory,
    operationalError,
    request,
    handlers: createProjectHandlers(async () => runtime),
  };
}
describe('AP-013 HTTP session authority and strict input', () => {
  it('derives actor from validated session, checks Graph and returns no-store', async () => {
    const f = fixture(),
      r = await f.handlers.handle(f.request(), 'list');
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(f.projects).toHaveBeenCalledWith(actor, expect.any(String));
    expect(f.checkDirectory).toHaveBeenCalledWith(actor, expect.any(Number), expect.any(String));
  });
  it('missing session401 and Graph failure503 never invoke project service', async () => {
    const f = fixture();
    expect(
      (await f.handlers.handle(f.request('GET', undefined, { token: false }), 'list')).status,
    ).toBe(401);
    f.checkDirectory.mockRejectedValueOnce(new Error('private-error'));
    expect((await f.handlers.handle(f.request(), 'list')).status).toBe(503);
    expect(f.projects).not.toHaveBeenCalled();
  });
  it.each([{ csrf: false }, { origin: 'https://foreign.example.invalid' }])(
    'mutations require origin and CSRF %j',
    async (options) => {
      const f = fixture();
      expect(
        (await f.handlers.handle(f.request('POST', createBody, options), 'create')).status,
      ).toBe(403);
      expect(f.service.create).not.toHaveBeenCalled();
    },
  );
  it('creates only whitelisted fields and responds201', async () => {
    const f = fixture(),
      r = await f.handlers.handle(f.request('POST', createBody), 'create');
    expect(r.status).toBe(201);
    expect(f.service.create).toHaveBeenCalledWith(createBody);
  });
  it.each([
    'actorId',
    'orgId',
    'createdBy',
    'approvedBy',
    'origin',
    'capabilityOverrides',
    'revision',
    'archivedAt',
  ])('rejects forged %s on creation', async (field) => {
    const f = fixture(),
      r = await f.handlers.handle(f.request('POST', { ...createBody, [field]: actor }), 'create');
    expect(r.status).toBe(400);
    expect(f.service.create).not.toHaveBeenCalled();
  });
  it.each([
    {},
    { name: 'x' },
    { name: 'x', expectedRevision: 0 },
    { name: 'x', expectedRevision: 1.5 },
    { name: 'x', expectedRevision: 1, extra: true },
  ])('strict revision/patch envelope %j', async (body) => {
    const f = fixture();
    expect((await f.handlers.handle(f.request('PATCH', body), 'patch', target)).status).toBe(400);
    expect(f.service.patch).not.toHaveBeenCalled();
  });
  it('P27 carries explicit null and omits no choice; unknown replacement fields rejected', async () => {
    const f = fixture();
    expect(
      (
        await f.handlers.handle(
          f.request('DELETE', { expectedRevision: 2, responsibleReplacement: { userId: null } }),
          'removeMember',
          target,
          actor,
        )
      ).status,
    ).toBe(200);
    expect(f.service.changeMember).toHaveBeenCalledWith(
      target,
      { expectedRevision: 2, responsibleReplacement: { userId: null }, userId: actor },
      true,
    );
    expect(
      (
        await f.handlers.handle(
          f.request('DELETE', {
            expectedRevision: 2,
            responsibleReplacement: { userId: null, approvedBy: actor },
          }),
          'removeMember',
          target,
          actor,
        )
      ).status,
    ).toBe(400);
  });
  it('ordinary membership cannot grant owner or special capabilities', async () => {
    const f = fixture();
    for (const extra of [{ role: 'owner' }, { capabilityOverrides: ['financial.read'] }])
      expect(
        (
          await f.handlers.handle(
            f.request('PUT', { expectedRevision: 1, userId: actor, role: 'viewer', ...extra }),
            'changeMember',
            target,
          )
        ).status,
      ).toBe(400);
    expect(f.service.changeMember).not.toHaveBeenCalled();
  });
  it.each([403, 404, 409, 422] as const)(
    'domain status %i remains visible with correlation',
    async (status) => {
      const f = fixture();
      f.service.get.mockRejectedValueOnce(new ProjectServiceError(status, 'SAFE_CODE'));
      const r = await f.handlers.handle(f.request(), 'get', target);
      expect(r.status).toBe(status);
      expect(await r.json()).toMatchObject({
        code: 'SAFE_CODE',
        correlationId: expect.any(String),
      });
    },
  );
  it('malformed/large JSON and invalid UUIDs cannot reach mutation', async () => {
    const f = fixture();
    expect((await f.handlers.handle(f.request(), 'get', 'invalid')).status).toBe(400);
    expect(
      (
        await f.handlers.handle(
          new Request(f.runtime.appOrigin, {
            method: 'POST',
            headers: {
              cookie: f.request().headers.get('cookie')!,
              origin: f.runtime.appOrigin,
              'x-asserta-csrf': f.request().headers.get('x-asserta-csrf')!,
              'content-type': 'application/json',
            },
            body: '{',
          }),
          'create',
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await f.handlers.handle(
          f.request('POST', { ...createBody, name: 'x'.repeat(5000) }),
          'create',
        )
      ).status,
    ).toBe(400);
    expect(f.service.create).not.toHaveBeenCalled();
  });
  it('unknown errors cannot leak into response and unsupported method405', async () => {
    const f = fixture();
    f.service.get.mockRejectedValueOnce(new Error('private-exception'));
    const r = await f.handlers.handle(f.request(), 'get', target);
    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain('private-exception');
    expect((await f.handlers.handle(f.request(), 'create')).status).toBe(405);
  });
});
