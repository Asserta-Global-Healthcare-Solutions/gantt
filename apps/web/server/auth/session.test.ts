import { describe, expect, it } from 'vitest';
import {
  SessionService,
  checkMutationCsrf,
  csrfForSession,
  expiredSessionCookie,
  hashSessionId,
  readSessionCookie,
  sessionCookie,
} from './session.ts';
import type { SessionRecord, SessionRepository } from './session.ts';

/** Almacen SOLO DE PRUEBAS; no se exporta ni se importa desde composicion de produccion. */
class TestSessions implements SessionRepository {
  rows = new Map<string, SessionRecord>();
  revokedDuringTouch = false;
  async find(id: string) {
    return this.rows.get(id) ?? null;
  }
  async createReplacing(row: SessionRecord, previous: string | null) {
    if (previous) await this.revoke(previous, row.createdAt);
    this.rows.set(row.idHash, row);
  }
  async touchActive(id: string, now: number) {
    const row = this.rows.get(id);
    if (!row || row.revokedAt !== null || !row.userActive || this.revokedDuringTouch) return false;
    this.rows.set(id, { ...row, lastSeenAt: now });
    return true;
  }
  async revoke(id: string, now: number) {
    const row = this.rows.get(id);
    if (row) this.rows.set(id, { ...row, revokedAt: now });
  }
  async revokeAll(userId: string, now: number) {
    for (const [id, row] of this.rows) if (row.userId === userId) await this.revoke(id, now);
  }
}
const HOUR = 60 * 60 * 1000;
function setup() {
  let time = Date.UTC(2026, 11, 1);
  const repository = new TestSessions();
  const service = new SessionService(
    repository,
    { absoluteMs: 8 * HOUR, idleMs: HOUR / 2 },
    () => time,
  );
  return { repository, service, advance: (ms: number) => (time += ms) };
}
describe('AP-009.1 sesiones opacas (base ST-03)', () => {
  it('genera 256 bits y solo persiste SHA-256; identidad de usuario independiente del email', async () => {
    const { service, repository } = setup();
    const token = await service.issue('usuario-sintetico-1', null);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(token).toHaveLength(43);
    expect([...repository.rows.keys()]).toEqual([hashSessionId(token)]);
    expect(JSON.stringify([...repository.rows.values()])).not.toContain(token);
    expect((await service.validate(token)).userId).toBe('usuario-sintetico-1');
  });
  it('rota el identificador de login y revoca el anterior en la misma operacion del puerto', async () => {
    const { service } = setup();
    const old = await service.issue('usuario-1', null);
    const next = await service.issue('usuario-1', old);
    expect(next).not.toBe(old);
    await expect(service.validate(old)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(service.validate(next)).resolves.toMatchObject({ userId: 'usuario-1' });
  });
  it('revoca todas las sesiones del usuario, conservando las de otro usuario', async () => {
    const { service } = setup();
    const a = await service.issue('usuario-1', null);
    const b = await service.issue('usuario-1', null);
    const c = await service.issue('usuario-2', null);
    await service.revokeAll('usuario-1');
    await expect(service.validate(a)).rejects.toThrow();
    await expect(service.validate(b)).rejects.toThrow();
    await expect(service.validate(c)).resolves.toMatchObject({ userId: 'usuario-2' });
  });
  it('a los 30 minutos exactos sin actividad rechaza y revoca', async () => {
    const { service, advance } = setup();
    const token = await service.issue('usuario-1', null);
    advance(HOUR / 2);
    await expect(service.validate(token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
  it('8 horas absolutas prevalecen aunque haya actividad continua', async () => {
    const { service, advance } = setup();
    const token = await service.issue('usuario-1', null);
    for (let i = 0; i < 31; i++) {
      advance(HOUR / 4);
      await service.validate(token);
    }
    advance(HOUR / 4);
    await expect(service.validate(token)).rejects.toThrow();
  });
  it('antes del limite de inactividad permite y renueva lastSeen', async () => {
    const { service, advance } = setup();
    const token = await service.issue('usuario-1', null);
    advance(HOUR / 2 - 1);
    await service.validate(token);
    advance(HOUR / 2 - 1);
    await expect(service.validate(token)).resolves.toBeDefined();
  });
  it('baja local se comprueba de nuevo en cada validacion', async () => {
    const { service, repository } = setup();
    const token = await service.issue('usuario-1', null);
    await service.validate(token);
    const hash = hashSessionId(token);
    repository.rows.set(hash, {
      ...(repository.rows.get(hash) as SessionRecord),
      userActive: false,
    });
    await expect(service.validate(token)).rejects.toThrow();
  });
  it('revocacion concurrente durante touch no resucita la sesion', async () => {
    const { service, repository } = setup();
    const token = await service.issue('usuario-1', null);
    repository.revokedDuringTouch = true;
    await expect(service.validate(token)).rejects.toThrow();
  });
  it.each([null, '', 'abc', 'x'.repeat(44), '%'.repeat(43)])(
    'rechaza ID invalido %s',
    async (value) => {
      await expect(setup().service.validate(value)).rejects.toMatchObject({
        code: 'UNAUTHENTICATED',
      });
    },
  );
  it('ID de formato valido desconocido no autentica', async () => {
    await expect(setup().service.validate('x'.repeat(43))).rejects.toThrow();
  });
  it('rechaza reloj que retrocede y parametros no explicitos', async () => {
    const { service, advance } = setup();
    const token = await service.issue('usuario-1', null);
    advance(-1);
    await expect(service.validate(token)).rejects.toThrow();
    expect(
      () => new SessionService(new TestSessions(), { absoluteMs: 1, idleMs: 2 }, () => 0),
    ).toThrow();
    expect(
      () => new SessionService(new TestSessions(), { absoluteMs: 0, idleMs: 0 }, () => 0),
    ).toThrow();
  });
});
describe('cookie y CSRF de sesion', () => {
  const token = 'a'.repeat(43);
  it('cookie __Host exacta, sin Domain y borrado con mismos atributos', () => {
    expect(sessionCookie(token, 28800)).toBe(
      `__Host-asserta_sid=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=28800`,
    );
    expect(expiredSessionCookie()).toBe(
      '__Host-asserta_sid=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0',
    );
    expect(sessionCookie(token, 1)).not.toContain('Domain');
    expect(() => sessionCookie('invalid', 1)).toThrow();
  });
  it('lectura estricta y rechazo de cookies duplicadas', () => {
    expect(readSessionCookie(`other=ok; __Host-asserta_sid=${token}`)).toBe(token);
    expect(
      readSessionCookie(`__Host-asserta_sid=${token}; __Host-asserta_sid=${token}`),
    ).toBeNull();
    expect(readSessionCookie(null)).toBeNull();
    expect(readSessionCookie('__Host-asserta_sid=invalid')).toBeNull();
  });
  const request = (origin: string | null, csrf: string | null, site = 'same-origin') => {
    const headers: Record<string, string> = { 'sec-fetch-site': site };
    if (origin) headers['origin'] = origin;
    if (csrf) headers['x-asserta-csrf'] = csrf;
    return new Request('https://app.example.invalid/api/v1/auth/logout', {
      method: 'POST',
      headers,
    });
  };
  it('acepta token sincronizador y Origin exacto', () => {
    expect(() =>
      checkMutationCsrf(
        request('https://app.example.invalid', csrfForSession(token)),
        token,
        'https://app.example.invalid',
      ),
    ).not.toThrow();
    expect(csrfForSession(token)).not.toBe(csrfForSession('b'.repeat(43)));
  });
  it.each([
    [null, csrfForSession(token), 'same-origin'],
    ['https://evil.example.invalid', csrfForSession(token), 'same-origin'],
    ['https://app.example.invalid', null, 'same-origin'],
    ['https://app.example.invalid', 'x'.repeat(43), 'same-origin'],
    ['https://app.example.invalid', csrfForSession(token), 'cross-site'],
  ])('rechaza Origin/token/site: %s %s %s', (origin, csrf, site) => {
    expect(() =>
      checkMutationCsrf(
        request(origin, csrf, site as string),
        token,
        'https://app.example.invalid',
      ),
    ).toThrow('CSRF_REJECTED');
  });
});

it('conserva el instante de autenticacion anterior a Graph para revocacion y limite absoluto', async () => {
  const { service, repository, advance } = setup();
  const authenticatedAt = Date.UTC(2026, 11, 1);
  advance(5000);
  const token = await service.issue('usuario-1', null, authenticatedAt);
  const row = repository.rows.get(hashSessionId(token));
  expect(row?.createdAt).toBe(authenticatedAt);
  expect(row?.lastSeenAt).toBe(authenticatedAt + 5000);
  expect(row?.expiresAt).toBe(authenticatedAt + 8 * HOUR);
  await expect(service.issue('usuario-1', null, authenticatedAt + 6000)).rejects.toThrow();
});
