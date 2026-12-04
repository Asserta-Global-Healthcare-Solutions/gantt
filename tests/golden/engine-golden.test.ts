// Runner de casos dorados del motor (AP-004). Lee docs/f0/fixtures/engine/*.json por ruta relativa
// desde la raiz del repo (sin copias ni enlaces simbolicos) y ejecuta contra el paquete real.
//
// AP-016 cubre calendario; AP-018 errores previos de schedule. Los demas casos
// dependen de AP-018/019/020 y posteriores: se listan como OMITIDOS (it.skip), nunca como pasados.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as engine from '../../packages/scheduling-engine/src/index.ts';
import { diffExpected, evaluateCalendarCase } from '../support/calendar-cases.ts';
import { isPrecalculationError, evaluateValidationCase } from '../support/validation-cases.ts';
import {
  isForwardCase,
  fullForwardCase,
  forwardExpected,
  evaluateForwardCase,
} from '../support/forward-cases.ts';
import { groupPlanCase, evaluatePlanCase } from '../support/plan-cases.ts';
import type { GoldenFile } from '../support/calendar-cases.ts';

const ROOT = resolve(import.meta.dirname, '..', '..');
const FIXTURES = join(ROOT, 'docs', 'f0', 'fixtures', 'engine');

const files = readdirSync(FIXTURES)
  .filter((f) => f.endsWith('.json') && f !== 'schema.json')
  .sort();
const groups = files.map((f) => ({
  file: f,
  data: JSON.parse(readFileSync(join(FIXTURES, f), 'utf8')) as GoldenFile,
}));

/** Ticket que habilita cada tipo de caso (AP-004 §13, backlog). */
const PENDING_TICKET: Record<string, string> = {
  schedule: 'AP-018/AP-019/AP-020',
  distribution: 'AP-0xx distribucion',
  cost: 'AP-0xx coste',
  baseline: 'AP-0xx linea base',
};

describe('casos dorados - inventario', () => {
  it('hay 105 casos (90 de 1.1.0 + 15 de 1.1.1) con esquema minimo', () => {
    const all = groups.flatMap((g) => g.data.cases);
    expect(all).toHaveLength(105);
    expect(new Set(all.map((c) => c.id)).size).toBe(105);
    for (const g of groups) {
      expect(typeof g.data.group, g.file).toBe('string');
      expect(typeof g.data.kind, g.file).toBe('string');
    }
  });
});

for (const { file, data } of groups) {
  describe(`casos dorados ${file} (${data.kind})`, () => {
    for (const kase of data.cases) {
      if (data.kind === 'calendar') {
        it(`${kase.id} ${kase.title}`, () => {
          const actual = evaluateCalendarCase(engine, data.defaults, kase);
          expect(diffExpected(kase.expected, actual)).toEqual([]);
        });
      } else if (isPrecalculationError(data, kase)) {
        it(`${kase.id} ${kase.title} [validacion previa AP-018]`, () => {
          expect(
            diffExpected(kase.expected, evaluateValidationCase(engine, data.defaults, kase)),
          ).toEqual([]);
        });
      } else if (groupPlanCase(data, kase)) {
        it(`${kase.id} ${kase.title} [rollup AP-020]`, () => {
          expect(
            diffExpected(kase.expected, evaluatePlanCase(engine, data.defaults, kase)),
          ).toEqual([]);
        });
      } else if (fullForwardCase(data, kase)) {
        it(`${kase.id} ${kase.title} [forward AP-019]`, () => {
          expect(
            diffExpected(kase.expected, evaluateForwardCase(engine, data.defaults, kase)),
          ).toEqual([]);
        });
      } else {
        it.skip(`${kase.id} ${kase.title} [OMITIDO: depende de ${PENDING_TICKET[data.kind] ?? '?'}]`, () => {});
      }
    }
  });
}

// Partial projections never count as completing golden cases with later-phase assertions.
for (const { file, data } of groups)
  for (const kase of data.cases)
    if (isForwardCase(data, kase) && !fullForwardCase(data, kase)) {
      it(`AP-019 projection only: ${file}/${kase.id} (CPM assertions remain skipped)`, () => {
        expect(
          diffExpected(forwardExpected(kase), evaluateForwardCase(engine, data.defaults, kase)),
        ).toEqual([]);
      });
    }
