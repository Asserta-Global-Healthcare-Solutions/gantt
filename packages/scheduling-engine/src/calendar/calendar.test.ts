import { describe, expect, it } from 'vitest';
import {
  CalendarInputError,
  addYearsClamped,
  createCalendar,
  formatIsoDate,
  parseIsoDate,
  todayIn,
  validateCalendar,
} from '../index.ts';
import type { Calendar, CalendarVersion } from '../index.ts';

const MON_FRI: CalendarVersion = {
  weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
  exceptions: [],
};

function calendarOf(version: CalendarVersion, start = '2026-11-30'): Calendar {
  const r = createCalendar(version, start);
  if (!r.ok) throw new Error(`calendario rechazado: ${JSON.stringify(r.errors)}`);
  return r.calendar;
}

describe('fronteras B / Bend / dateOf (contrato §3.2)', () => {
  const cal = calendarOf(MON_FRI);
  it('fin de semana: B(sab)=lunes, Bend(vie)=Bend(sab)=lunes siguiente', () => {
    expect(cal.B('2026-12-05')).toBe(5);
    expect(cal.Bend('2026-12-04')).toBe(5);
    expect(cal.Bend('2026-12-05')).toBe(5);
    expect(cal.B('2026-11-28')).toBe(0);
    expect(cal.Bend('2026-11-27')).toBe(0);
  });
  it('dateOf, incluidos indices negativos anteriores al inicio', () => {
    expect(cal.dateOf(0)).toBe('2026-11-30');
    expect(cal.dateOf(4)).toBe('2026-12-04');
    expect(cal.dateOf(5)).toBe('2026-12-07');
    expect(cal.dateOf(-1)).toBe('2026-11-27');
    expect(cal.dateOf(-6)).toBe('2026-11-20');
  });
  it('un dia laborable y la frontera del siguiente: B(x) y Bend(x) difieren en 1', () => {
    expect(cal.B('2026-12-01')).toBe(1);
    expect(cal.Bend('2026-12-01')).toBe(2);
  });
  it('B/Bend/dateOf nunca devuelven -0', () => {
    expect(Object.is(cal.B('2026-11-30'), 0)).toBe(true);
    expect(Object.is(cal.Bend('2026-11-29'), 0)).toBe(true);
    expect(Object.is(cal.B('2026-11-29'), 0)).toBe(true);
  });
});

describe('excepciones (festivo, sabado laborable, minutos > 0 en dia ya laborable)', () => {
  it('festivo intermedio alarga el fin civil (CAL-02)', () => {
    const cal = calendarOf({ ...MON_FRI, exceptions: [{ date: '2026-12-08', minutes: 0 }] });
    // d7 desde el 30-nov: indices 0..6 -> ultimo dia dateOf(6) = 12-09
    expect(cal.dateOf(6)).toBe('2026-12-09');
    expect(cal.dateOf(5)).toBe('2026-12-07');
    expect(cal.B('2026-12-08')).toBe(6);
    expect(cal.Bend('2026-12-07')).toBe(6);
  });
  it('sabado laborable por excepcion (CAL-03)', () => {
    const cal = calendarOf({ ...MON_FRI, exceptions: [{ date: '2026-12-05', minutes: 240 }] });
    expect(cal.dateOf(5)).toBe('2026-12-05');
    expect(cal.dateOf(6)).toBe('2026-12-07');
    expect(cal.B('2026-12-05')).toBe(5);
    expect(cal.Bend('2026-12-05')).toBe(6);
  });
  it('minutos distintos de cero en un dia ya laborable no cambian los indices', () => {
    const cal = calendarOf({ ...MON_FRI, exceptions: [{ date: '2026-12-02', minutes: 60 }] });
    expect(cal.dateOf(2)).toBe('2026-12-02');
    expect(cal.minutesOn('2026-12-02')).toBe(60);
    expect(cal.minutesOn('2026-12-03')).toBe(480);
  });
  it('semana de cuatro dias (CAL-04)', () => {
    const cal = calendarOf({ weekdayMinutes: [480, 480, 480, 480, 0, 0, 0] });
    expect(cal.dateOf(4)).toBe('2026-12-07');
  });
  it('bisiesto 2028 (CAL-05)', () => {
    const cal = calendarOf(MON_FRI, '2028-02-28');
    expect(cal.dateOf(1)).toBe('2028-02-29');
    expect(cal.dateOf(2)).toBe('2028-03-01');
    const cal2 = calendarOf(MON_FRI, '2027-02-26');
    expect(cal2.dateOf(1)).toBe('2027-03-01');
  });
});

describe('validaciones de calendario y proyecto (contrato §3.3)', () => {
  it('sin dias laborables -> CALENDAR_NO_WORKING_DAYS (CAL-09), aunque haya excepciones', () => {
    const none = { weekdayMinutes: [0, 0, 0, 0, 0, 0, 0], exceptions: [] };
    expect(validateCalendar(none)).toEqual([{ code: 'CALENDAR_NO_WORKING_DAYS' }]);
    expect(createCalendar(none, '2026-11-30')).toEqual({
      ok: false,
      errors: [{ code: 'CALENDAR_NO_WORKING_DAYS' }],
    });
    const withException = { ...none, exceptions: [{ date: '2026-12-01', minutes: 480 }] };
    expect(validateCalendar(withException)).toEqual([{ code: 'CALENDAR_NO_WORKING_DAYS' }]);
    expect(validateCalendar(MON_FRI)).toEqual([]);
  });
  it('inicio en dia no laborable -> PROJECT_START_NON_WORKING (CAL-08)', () => {
    expect(createCalendar(MON_FRI, '2026-11-28')).toEqual({
      ok: false,
      errors: [{ code: 'PROJECT_START_NON_WORKING' }],
    });
    const holiday = { ...MON_FRI, exceptions: [{ date: '2026-12-08', minutes: 0 }] };
    expect(createCalendar(holiday, '2026-12-08').ok).toBe(false);
    const saturday = { ...MON_FRI, exceptions: [{ date: '2026-11-28', minutes: 60 }] };
    expect(createCalendar(saturday, '2026-11-28').ok).toBe(true);
  });
  it('estructura invalida: falla de forma explicita (la capa de esquema deberia haberla rechazado)', () => {
    const bad: CalendarVersion[] = [
      { weekdayMinutes: [480, 480, 480, 480, 480, 0] },
      { weekdayMinutes: [480, 480, 480, 480, 480, 0, -1] },
      { weekdayMinutes: [480, 480, 480, 480, 480, 0, 1.5] },
      {
        weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
        exceptions: [{ date: '2026-02-30', minutes: 0 }],
      },
      {
        weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
        exceptions: [{ date: '2026-12-01', minutes: -5 }],
      },
      {
        weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
        exceptions: [
          { date: '2026-12-01', minutes: 0 },
          { date: '2026-12-01', minutes: 60 },
        ],
      },
    ];
    for (const v of bad) expect(() => createCalendar(v, '2026-11-30')).toThrow(CalendarInputError);
    expect(() => createCalendar(MON_FRI, '2026-13-01')).toThrow(CalendarInputError);
  });
});

describe('horizonte de 10 anyos (CAL-07a/b, §3.3)', () => {
  const cal = calendarOf(MON_FRI);
  it('limite y maximo indice', () => {
    expect(cal.horizon.limitDate).toBe('2036-11-30');
    expect(Object.isFrozen(cal.horizon)).toBe(true);
    expect(cal.dateOf(cal.horizon.maxIndex)).toBe('2036-11-28');
    expect(cal.dateOf(cal.horizon.maxIndex + 1)).toBe('2036-12-01');
  });
  it('d = 2700 supera el horizonte; d = 2500 no (calendario L-V)', () => {
    expect(cal.exceedsHorizon(2700)).toBe(true);
    expect(cal.exceedsHorizon(2500)).toBe(false);
  });
  it('un fin que cae exactamente en el limite es valido; el siguiente no', () => {
    // 2036-11-30 es domingo en el calendario L-V; con ese dia laborable el limite es alcanzable.
    const sunday = calendarOf({ ...MON_FRI, exceptions: [{ date: '2036-11-30', minutes: 60 }] });
    expect(sunday.exceedsHorizon(sunday.B('2036-11-30'))).toBe(false);
    expect(sunday.exceedsHorizon(sunday.Bend('2036-11-30'))).toBe(true);
  });
  it('29-feb -> ultimo dia del mes', () => {
    expect(formatIsoDate(addYearsClamped(parseIsoDate('2024-02-29'), 10))).toBe('2034-02-28');
  });
});

describe('rangos y entradas invalidas', () => {
  const cal = calendarOf(MON_FRI);
  it('indices no enteros o fuera del rango ISO lanzan CalendarInputError', () => {
    expect(() => cal.dateOf(1.5)).toThrow(CalendarInputError);
    expect(() => cal.dateOf(Number.NaN)).toThrow(CalendarInputError);
    expect(() => cal.dateOf(5_000_000)).toThrow(CalendarInputError);
    expect(() => cal.dateOf(-5_000_000)).toThrow(CalendarInputError);
    expect(() => cal.dateOf(3_000_000)).toThrow(CalendarInputError);
  });
  it('fechas invalidas', () => {
    expect(() => cal.B('2026-02-29')).toThrow(CalendarInputError);
    expect(() => cal.Bend('hoy')).toThrow(CalendarInputError);
  });
  it('extremos del rango ISO', () => {
    const wide = calendarOf({ weekdayMinutes: [480, 480, 480, 480, 480, 480, 480] }, '0001-01-01');
    expect(wide.dateOf(0)).toBe('0001-01-01');
    expect(wide.dateOf(wide.B('9999-12-31'))).toBe('9999-12-31');
    expect(() => wide.dateOf(wide.B('9999-12-31') + 1)).toThrow(CalendarInputError);
    expect(() => wide.dateOf(-1)).toThrow(CalendarInputError);
  });
});

describe('todayIn (contrato §3.4, CAL-06)', () => {
  it('Europe/Madrid alrededor de los cambios de hora de 2026', () => {
    const z = 'Europe/Madrid';
    expect(todayIn('2026-03-28T22:59:59Z', z)).toBe('2026-03-28');
    expect(todayIn('2026-03-28T23:30:00Z', z)).toBe('2026-03-29');
    expect(todayIn('2026-03-29T22:30:00Z', z)).toBe('2026-03-30');
    expect(todayIn('2026-10-24T22:30:00Z', z)).toBe('2026-10-25');
    expect(todayIn('2026-10-25T22:30:00Z', z)).toBe('2026-10-25');
    expect(todayIn('2026-10-25T23:00:00Z', z)).toBe('2026-10-26');
  });
  it('Atlantic/Canary y UTC', () => {
    expect(todayIn('2026-11-29T23:30:00Z', 'Atlantic/Canary')).toBe('2026-11-29');
    expect(todayIn('2026-07-01T23:30:00Z', 'Atlantic/Canary')).toBe('2026-07-02');
    expect(todayIn('2026-07-01T23:30:00Z', 'UTC')).toBe('2026-07-01');
  });
  it('acepta milisegundos y fracciones', () => {
    expect(todayIn(Date.UTC(2026, 2, 28, 23, 30), 'Europe/Madrid')).toBe('2026-03-29');
    expect(todayIn('2026-03-28T23:30:00.250Z', 'Europe/Madrid')).toBe('2026-03-29');
  });
  it('rechaza zonas e instantes invalidos', () => {
    expect(() => todayIn('2026-03-28T23:30:00Z', 'Mars/Olympus')).toThrow(CalendarInputError);
    expect(() => todayIn('2026-03-28 23:30', 'UTC')).toThrow(CalendarInputError);
    expect(() => todayIn('2026-02-30T00:00:00Z', 'UTC')).toThrow(CalendarInputError);
    expect(() => todayIn(Number.NaN, 'UTC')).toThrow(CalendarInputError);
    for (const zone of ['', ' UTC', '+01:00', '-05:00', undefined, null, 0]) {
      expect(() => todayIn('2026-03-28T23:30:00Z', zone as string)).toThrow(CalendarInputError);
    }
  });
});
