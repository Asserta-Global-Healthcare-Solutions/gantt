// AP-019: full CURRENT forward pipeline, not future rollup/CPM or API latency.
import { performance } from 'node:perf_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import {
  scheduleForward,
  ENGINE_CONTRACT_VERSION,
} from '../../packages/scheduling-engine/src/index.ts';
import type {
  ProjectInput,
  TaskInput,
  Dependency,
} from '../../packages/scheduling-engine/src/index.ts';
const SEED = 20261216,
  WARMUP = 20,
  N = 50,
  MAX_P95_MS = 50;
let state = SEED;
const random = () => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state;
};
const id = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
const tasks: TaskInput[] = Array.from({ length: 1000 }, (_, i) => ({
  id: id(i),
  kind: i % 20 === 0 ? 'milestone' : 'task',
  ...(i % 20 === 0 ? {} : { durationDays: (i % 3) + 1 }),
  ...(i % 31 === 0
    ? { scheduleMode: 'manual' as const, fixedStart: '2026-12-01' }
    : i % 43 === 0
      ? { status: 'en_curso' as const, actualStart: '2026-11-30' }
      : i % 47 === 0
        ? { status: 'completada' as const, actualStart: '2026-11-30', actualFinish: '2026-12-01' }
        : {}),
}));
// Milestones are never running (schema constraint).
for (let i = 0; i < tasks.length; i++) {
  if (tasks[i]!.kind === 'milestone' && tasks[i]!.status === 'en_curso')
    tasks[i] = { id: id(i), kind: 'milestone' };
  if (tasks[i]!.kind === 'milestone' && tasks[i]!.status === 'completada')
    tasks[i] = { id: id(i), kind: 'milestone', status: 'completada', actualFinish: '2026-12-01' };
}
const dependencies: Dependency[] = [],
  seen = new Set<string>();
function add(a: number, b: number, type: Dependency['type'], lagDays: number) {
  const key = `${a},${b},${type}`;
  if (seen.has(key)) return;
  seen.add(key);
  dependencies.push({
    id: `d${dependencies.length}`,
    predecessorId: id(a),
    successorId: id(b),
    type,
    lagDays,
  });
}
for (let i = 1; i < 1000; i++) add(i - 1, i, 'FS', 0);
while (dependencies.length < 2000) {
  let a = random() % 1000,
    b = random() % 1000;
  if (a === b) continue;
  if (a > b) [a, b] = [b, a];
  add(a, b, (['FS', 'SS', 'FF', 'SF'] as const)[random() % 4]!, (random() % 5) - 2);
}
const input: ProjectInput = {
  project: { startDate: '2026-11-30', timezone: 'Europe/Madrid' },
  calendar: {
    weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
    exceptions: [{ date: '2026-12-08', minutes: 0 }],
  },
  today: '2026-12-02',
  engineVersion: ENGINE_CONTRACT_VERSION,
  tasks,
  dependencies,
};
let checksum = 0;
function run() {
  const r = scheduleForward(input);
  if (!r.ok) throw Error(JSON.stringify(r.errors));
  checksum += r.plan.projectFinishIdx + r.plan.conflicts.length + r.plan.inputHash.charCodeAt(0);
  return r.plan.inputHash;
}
for (let n = 0; n < WARMUP; n++) run();
const ms: number[] = [];
let inputHash = '';
for (let n = 0; n < N; n++) {
  const start = performance.now();
  inputHash = run();
  ms.push(performance.now() - start);
}
ms.sort((a, b) => a - b);
const quantile = (p: number) => ms[Math.ceil(p * N) - 1]!;
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const report = {
  benchmark: 'forward-pipeline',
  ticket: 'AP-019',
  includes: [
    'validation',
    'calendar',
    'Kahn',
    'forward',
    'horizon',
    'conflicts',
    'warnings',
    'canonical JSON',
    'SHA256',
  ],
  excludes: ['rollup AP-020', 'CPM AP-027', 'API/DB'],
  seed: SEED,
  warmup: WARMUP,
  samples: N,
  tasks: tasks.length,
  dependencies: dependencies.length,
  environment: {
    node: process.version,
    v8: process.versions.v8,
    os: `${os.platform()} ${os.release()}`,
    cpu: os.cpus()[0]?.model,
    cores: os.cpus().length,
    memoryGiB: os.totalmem() / 1024 ** 3,
    commit: git('rev-parse', 'HEAD'),
    dirty: git('status', '--porcelain') !== '',
  },
  milliseconds: { p50: quantile(0.5), p95: quantile(0.95), min: ms[0], max: ms.at(-1) },
  thresholdMs: MAX_P95_MS,
  passed: quantile(0.95) <= MAX_P95_MS,
  inputHash,
  checksum,
};
mkdirSync('test-results/performance', { recursive: true });
writeFileSync('test-results/performance/forward.json', JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
if (!report.passed) process.exitCode = 1;
