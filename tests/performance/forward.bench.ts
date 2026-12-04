// AP-019: full CURRENT forward pipeline, not future rollup/CPM or API latency.
import { performance } from 'node:perf_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { scheduleForward } from '../../packages/scheduling-engine/src/index.ts';
import { performanceInput } from '../support/performance-input.ts';
const SEED = 20261216,
  WARMUP = 20,
  N = 50,
  MAX_P95_MS = 50;
const input = performanceInput();
const { tasks, dependencies } = input;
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
