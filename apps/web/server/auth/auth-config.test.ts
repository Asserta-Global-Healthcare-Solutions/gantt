import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseAuthConfiguration } from './auth-config.ts';
function valid() {
  return {
    APP_BASE_URL: 'https://app.example.invalid',
    DATABASE_APP_URL: 'postgresql://asserta_app:synthetic@127.0.0.1:55432/asserta',
    AUTH_OIDC_TENANT_ID: '22222222-2222-4222-8222-222222222222',
    AUTH_OIDC_CLIENT_ID: '11111111-1111-4111-8111-111111111111',
    AUTH_OIDC_CLIENT_SECRET: 'synthetic-secret',
    AUTH_LOGIN_KEY_HEX: randomBytes(32).toString('hex'),
    AUTH_SESSION_ABSOLUTE_SECONDS: '28800',
    AUTH_SESSION_IDLE_SECONDS: '1800',
    AUTH_GRAPH_INTERVAL_SECONDS: '900',
    AUTH_GRAPH_OUTAGE_POLICY: 'fail_closed',
  };
}
describe('configuracion real sin defaults ni bypass de simulador', () => {
  it('sin configuracion no activa autenticacion', () => {
    expect(parseAuthConfiguration({ PATH: 'unrelated' })).toBeNull();
  });
  it('acepta configuracion explicita y no inventa politica de gracia', () => {
    const c = parseAuthConfiguration(valid());
    expect(c?.AUTH_GRAPH_OUTAGE_POLICY).toBe('fail_closed');
    expect(c?.AUTH_GRAPH_GRACE_SECONDS).toBeUndefined();
  });
  it.each(['AUTH_MOCK', 'AUTH_TEST_USER', 'AUTH_BYPASS'])(
    'rechaza %s incluso junto con configuracion completa',
    (name) => {
      expect(() => parseAuthConfiguration({ ...valid(), [name]: '1' })).toThrow();
    },
  );
  it.each([
    { APP_BASE_URL: 'http://localhost:3000' },
    { APP_BASE_URL: 'https://evil@example.invalid' },
    { DATABASE_APP_URL: 'postgresql://asserta_migrator:synthetic@127.0.0.1/asserta' },
    { AUTH_SESSION_ABSOLUTE_SECONDS: '28801' },
    { AUTH_SESSION_IDLE_SECONDS: '1801' },
    { AUTH_GRAPH_INTERVAL_SECONDS: '901' },
    { AUTH_GRAPH_OUTAGE_POLICY: 'default' },
    { AUTH_GRAPH_OUTAGE_POLICY: 'bounded_grace' },
    { AUTH_GRAPH_GRACE_SECONDS: '1800' },
    { AUTH_LOGIN_KEY_HEX: 'invalid' },
  ])('rechaza configuracion insegura/incompleta: %o', (patch) => {
    expect(() => parseAuthConfiguration({ ...valid(), ...patch })).toThrow();
  });
  it('gracia requiere seleccion y limite explicitos', () => {
    expect(
      parseAuthConfiguration({
        ...valid(),
        AUTH_GRAPH_OUTAGE_POLICY: 'bounded_grace',
        AUTH_GRAPH_GRACE_SECONDS: '1800',
      })?.AUTH_GRAPH_GRACE_SECONDS,
    ).toBe(1800);
  });
});
