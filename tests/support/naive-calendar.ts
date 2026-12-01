// Segundo oraculo del calendario: implementacion INGENUA e independiente del motor.
// Recorre dia a dia y usa `Date` de JavaScript solo para la aritmetica civil (el motor usa la suya),
// de modo que cualquier error de bisiestos, dias de la semana o indices se detecta por contraste.
// Solo para pruebas: nunca importar desde el paquete del motor.
const MS_DAY = 86_400_000;
const GUARD = 400_000;

export const isoToDay = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / MS_DAY;
export const dayToIso = (day: number): string => new Date(day * MS_DAY).toISOString().slice(0, 10);
/** lunes = 0 ... domingo = 6 */
export const naiveWeekday = (day: number): number => (new Date(day * MS_DAY).getUTCDay() + 6) % 7;

export interface NaiveInput {
  weekdayMinutes: number[];
  exceptions: { date: string; minutes: number }[];
}

export class NaiveCalendar {
  readonly start: number;
  private readonly overrides: Map<number, number>;

  constructor(
    private readonly input: NaiveInput,
    startIso: string,
  ) {
    this.start = isoToDay(startIso);
    this.overrides = new Map(input.exceptions.map((e) => [isoToDay(e.date), e.minutes]));
  }

  minutes(day: number): number {
    const o = this.overrides.get(day);
    return o !== undefined ? o : (this.input.weekdayMinutes[naiveWeekday(day)] as number);
  }

  isWorking(day: number): boolean {
    return this.minutes(day) > 0;
  }

  private nextWorking(day: number): number {
    for (let d = day, i = 0; i < GUARD; d++, i++) if (this.isWorking(d)) return d;
    throw new Error('sin dias laborables');
  }

  /** Dias laborables en [start, day) (o negativo si day < start). */
  private count(day: number): number {
    let k = 0;
    if (day >= this.start) {
      for (let d = this.start; d < day; d++) if (this.isWorking(d)) k++;
    } else {
      for (let d = day; d < this.start; d++) if (this.isWorking(d)) k--;
    }
    return k;
  }

  B(iso: string): number {
    return this.count(this.nextWorking(isoToDay(iso)));
  }

  Bend(iso: string): number {
    return this.count(this.nextWorking(isoToDay(iso) + 1));
  }

  dateOf(k: number): string {
    if (k >= 0) {
      for (let d = this.start, seen = -1, g = 0; g < GUARD; d++, g++) {
        if (this.isWorking(d) && ++seen === k) return dayToIso(d);
      }
    } else {
      for (let d = this.start - 1, seen = 0, g = 0; g < GUARD; d--, g++) {
        if (this.isWorking(d) && --seen === k) return dayToIso(d);
      }
    }
    throw new Error('indice fuera de rango');
  }

  firstWorkingOnOrAfter(iso: string): string {
    return dayToIso(this.nextWorking(isoToDay(iso)));
  }
}
