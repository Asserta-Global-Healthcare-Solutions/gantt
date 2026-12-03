import { sid } from '../../packages/database/src/seeds/synthetic.ts';
import { test, expect } from '@playwright/test';
import type { Page, APIRequestContext } from '@playwright/test';
const origin = 'http://localhost:3102';
const initial = Date.UTC(2026, 11, 1);
async function control(request: APIRequestContext, values: Record<string, unknown>) {
  expect((await request.post('/__fixture/control', { data: values })).status()).toBe(204);
}
async function login(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Entrar sintetico' }).click();
  await expect(page).toHaveURL(origin + '/');
}
test.beforeEach(async ({ request }) => {
  expect((await request.post('/__fixture/reset')).status()).toBe(204);
});
test('ST-03: login PKCE, cookie Secure/HttpOnly, perfil minimo y logout CSRF', async ({ page }) => {
  await login(page);
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name === '__Host-asserta_sid');
  expect(session).toBeDefined();
  expect(session?.secure).toBe(true);
  expect(session?.httpOnly).toBe(true);
  expect(session?.sameSite).toBe('Lax');
  expect(session?.path).toBe('/');
  expect(cookies.find((c) => c.name === '__Host-asserta_login')).toBeUndefined();
  expect(await page.evaluate(() => document.cookie)).not.toContain('__Host-asserta_sid');
  const me = await page.request.get('/api/v1/me');
  expect(me.status()).toBe(200);
  expect(me.headers()['cache-control']).toBe('no-store');
  const profile = (await me.json()) as {
    user: { id: string; displayName: string };
    csrfToken: string;
  };
  expect(Object.keys(profile.user).sort()).toEqual(['displayName', 'id']);
  expect(
    (
      await page.request.post('/api/v1/auth/logout', {
        headers: { origin, 'x-asserta-csrf': profile.csrfToken },
      })
    ).status(),
  ).toBe(204);
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
});
for (const tokenCase of [
  'bad_signature',
  'wrong_tenant',
  'wrong_nonce',
  'unassigned',
  'guest_claim',
])
  test('ST-02: rechaza ' + tokenCase, async ({ page, request }) => {
    await control(request, { tokenCase });
    await page.goto('/');
    const response = page.waitForResponse((r) => r.url().includes('/api/v1/auth/callback'));
    await page.getByRole('link', { name: 'Entrar sintetico' }).click();
    expect((await response).status()).toBe(401);
    expect(
      (await page.context().cookies()).find((c) => c.name === '__Host-asserta_sid'),
    ).toBeUndefined();
  });
test('ST-03: no reutiliza ID anterior al login ni callback ya consumido', async ({ page }) => {
  const fixed = 'a'.repeat(43);
  await page.context().addCookies([
    {
      name: '__Host-asserta_sid',
      value: fixed,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'Lax',
    },
  ]);
  const callbackRequest = page.waitForRequest(
    (request) => new URL(request.url()).pathname === '/api/v1/auth/callback',
  );
  await login(page);
  const captured = await callbackRequest;
  const callback = captured.url();
  const cookie = (await captured.allHeaders()).cookie ?? '';
  expect(cookie).toContain('__Host-asserta_login=');
  expect(
    (await page.context().cookies()).find((c) => c.name === '__Host-asserta_sid')?.value,
  ).not.toBe(fixed);
  const before = (await (await page.request.get('/__fixture/evidence')).json()) as {
    sessions: number;
  };
  expect((await page.request.get(callback, { headers: { cookie } })).status()).toBe(401);
  const after = (await (await page.request.get('/__fixture/evidence')).json()) as {
    sessions: number;
  };
  expect(after.sessions).toBe(before.sessions);
});
test('ST-03: detecta baja Graph al llegar a 15 minutos y bloquea siguiente peticion', async ({
  page,
  request,
}) => {
  await login(page);
  await control(request, { enabled: false, advance: 899999 });
  expect((await page.request.get('/api/v1/me')).status()).toBe(200);
  await control(request, { advance: 1 });
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
});
test('ST-03: signInSessionsValidFromDateTime invalida sesiones anteriores', async ({
  page,
  request,
}) => {
  await login(page);
  await control(request, { validFrom: initial + 1, advance: 900000 });
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
});
test('ST-03: Graph caido con politica fail_closed deniega acceso', async ({ page, request }) => {
  await login(page);
  await control(request, { status: 503, advance: 900000 });
  expect((await page.request.get('/api/v1/me')).status()).toBe(503);
});
test('ST-03: gracia acotada alerta y termina a los 30 minutos, sin nuevo login', async ({
  page,
  request,
}) => {
  await login(page);
  await control(request, { mode: 'bounded_grace', status: 503, advance: 900000 });
  expect((await page.request.get('/api/v1/me')).status()).toBe(200);
  const evidence = (await (await request.get('/__fixture/evidence')).json()) as { alerts: number };
  expect(evidence.alerts).toBeGreaterThan(0);
  await control(request, { advance: 900000 });
  expect((await page.request.get('/api/v1/me')).status()).toBe(503);
  await page.goto('/');
  const response = page.waitForResponse((r) => r.url().includes('/api/v1/auth/callback'));
  await page.getByRole('link', { name: 'Entrar sintetico' }).click();
  expect((await response).status()).toBe(503);
});
test('ST-03: caducidad de inactividad a los 30 minutos', async ({ page, request }) => {
  await login(page);
  await control(request, { advance: 1800000 });
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
});
test('ST-03: ocho horas absolutas aunque haya actividad continua', async ({ page, request }) => {
  await login(page);
  for (let n = 0; n < 31; n++) {
    await control(request, { advance: 900000 });
    expect((await page.request.get('/api/v1/me')).status()).toBe(200);
  }
  await control(request, { advance: 900000 });
  expect((await page.request.get('/api/v1/me')).status()).toBe(401);
});

// Product handlers + real repositories behind synthetic OIDC/Graph, not a production bypass.
test('AP-013: authenticated project lifecycle, membership and revision conflicts over HTTP', async ({
  page,
}) => {
  await login(page);
  const me = (await (await page.request.get('/api/v1/me')).json()) as { csrfToken: string };
  const headers = { origin, 'x-asserta-csrf': me.csrfToken };
  const body = {
    code: 'HTTP-' + Date.now(),
    name: 'Proyecto sintetico HTTP',
    visibility: 'restricted',
    startDate: '2026-11-30',
    calendarVersionId: sid('calver', 1),
  };
  const created = await page.request.post('/api/v1/projects', { headers, data: body });
  expect(created.status()).toBe(201);
  const project = (await created.json()) as { id: string; revision: number };
  const path = '/api/v1/projects/' + project.id;
  expect((await page.request.get(path)).status()).toBe(200);
  expect(
    (
      await page.request.patch(path, {
        headers,
        data: { expectedRevision: 1, name: 'Proyecto editado' },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.patch(path, {
        headers,
        data: { expectedRevision: 1, name: 'Revision obsoleta' },
      })
    ).status(),
  ).toBe(409);
  const member = '00000002-0000-4000-8000-000000000007';
  expect(
    (
      await page.request.put(path + '/members', {
        headers,
        data: { expectedRevision: 2, userId: member, role: 'member' },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.delete(path + '/members/' + member, {
        headers,
        data: { expectedRevision: 3 },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.post(path + '/archive', { headers, data: { expectedRevision: 4 } })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.patch(path, { headers, data: { expectedRevision: 5, name: 'Prohibido' } })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post(path + '/restore', { headers, data: { expectedRevision: 5 } })
    ).status(),
  ).toBe(200);
});
test('AP-013: HTTP rejects forged actor, owner role and missing CSRF; unknown project404', async ({
  page,
}) => {
  await login(page);
  const me = (await (await page.request.get('/api/v1/me')).json()) as { csrfToken: string };
  const headers = { origin, 'x-asserta-csrf': me.csrfToken };
  const body = {
    code: 'BAD-' + Date.now(),
    name: 'Synthetic',
    visibility: 'restricted',
    startDate: '2026-11-30',
    calendarVersionId: sid('calver', 1),
  };
  expect((await page.request.post('/api/v1/projects', { data: body })).status()).toBe(403);
  expect(
    (
      await page.request.post('/api/v1/projects', {
        headers,
        data: { ...body, createdBy: '00000002-0000-4000-8000-000000000001' },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await page.request.put('/api/v1/projects/00000007-0000-4000-8000-000000000001/members', {
        headers,
        data: {
          expectedRevision: 1,
          userId: '00000002-0000-4000-8000-000000000007',
          role: 'owner',
        },
      })
    ).status(),
  ).toBe(400);
  expect(
    (await page.request.get('/api/v1/projects/ffffffff-ffff-4fff-8fff-ffffffffffff')).status(),
  ).toBe(404);
});
