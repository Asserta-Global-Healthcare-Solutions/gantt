// Aritmetica civil propia (calendario gregoriano proleptico) sobre enteros "dia-epoca".
// Dia-epoca 0 = 1970-01-01. Sin Date, sin Temporal, sin Intl: determinista e isomorfica (ADR-003).
// Algoritmos de dias-desde-civil de H. Hinnant (dominio publico), con division entera por defecto.

import { CalendarInputError } from './errors.ts';

/** Fecha civil ISO `YYYY-MM-DD` (anyos 0001..9999). */
export type ISODate = string;

/** Menor y mayor dia-epoca representables como ISO de cuatro cifras (0001-01-01 y 9999-12-31). */
export const MIN_EPOCH_DAY = -719162;
export const MAX_EPOCH_DAY = 2932896;

export function floorDiv(a: number, b: number): number {
  return Math.floor(a / b);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** Dia-epoca de una fecha civil ya validada. */
export function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = floorDiv(y, 400);
  const yoe = y - era * 400;
  const doy = floorDiv(153 * (month + (month > 2 ? -3 : 9)) + 2, 5) + day - 1;
  const doe = yoe * 365 + floorDiv(yoe, 4) - floorDiv(yoe, 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Fecha civil de un dia-epoca. */
export function civilFromDays(epochDay: number): { year: number; month: number; day: number } {
  const z = epochDay + 719468;
  const era = floorDiv(z, 146097);
  const doe = z - era * 146097;
  const yoe = floorDiv(
    doe - floorDiv(doe, 1460) + floorDiv(doe, 36524) - floorDiv(doe, 146096),
    365,
  );
  const doy = doe - (365 * yoe + floorDiv(yoe, 4) - floorDiv(yoe, 100));
  const mp = floorDiv(5 * doy + 2, 153);
  const day = doy - floorDiv(153 * mp + 2, 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

/** Dia de la semana de un dia-epoca: lunes = 0 ... domingo = 6 (orden de `weekdayMinutes`). */
export function weekdayOf(epochDay: number): number {
  // 1970-01-01 fue jueves (3).
  return (((epochDay + 3) % 7) + 7) % 7;
}

/** Parseo estricto de `YYYY-MM-DD` por codigos de caracter (sin expresiones regulares: ruta caliente). */
function isoParts(value: unknown): [number, number, number] | null {
  if (typeof value !== 'string' || value.length !== 10) return null;
  let year = 0;
  let month = 0;
  let day = 0;
  for (let i = 0; i < 10; i++) {
    const c = value.charCodeAt(i);
    if (i === 4 || i === 7) {
      if (c !== 45) return null;
      continue;
    }
    if (c < 48 || c > 57) return null;
    const digit = c - 48;
    if (i < 4) year = year * 10 + digit;
    else if (i < 7) month = month * 10 + digit;
    else day = day * 10 + digit;
  }
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return [year, month, day];
}

export function isValidIsoDate(value: unknown): value is ISODate {
  return isoParts(value) !== null;
}

/** `YYYY-MM-DD` -> dia-epoca. Lanza `CalendarInputError('INVALID_ISO_DATE')` si no es una fecha real. */
export function parseIsoDate(value: ISODate): number {
  const parts = isoParts(value);
  if (!parts) {
    throw new CalendarInputError('INVALID_ISO_DATE', `Fecha ISO invalida: ${String(value)}`);
  }
  return daysFromCivil(parts[0], parts[1], parts[2]);
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

/** Dia-epoca -> `YYYY-MM-DD`. Lanza `INDEX_OUT_OF_RANGE` fuera de 0001-01-01..9999-12-31. */
export function formatIsoDate(epochDay: number): ISODate {
  if (!Number.isInteger(epochDay) || epochDay < MIN_EPOCH_DAY || epochDay > MAX_EPOCH_DAY) {
    throw new CalendarInputError(
      'INDEX_OUT_OF_RANGE',
      `Dia-epoca fuera del rango ISO de cuatro cifras: ${String(epochDay)}`,
    );
  }
  const { year, month, day } = civilFromDays(epochDay);
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/**
 * Suma `years` anyos a un dia-epoca conservando mes y dia; si el dia no existe
 * (29-feb en un anyo no bisiesto) se usa el ultimo dia del mes (contrato §3.3).
 */
export function addYearsClamped(epochDay: number, years: number): number {
  const { year, month, day } = civilFromDays(epochDay);
  const target = year + years;
  return daysFromCivil(target, month, Math.min(day, daysInMonth(target, month)));
}
