import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LoginFlowStore, LOGIN_COOKIE, LOGIN_LIFETIME_MS, clearLoginCookie } from './login-flow.ts';
import type { LoginAttemptRepository } from './login-flow.ts';
class TestAttempts implements LoginAttemptRepository {
  rows = new Map<string, { expiresAt: number; spent: boolean }>();
  async create(idHash: string, _createdAt: number, expiresAt: number) {
    this.rows.set(idHash, { expiresAt, spent: false });
  }
  async consume(idHash: string, now: number) {
    const row = this.rows.get(idHash);
    if (!row || row.spent || now >= row.expiresAt) return false;
    row.spent = true;
    return true;
  }
}
const values = () => ({
  state: randomBytes(32).toString('base64url'),
  nonce: randomBytes(32).toString('base64url'),
  verifier: randomBytes(32).toString('base64url'),
});
function setup() {
  let now = Date.UTC(2026, 11, 1);
  const repository = new TestAttempts();
  const key = randomBytes(32);
  const store = new LoginFlowStore(repository, key, () => now);
  return { store, repository, key, advance: (ms: number) => (now += ms) };
}
describe('intento OIDC cifrado y de un uso', () => {
  it('solo hash en BD, cookie sin valores PKCE visibles y atributos __Host', async () => {
    const a = setup();
    const v = values();
    const { cookie, flow } = await a.store.begin(v);
    expect(cookie).toContain(`${LOGIN_COOKIE}=`);
    expect(cookie).toContain('Secure; HttpOnly; SameSite=Lax');
    expect(cookie).not.toContain('Domain');
    for (const secret of [flow.id, v.verifier, v.nonce, v.state])
      expect(cookie).not.toContain(secret);
    expect(JSON.stringify([...a.repository.rows])).not.toContain(flow.id);
    expect(await a.store.consume(cookie, flow.state)).toEqual(flow);
    await expect(a.store.consume(cookie, flow.state)).rejects.toThrow('LOGIN_FLOW_REJECTED');
    expect(clearLoginCookie()).toContain('Max-Age=0');
  });
  it('estado incorrecto no consume el intento legitimo', async () => {
    const a = setup();
    const f = await a.store.begin(values());
    await expect(a.store.consume(f.cookie, 'x'.repeat(43))).rejects.toThrow();
    await expect(a.store.consume(f.cookie, f.flow.state)).resolves.toEqual(f.flow);
  });
  it('caduca exactamente a cinco minutos y falla con reloj anterior', async () => {
    const a = setup();
    const f = await a.store.begin(values());
    a.advance(LOGIN_LIFETIME_MS);
    await expect(a.store.consume(f.cookie, f.flow.state)).rejects.toThrow();
    const b = setup();
    const g = await b.store.begin(values());
    b.advance(-1);
    await expect(b.store.consume(g.cookie, g.flow.state)).rejects.toThrow();
  });
  it('cookie alterada, clave diferente, cookie duplicada y ausente fallan cerrados', async () => {
    const a = setup();
    const f = await a.store.begin(values());
    const damaged = f.cookie.replace(`${LOGIN_COOKIE}=`, `${LOGIN_COOKIE}=Z`);
    await expect(a.store.consume(damaged, f.flow.state)).rejects.toThrow();
    await expect(
      new LoginFlowStore(a.repository, randomBytes(32), () => f.flow.createdAt).consume(
        f.cookie,
        f.flow.state,
      ),
    ).rejects.toThrow();
    await expect(a.store.consume(`${f.cookie}; ${f.cookie}`, f.flow.state)).rejects.toThrow();
    await expect(a.store.consume(null, f.flow.state)).rejects.toThrow();
  });
  it('error del repositorio se propaga, sin ocultar una caida de BD', async () => {
    const a = setup();
    const f = await a.store.begin(values());
    a.repository.consume = async () => {
      throw new Error('synthetic database unavailable');
    };
    await expect(a.store.consume(f.cookie, f.flow.state)).rejects.toThrow(
      'synthetic database unavailable',
    );
  });
  it('clave no valida se rechaza al construir', () => {
    expect(() => new LoginFlowStore(new TestAttempts(), new Uint8Array(31), () => 0)).toThrow();
  });
});
