// `todayIn(instante UTC, zona IANA)`: fecha civil de "hoy" en la zona del proyecto (contrato §3.4).
// Unico lugar del motor donde se permite `Intl` (ADR-003, comprobado por el test de arquitectura A1).
// No lee el reloj: el instante entra como dato. Los cambios de hora (DST) no alteran fechas civiles
// porque se resuelve el desfase de la zona en ese instante concreto.

import {
  MAX_EPOCH_DAY,
  MIN_EPOCH_DAY,
  daysFromCivil,
  daysInMonth,
  isValidIsoDate,
} from './civil.ts';
import type { ISODate } from './civil.ts';
import { CalendarInputError } from './errors.ts';

const MS_PER_DAY = 86_400_000;
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(?:Z|[+-]00:00)$/;

/** Milisegundos desde la epoca de un instante UTC (`YYYY-MM-DDTHH:mm:ss[.sss]Z`) o numero de ms. */
function instantToMs(instant: string | number): number {
  if (typeof instant === 'number') {
    if (!Number.isSafeInteger(instant)) {
      throw new CalendarInputError('INVALID_INSTANT', `Instante no entero: ${String(instant)}`);
    }
    return instant;
  }
  const m = INSTANT.exec(instant);
  if (!m) throw new CalendarInputError('INVALID_INSTANT', `Instante UTC invalido: ${instant}`);
  const [year, month, day, hour, minute, second] = [m[1], m[2], m[3], m[4], m[5], m[6]].map(
    Number,
  ) as [number, number, number, number, number, number];
  const millis = m[7] === undefined ? 0 : Number(m[7].padEnd(3, '0'));
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new CalendarInputError('INVALID_INSTANT', `Instante UTC invalido: ${instant}`);
  }
  return (
    daysFromCivil(year, month, day) * MS_PER_DAY +
    ((hour * 60 + minute) * 60 + second) * 1000 +
    millis
  );
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  if (
    typeof timeZone !== 'string' ||
    timeZone.length === 0 ||
    timeZone.trim() !== timeZone ||
    /^[+-]/.test(timeZone)
  ) {
    throw new CalendarInputError('INVALID_TIMEZONE', 'Se requiere una zona IANA explicita');
  }
  let f = formatters.get(timeZone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        calendar: 'gregory',
        numberingSystem: 'latn',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    } catch {
      throw new CalendarInputError('INVALID_TIMEZONE', `Zona horaria IANA invalida: ${timeZone}`);
    }
    formatters.set(timeZone, f);
  }
  return f;
}

/**
 * Fecha civil `YYYY-MM-DD` del instante UTC en la zona IANA indicada.
 * El instante es una cadena ISO UTC (`2026-03-28T22:59:59Z`) o milisegundos desde la epoca.
 */
export function todayIn(instant: string | number, timeZone: string): ISODate {
  const ms = instantToMs(instant);
  // Margen de un dia respecto al rango ISO para no depender del desfase de la zona.
  if (ms < (MIN_EPOCH_DAY + 1) * MS_PER_DAY || ms >= MAX_EPOCH_DAY * MS_PER_DAY) {
    throw new CalendarInputError('INVALID_INSTANT', `Instante fuera de rango: ${String(instant)}`);
  }
  let year = '';
  let month = '';
  let day = '';
  for (const part of formatterFor(timeZone).formatToParts(ms)) {
    if (part.type === 'year') year = part.value;
    else if (part.type === 'month') month = part.value;
    else if (part.type === 'day') day = part.value;
  }
  const date = `${year.padStart(4, '0')}-${month}-${day}`;
  // Garantiza un resultado ISO valido (y detecta cualquier locale/calendario inesperado).
  return isValidIsoDate(date) ? date : failFormat(date);
}

function failFormat(date: string): never {
  throw new CalendarInputError('INVALID_INSTANT', `Fecha civil no ISO obtenida de Intl: ${date}`);
}
