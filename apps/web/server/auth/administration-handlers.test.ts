import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { describe, expect, it, vi } from 'vitest';
import { AdministrationError } from '@asserta/database/auth';
import { createAdministrationHandlers } from './administration-handlers.ts';
import type { AuthRuntime } from './handlers.ts';
import { LoginFlowStore } from './login-flow.ts';
import { SessionService, csrfForSession, hashSessionId } from './session.ts';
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
    listUsers: vi.fn(async () => [
      {
        id: target,
        tid: actor,
        oid: target,
        displayName: 'Synthetic',
        upn: 'synthetic@example.invalid',
        active: true,
      },
    ]),
    upsertUser: vi.fn(async () => ({ id: target })),
    setUserActive: vi.fn(async () => ({ id: target, active: false })),
    revokeUserSessions: vi.fn(async () => {}),
    listTeams: vi.fn(async () => []),
    createTeam: vi.fn(async () => ({ id: target })),
    renameTeam: vi.fn(async () => ({ id: target })),
    addTeamMember: vi.fn(async () => {}),
    removeTeamMember: vi.fn(async () => {}),
  };
  const administration = vi.fn(() => service),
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
    administration,
  };
  const handlers = createAdministrationHandlers(async () => runtime);
  const request = (
    method = 'GET',
    body?: unknown,
    options: { csrf?: boolean; token?: boolean; origin?: string } = {},
  ) =>
    new Request(runtime.appOrigin + '/api/v1/admin/users', {
      method,
      headers: {
        ...(options.token === false ? {} : { cookie: '__Host-asserta_sid=' + token }),
        origin: options.origin ?? runtime.appOrigin,
        ...(options.csrf === false ? {} : { 'x-asserta-csrf': csrfForSession(token) }),
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return { handlers, request, service, administration, checkDirectory, runtime };
}
describe('AP-010 HTTP: autoridad server-side, esquemas y CSRF', () => {
  it('configuracion invalida devuelve indisponibilidad 503, no entrada de cliente 400', async () => {
    const handlers = createAdministrationHandlers(async () => {
      z.string().parse(undefined);
      return null;
    });
    const response = await handlers.handle(
      new Request('https://app.example.invalid/api/v1/admin/users'),
      'listUsers',
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'ADMINISTRATION_UNAVAILABLE' });
  });
  it('deriva actor de sesion validada, revalida Graph y no cachea listado', async () => {
    const f = fixture(),
      r = await f.handlers.handle(f.request(), 'listUsers');
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(f.administration).toHaveBeenCalledWith(actor, expect.any(String));
    expect(f.checkDirectory).toHaveBeenCalledWith(actor, expect.any(Number), expect.any(String));
    expect(f.service.listUsers).toHaveBeenCalledOnce();
  });
  it('sin cookie no llega al servicio', async () => {
    const f = fixture();
    expect(
      (await f.handlers.handle(f.request('GET', undefined, { token: false }), 'listUsers')).status,
    ).toBe(401);
    expect(f.administration).not.toHaveBeenCalled();
  });
  it('Graph caido impide invocar administracion', async () => {
    const f = fixture();
    f.checkDirectory.mockRejectedValueOnce(new Error('Synthetic outage'));
    expect((await f.handlers.handle(f.request(), 'listUsers')).status).toBe(503);
    expect(f.administration).not.toHaveBeenCalled();
  });
  for (const options of [{ csrf: false }, { origin: 'https://foreign.example.invalid' }])
    it('mutacion sin Origin/CSRF valido no toca servicio ' + JSON.stringify(options), async () => {
      const f = fixture();
      expect(
        (
          await f.handlers.handle(
            f.request('PATCH', { active: false }, options),
            'setUserActive',
            target,
          )
        ).status,
      ).toBe(403);
      expect(f.service.setUserActive).not.toHaveBeenCalled();
    });
  it('baja valida usa solo destino UUID y active', async () => {
    const f = fixture();
    expect(
      (await f.handlers.handle(f.request('PATCH', { active: false }), 'setUserActive', target))
        .status,
    ).toBe(200);
    expect(f.service.setUserActive).toHaveBeenCalledWith(target, false);
  });
  it('rechaza actor/tid/approvedBy/flags inesperados en JSON', async () => {
    const f = fixture();
    for (const extra of [
      { actorId: actor },
      { tid: actor },
      { approvedBy: actor },
      { isAdmin: true },
    ]) {
      expect(
        (
          await f.handlers.handle(
            f.request('POST', {
              oid: target,
              displayName: 'Synthetic',
              upn: 'synthetic@example.invalid',
              ...extra,
            }),
            'upsertUser',
          )
        ).status,
      ).toBe(400);
    }
    expect(f.service.upsertUser).not.toHaveBeenCalled();
  });
  it('limita body y valida UUID sin ejecutar escritura', async () => {
    const f = fixture();
    expect(
      (
        await f.handlers.handle(
          f.request('POST', {
            oid: target,
            displayName: 'a'.repeat(5000),
            upn: 'synthetic@example.invalid',
          }),
          'upsertUser',
        )
      ).status,
    ).toBe(400);
    expect(
      (await f.handlers.handle(f.request('PATCH', { active: false }), 'setUserActive', 'invalid'))
        .status,
    ).toBe(400);
    expect(f.service.upsertUser).not.toHaveBeenCalled();
    expect(f.service.setUserActive).not.toHaveBeenCalled();
  });
  it('metodo incorrecto no resuelve runtime', async () => {
    const resolve = vi.fn(async () => null);
    const h = createAdministrationHandlers(resolve);
    expect(
      (
        await h.handle(
          new Request('https://app.example.invalid', { method: 'GET' }),
          'setUserActive',
          target,
        )
      ).status,
    ).toBe(405);
    expect(resolve).not.toHaveBeenCalled();
  });
  for (const code of [
    'FORBIDDEN',
    'LAST_ADMIN',
    'NOT_FOUND',
    'TEAM_HAS_GRANTS',
    'TEAM_NAME_CONFLICT',
  ] as const)
    it('publica error de dominio ' + code, async () => {
      const f = fixture();
      f.service.listUsers.mockRejectedValueOnce(new AdministrationError(code));
      expect((await f.handlers.handle(f.request(), 'listUsers')).status).toBe(
        code === 'FORBIDDEN' ? 403 : code === 'NOT_FOUND' ? 404 : 409,
      );
    });
  it('no filtra errores SQL ni detalles de infraestructura', async () => {
    const f = fixture();
    f.service.listUsers.mockRejectedValueOnce(new Error('sensitive-synthetic-detail'));
    const r = await f.handlers.handle(f.request(), 'listUsers');
    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain('sensitive-synthetic-detail');
    expect(f.runtime.operationalError).toHaveBeenCalledWith(
      'ADMINISTRATION_UNAVAILABLE',
      expect.any(String),
    );
  });
});
