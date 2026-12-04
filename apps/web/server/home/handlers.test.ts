import { randomBytes } from 'node:crypto';
import { describe, it, expect, vi } from 'vitest';
import { createHomeHandlers } from './handlers.ts';
import type { AuthRuntime } from '../auth/handlers.ts';
import { AuthenticationError, SessionService, hashSessionId } from '../auth/session.ts';
import { HomeServiceError } from '@asserta/database/home';
function fixture() {
  const token = randomBytes(32).toString('base64url'),
    now = Date.UTC(2026, 11, 4),
    actor = '11111111-1111-4111-8111-111111111111';
  let revoked = false;
  const sessions = new SessionService(
    {
      find: async (hash) =>
        hash === hashSessionId(token)
          ? {
              idHash: hash,
              userId: actor,
              createdAt: now,
              lastSeenAt: now,
              expiresAt: now + 3600000,
              revokedAt: revoked ? now : null,
              userActive: true,
            }
          : null,
      createReplacing: vi.fn(),
      touchActive: async () => true,
      revoke: vi.fn(),
      revokeAll: vi.fn(),
    },
    { absoluteMs: 3600000, idleMs: 1800000 },
    () => now,
  );
  const get = vi.fn(async () => ({ synthetic: true })),
    home = vi.fn(() => ({ get })),
    checkDirectory = vi.fn(async () => {}),
    operationalError = vi.fn();
  const runtime = {
    sessions: () => sessions,
    home,
    checkDirectory,
    operationalError,
  } as unknown as AuthRuntime;
  const handler = createHomeHandlers(async () => runtime),
    request = (query = '', valid = true) =>
      new Request('https://app.example.invalid/api/v1/me/home' + query, {
        headers: {
          ...(valid ? { cookie: '__Host-asserta_sid=' + token } : {}),
          'x-user-id': 'spoofed',
          'x-role': 'platform.admin',
        },
      });
  return {
    handler,
    request,
    home,
    get,
    checkDirectory,
    operationalError,
    actor,
    revoke: () => {
      revoked = true;
    },
  };
}
describe('AP-015a home HTTP authority', () => {
  it('derives actor from opaque session, checks directory, normalizes query and forbids cache', async () => {
    const f = fixture(),
      r = await f.handler.get(f.request('?q=Test&status=all'));
    expect(r.status).toBe(200);
    expect(f.home).toHaveBeenCalledWith(f.actor);
    expect(f.get).toHaveBeenCalledWith({ q: 'Test', status: 'all' });
    expect(f.checkDirectory).toHaveBeenCalledWith(f.actor, expect.any(Number), expect.any(String));
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(r.headers.get('vary')).toBe('Cookie');
  });
  it('missing/revoked session never reads content, including spoofed identity', async () => {
    const f = fixture();
    expect((await f.handler.get(f.request('', false))).status).toBe(401);
    f.revoke();
    expect((await f.handler.get(f.request())).status).toBe(401);
    expect(f.home).not.toHaveBeenCalled();
  });
  it.each([
    '?userId=synthetic',
    '?status=blocked',
    '?q=a&q=b',
    '?status=open&status=all',
    '?q=' + 'a'.repeat(121),
  ])('rejects unknown, duplicate or invalid input %s', async (query) => {
    const f = fixture();
    expect((await f.handler.get(f.request(query))).status).toBe(400);
    expect(f.get).not.toHaveBeenCalled();
  });
  it('directory revocation and outage both stop reads without leaking internals', async () => {
    const f = fixture();
    for (const [error, status] of [
      [new AuthenticationError('UNAUTHENTICATED'), 401],
      [new Error('private-detail'), 503],
    ] as const) {
      f.checkDirectory.mockRejectedValueOnce(error);
      const r = await f.handler.get(f.request());
      expect(r.status).toBe(status);
      expect(await r.text()).not.toContain('private-detail');
    }
    expect(f.home).not.toHaveBeenCalled();
  });
  it('service rejection and unavailable configuration fail closed', async () => {
    const f = fixture();
    f.get.mockRejectedValueOnce(new HomeServiceError(401, 'UNAUTHENTICATED'));
    expect((await f.handler.get(f.request())).status).toBe(401);
    expect((await createHomeHandlers(async () => null).get(f.request())).status).toBe(503);
    expect(
      (await f.handler.get(new Request('https://app.example.invalid', { method: 'POST' }))).status,
    ).toBe(405);
  });
});
