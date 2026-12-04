// PR-12 (parcial: calendario y validacion): los mismos casos dorados de calendario y un corpus pseudoaleatorio
// determinista (semilla fija) se ejecutan en Node y en Chromium headless, y los resultados se
// comparan byte a byte como JSON canonico (AP-004 §11, ADR-003, AT-23).
//
// "Empaquetado minimo": el navegador carga los mismos ficheros .ts del paquete, transpilados uno a uno
// con TypeScript (ya devDependency) y servidos desde un origen virtual por `page.route`. No hay
// bundler ni dependencia nueva, y el navegador ejecuta el codigo fuente real del motor.
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Route } from '@playwright/test';
import ts from 'typescript';
import * as engine from '../../packages/scheduling-engine/src/index.ts';
import { buildCorpus, canonicalJson, runCalendarSuite } from '../support/calendar-cases.ts';
import type { GoldenFile, IsomorphismInput } from '../support/calendar-cases.ts';

import {
  isPrecalculationError,
  validationInput,
  validationCorpus,
  validationProjection,
} from '../support/validation-cases.ts';

const ROOT = resolve(import.meta.dirname, '..', '..');
const ORIGIN = 'http://engine.test';
const MOUNTS: Record<string, string> = {
  '/engine/': join(ROOT, 'packages', 'scheduling-engine', 'src'),
  '/support/': join(ROOT, 'tests', 'support'),
};

import { rollupInput } from '../support/rollup-corpus.ts';
import { forwardCorpus } from '../support/forward-corpus.ts';

const SEED = 20261130;

const INDEX_HTML = `<!doctype html><meta charset="utf-8"><title>PR-12</title>
<script type="module">
import * as engine from '/engine/index.ts';
import { runCalendarSuite } from '/support/calendar-cases.ts';
window.__run = (input) => runCalendarSuite(engine, input);
window.__ready = true;
import { validationProjection } from '/support/validation-cases.ts';
window.__validate = inputs => validationProjection(engine,inputs);
window.__forward = inputs => inputs.map(engine.scheduleForward);
window.__rollup = inputs => inputs.map(engine.schedulePlan);
</script>`;

async function serve(route: Route): Promise<void> {
  const url = new URL(route.request().url());
  if (url.pathname === '/') {
    await route.fulfill({ contentType: 'text/html', body: INDEX_HTML });
    return;
  }
  for (const [prefix, dir] of Object.entries(MOUNTS)) {
    if (!url.pathname.startsWith(prefix)) continue;
    const file = resolve(dir, url.pathname.slice(prefix.length));
    if (!file.startsWith(dir + sep) || !file.endsWith('.ts')) break;
    const source = readFileSync(file, 'utf8');
    const out = ts.transpileModule(source, {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2023,
        module: ts.ModuleKind.ESNext,
        verbatimModuleSyntax: true,
        isolatedModules: true,
      },
    });
    await route.fulfill({ contentType: 'text/javascript', body: out.outputText });
    return;
  }
  await route.fulfill({ status: 404, body: `no servido: ${url.pathname}` });
}

function loadCalendarGolden(): GoldenFile[] {
  const dir = join(ROOT, 'docs', 'f0', 'fixtures', 'engine');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'schema.json')
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as GoldenFile)
    .filter((g) => g.kind === 'calendar');
}

test('PR-12 (calendario): Node y Chromium dan resultados identicos byte a byte', async ({
  page,
}) => {
  const input: IsomorphismInput = {
    golden: loadCalendarGolden(),
    corpus: buildCorpus(engine, SEED),
  };
  expect(input.golden.flatMap((g) => g.cases).length).toBeGreaterThanOrEqual(3);

  const nodeResult = runCalendarSuite(engine, input);
  const corpusResult = nodeResult.corpus as { calendars: { queries?: unknown[] }[] };
  expect(corpusResult.calendars.every((c) => c.queries?.length === 240)).toBe(true);

  await page.route(`${ORIGIN}/**`, serve);
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(
    () => (globalThis as unknown as { __ready?: boolean }).__ready === true,
  );
  const browserResult = await page.evaluate(
    (data) => (globalThis as unknown as { __run: (i: unknown) => unknown }).__run(data),
    input,
  );

  // Ambos entornos cumplen los casos dorados de calendario...
  expect(nodeResult.golden.flatMap((g) => g.problems)).toEqual([]);
  expect((browserResult as typeof nodeResult).golden.flatMap((g) => g.problems)).toEqual([]);

  // ...y producen exactamente los mismos bytes.
  const nodeJson = canonicalJson(nodeResult);
  const browserJson = canonicalJson(browserResult);
  expect(nodeJson.length).toBeGreaterThan(50_000);
  expect(browserJson).toBe(nodeJson);

  const queries = input.corpus.calendars.reduce((n, c) => n + c.queries.length, 0);
  test.info().annotations.push({
    type: 'evidencia',
    description: `${nodeJson.length} bytes canonicos identicos; ${input.corpus.calendars.length} calendarios, ${queries} consultas B/Bend/dateOf, ${input.corpus.today.length} consultas todayIn; Node ${process.version}; ${await page.evaluate(() => navigator.userAgent)}`,
  });
});

test('PR-12 (validacion AP-018): errores y orden identicos Node/Chromium', async ({ page }) => {
  const dir = join(ROOT, 'docs', 'f0', 'fixtures', 'engine');
  const golden = readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'schema.json')
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as GoldenFile);
  const cases = golden.flatMap((file) =>
    file.cases
      .filter((kase) => isPrecalculationError(file, kase))
      .map((kase) => validationInput(file.defaults, kase.input)),
  );
  const inputs = [...cases, ...validationCorpus()];
  const expected = validationProjection(engine, inputs);
  await page.route(`${ORIGIN}/**`, serve);
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(
    () => (globalThis as unknown as { __ready?: boolean }).__ready === true,
  );
  const actual = await page.evaluate(
    (data) =>
      (globalThis as unknown as { __validate: (data: unknown) => unknown }).__validate(data),
    inputs,
  );
  expect(cases).toHaveLength(30);
  expect(canonicalJson(actual)).toBe(canonicalJson(expected));
});

test('PR-12 (forward AP-019): fechas/conflictos/avisos/hash identicos Node y Chromium', async ({
  page,
}) => {
  const dir = join(ROOT, 'docs', 'f0', 'fixtures', 'engine');
  const inputs = readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'schema.json')
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as GoldenFile)
    .filter((g) => g.kind === 'schedule')
    .flatMap((g) => g.cases.map((kase) => validationInput(g.defaults, kase.input)));
  inputs.push(...forwardCorpus());
  const expected = inputs.map(engine.scheduleForward);
  await page.route(`${ORIGIN}/**`, serve);
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(
    () => (globalThis as unknown as { __ready?: boolean }).__ready === true,
  );
  const actual = await page.evaluate(
    (data) => (globalThis as unknown as { __forward: (data: unknown) => unknown }).__forward(data),
    inputs,
  );
  expect(inputs).toHaveLength(185);
  expect(canonicalJson(actual)).toBe(canonicalJson(expected));
});

test('PR-12 (rollup AP-020): complete plans identical Node/Chromium', async ({ page }) => {
  const dir = join(ROOT, 'docs', 'f0', 'fixtures', 'engine');
  const inputs = readdirSync(dir)
    .filter((f) => f.endsWith('.json') && f !== 'schema.json')
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as GoldenFile)
    .filter((g) => g.kind === 'schedule')
    .flatMap((g) => g.cases.map((k) => validationInput(g.defaults, k.input)));
  inputs.push(
    ...Array.from({ length: 100 }, (_, i) =>
      rollupInput(Array.from({ length: 30 }, (_, j) => (i * 31 + j * 1777) % 10001)),
    ),
  );
  const expected = inputs.map(engine.schedulePlan);
  await page.route(`${ORIGIN}/**`, serve);
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(
    () => (globalThis as unknown as { __ready?: boolean }).__ready === true,
  );
  const actual = await page.evaluate(
    (data) => (globalThis as unknown as { __rollup: (data: unknown) => unknown }).__rollup(data),
    inputs,
  );
  expect(inputs).toHaveLength(185);
  expect(canonicalJson(actual)).toBe(canonicalJson(expected));
});
