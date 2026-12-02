import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createAuthHandlers } from './handlers.ts';
import type { AuthRuntime } from './handlers.ts';
import { LoginFlowStore } from './login-flow.ts';
import { AuthenticationError, SessionService, csrfForSession, hashSessionId } from './session.ts';
import type { SessionRecord, SessionRepository } from './session.ts';
import { GraphUnavailableError } from './graph.ts';
function setup() {
  const now = Date.UTC(2026, 11, 1);
  const rows = new Map<string, SessionRecord>();
  const repository: SessionRepository = {
    find: async (id) => rows.get(id) ?? null,
    createReplacing: async (row, previous) => {
      if (previous && rows.has(previous))
        rows.set(previous, { ...(rows.get(previous) as SessionRecord), revokedAt: now });
      rows.set(row.idHash, row);
    },
    touchActive: async (id) => {
      const row = rows.get(id);
      return !!row && row.revokedAt === null && row.userActive;
    },
    revoke: async (id) => {
      const row = rows.get(id);
      if (row) rows.set(id, { ...row, revokedAt: now });
    },
    revokeAll: async (userId) => {
      for (const [id, row] of rows)
        if (row.userId === userId) rows.set(id, { ...row, revokedAt: now });
    },
  };
  const sessions = new SessionService(
    repository,
    { absoluteMs: 28800000, idleMs: 1800000 },
    () => now,
  );
  const attempts = new Set<string>();
  const flows = new LoginFlowStore(
    {
      create: async (id) => {
        attempts.add(id);
      },
      consume: async (id) => attempts.delete(id),
    },
    randomBytes(32),
    () => now,
  );
  const values = {
    state: randomBytes(32).toString('base64url'),
    nonce: randomBytes(32).toString('base64url'),
    verifier: randomBytes(32).toString('base64url'),
  };
  const runtime: AuthRuntime = {
    appOrigin: 'https://app.example.invalid',
    absoluteMs: 28800000,
    clock: () => now,
    flows,
    oidc: {
      begin: async () => ({ url: new URL('https://issuer.example.invalid/authorize'), values }),
      finish: async () => ({ tenantId: 'synthetic-tenant', objectId: 'synthetic-oid' }),
    },
    sessions: () => sessions,
    admit: vi.fn(async () => ({ id: 'synthetic-user', displayName: 'Usuario sintetico' })),
    profile: async (id) => ({ id, displayName: 'Usuario sintetico' }),
    checkDirectory: vi.fn(async () => {}),
    auditFailure: vi.fn(async () => {}),
    operationalError: vi.fn(),
  };
  return { runtime, handlers: createAuthHandlers(async () => runtime), sessions, rows, values };
}
function req(path: string, cookie?: string, method = 'GET', extra: Record<string, string> = {}) {
  return new Request('https://app.example.invalid' + path, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...extra },
  });
}
describe('transporte auth sin tokens del proveedor ni identidad de cabecera', () => {
  it('login/callback crea cookie propia segura, me minimo y logout CSRF', async () => {
    const a = setup();
    const login = await a.handlers.login(req('/api/v1/auth/login'));
    expect(login.status).toBe(302);
    const flowCookie = login.headers.getSetCookie()[0]?.split(';')[0] as string;
    const callback = await a.handlers.callback(
      req('/api/v1/auth/callback?state=' + a.values.state + '&code=synthetic', flowCookie),
    );
    expect(callback.status).toBe(303);
    const sid = callback.headers
      .getSetCookie()
      .find((c) => c.startsWith('__Host-asserta_sid='))
      ?.split(';')[0] as string;
    expect(sid).toBeTruthy();
    expect(callback.headers.get('cache-control')).toBe('no-store');
    const me = await a.handlers.me(req('/api/v1/me', sid));
    expect(me.status).toBe(200);
    const profile = (await me.json()) as {
      user: { id: string; displayName: string };
      csrfToken: string;
    };
    expect(profile.user).toEqual({ id: 'synthetic-user', displayName: 'Usuario sintetico' });
    const logout = await a.handlers.logout(
      req('/api/v1/auth/logout', sid, 'POST', {
        origin: a.runtime.appOrigin,
        'x-asserta-csrf': profile.csrfToken,
      }),
    );
    expect(logout.status).toBe(204);
    expect((await a.handlers.me(req('/api/v1/me', sid))).status).toBe(401);
  });
  it('usuario no habilitado no obtiene sesion y deja DENY', async () => {
    const a = setup();
    a.runtime.admit = async () => {
      throw new AuthenticationError('UNAUTHENTICATED');
    };
    const f = await a.runtime.flows.begin(a.values);
    const response = await a.handlers.callback(
      req('/api/v1/auth/callback?state=' + a.values.state, f.cookie),
    );
    expect(response.status).toBe(401);
    expect(a.rows.size).toBe(0);
    expect(a.runtime.auditFailure).toHaveBeenCalledWith(expect.any(String), 'DENY');
  });
  it('caida Graph no crea sesion ni se anuncia como exito', async () => {
    const a = setup();
    a.runtime.admit = async () => {
      throw new GraphUnavailableError();
    };
    const f = await a.runtime.flows.begin(a.values);
    const r = await a.handlers.callback(
      req('/api/v1/auth/callback?state=' + a.values.state, f.cookie),
    );
    expect(r.status).toBe(503);
    expect(a.rows.size).toBe(0);
    expect(a.runtime.auditFailure).toHaveBeenCalledWith(expect.any(String), 'ERROR');
  });
  it('callback repetido no crea una segunda sesion', async () => {
    const a = setup();
    const f = await a.runtime.flows.begin(a.values);
    const callback = req('/api/v1/auth/callback?state=' + a.values.state, f.cookie);
    expect((await a.handlers.callback(callback)).status).toBe(303);
    expect((await a.handlers.callback(callback)).status).toBe(401);
    expect(a.rows.size).toBe(1);
  });
  it('logout de origen ajeno no revoca ni borra cookie', async () => {
    const a = setup();
    const token = await a.sessions.issue('synthetic-user', null);
    const r = await a.handlers.logout(
      req('/api/v1/auth/logout', '__Host-asserta_sid=' + token, 'POST', {
        origin: 'https://evil.example.invalid',
        'x-asserta-csrf': csrfForSession(token),
      }),
    );
    expect(r.status).toBe(403);
    expect(r.headers.getSetCookie()).toEqual([]);
    expect(a.rows.get(hashSessionId(token))?.revokedAt).toBeNull();
  });
  it('cabeceras de usuario y bandera mock nunca autentican', async () => {
    const a = setup();
    const r = await a.handlers.me(
      req('/api/v1/me?mock=1', undefined, 'GET', {
        'x-user-id': 'synthetic-user',
        'x-asserta-user': 'synthetic-user',
      }),
    );
    expect(r.status).toBe(401);
    const disabled = createAuthHandlers(async () => null);
    expect((await disabled.me(req('/api/v1/me'))).status).toBe(503);
    expect((await disabled.login(req('/api/v1/auth/login'))).status).toBe(503);
  });
  it('fallo de auditoria se expone como 503 y error operativo sanitizado', async () => {
    const a = setup();
    a.runtime.auditFailure = async () => {
      throw new Error('synthetic audit unavailable');
    };
    const r = await a.handlers.callback(req('/api/v1/auth/callback?state=invalid'));
    expect(r.status).toBe(503);
    expect(a.runtime.operationalError).toHaveBeenCalledWith(
      'AUTH_AUDIT_FAILED',
      expect.any(String),
    );
    expect(await r.text()).not.toContain('synthetic audit unavailable');
  });
});
