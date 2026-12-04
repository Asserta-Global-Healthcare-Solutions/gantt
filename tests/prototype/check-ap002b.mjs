import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { chromium } from '@playwright/test';
const root = process.cwd(),
  browser = await chromium.launch();
let failures = 0;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.route('http://prototype.invalid/**', async (route) => {
    const u = new URL(route.request().url());
    let relative = decodeURIComponent(u.pathname).slice(1),
      file;
    const vendor = relative.indexOf('/node_modules/');
    if (vendor >= 0) {
      const asset = relative.slice(vendor + 14);
      file = path.resolve(
        asset.startsWith('lucide-static/') ? 'packages/ui/node_modules' : 'apps/web/node_modules',
        asset,
      );
    } else file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep) || relative.split('/').includes('..'))
      return route.fulfill({ status: 404, body: '' });
    const type = {
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.mjs': 'text/javascript',
      '.css': 'text/css',
      '.json': 'application/json',
      '.svg': 'image/svg+xml',
      '.woff2': 'font/woff2',
    }[path.extname(file)];
    if (!type) return route.fulfill({ status: 404, body: '' });
    try {
      return route.fulfill({ status: 200, contentType: type, body: await fs.readFile(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  for (const name of [
    'proyectos',
    'admin',
    'ajustes-proyecto',
    'cartera',
    'auditoria',
    'recursos',
    'kanban',
    'tarea',
    'horas',
    'historial-proyecto',
  ]) {
    const errors = [];
    const listener = (e) => errors.push(e.message);
    page.on('pageerror', listener);
    await page.goto(
      'http://prototype.invalid/poc/ux-ap002b/' +
        name +
        '.html?rol=' +
        (name === 'admin' || name === 'auditoria' ? 'admin' : 'pm'),
    );
    await page.waitForTimeout(100);
    if (errors.length) {
      failures++;
      process.stdout.write(JSON.stringify({ name, errors }) + '\n');
    } else process.stdout.write(JSON.stringify({ name, loaded: true }) + '\n');
    page.off('pageerror', listener);
  }
  await page.goto('http://prototype.invalid/poc/ux-ap002b/proyectos.html?rol=pm');
  await page.getByRole('button', { name: 'Crear proyecto', exact: true }).click();
  if ((await page.locator('#cp-owner').getAttribute('readonly')) === null)
    throw new Error('Owner must be read only');
  await page.goto('http://prototype.invalid/poc/ux-ap002b/admin.html?rol=admin');
  const options = await page.locator('#gr-role option').allTextContents();
  if (options.some((t) => t.includes('project.write') || t.includes('team.capacity.read')))
    throw new Error('Invalid capabilities');
  await page.goto('http://prototype.invalid/poc/ux-ap002b/ajustes-proyecto.html?rol=pm');
  if (
    !(await page
      .getByRole('button', { name: 'Solicitud pendiente de definición P-15' })
      .isDisabled())
  )
    throw new Error('P-15 must not be approved');
  await page.goto('http://prototype.invalid/poc/ux-ap002b/auditoria.html?rol=admin');
  if (!(await page.locator('option[value="ERROR"]').count())) throw new Error('Missing ERROR');
  const normative = await page.evaluate(async () => {
    const data = await import('/poc/ux-ap002b/shared/data-ext.js');
    return {
      grants: data.ADMIN_GRANTS,
      roles: Object.keys(data.ROLES),
      statuses: data.PROJECTS.map((p) => p.status),
      capacity: data.RESOURCE_ROWS.filter((r) => r.id === 'MP').map((r) =>
        data.resourceCapacity(r, 2),
      ),
    };
  });
  for (const grant of normative.grants) {
    if (
      !grant.reason ||
      !grant.expiresAt ||
      !grant.approvedBy ||
      typeof grant.includesRestricted !== 'boolean'
    )
      throw new Error('Missing grant provenance');
    if (new Set([grant.user, grant.grantedBy, grant.approvedBy]).size !== 3)
      throw new Error('Grant identities must be distinct');
    if (['project.write', 'team.capacity.read', 'manager', 'member', 'owner'].includes(grant.role))
      throw new Error('Invalid grant capability');
  }
  if (
    normative.statuses.some(
      (status) => !['borrador', 'activo', 'en_pausa', 'completado', 'archivado'].includes(status),
    )
  )
    throw new Error('Invalid project status');
  if (!['direccion', 'lector', 'recursos'].every((role) => normative.roles.includes(role)))
    throw new Error('Missing prototype personas');
  if (normative.capacity[0] !== 6)
    throw new Error('Resource exception must override nominal capacity');
  await page.goto('http://prototype.invalid/poc/ux-ap002b/ajustes-proyecto.html?rol=direccion');
  if ((await page.locator('#bud-val').getAttribute('readonly')) === null)
    throw new Error('financial.read must not grant financial.write');
  if ((await page.locator('#bg-dur').inputValue()) !== '8')
    throw new Error('Default break glass duration');
  if (!(await page.locator('#bg-capability').count()))
    throw new Error('Missing request capability');
  process.stdout.write(
    JSON.stringify({ checks: 'owner/capabilities/P15/ERROR', passed: true }) + '\n',
  );
} finally {
  await browser.close();
}
if (failures) process.exitCode = 1;
