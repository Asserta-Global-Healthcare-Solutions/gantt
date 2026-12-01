// Microbenchmark reproducible del calendario civil (AP-016). Se ejecuta con `pnpm test:performance`
// (Node >= 24 ejecuta TypeScript borrando tipos). Mide B / Bend / dateOf sobre un calendario de 10 anyos.
//
// Metodologia: semilla fija (consultas identicas en cada ejecucion), calentamiento descartado,
// N muestras independientes (cada muestra = un lote de OPS_PER_SAMPLE operaciones cronometrado con
// performance.now), resultado por operacion en nanosegundos con p50/p95/min/max, y entorno registrado.
// NO define umbrales ni falla por tiempo: informa. El benchmark del motor completo (1.000 tareas /
// 2.000 vinculos, <= 50 ms p95) depende de AP-019 y NO forma parte de este ticket.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  createCalendar,
  ENGINE_CONTRACT_VERSION,
  formatIsoDate,
  parseIsoDate,
} from '../../packages/scheduling-engine/src/index.ts';
import { mulberry32 } from '../support/calendar-cases.ts';

const SEED = 20261130;
const WARMUP_SAMPLES = 20;
const SAMPLES = 50;
const OPS_PER_SAMPLE = 20_000;
const WORKLOAD = 4096;
const START = '2026-11-30';

const ROOT = resolve(import.meta.dirname, '..', '..');
const rnd = mulberry32(SEED);
const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));

// Calendario de 10 anyos: L-V 480 min, ~14 festivos/anyo (algunos en fin de semana) y 6 sabados laborables.
const startDay = parseIsoDate(START);
const exceptionDays = new Map<number, number>();
while (exceptionDays.size < 14 * 11) exceptionDays.set(startDay + int(-365, 3700), 0);
for (let i = 0; i < 6; i++) exceptionDays.set(startDay + 7 * int(-50, 520) + 5, 240);
const calendarVersion = {
  weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
  exceptions: [...exceptionDays].map(([day, minutes]) => ({ date: formatIsoDate(day), minutes })),
};
const built = createCalendar(calendarVersion, START);
if (!built.ok) throw new Error(`calendario de benchmark invalido: ${JSON.stringify(built.errors)}`);
const cal = built.calendar;

const days = Array.from({ length: WORKLOAD }, () => startDay + int(-200, 3700));
const dates = days.map(formatIsoDate);
const indices = Array.from({ length: WORKLOAD }, () => int(-150, 2600));

let sink = 0; // evita que el motor elimine el codigo medido

const operations: Record<string, () => void> = {
  'B(iso)': () => {
    for (let i = 0; i < OPS_PER_SAMPLE; i++) sink += cal.B(dates[i % WORKLOAD] as string);
  },
  'Bend(iso)': () => {
    for (let i = 0; i < OPS_PER_SAMPLE; i++) sink += cal.Bend(dates[i % WORKLOAD] as string);
  },
  'dateOf(k)': () => {
    for (let i = 0; i < OPS_PER_SAMPLE; i++)
      sink += cal.dateOf(indices[i % WORKLOAD] as number).length;
  },
  'bOfDay(epochDay)': () => {
    for (let i = 0; i < OPS_PER_SAMPLE; i++) sink += cal.bOfDay(days[i % WORKLOAD] as number);
  },
  'bendOfDay(epochDay)': () => {
    for (let i = 0; i < OPS_PER_SAMPLE; i++) sink += cal.bendOfDay(days[i % WORKLOAD] as number);
  },
  'dayOf(k)': () => {
    for (let i = 0; i < OPS_PER_SAMPLE; i++) sink += cal.dayOf(indices[i % WORKLOAD] as number);
  },
};

function percentile(sorted: number[], p: number): number {
  // Rango mas cercano (nearest-rank).
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1] as number;
}

function summarize(valuesNs: number[]) {
  const sorted = [...valuesNs].sort((a, b) => a - b);
  const round = (n: number) => Math.round(n * 10) / 10;
  return {
    samples: sorted.length,
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    min: round(sorted[0] as number),
    max: round(sorted[sorted.length - 1] as number),
  };
}

const results: Record<string, ReturnType<typeof summarize>> = {};
for (const [name, run] of Object.entries(operations)) {
  for (let i = 0; i < WARMUP_SAMPLES; i++) run();
  const samplesNs: number[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const t0 = performance.now();
    run();
    samplesNs.push(((performance.now() - t0) * 1e6) / OPS_PER_SAMPLE);
  }
  results[name] = summarize(samplesNs);
}

// Construccion del indice (una vez por version de calendario / proyecto).
const buildUs: number[] = [];
for (let i = 0; i < WARMUP_SAMPLES; i++) createCalendar(calendarVersion, START);
for (let i = 0; i < SAMPLES; i++) {
  const t0 = performance.now();
  createCalendar(calendarVersion, START);
  buildUs.push((performance.now() - t0) * 1e3);
}

function git(args: string[]): string | null {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

const report = {
  benchmark: 'calendar',
  ticket: 'AP-016',
  engineContractVersion: ENGINE_CONTRACT_VERSION,
  methodology: {
    seed: SEED,
    warmupSamplesPerOperation: WARMUP_SAMPLES,
    samplesPerOperation: SAMPLES,
    operationsPerSample: OPS_PER_SAMPLE,
    workloadSize: WORKLOAD,
    unit: 'ns por operacion (p50/p95 sobre las muestras)',
    calendar: {
      weekdayMinutes: calendarVersion.weekdayMinutes,
      exceptions: calendarVersion.exceptions.length,
      startDate: START,
      horizonYears: 10,
      maxIndex: cal.horizon.maxIndex,
    },
  },
  environment: {
    node: process.version,
    v8: process.versions.v8,
    platform: `${process.platform} ${process.arch}`,
    os: `${os.type()} ${os.release()}`,
    cpu: os.cpus()[0]?.model ?? 'desconocida',
    logicalCores: os.cpus().length,
    totalMemoryGiB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    gitCommit: git(['rev-parse', 'HEAD']),
    gitDirty: (git(['status', '--porcelain']) ?? '') !== '',
  },
  results,
  indexBuildMicroseconds: summarize(buildUs),
  checksum: sink,
};

const outDir = join(ROOT, 'test-results', 'performance');
mkdirSync(outDir, { recursive: true });
const json = JSON.stringify(report, null, 2);
writeFileSync(join(outDir, 'calendar.json'), `${json}\n`);
process.stdout.write(`${json}\n`);
