import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { PlanServiceError } from '@asserta/database/plan';
import { z } from 'zod';
import { createPlanHandlers } from './handlers.ts';
import type { AuthRuntime } from '../auth/handlers.ts';
import { LoginFlowStore } from '../auth/login-flow.ts';
import { SessionService, csrfForSession, hashSessionId } from '../auth/session.ts';
const actor = '11111111-1111-4111-8111-111111111111',
  target = '22222222-2222-4222-8222-222222222222';
function fixture() {
  const now = Date.UTC(2026, 11, 1),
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
    preview: vi.fn(async () => ({
      projectId: target,
      revision: 1,
      calendarVersionId: target,
      today: '2026-12-03',
      input: {
        project: { startDate: '2026-11-30', timezone: 'UTC' },
        calendar: { weekdayMinutes: [480, 480, 480, 480, 480, 0, 0] },
        tasks: [],
        dependencies: [],
        engineVersion: '1.1.1',
        today: '2026-12-03',
      },
      snapshot: {
        stage: 'rollup' as const,
        engineVersion: '1.1.1',
        inputHash: 'a'.repeat(64),
        projectFinishIdx: 0,
        tasks: [],
        conflicts: [],
        newConflicts: [],
        warnings: [],
      },
      snapshotHash: 'b'.repeat(64),
      previewToken: 'signed',
      impact: [],
    })),
    commit: vi.fn(async () => ({
      projectId: target,
      revision: 2,
      inputHash: 'a'.repeat(64),
      snapshotHash: 'b'.repeat(64),
    })),
  };
  const plans = vi.fn(() => service),
    checkDirectory = vi.fn(async () => {});
  const runtime: AuthRuntime = {
    appOrigin: 'https://app.example.invalid',
    absoluteMs: 28800000,
    clock: () => now,
    flows: new LoginFlowStore(
      { create: vi.fn(), consume: async () => false },
      randomBytes(32),
      () => now,
    ),
    oidc: {
      begin: async () => {
        throw new Error('Unused');
      },
      finish: async () => {
        throw new Error('Unused');
      },
    },
    sessions: () => sessions,
    admit: async () => ({ id: actor, displayName: 'Synthetic' }),
    profile: async () => null,
    checkDirectory,
    auditFailure: vi.fn(),
    operationalError: vi.fn(),
    plans,
  };
  const handlers = createPlanHandlers(async () => runtime);
  const request = (
    method = 'GET',
    body?: unknown,
    options: { csrf?: boolean; token?: boolean; origin?: string } = {},
  ) =>
    new Request(runtime.appOrigin + '/api/v1/projects/' + target + '/plan/preview', {
      method,
      headers: {
        ...(options.token === false ? {} : { cookie: '__Host-asserta_sid=' + token }),
        origin: options.origin ?? runtime.appOrigin,
        ...(options.csrf === false ? {} : { 'x-asserta-csrf': csrfForSession(token) }),
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { handlers, request, service, plans, checkDirectory, runtime };
}

const previewBody = () => ({ expectedRevision: 1, change: { tasks: [], dependencies: [] } });
const commitBody = () => ({ ...previewBody(), previewToken: 'signed', acknowledgedConflicts: [] });
describe('AP-021 HTTP trust boundary', () => {
  it('uses session actor, directory revalidation, closed schema and private responses', async () => {
    const f = fixture(),
      response = await f.handlers.handle(f.request('POST', previewBody()), 'preview', target);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(f.plans).toHaveBeenCalledWith(actor, expect.any(String));
    expect(f.checkDirectory).toHaveBeenCalled();
    expect(f.service.preview).toHaveBeenCalledWith(
      target,
      1,
      { tasks: [], dependencies: [] },
      undefined,
    );
  });
  it('requires Idempotency-Key only for commit and passes acknowledgement tuples', async () => {
    const f = fixture(),
      request = f.request('POST', commitBody());
    expect((await f.handlers.handle(request, 'commit', target)).status).toBe(400);
    const valid = f.request('POST', commitBody()),
      headers = new Headers(valid.headers);
    headers.set('idempotency-key', 'synthetic-key');
    expect(
      (await f.handlers.handle(new Request(valid, { headers }), 'commit', target)).status,
    ).toBe(200);
    expect(f.service.commit).toHaveBeenCalledWith(
      target,
      1,
      { tasks: [], dependencies: [] },
      'signed',
      [],
      'synthetic-key',
    );
  });
  it.each(['preview', 'commit'] as const)('rejects anonymous %s', async (operation) => {
    const f = fixture();
    expect(
      (
        await f.handlers.handle(
          f.request('POST', previewBody(), { token: false }),
          operation,
          target,
        )
      ).status,
    ).toBe(401);
    expect(f.plans).not.toHaveBeenCalled();
  });
  it.each([{ csrf: false }, { origin: 'https://other.invalid' }])(
    'rejects CSRF %j',
    async (options) => {
      const f = fixture();
      expect(
        (await f.handlers.handle(f.request('POST', previewBody(), options), 'preview', target))
          .status,
      ).toBe(403);
      expect(f.plans).not.toHaveBeenCalled();
    },
  );
  it.each([
    { actorId: actor },
    { snapshot: {} },
    { expectedRevision: 0 },
    { today: '2026-01-01' },
    { change: { tasks: [], dependencies: [], permissions: ['owner'] } },
  ])('rejects forbidden request %j', async (extra) => {
    const f = fixture();
    expect(
      (
        await f.handlers.handle(
          f.request('POST', { ...previewBody(), ...extra }),
          'preview',
          target,
        )
      ).status,
    ).toBe(400);
    expect(f.service.preview).not.toHaveBeenCalled();
  });
  it('fails closed on invalid server config, Graph and unknown infrastructure errors', async () => {
    const f = fixture(),
      bad = createPlanHandlers(async () => {
        z.object({ secret: z.string() }).parse({});
        return f.runtime;
      });
    expect((await bad.handle(f.request('POST', previewBody()), 'preview', target)).status).toBe(
      503,
    );
    f.checkDirectory.mockRejectedValueOnce(new Error('private-detail'));
    const response = await f.handlers.handle(f.request('POST', previewBody()), 'preview', target);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('private-detail');
    expect(f.plans).not.toHaveBeenCalled();
  });
  it.each([400, 403, 404, 409, 422] as const)('preserves safe service status%s', async (status) => {
    const f = fixture();
    f.service.preview.mockRejectedValueOnce(new PlanServiceError(status, 'SAFE_CODE'));
    const response = await f.handlers.handle(f.request('POST', previewBody()), 'preview', target);
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code: 'SAFE_CODE' });
  });
  it('rejects wrong methods, invalid IDs and streaming bodies over1MiB', async () => {
    const f = fixture();
    expect((await f.handlers.handle(f.request(), 'preview', target)).status).toBe(405);
    expect(
      (await f.handlers.handle(f.request('POST', previewBody()), 'preview', 'invalid')).status,
    ).toBe(400);
    for (const body of ['{', JSON.stringify('x'.repeat(1048576))]) {
      expect(
        (await f.handlers.handle(new Request(f.request('POST', {}), { body }), 'preview', target))
          .status,
      ).toBe(400);
    }
    const original = f.request('POST', {}),
      headers = new Headers(original.headers);
    headers.set('content-type', 'text/plain');
    expect(
      (await f.handlers.handle(new Request(original, { headers }), 'preview', target)).status,
    ).toBe(400);
    expect(f.service.preview).not.toHaveBeenCalled();
  });
});
