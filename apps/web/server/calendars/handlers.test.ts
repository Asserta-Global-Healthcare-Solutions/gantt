import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { CalendarError } from '@asserta/database/calendars';
import { z } from 'zod';
import { createCalendarHandlers } from './handlers.ts';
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
    list: vi.fn(async () => []),
    get: vi.fn(async () => ({ id: target, name: 'Synthetic', versions: [] })),
    getVersion: vi.fn(async () => ({
      calendarId: target,
      id: actor,
      version: 1,
      timezone: 'Europe/Madrid',
      weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
      createdBy: actor,
      createdAt: new Date(now),
      exceptions: [],
    })),
    create: vi.fn(async () => ({ calendarId: target, id: actor, version: 1 })),
    publish: vi.fn(async () => ({ calendarId: target, id: actor, version: 2 })),
  };
  const calendars = vi.fn(() => service),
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
    calendars,
  };
  const handlers = createCalendarHandlers(async () => runtime);
  const request = (
    method = 'GET',
    body?: unknown,
    options: { csrf?: boolean; token?: boolean; origin?: string } = {},
  ) =>
    new Request(runtime.appOrigin + '/api/v1/admin/calendars', {
      method,
      headers: {
        ...(options.token === false ? {} : { cookie: '__Host-asserta_sid=' + token }),
        origin: options.origin ?? runtime.appOrigin,
        ...(options.csrf === false ? {} : { 'x-asserta-csrf': csrfForSession(token) }),
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { handlers, request, service, calendars, checkDirectory, runtime };
}

describe('calendar HTTP authentication and dispatch', () => {
  it('classifies invalid server configuration as503 rather than client400', async () => {
    const f = fixture();
    const handlers = createCalendarHandlers(async () => {
      z.object({ required: z.string() }).parse({});
      return f.runtime;
    });
    expect((await handlers.handle(f.request(), 'list')).status).toBe(503);
  });
  it('uses session actor and Graph check, never a body identity', async () => {
    const f = fixture();
    expect((await f.handlers.handle(f.request('POST', {}), 'create')).status).toBe(201);
    expect(f.calendars).toHaveBeenCalledWith(actor, expect.any(String));
    expect(f.checkDirectory).toHaveBeenCalledWith(actor, expect.any(Number), expect.any(String));
    expect(f.service.create).toHaveBeenCalledWith({});
  });
  it.each(['list', 'get', 'getVersion', 'create', 'publish'] as const)(
    'rejects anonymous %s',
    async (operation) => {
      const f = fixture();
      const method = operation === 'create' || operation === 'publish' ? 'POST' : 'GET';
      expect(
        (
          await f.handlers.handle(
            f.request(method, method === 'POST' ? {} : undefined, { token: false }),
            operation,
            target,
            actor,
          )
        ).status,
      ).toBe(401);
      expect(f.calendars).not.toHaveBeenCalled();
    },
  );
  it.each([{ csrf: false }, { origin: 'https://other.invalid' }])(
    'rejects CSRF %j',
    async (options) => {
      const f = fixture();
      expect((await f.handlers.handle(f.request('POST', {}, options), 'create')).status).toBe(403);
      expect(f.service.create).not.toHaveBeenCalled();
    },
  );
  it('rejects bad IDs and wrong methods before dispatch', async () => {
    const f = fixture();
    expect((await f.handlers.handle(f.request(), 'get', 'bad')).status).toBe(400);
    expect((await f.handlers.handle(f.request(), 'create')).status).toBe(405);
    expect(f.service.get).not.toHaveBeenCalled();
  });
  it('routes all reads and publication with private responses', async () => {
    const f = fixture();
    for (const operation of ['list', 'get', 'getVersion'] as const) {
      const response = await f.handlers.handle(f.request(), operation, target, actor);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('vary')).toBe('Cookie');
    }
    expect(f.service.getVersion).toHaveBeenCalledWith(target, actor);
    expect((await f.handlers.handle(f.request('POST', {}), 'publish', target)).status).toBe(201);
    expect(f.service.publish).toHaveBeenCalledWith(target, {});
  });
  it.each([400, 403, 404, 409] as const)('preserves service status %s', async (status) => {
    const f = fixture();
    f.service.list.mockRejectedValueOnce(new CalendarError(status, 'SAFE_CODE'));
    const response = await f.handlers.handle(f.request(), 'list');
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code: 'SAFE_CODE' });
  });
  it('fails closed on Graph or infrastructure error without details', async () => {
    const f = fixture();
    f.checkDirectory.mockRejectedValueOnce(new Error('private detail'));
    const response = await f.handlers.handle(f.request(), 'list');
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('private detail');
    expect(f.calendars).not.toHaveBeenCalled();
  });
  it('limits chunked body and rejects invalid JSON / media types', async () => {
    const f = fixture();
    for (const body of ['{', JSON.stringify('x'.repeat(1048576))]) {
      const original = f.request('POST', {});
      expect((await f.handlers.handle(new Request(original, { body }), 'create')).status).toBe(400);
    }
    const original = f.request('POST', {});
    const headers = new Headers(original.headers);
    headers.set('content-type', 'text/plain');
    expect((await f.handlers.handle(new Request(original, { headers }), 'create')).status).toBe(
      400,
    );
    expect(f.service.create).not.toHaveBeenCalled();
  });
});
