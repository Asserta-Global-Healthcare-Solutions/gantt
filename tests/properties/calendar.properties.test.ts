// Propiedades del calendario (AP-016, contrato AP-004 §3 y §11) con fast-check.
// Contrastan el motor (indice O(log n)) con la implementacion ingenua dia a dia de tests/support y
// comprueban inversas, monotonia, anclaje, horizonte, aritmetica civil completa (0001..9999) y todayIn.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  CalendarInputError,
  createCalendar,
  formatIsoDate,
  isLeapYear,
  parseIsoDate,
  todayIn,
  weekdayOf,
} from '../../packages/scheduling-engine/src/index.ts';
import type { Calendar } from '../../packages/scheduling-engine/src/index.ts';
import { NaiveCalendar, dayToIso, isoToDay, naiveWeekday } from '../support/naive-calendar.ts';

const RUNS = 1000;
const TIMEOUT = 120_000;
const BASE = isoToDay('2015-01-01');

const specArb = fc.record({
  weekdayMinutes: fc
    .array(fc.constantFrom(0, 0, 60, 240, 480), { minLength: 7, maxLength: 7 })
    .filter((a) => a.some((m) => m > 0)),
  startOffset: fc.integer({ min: 0, max: 4000 }),
  exceptions: fc.uniqueArray(
    fc.record({
      off: fc.integer({ min: -500, max: 4300 }),
      minutes: fc.constantFrom(0, 0, 30, 480),
    }),
    { selector: (e) => e.off, maxLength: 300 },
  ),
});
interface Spec {
  weekdayMinutes: number[];
  startOffset: number;
  exceptions: { off: number; minutes: number }[];
}

interface Built {
  cal: Calendar;
  naive: NaiveCalendar;
  startDay: number;
  weekdayMinutes: number[];
  exceptions: { date: string; minutes: number }[];
}

function build(spec: Spec): Built {
  const exceptions = spec.exceptions.map((e) => ({
    date: dayToIso(BASE + spec.startOffset + e.off),
    minutes: e.minutes,
  }));
  const input = { weekdayMinutes: spec.weekdayMinutes, exceptions };
  const wanted = dayToIso(BASE + spec.startOffset);
  const startIso = new NaiveCalendar(input, wanted).firstWorkingOnOrAfter(wanted);
  const result = createCalendar(input, startIso);
  if (!result.ok) throw new Error(`calendario valido rechazado: ${JSON.stringify(result.errors)}`);
  return {
    cal: result.calendar,
    naive: new NaiveCalendar(input, startIso),
    startDay: isoToDay(startIso),
    weekdayMinutes: spec.weekdayMinutes,
    exceptions,
  };
}

const rel = fc.integer({ min: -1500, max: 4500 });
const relIdx = fc.integer({ min: -1100, max: 3300 });
const opts = { numRuns: RUNS, seed: 20261201 };

describe('calendario: equivalencia con la implementacion ingenua', () => {
  it('B y Bend coinciden con el recorrido dia a dia', { timeout: TIMEOUT }, () => {
    fc.assert(
      fc.property(specArb, fc.array(rel, { minLength: 1, maxLength: 5 }), (spec, offs) => {
        const b = build(spec);
        for (const off of offs) {
          const date = dayToIso(b.startDay + off);
          expect(b.cal.B(date), `B(${date})`).toBe(b.naive.B(date));
          expect(b.cal.Bend(date), `Bend(${date})`).toBe(b.naive.Bend(date));
        }
      }),
      opts,
    );
  });

  it(
    'dateOf coincide con el recorrido dia a dia (indices negativos incluidos)',
    { timeout: TIMEOUT },
    () => {
      fc.assert(
        fc.property(specArb, fc.array(relIdx, { minLength: 1, maxLength: 5 }), (spec, ks) => {
          const b = build(spec);
          for (const k of ks) expect(b.cal.dateOf(k), `dateOf(${k})`).toBe(b.naive.dateOf(k));
        }),
        opts,
      );
    },
  );

  it(
    'minutesOn / isWorkingDay coinciden (excepciones con 0 y > 0 minutos)',
    { timeout: TIMEOUT },
    () => {
      fc.assert(
        fc.property(specArb, fc.array(rel, { minLength: 1, maxLength: 20 }), (spec, offs) => {
          const b = build(spec);
          for (const off of offs) {
            const day = b.startDay + off;
            expect(b.cal.minutesOn(dayToIso(day))).toBe(b.naive.minutes(day));
            expect(b.cal.isWorkingDay(dayToIso(day))).toBe(b.naive.isWorking(day));
          }
          for (const e of b.exceptions) expect(b.cal.minutesOn(e.date)).toBe(e.minutes);
        }),
        opts,
      );
    },
  );
});

describe('calendario: inversas y monotonia', () => {
  it(
    'B(dateOf(k)) = k, Bend(dateOf(k)) = k + 1, dateOf(k) laborable y estrictamente creciente',
    { timeout: TIMEOUT },
    () => {
      fc.assert(
        fc.property(specArb, relIdx, (spec, k) => {
          const { cal } = build(spec);
          const d = cal.dateOf(k);
          expect(cal.isWorkingDay(d)).toBe(true);
          expect(cal.B(d)).toBe(k);
          expect(cal.Bend(d)).toBe(k + 1);
          expect(cal.dateOf(k + 1) > d).toBe(true);
          expect(cal.dateOf(k - 1) < d).toBe(true);
        }),
        opts,
      );
    },
  );

  it(
    'dateOf(B(x)) es el primer laborable >= x y dateOf(Bend(x)) el primero > x',
    { timeout: TIMEOUT },
    () => {
      fc.assert(
        fc.property(specArb, rel, (spec, off) => {
          const b = build(spec);
          const x = dayToIso(b.startDay + off);
          expect(b.cal.dateOf(b.cal.B(x))).toBe(b.naive.firstWorkingOnOrAfter(x));
          expect(b.cal.dateOf(b.cal.Bend(x))).toBe(
            b.naive.firstWorkingOnOrAfter(dayToIso(isoToDay(x) + 1)),
          );
        }),
        opts,
      );
    },
  );

  it(
    'B y Bend son monotonas; Bend(x) = B(x + 1); Bend(x) = B(x) + 1 si x es laborable',
    { timeout: TIMEOUT },
    () => {
      fc.assert(
        fc.property(specArb, rel, fc.integer({ min: 0, max: 400 }), (spec, off, gap) => {
          const { cal } = build(spec);
          const start = cal.projectStartDay;
          const x = dayToIso(start + off);
          const y = dayToIso(start + off + gap);
          expect(cal.B(x)).toBeLessThanOrEqual(cal.B(y));
          expect(cal.Bend(x)).toBeLessThanOrEqual(cal.Bend(y));
          expect(cal.Bend(x)).toBe(cal.B(dayToIso(start + off + 1)));
          expect(cal.B(x)).toBeLessThanOrEqual(cal.Bend(x));
          expect(cal.Bend(x)).toBe(cal.B(x) + (cal.isWorkingDay(x) ? 1 : 0));
        }),
        opts,
      );
    },
  );

  it(
    'el indice es relativo al inicio: cambiar de ancla desplaza B y dateOf en una constante',
    { timeout: TIMEOUT },
    () => {
      fc.assert(
        fc.property(specArb, fc.integer({ min: -200, max: 800 }), rel, (spec, j, off) => {
          const b = build(spec);
          const input = { weekdayMinutes: b.weekdayMinutes, exceptions: b.exceptions };
          const start2 = b.cal.dateOf(j);
          const r2 = createCalendar(input, start2);
          if (!r2.ok) throw new Error('segundo calendario invalido');
          const x = dayToIso(b.startDay + off);
          expect(b.cal.B(x)).toBe(r2.calendar.B(x) + j);
          expect(b.cal.Bend(x)).toBe(r2.calendar.Bend(x) + j);
          expect(b.cal.dateOf(j + 7)).toBe(r2.calendar.dateOf(7));
        }),
        opts,
      );
    },
  );
});

describe('calendario: horizonte de 10 anyos', () => {
  it(
    'exceedsHorizon(k) <=> dateOf(k) > inicio + 10 anyos (29-feb -> ultimo dia del mes)',
    { timeout: TIMEOUT },
    () => {
      fc.assert(
        fc.property(specArb, fc.integer({ min: -3, max: 3 }), (spec, delta) => {
          const b = build(spec);
          const d = new Date(b.startDay * 86_400_000);
          const y = d.getUTCFullYear() + 10;
          const m = d.getUTCMonth();
          const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
          const limit = dayToIso(Date.UTC(y, m, Math.min(d.getUTCDate(), lastDay)) / 86_400_000);
          expect(b.cal.horizon.limitDate).toBe(limit);
          const k = b.cal.horizon.maxIndex + delta;
          expect(b.cal.exceedsHorizon(k)).toBe(b.cal.dateOf(k) > limit);
          expect(b.cal.dateOf(b.cal.horizon.maxIndex) <= limit).toBe(true);
          expect(b.cal.dateOf(b.cal.horizon.maxIndex + 1) > limit).toBe(true);
        }),
        opts,
      );
    },
  );

  it('inicio en 29-feb: el limite es el 28-feb del anyo +10 (o el 29 si tambien es bisiesto)', () => {
    const w = [480, 480, 480, 480, 480, 480, 480];
    const limit = (start: string) => {
      const r = createCalendar({ weekdayMinutes: w }, start);
      if (!r.ok) throw new Error('inesperado');
      return r.calendar.horizon.limitDate;
    };
    expect(limit('2024-02-29')).toBe('2034-02-28');
    expect(limit('2028-02-29')).toBe('2038-02-28');
    expect(limit('2096-02-29')).toBe('2106-02-28');
    expect(limit('2000-02-29')).toBe('2010-02-28');
    expect(limit('2026-11-30')).toBe('2036-11-30');
  });
});

describe('aritmetica civil propia frente a Date (0001-01-01 .. 9999-12-31)', () => {
  it(
    'formatIsoDate, parseIsoDate y weekdayOf coinciden en todo el rango ISO',
    { timeout: TIMEOUT },
    () => {
      fc.assert(
        fc.property(fc.integer({ min: -719162, max: 2932896 }), (n) => {
          const iso = new Date(n * 86_400_000).toISOString().slice(0, 10);
          expect(formatIsoDate(n)).toBe(iso);
          expect(parseIsoDate(iso)).toBe(n);
          expect(weekdayOf(n)).toBe(naiveWeekday(n));
        }),
        { numRuns: 20_000, seed: 20261201 },
      );
    },
  );

  it('isLeapYear coincide con Date para todos los anyos 100..9999', () => {
    for (let y = 100; y <= 9999; y++) {
      expect(isLeapYear(y), String(y)).toBe(new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1);
    }
  });

  it('rechaza fechas inexistentes o mal formadas', () => {
    const bad = [
      '2026-02-29',
      '2026-13-01',
      '2026-00-10',
      '2026-04-31',
      '0000-01-01',
      '2026-1-01',
      '26-01-01',
      '2026/01/01',
      '2026-01-01T00:00',
    ];
    for (const value of bad) expect(() => parseIsoDate(value), value).toThrow(CalendarInputError);
  });
});

/** Regla UE independiente: horario de verano desde el ultimo domingo de marzo al de octubre, 01:00 UTC. */
function lastSundayUtcMs(year: number, month: number): number {
  const d = new Date(Date.UTC(year, month + 1, 0, 1, 0, 0));
  while (d.getUTCDay() !== 0) d.setUTCDate(d.getUTCDate() - 1);
  return d.getTime();
}
function euCivilDate(ms: number, standardHours: number): string {
  const year = new Date(ms).getUTCFullYear();
  const summer = ms >= lastSundayUtcMs(year, 2) && ms < lastSundayUtcMs(year, 9);
  return new Date(ms + (standardHours + (summer ? 1 : 0)) * 3_600_000).toISOString().slice(0, 10);
}

describe('todayIn (unico uso de Intl)', () => {
  const instant = fc.integer({ min: Date.UTC(2000, 0, 1), max: Date.UTC(2060, 0, 1) });

  it(
    'Europe/Madrid y Atlantic/Canary siguen la regla de la UE; UTC es la fecha UTC',
    { timeout: TIMEOUT },
    () => {
      fc.assert(
        fc.property(instant, (ms) => {
          const iso = `${new Date(ms).toISOString().slice(0, 19)}Z`;
          expect(todayIn(iso, 'Europe/Madrid')).toBe(euCivilDate(ms, 1));
          expect(todayIn(iso, 'Atlantic/Canary')).toBe(euCivilDate(ms, 0));
          expect(todayIn(iso, 'UTC')).toBe(iso.slice(0, 10));
          expect(todayIn(ms - (ms % 1000), 'Europe/Madrid')).toBe(todayIn(iso, 'Europe/Madrid'));
        }),
        opts,
      );
    },
  );

  it('en torno a cada cambio de hora la fecha civil nunca retrocede ni salta un dia', () => {
    for (let year = 2020; year <= 2035; year++) {
      for (const month of [2, 9]) {
        const t = lastSundayUtcMs(year, month);
        let previous = todayIn(t - 3 * 86_400_000, 'Europe/Madrid');
        for (let h = -72; h <= 72; h++) {
          const date = todayIn(t + h * 3_600_000, 'Europe/Madrid');
          const step = isoToDay(date) - isoToDay(previous);
          expect(step === 0 || step === 1, `${year}-${month} h=${h}`).toBe(true);
          previous = date;
        }
      }
    }
  });
});
