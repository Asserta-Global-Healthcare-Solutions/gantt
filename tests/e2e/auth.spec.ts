import { sid } from '../../packages/database/src/seeds/synthetic.ts';
import { randomUUID } from 'node:crypto';
import { schedulePlan } from '../../packages/scheduling-engine/src/index.ts';
import type { ProjectInput, SchedulingPlan } from '../../packages/scheduling-engine/src/index.ts';
import { planHash } from '../../apps/web/server/plan/receipt.ts';
import { test, expect } from '@playwright/test';
import type { Page, APIRequestContext } from '@playwright/test';
const origin = 'http://localhost:3102';
const initial = Date.UTC(2026, 11, 1);

test('AP-021: OIDC/Graph session previews, acknowledges manual conflict and commits/replays atomically over HTTP', async ({
  page,
}) => {
  await login(page);
  const me = (await (await page.request.get('/api/v1/me')).json()) as { csrfToken: string },
    headers = { origin, 'x-asserta-csrf': me.csrfToken };
  const created = await page.request.post('/api/v1/projects', {
    headers,
    data: {
      code: 'PLAN-' + randomUUID().slice(0, 8),
      name: 'Synthetic plan HTTP',
      visibility: 'restricted',
      startDate: '2026-11-30',
      calendarVersionId: sid('calver', 1),
    },
  });
  expect(created.status()).toBe(201);
  const p = (await created.json()) as { id: string };
  const a = randomUUID(),
    b = randomUUID(),
    ab = randomUUID(),
    path = '/api/v1/projects/' + p.id + '/plan';
  const change = {
    tasks: [
      {
        type: 'create',
        id: a,
        parentId: null,
        beforeId: null,
        input: { kind: 'task', name: 'A', durationDays: 2, estimatedEffortMinutes: 120 },
      },
      {
        type: 'create',
        id: b,
        parentId: null,
        beforeId: null,
        input: {
          kind: 'task',
          name: 'Manual',
          durationDays: 2,
          scheduleMode: 'manual',
          fixedStart: '2026-11-30',
        },
      },
    ],
    dependencies: [
      {
        type: 'put',
        dependency: { id: ab, predecessorId: a, successorId: b, type: 'FS', lagDays: 0 },
      },
    ],
  };
  expect(
    (
      await page.request.post(path + '/preview', { data: { expectedRevision: 1, change } })
    ).status(),
  ).toBe(403);
  const previewResponse = await page.request.post(path + '/preview', {
    headers,
    data: { expectedRevision: 1, change },
  });
  expect(previewResponse.status()).toBe(200);
  const preview = (await previewResponse.json()) as {
    input: ProjectInput;
    snapshot: SchedulingPlan;
    snapshotHash: string;
    previewToken: string;
  };
  const independentlyRun = schedulePlan(preview.input);
  expect(independentlyRun.ok).toBe(true);
  if (!independentlyRun.ok) throw new Error('Expected valid shared engine input');
  expect(independentlyRun.plan).toEqual(preview.snapshot);
  expect(planHash(independentlyRun.plan)).toBe(preview.snapshotHash);
  expect(
    (await (await page.request.get('/api/v1/projects/' + p.id + '/tasks')).json()).tasks,
  ).toHaveLength(0);
  const body = {
      expectedRevision: 1,
      change,
      previewToken: preview.previewToken,
      acknowledgedConflicts: [] as { dependencyId: string; kind: string }[],
    },
    key = randomUUID(),
    commitHeaders = { ...headers, 'idempotency-key': key };
  expect(
    (await page.request.post(path + '/commit', { headers: commitHeaders, data: body })).status(),
  ).toBe(422);
  body.acknowledgedConflicts = [{ dependencyId: ab, kind: 'MANUAL' }];
  const committed = await page.request.post(path + '/commit', {
    headers: commitHeaders,
    data: body,
  });
  expect(committed.status()).toBe(200);
  const result = await committed.json();
  expect(result).toMatchObject({
    revision: 2,
    inputHash: preview.snapshot.inputHash,
    snapshotHash: preview.snapshotHash,
  });
  const replay = await page.request.post(path + '/commit', { headers: commitHeaders, data: body });
  expect(replay.status()).toBe(200);
  expect(await replay.json()).toEqual(result);
  const after = await (await page.request.get('/api/v1/projects/' + p.id + '/tasks')).json();
  expect(after.tasks).toHaveLength(2);
  expect(after.conflicts).toMatchObject([{ dependencyId: ab, kind: 'MANUAL', acknowledged: true }]);
  expect(
    (
      await page.request.post(path + '/commit', {
        headers: { ...headers, 'idempotency-key': randomUUID() },
        data: body,
      })
    ).status(),
  ).toBe(409);
});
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

test('AP-014.1: task metadata HTTP preserves facts/effort and gates group impact behind preview', async ({
  page,
}) => {
  await login(page);
  const me = (await (await page.request.get('/api/v1/me')).json()) as { csrfToken: string },
    headers = { origin, 'x-asserta-csrf': me.csrfToken };
  const project = sid('project', 1),
    task = sid('task', 3),
    path = '/api/v1/projects/' + project + '/tasks/' + task;
  const before = (await (await page.request.get(path)).json()) as {
    revision: number;
    task: { computedStart: string; computedEndExclusive: string; estimatedEffortMinutes: number };
  };
  const updated = await page.request.patch(path, {
    headers,
    data: { expectedRevision: before.revision, name: 'Task metadata HTTP' },
  });
  expect(updated.status()).toBe(200);
  const result = (await updated.json()) as { revision: number };
  const after = (await (await page.request.get(path)).json()) as typeof before;
  expect(after.task.computedStart).toBe(before.task.computedStart);
  expect(after.task.computedEndExclusive).toBe(before.task.computedEndExclusive);
  expect(after.task.estimatedEffortMinutes).toBe(before.task.estimatedEffortMinutes);
  expect(
    (
      await page.request.patch(path, {
        headers,
        data: { expectedRevision: before.revision, name: 'Stale' },
      })
    ).status(),
  ).toBe(409);
  const impact = await page.request.patch(path, {
    headers,
    data: { expectedRevision: result.revision, progress: 55 },
  });
  expect(impact.status()).toBe(422);
  expect(await impact.json()).toMatchObject({ code: 'PLAN_PREVIEW_REQUIRED' });
  expect(
    (
      await page.request.patch(path, {
        headers,
        data: { expectedRevision: result.revision, computedStart: '2026-01-01' },
      })
    ).status(),
  ).toBe(400);
});
test('AP-014.1: same-parent reorder over HTTP keeps IDs and WBS links', async ({ page }) => {
  await login(page);
  const me = (await (await page.request.get('/api/v1/me')).json()) as { csrfToken: string },
    headers = { origin, 'x-asserta-csrf': me.csrfToken };
  const path = '/api/v1/projects/' + sid('project', 1) + '/tasks',
    before = (await (await page.request.get(path)).json()) as {
      revision: number;
      tasks: { id: string; parentId: string | null }[];
    };
  const moved = await page.request.post(path + '/' + sid('task', 5) + '/move', {
    headers,
    data: { expectedRevision: before.revision, parentId: null, beforeId: sid('task', 1) },
  });
  expect(moved.status()).toBe(200);
  const after = (await (await page.request.get(path)).json()) as typeof before;
  expect(after.tasks[0]?.id).toBe(sid('task', 5));
  expect((await (await page.request.get(path)).json()).conflicts).toHaveLength(1);
  expect(after.tasks.map((t) => t.id).sort()).toEqual(before.tasks.map((t) => t.id).sort());
  expect(after.tasks.find((t) => t.id === sid('task', 3))?.parentId).toBe(sid('task', 1));
});

test('AP-015a OIDC/Graph session reads authorized home; logout revokes subsequent reads', async ({
  page,
}) => {
  await login(page);
  const r = await page.request.get('/api/v1/me/home');
  expect(r.status()).toBe(200);
  expect(r.headers()['cache-control']).toBe('no-store');
  const home = await r.json();
  expect(home.user.id).toBe(sid('user', 3));
  expect(home.projects.some((p: { code: string }) => p.code === 'AUDA')).toBe(false);
  expect(JSON.stringify(home)).not.toContain('estimatedEffortMinutes');
  const me = await (await page.request.get('/api/v1/me')).json();
  expect(
    (
      await page.request.post('/api/v1/auth/logout', {
        headers: { origin, 'x-asserta-csrf': me.csrfToken },
      })
    ).status(),
  ).toBe(204);
  expect((await page.request.get('/api/v1/me/home')).status()).toBe(401);
});
