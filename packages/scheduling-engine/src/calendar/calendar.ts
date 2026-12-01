// Calendario civil con indice de dia laborable (contrato AP-004 §3).
//
// Estructura de acceso. Sea G(n) = numero de dias laborables anteriores al dia-epoca n, medido desde
// un lunes de referencia lejano (solo importan las diferencias). G se descompone en
//   G(n) = F(n) + D(n)
//   F(n): patron semanal puro, en O(1): semanas completas * laborables/semana + tabla de prefijos.
//   D(n): efecto de las excepciones que cambian el caracter laborable de su fecha; prefijos de
//         deltas (+1 / -1) sobre las fechas ordenadas, localizado por busqueda binaria, O(log e).
// Con p = inicio del proyecto (indice 0) y g0 = G(p):
//   B(x)    = G(x) - g0        (dias laborables en [p, x): indice del primer laborable >= x)
//   Bend(x) = G(x + 1) - g0    (primer laborable > x)
//   dateOf(k): el unico dia laborable n con G(n) = g0 + k, por busqueda exponencial + binaria
//              sobre G (monotona no decreciente), O(log distancia * log e). Nunca recorre dia a dia.
// Los indices negativos (dias laborables anteriores al inicio) salen de la misma formula.

import {
  MAX_EPOCH_DAY,
  MIN_EPOCH_DAY,
  addYearsClamped,
  floorDiv,
  formatIsoDate,
  parseIsoDate,
  weekdayOf,
} from './civil.ts';
import type { ISODate } from './civil.ts';
import { CalendarInputError } from './errors.ts';
import type { CalendarValidationError } from './errors.ts';

export interface CalendarException {
  readonly date: ISODate;
  /** Minutos laborables de esa fecha; 0 = no laborable, > 0 = laborable. */
  readonly minutes: number;
}

/** Instantanea inmutable de calendario (CH-04): `weekdayMinutes` = [L, M, X, J, V, S, D]. */
export interface CalendarVersion {
  readonly weekdayMinutes: readonly number[];
  readonly exceptions?: readonly CalendarException[];
}

export interface Horizon {
  /** Ultimo dia civil permitido: inicio + 10 anyos (29-feb -> ultimo dia del mes), contrato §3.3. */
  readonly limitDate: ISODate;
  readonly limitDay: number;
  /** Mayor indice laborable `k` con `dateOf(k) <= limitDate`. */
  readonly maxIndex: number;
}

export interface Calendar {
  readonly projectStartDate: ISODate;
  readonly projectStartDay: number;
  readonly horizon: Horizon;
  /** Minutos laborables de una fecha (excepcion si existe; si no, `weekdayMinutes`). */
  minutesOn(date: ISODate): number;
  isWorkingDay(date: ISODate): boolean;
  /** `B(x)`: indice del primer dia laborable >= x. */
  B(date: ISODate): number;
  /** `Bend(x)`: indice del primer dia laborable > x. */
  Bend(date: ISODate): number;
  /** `dateOf(k)`: fecha civil del dia laborable `k` (negativo = anterior al inicio). */
  dateOf(index: number): ISODate;
  /** Variantes sobre dia-epoca (sin parseo de cadenas) para los bucles internos del motor. */
  bOfDay(epochDay: number): number;
  bendOfDay(epochDay: number): number;
  dayOf(index: number): number;
  /** `true` si `dateOf(index)` supera el horizonte de 10 anyos (`HORIZON_EXCEEDED`). */
  exceedsHorizon(index: number): boolean;
}

export type CalendarResult =
  | { readonly ok: true; readonly calendar: Calendar }
  | { readonly ok: false; readonly errors: readonly CalendarValidationError[] };

/** Cota de |k| (mas indices laborables de los que caben entre 0001 y 9999). */
const MAX_ABS_INDEX = 4_000_000;
/** Lunes de referencia (1969-12-29): weekdayOf(-3) = 0. */
const MONDAY_OFFSET = 3;

interface Compiled {
  readonly weekdayMinutes: readonly number[];
  readonly workingPerWeek: number;
  /** [dia-epoca, minutos] por fecha de excepcion. */
  readonly exceptionMinutes: ReadonlyMap<number, number>;
}

function invalid(message: string): never {
  throw new CalendarInputError('INVALID_CALENDAR', message);
}

function compile(calendar: CalendarVersion): Compiled {
  const wm: unknown = calendar.weekdayMinutes;
  if (!Array.isArray(wm) || wm.length !== 7) invalid('weekdayMinutes debe tener 7 elementos');
  const weekdayMinutes = (wm as unknown[]).map((m) => {
    if (typeof m !== 'number' || !Number.isSafeInteger(m) || m < 0) {
      invalid('weekdayMinutes: enteros >= 0');
    }
    return m;
  });
  const exceptionMinutes = new Map<number, number>();
  for (const e of calendar.exceptions ?? []) {
    const day = parseIsoDate(e.date);
    if (typeof e.minutes !== 'number' || !Number.isSafeInteger(e.minutes) || e.minutes < 0) {
      invalid(`excepcion ${e.date}: minutos enteros >= 0`);
    }
    if (exceptionMinutes.has(day)) invalid(`excepcion duplicada: ${e.date}`);
    exceptionMinutes.set(day, e.minutes);
  }
  const workingPerWeek = weekdayMinutes.filter((m) => m > 0).length;
  return { weekdayMinutes, workingPerWeek, exceptionMinutes };
}

/**
 * Valida un calendario (contrato §3.3). Devuelve `CALENDAR_NO_WORKING_DAYS` si ningun dia de la
 * semana es laborable (las excepciones no lo rescatan). Una estructura invalida lanza
 * `CalendarInputError` (la rechaza antes la capa de esquema).
 */
export function validateCalendar(calendar: CalendarVersion): CalendarValidationError[] {
  return compile(calendar).workingPerWeek === 0 ? [{ code: 'CALENDAR_NO_WORKING_DAYS' }] : [];
}

/** Primer indice del array ordenado con valor >= x (= numero de elementos < x). */
function countBelow(sorted: readonly number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((sorted[mid] as number) < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Construye el calendario de un proyecto. Errores del contrato: `CALENDAR_NO_WORKING_DAYS` y
 * `PROJECT_START_NON_WORKING` (este ultimo solo se informa si hay dias laborables).
 */
export function createCalendar(calendar: CalendarVersion, startDate: ISODate): CalendarResult {
  const compiled = compile(calendar);
  const projectStartDay = parseIsoDate(startDate);
  if (compiled.workingPerWeek === 0) {
    return { ok: false, errors: [{ code: 'CALENDAR_NO_WORKING_DAYS' }] };
  }
  const { weekdayMinutes, workingPerWeek, exceptionMinutes } = compiled;

  const minutesOnDay = (day: number): number => {
    const ex = exceptionMinutes.get(day);
    return ex !== undefined ? ex : (weekdayMinutes[weekdayOf(day)] as number);
  };
  if (minutesOnDay(projectStartDay) <= 0) {
    return { ok: false, errors: [{ code: 'PROJECT_START_NON_WORKING' }] };
  }

  // F: prefijos del patron semanal. prefix[r] = laborables entre lunes y el dia r (exclusivo).
  const prefix: number[] = [0];
  for (let i = 0; i < 7; i++)
    prefix.push((prefix[i] as number) + ((weekdayMinutes[i] as number) > 0 ? 1 : 0));

  // D: solo las excepciones que cambian el caracter laborable de su fecha.
  const exDays: number[] = [];
  const exDeltas: number[] = [];
  for (const [day, minutes] of [...exceptionMinutes].sort((a, b) => a[0] - b[0])) {
    const baseWorking = (weekdayMinutes[weekdayOf(day)] as number) > 0;
    const delta = (minutes > 0 ? 1 : 0) - (baseWorking ? 1 : 0);
    if (delta !== 0) {
      exDays.push(day);
      exDeltas.push(delta);
    }
  }
  const exPrefix: number[] = [0];
  for (let i = 0; i < exDeltas.length; i++) {
    exPrefix.push((exPrefix[i] as number) + (exDeltas[i] as number));
  }

  const G = (day: number): number => {
    const m = day + MONDAY_OFFSET;
    const weeks = floorDiv(m, 7);
    return (
      weeks * workingPerWeek +
      (prefix[m - weeks * 7] as number) +
      (exPrefix[countBelow(exDays, day)] as number)
    );
  };
  const g0 = G(projectStartDay);

  const checkDay = (day: number): number => {
    if (!Number.isSafeInteger(day) || day < MIN_EPOCH_DAY - 1 || day > MAX_EPOCH_DAY + 1) {
      throw new CalendarInputError(
        'INDEX_OUT_OF_RANGE',
        `Dia-epoca fuera de rango: ${String(day)}`,
      );
    }
    return day;
  };
  const bOfDay = (day: number): number => G(checkDay(day)) - g0;
  const bendOfDay = (day: number): number => G(checkDay(day) + 1) - g0;

  const dayOf = (index: number): number => {
    if (typeof index !== 'number' || !Number.isSafeInteger(index)) {
      throw new CalendarInputError('INVALID_INDEX', `Indice laborable no entero: ${String(index)}`);
    }
    if (Math.abs(index) > MAX_ABS_INDEX) {
      throw new CalendarInputError(
        'INDEX_OUT_OF_RANGE',
        `Indice laborable fuera de rango: ${index}`,
      );
    }
    const target = g0 + index;
    // Se busca el menor m en [MIN, MAX + 1] con G(m) > target; el dia pedido es m - 1.
    if (G(MAX_EPOCH_DAY + 1) <= target || G(MIN_EPOCH_DAY) > target) {
      throw new CalendarInputError(
        'INDEX_OUT_OF_RANGE',
        `Indice laborable fuera del rango ISO: ${index}`,
      );
    }
    const guess = Math.min(
      MAX_EPOCH_DAY,
      Math.max(MIN_EPOCH_DAY, projectStartDay + Math.trunc((index * 7) / workingPerWeek)),
    );
    let lo: number;
    let hi: number;
    if (G(guess) > target) {
      hi = guess;
      let step = 1;
      lo = hi - step;
      while (lo > MIN_EPOCH_DAY && G(lo) > target) {
        hi = lo;
        step *= 2;
        lo = hi - step;
      }
      if (lo < MIN_EPOCH_DAY) lo = MIN_EPOCH_DAY;
    } else {
      lo = guess;
      let step = 1;
      hi = lo + step;
      while (hi < MAX_EPOCH_DAY + 1 && G(hi) <= target) {
        lo = hi;
        step *= 2;
        hi = lo + step;
      }
      if (hi > MAX_EPOCH_DAY + 1) hi = MAX_EPOCH_DAY + 1;
    }
    while (hi - lo > 1) {
      const mid = lo + ((hi - lo) >>> 1);
      if (G(mid) > target) hi = mid;
      else lo = mid;
    }
    return hi - 1;
  };

  const limitDay = addYearsClamped(projectStartDay, 10);
  const horizon: Horizon = Object.freeze({
    limitDate: formatIsoDate(Math.min(limitDay, MAX_EPOCH_DAY)),
    limitDay,
    maxIndex: G(limitDay + 1) - g0 - 1,
  });

  const result: Calendar = {
    projectStartDate: startDate,
    projectStartDay,
    horizon,
    minutesOn: (date) => minutesOnDay(parseIsoDate(date)),
    isWorkingDay: (date) => minutesOnDay(parseIsoDate(date)) > 0,
    B: (date) => bOfDay(parseIsoDate(date)),
    Bend: (date) => bendOfDay(parseIsoDate(date)),
    dateOf: (index) => formatIsoDate(dayOf(index)),
    bOfDay,
    bendOfDay,
    dayOf,
    exceedsHorizon: (index) => index > horizon.maxIndex,
  };
  return { ok: true, calendar: result };
}
