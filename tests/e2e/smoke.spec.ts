import { expect, test } from '@playwright/test';

test('healthz responde ok sin cache y con cabeceras de seguridad', async ({ request }) => {
  const res = await request.get('/api/v1/healthz');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok' });
  expect(res.headers()['cache-control']).toBe('no-store');
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
  expect(res.headers()['x-powered-by']).toBeUndefined();
});

test('la portada renderiza', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Asserta Projects' })).toBeVisible();
});
