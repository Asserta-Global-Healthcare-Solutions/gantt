import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import axe from 'axe-core';
import { mkdir } from 'node:fs/promises';
import type { HomeDashboard } from '../../packages/contracts/src/index.ts';
const pid = '11111111-1111-4111-8111-111111111111',
  tid = '22222222-2222-4222-8222-222222222222';
// Test-only fixtures. Production HTML and bundles never import this module.
const fixture: HomeDashboard = {
  user: { id: 'synthetic', displayName: 'Responsable sintética' },
  today: '2026-12-04',
  access: { platformAdmin: false, canCreateProject: true, canReadAudit: false },
  counts: { open: 3, overdue: 1, conflicts: 1, milestones: 1 },
  tasks: [
    {
      id: tid,
      projectId: pid,
      projectCode: 'SYN',
      projectName: 'Proyecto sintético',
      name: 'Revisar el contrato del plan',
      kind: 'task',
      status: 'en_curso',
      priority: 'alta',
      progress: 40,
      finish: '2026-12-03',
      today: '2026-12-04',
      relation: 'responsable',
      overdue: true,
    },
    {
      id: 'task2',
      projectId: pid,
      projectCode: 'SYN',
      projectName: 'Proyecto sintético',
      name: 'Preparar la revisión de accesos',
      kind: 'task',
      status: 'pendiente',
      priority: 'normal',
      progress: 0,
      finish: '2026-12-07',
      today: '2026-12-04',
      relation: 'colaborador',
      overdue: false,
    },
    {
      id: 'task3',
      projectId: pid,
      projectCode: 'SYN',
      projectName: 'Proyecto sintético',
      name: 'Validar los hitos de entrega',
      kind: 'task',
      status: 'pendiente',
      priority: 'normal',
      progress: 0,
      finish: '2026-12-08',
      today: '2026-12-04',
      relation: 'responsable',
      overdue: false,
    },
  ],
  milestones: [
    {
      id: 'mile',
      projectId: pid,
      projectCode: 'SYN',
      projectName: 'Proyecto sintético',
      name: 'Revisión de diseño',
      kind: 'milestone',
      status: 'pendiente',
      priority: 'normal',
      progress: 0,
      finish: '2026-12-08',
      today: '2026-12-04',
      overdue: false,
    },
  ],
  conflicts: [
    {
      taskId: tid,
      projectId: pid,
      projectCode: 'SYN',
      taskName: 'Revisar el contrato del plan',
      dependencyId: 'dep',
      kind: 'MANUAL',
      requiredDate: '2026-12-04',
      actualDate: '2026-12-03',
      deficitDays: 1,
      acknowledged: false,
    },
  ],
  projects: [
    {
      id: pid,
      code: 'SYN',
      name: 'Proyecto sintético',
      visibility: 'restricted',
      status: 'activo',
      startDate: '2026-11-30',
      createdAt: '2026-11-30T00:00:00.000Z',
    },
  ],
  invalidPlanProjects: 0,
  totalMatching: 3,
  hasMore: false,
};
async function home(page: Page, data = fixture) {
  await page.route('**/api/v1/me/home?**', (route) => route.fulfill({ json: data }));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Mi agenda' })).toBeVisible();
}
async function audit(page: Page) {
  await page.addScriptTag({ content: axe.source });
  const violations = await page.evaluate(async () => {
    const result = await (window as unknown as { axe: typeof axe }).axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] },
    });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => n.target),
    }));
  });
  expect(violations).toEqual([]);
}
for (const width of [1920, 1280, 390, 375, 844]) {
  test(`C shell ${width}px: light/dark, local assets, no overflow and axe`, async ({
    page,
    browserName,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const missing: string[] = [];
    page.on('response', (r) => {
      if (r.status() >= 400 && r.url().includes('/_next/static/')) missing.push(r.url());
    });
    await home(page);
    await mkdir('test-results/screenshots', { recursive: true });
    await page.setViewportSize({ width, height: width === 844 ? 390 : 1000 });
    await expect(page.getByRole('heading', { name: 'Mi trabajo' })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    for (const dark of [false, true]) {
      const isDark = await page.locator('html').getAttribute('data-theme');
      if ((isDark === 'dark') !== dark) {
        if (width < 760) {
          await page.getByRole('button', { name: 'Alternar navegación' }).click();
          await page.getByRole('button', { name: dark ? 'Modo oscuro' : 'Modo claro' }).click();
          await page.keyboard.press('Escape');
        } else
          await page.getByRole('button', { name: dark ? 'Modo oscuro' : 'Modo claro' }).click();
      }
      await audit(page);
      if (browserName === 'chromium')
        await page.screenshot({
          path: `test-results/screenshots/AP-015a-${width}-${dark ? 'dark' : 'light'}.png`,
          fullPage: true,
        });
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.getByRole('button', { name: 'Buscar', exact: true })).toHaveCSS(
      'transition-duration',
      '0s',
    );
    expect(errors).toEqual([]);
    expect(missing).toEqual([]);
  });
}
test('mobile modal traps focus, escape restores trigger; shortcut ignores editing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await home(page);
  const toggle = page.getByRole('button', { name: 'Alternar navegación' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  const dialog = page.getByRole('dialog', { name: 'Índice de navegación' });
  await expect(dialog).toBeVisible();
  await audit(page);
  for (let n = 0; n < 22; n++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('[');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('searchbox').focus();
  await page.keyboard.press('[');
  await expect(dialog).not.toBeVisible();
});
test('search sends bounded query to API and clear stale content on revocation', async ({
  page,
}) => {
  await home(page);
  await page.getByRole('searchbox').fill('Revisar');
  let observed = '';
  await page.route('**/api/v1/me/home?**', (route) => {
    observed = route.request().url();
    return route.fulfill({ status: 401, json: { code: 'UNAUTHENTICATED' } });
  });
  await page.getByRole('button', { name: 'Buscar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Vuelve a iniciar sesión' })).toBeVisible();
  expect(new URL(observed).searchParams.get('q')).toBe('Revisar');
  await expect(page.getByText('Responsable sintética', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Revisar el contrato del plan', { exact: true })).toHaveCount(0);
  await audit(page);
});
test('all seven interface states originate from requests, without production demo switches', async ({
  page,
}) => {
  for (const [status, state] of [
    [503, 'error'],
    [404, 'sinpermiso'],
    [401, 'sesion'],
    [409, 'conflicto'],
    [202, 'pendiente'],
  ] as const) {
    await page.route('**/api/v1/me/home?**', (route) =>
      route.fulfill({ status, json: { code: 'SYNTHETIC_TEST' } }),
    );
    await page.goto('/');
    await expect(page.locator(`[data-state="${state}"]`)).toBeVisible();
    await audit(page);
    await page.unrouteAll();
  }
  await page.route('**/api/v1/me/home?**', (route) =>
    route.fulfill({ json: { ...fixture, tasks: [], totalMatching: 0 } }),
  );
  await page.goto('/');
  await expect(page.locator('[data-state="vacio"]')).toBeVisible();
  await audit(page);
  await page.unrouteAll();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/me/home?**', async (route) => {
    await pending;
    await route.fulfill({ json: fixture });
  });
  await page.goto('/');
  await expect(page.locator('[data-state="cargando"]')).toBeVisible();
  release();
  await expect(page.getByRole('heading', { name: 'Mi agenda' })).toBeVisible();
});
test('logout uses session CSRF and removes content while request is pending', async ({ page }) => {
  await home(page);
  await page.route('**/api/v1/me', (route) =>
    route.fulfill({ json: { csrfToken: 'test-only-csrf' } }),
  );
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let method = '',
    csrf = '';
  await page.route('**/api/v1/auth/logout', async (route) => {
    method = route.request().method();
    csrf = route.request().headers()['x-asserta-csrf'] ?? '';
    await pending;
    await route.fulfill({ status: 204 });
  });
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await expect(page.locator('[data-state="pendiente"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mi agenda' })).toHaveCount(0);
  release();
  await expect(page.locator('[data-state="sesion"]')).toBeVisible();
  expect(method).toBe('POST');
  expect(csrf).toBe('test-only-csrf');
});
test('project/task links read authorized endpoints; theme survives Next navigation', async ({
  page,
}) => {
  await home(page);
  await page.route('**/api/v1/projects', (route) => route.fulfill({ json: fixture.projects }));
  await page.route('**/api/v1/projects/' + pid, (route) =>
    route.fulfill({ json: fixture.projects[0] }),
  );
  await page.route('**/api/v1/projects/' + pid + '/tasks', (route) =>
    route.fulfill({ json: { tasks: fixture.tasks } }),
  );
  await page.getByRole('button', { name: 'Modo oscuro' }).click();
  await page.getByRole('link', { name: /Ver proyectos/ }).click();
  await expect(page.getByRole('heading', { name: 'Mis proyectos' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('link', { name: 'Restringido: Proyecto sintético' }).last().click();
  await expect(
    page.getByRole('heading', { name: 'Proyecto sintético', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Revisar el contrato del plan' })).toBeVisible();
  await audit(page);
});
test('200 percent text preserves content and controls at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await home(page);
  await page.evaluate(() => {
    const sizes = Array.from(document.querySelectorAll<HTMLElement>('body *')).map((element) => ({
      element,
      size: parseFloat(getComputedStyle(element).fontSize) * 2,
    }));
    for (const { element, size } of sizes) element.style.fontSize = size + 'px';
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByRole('button', { name: 'Buscar', exact: true })).toBeVisible();
  await audit(page);
});
