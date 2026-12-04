import { test, expect } from '@playwright/test';

test('AP-021 production plan routes fail closed without configuration and reject spoofed identity', async ({
  request,
}) => {
  for (const operation of ['preview', 'commit']) {
    const response = await request.post(
      '/api/v1/projects/11111111-1111-4111-8111-111111111111/plan/' + operation,
      { headers: { 'x-user-id': 'synthetic', 'x-role': 'owner' }, data: {} },
    );
    expect(response.status()).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'PLAN_UNAVAILABLE' });
    expect(response.headers()['cache-control']).toBe('no-store');
  }
});

test('AP-017.1: production calendar routes fail closed without valid configuration', async ({
  request,
}) => {
  const base = '/api/v1/admin/calendars';
  const id = '11111111-1111-4111-8111-111111111111';
  for (const [method, path] of [
    ['GET', base],
    ['POST', base],
    ['GET', `${base}/${id}`],
    ['POST', `${base}/${id}/versions`],
    ['GET', `${base}/${id}/versions/${id}`],
  ] as const) {
    const response = await request.fetch(path, {
      method,
      headers: { 'x-user-id': id, 'x-role': 'platform.admin' },
      ...(method === 'POST' ? { data: {} } : {}),
    });
    expect(response.status()).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'CALENDARS_UNAVAILABLE' });
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(response.headers()['set-cookie'] ?? '').not.toContain('__Host-asserta_sid=');
  }
});
// El webServer de este proyecto suministra una clave AUTH_ desconocida: falla cerrado,
// nunca activa el proveedor ni consulta un tenant. No es un interruptor de simulador.
test('produccion sin configuracion valida no admite identidad de cabecera/query ni mock', async ({
  request,
}) => {
  for (const path of [
    '/api/v1/auth/login?mock=1&userId=synthetic',
    '/api/v1/auth/callback?code=synthetic&state=synthetic',
    '/api/v1/me?mock=1',
    '/api/v1/admin/users?mock=1',
    '/api/v1/admin/teams?mock=1',
  ]) {
    const response = await request.get(path, {
      headers: { 'x-asserta-user': 'synthetic', 'x-user-id': 'synthetic' },
    });
    expect(response.status()).toBe(503);
    expect(response.headers()['cache-control']).toBe('no-store');
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe(
      path.startsWith('/api/v1/admin/')
        ? 'ADMINISTRATION_UNAVAILABLE'
        : 'AUTHENTICATION_UNAVAILABLE',
    );
    expect(response.headers()['set-cookie'] ?? '').not.toContain('__Host-asserta_sid=');
  }
});
test('logout solo acepta POST bajo /api/v1', async ({ request }) => {
  expect((await request.get('/api/v1/auth/logout')).status()).toBe(405);
});

test('AP-013: production project routes cannot authenticate spoofed identity without configuration', async ({
  request,
}) => {
  for (const path of [
    '/api/v1/projects',
    '/api/v1/projects/11111111-1111-4111-8111-111111111111',
    '/api/v1/projects/11111111-1111-4111-8111-111111111111/members',
    '/api/v1/projects/11111111-1111-4111-8111-111111111111/tasks',
    '/api/v1/projects/11111111-1111-4111-8111-111111111111/tasks/22222222-2222-4222-8222-222222222222',
  ]) {
    const response = await request.get(path, {
      headers: { 'x-user-id': '11111111-1111-4111-8111-111111111111', 'x-role': 'owner' },
    });
    expect(response.status()).toBe(503);
    expect(response.headers()['cache-control']).toBe('no-store');
  }
});

test('AP-015a home fails closed without configuration and ignores spoofed identities', async ({
  request,
}) => {
  const response = await request.get('/api/v1/me/home?userId=synthetic', {
    headers: { 'x-user-id': 'synthetic', 'x-role': 'platform.admin' },
  });
  expect(response.status()).toBe(503);
  expect(await response.json()).toMatchObject({ code: 'HOME_UNAVAILABLE' });
  expect(response.headers()['cache-control']).toBe('no-store');
});
