// Soporte compartido por el runner de casos dorados (Node/Vitest) y la prueba de isomorfia
// (Node vs Chromium). No importa nada de Node ni del DOM: el mismo codigo se ejecuta en ambos entornos,
// y el motor se inyecta como parametro. Contrato: docs/f0/AP-004-contrato-motor.md §3.
import type * as Engine from '../../packages/scheduling-engine/src/index.ts';

export type EngineModule = typeof Engine;

export interface CalendarQuery {
  op: 'B' | 'Bend' | 'dateOf' | 'todayIn';
  date?: string;
  idx?: number;
  instant?: string;
  timeZone?: string;
}

export interface GoldenCase {
  id: string;
  title: string;
  input: Record<string, unknown>;
  expected: Record<string, unknown>;
}

export interface GoldenFile {
  group: string;
  kind: string;
  defaults?: Record<string, unknown>;
  cases: GoldenCase[];
}

export type CaseOutcome =
  { outcome: 'ok'; queries: (string | number)[] } | { outcome: 'error'; errors: string[] };

interface CaseInput {
  project: { startDate: string; timezone: string };
  calendar: Engine.CalendarVersion;
  queries: CalendarQuery[];
}

function runQuery(engine: EngineModule, calendar: Engine.Calendar | null, q: CalendarQuery) {
  if (q.op === 'todayIn') return engine.todayIn(q.instant as string, q.timeZone as string);
  if (!calendar) throw new Error('consulta de calendario sin calendario valido');
  if (q.op === 'B') return calendar.B(q.date as string);
  if (q.op === 'Bend') return calendar.Bend(q.date as string);
  return calendar.dateOf(q.idx as number);
}

/** Evalua un caso `kind: "calendar"` (defaults fusionados superficialmente con `input`). */
export function evaluateCalendarCase(
  engine: EngineModule,
  defaults: Record<string, unknown> | undefined,
  kase: GoldenCase,
): CaseOutcome {
  const input = { ...defaults, ...kase.input } as unknown as CaseInput;
  const result = engine.createCalendar(input.calendar, input.project.startDate);
  if (!result.ok) {
    return { outcome: 'error', errors: [...new Set(result.errors.map((e) => e.code))].sort() };
  }
  return {
    outcome: 'ok',
    queries: input.queries.map((q) => runQuery(engine, result.calendar, q)),
  };
}

/** Diferencias entre lo esperado y lo obtenido: parcial en objetos, exacta en listas (schema.json). */
export function diffExpected(expected: unknown, actual: unknown, path = ''): string[] {
  const out: string[] = [];
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      return [`${path}: esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(actual)}`];
    }
    expected.forEach((e, i) => out.push(...diffExpected(e, actual[i], `${path}[${i}]`)));
    return out;
  }
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object') {
      return [`${path}: esperado objeto, obtenido ${JSON.stringify(actual)}`];
    }
    for (const key of Object.keys(expected)) {
      out.push(
        ...diffExpected(
          (expected as Record<string, unknown>)[key],
          (actual as Record<string, unknown>)[key],
          path ? `${path}.${key}` : key,
        ),
      );
    }
    return out;
  }
  return Object.is(expected, actual)
    ? []
    : [`${path}: esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(actual)}`];
}

/** JSON canonico: claves ordenadas, sin espacios. Es la unidad de comparacion byte a byte. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`)
    .join(',')}}`;
}

// ---------- Corpus pseudoaleatorio determinista (semilla fija) para PR-12 ----------

/** mulberry32: PRNG de 32 bits determinista (no usa Math.random). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ZONES = [
  'Europe/Madrid',
  'Atlantic/Canary',
  'UTC',
  'America/New_York',
  'Asia/Kolkata',
  'Pacific/Auckland',
  'America/Sao_Paulo',
];

function pad(n: number, w: number): string {
  return String(n).padStart(w, '0');
}

function isoOfDay(engine: EngineModule, day: number): string {
  // Fecha ISO de un dia-epoca usando solo el motor (formatIsoDate).
  return engine.formatIsoDate(day);
}

export interface CorpusCalendar {
  calendar: Engine.CalendarVersion;
  startDate: string;
  queries: CalendarQuery[];
}

export interface Corpus {
  calendars: CorpusCalendar[];
  today: CalendarQuery[];
}

/** Construye el corpus a partir del propio motor solo para formatear fechas (determinista). */
export function buildCorpus(engine: EngineModule, seed: number, calendars = 60): Corpus {
  const rnd = mulberry32(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const base = engine.parseIsoDate('2020-01-01');
  const out: CorpusCalendar[] = [];
  for (let c = 0; c < calendars; c++) {
    const weekdayMinutes = Array.from(
      { length: 7 },
      () => [0, 0, 60, 240, 480][int(0, 4)] as number,
    );
    const start = base + int(0, 365 * 12);
    const exceptions: Engine.CalendarException[] = [];
    const seen = new Set<number>();
    for (let i = int(0, 250); i > 0; i--) {
      const day = start + int(-400, 3800);
      if (seen.has(day)) continue;
      seen.add(day);
      exceptions.push({
        date: isoOfDay(engine, day),
        minutes: [0, 0, 120, 480][int(0, 3)] as number,
      });
    }
    // Cada calendario del corpus debe ejecutar consultas, sin saltarse inicios no laborables.
    weekdayMinutes[0] = 480;
    const startDate = isoOfDay(engine, start);
    const atStart = exceptions.find((e) => e.date === startDate);
    if (atStart) exceptions.splice(exceptions.indexOf(atStart), 1);
    exceptions.push({ date: startDate, minutes: 480 });
    const queries: CalendarQuery[] = [];
    for (let i = 0; i < 80; i++) {
      const d = isoOfDay(engine, start + int(-1500, 4200));
      queries.push(
        { op: 'B', date: d },
        { op: 'Bend', date: d },
        { op: 'dateOf', idx: int(-1100, 3000) },
      );
    }
    out.push({
      calendar: { weekdayMinutes, exceptions },
      startDate: isoOfDay(engine, start),
      queries,
    });
  }
  const today: CalendarQuery[] = [];
  for (let i = 0; i < 400; i++) {
    const ms = Date.UTC(2000, 0, 1) + Math.floor(rnd() * 60 * 365.25 * 86_400_000);
    const iso = new Date(ms).toISOString();
    today.push({
      op: 'todayIn',
      instant: `${iso.slice(0, 19)}Z`,
      timeZone: ZONES[int(0, ZONES.length - 1)] as string,
    });
  }
  // Instantes en torno a los cambios de hora de Europa (ultimo domingo de marzo y octubre).
  for (let year = 2024; year <= 2030; year++) {
    for (const [month, transition] of [
      [3, 1],
      [10, 1],
    ] as const) {
      let day = engine.parseIsoDate(`${pad(year, 4)}-${pad(month, 2)}-31`);
      while (engine.weekdayOf(day) !== 6) day -= 1;
      const iso = isoOfDay(engine, day);
      for (const minutes of [-61, -1, 0, 1, 59, 60, 61, 119, 120, 121]) {
        const total = transition * 60 + minutes;
        const dayOffset = Math.floor(total / 1440);
        const rem = total - dayOffset * 1440;
        const date = dayOffset === 0 ? iso : isoOfDay(engine, day + dayOffset);
        for (const timeZone of ['Europe/Madrid', 'Atlantic/Canary']) {
          today.push({
            op: 'todayIn',
            instant: `${date}T${pad(Math.floor(rem / 60), 2)}:${pad(rem % 60, 2)}:00Z`,
            timeZone,
          });
        }
      }
    }
  }
  return { calendars: out, today };
}

export function evaluateCorpus(engine: EngineModule, corpus: Corpus): unknown {
  const calendars = corpus.calendars.map((c) => {
    const result = engine.createCalendar(c.calendar, c.startDate);
    if (!result.ok) return { errors: result.errors.map((e) => e.code) };
    return { queries: c.queries.map((q) => runQuery(engine, result.calendar, q)) };
  });
  const today = corpus.today.map((q) => runQuery(engine, null, q));
  return { calendars, today };
}

// ---------- Ejecucion completa (misma funcion en Node y en el navegador) ----------

export interface IsomorphismInput {
  /** Ficheros dorados con `kind: "calendar"`. */
  golden: GoldenFile[];
  corpus: Corpus;
}

export function runCalendarSuite(engine: EngineModule, input: IsomorphismInput) {
  return {
    engineContractVersion: engine.ENGINE_CONTRACT_VERSION,
    golden: input.golden.flatMap((file) =>
      file.cases.map((kase) => {
        const actual = evaluateCalendarCase(engine, file.defaults, kase);
        return { id: kase.id, actual, problems: diffExpected(kase.expected, actual) };
      }),
    ),
    corpus: evaluateCorpus(engine, input.corpus),
  };
}
