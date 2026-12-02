import { test, expect } from '@playwright/test';
// El webServer de este proyecto suministra una clave AUTH_ desconocida: falla cerrado,
// nunca activa el proveedor ni consulta un tenant. No es un interruptor de simulador.
test('produccion sin configuracion valida no admite identidad de cabecera/query ni mock', async ({
  request,
}) => {
  for (const path of [
    '/api/v1/auth/login?mock=1&userId=synthetic',
    '/api/v1/auth/callback?code=synthetic&state=synthetic',
    '/api/v1/me?mock=1',
  ]) {
    const response = await request.get(path, {
      headers: { 'x-asserta-user': 'synthetic', 'x-user-id': 'synthetic' },
    });
    expect(response.status()).toBe(503);
    expect(response.headers()['cache-control']).toBe('no-store');
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe('AUTHENTICATION_UNAVAILABLE');
    expect(response.headers()['set-cookie'] ?? '').not.toContain('__Host-asserta_sid=');
  }
});
test('logout solo acepta POST bajo /api/v1', async ({ request }) => {
  expect((await request.get('/api/v1/auth/logout')).status()).toBe(405);
});
