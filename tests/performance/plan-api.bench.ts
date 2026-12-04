// Synthetic PostgreSQL service pipeline. HTTP/Graph and 20-user load remain AP-052.
import { randomBytes, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import { createPlans } from '../../apps/web/server/plan/service.ts';
import { createProjects } from '../../apps/web/server/projects/service.ts';
import { schedulePlan, createCalendar } from '../../packages/scheduling-engine/src/index.ts';
import { performanceInput } from '../support/performance-input.ts';
if (existsSync('.env')) process.loadEnvFile('.env');
const adminUrl = process.env.DATABASE_TEST_ADMIN_URL,
  migratorUrl = process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_APP_URL;
if (!adminUrl || !migratorUrl || !appUrl) throw new Error('Synthetic PostgreSQL17 URLs required');
const databaseName = 'asserta_plan_bench_' + randomUUID().replaceAll('-', ''),
  url = (value: string) => {
    const parsed = new URL(value);
    parsed.pathname = '/' + databaseName;
    return parsed.href;
  };
const admin = createPool(adminUrl, 1),
  owner = createPool(url(migratorUrl), 1),
  pool = createPool(url(appUrl), 5),
  db = createDb(pool);
const now = Date.UTC(2026, 11, 3),
  orgId = sid('org', 1),
  actorId = sid('user', 3),
  key = randomBytes(32);
let initialized = false;
try {
  const version = Number((await admin.query('SHOW server_version_num')).rows[0].server_version_num);
  if (version < 170000 || version >= 180000) throw new Error('PostgreSQL17 required');
  await admin.query(`CREATE DATABASE "${databaseName}" OWNER asserta_migrator`);
  initialized = true;
  const bootstrap = createPool(url(adminUrl), 1);
  try {
    await bootstrap.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    await bootstrap.query('GRANT USAGE,CREATE ON SCHEMA public TO asserta_migrator');
  } finally {
    await bootstrap.end();
  }
  await runMigrations(url(migratorUrl));
  await seedSynthetic(createDb(owner));
  await owner.query(
    "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'user',$2,'project.create','org',$3,$4,'Synthetic benchmark',$5)",
    [randomUUID(), actorId, orgId, sid('user', 1), new Date(now - 1)],
  );
  const context = () => ({ orgId, actorId, correlationId: randomUUID() }),
    plans = () => createPlans(db, context(), () => now, key);
  const p = await createProjects(db, context(), () => now).create({
    code: 'BENCH',
    name: 'Synthetic benchmark',
    visibility: 'restricted',
    startDate: '2026-11-30',
    calendarVersionId: sid('calver', 1),
  });
  const group = (i: number) => '00000002-0000-4000-8000-' + i.toString().padStart(12, '0'),
    source = performanceInput(900);
  const input = {
    ...source,
    today: '2026-12-03',
    tasks: [
      ...Array.from({ length: 100 }, (_, i) => ({
        id: group(i),
        kind: 'group' as const,
        ...(i % 10 ? { parentId: group(i - (i % 10)) } : {}),
      })),
      ...source.tasks.map((t, i) => ({ ...t, parentId: group(i % 100) })),
    ],
    dependencies: source.dependencies.map((d, i) => ({
      ...d,
      id: '00000001-0000-4000-8000-' + i.toString().padStart(12, '0'),
    })),
  };
  const initial = schedulePlan(input),
    calendar = createCalendar(input.calendar, input.project.startDate);
  if (!initial.ok || !calendar.ok) throw new Error('Invalid benchmark dataset');
  const computed = new Map(initial.plan.tasks.map((t) => [t.id, t]));
  const rows = input.tasks.map((t, i) => ({
    id: t.id,
    parent_id: t.parentId ?? null,
    kind: t.kind,
    sort_key: 'a' + i.toString().padStart(6, '0'),
    name: 'Synthetic',
    duration_days: 'durationDays' in t ? t.durationDays : t.kind === 'milestone' ? 0 : null,
    schedule_mode: 'scheduleMode' in t ? t.scheduleMode : 'auto',
    fixed_start: 'fixedStart' in t ? t.fixedStart : null,
    actual_start: 'actualStart' in t ? t.actualStart : null,
    actual_finish: 'actualFinish' in t ? t.actualFinish : null,
    status: 'status' in t ? t.status : 'pendiente',
    progress: computed.get(t.id)!.progress,
    computed_start:
      computed.get(t.id)!.startIdx === null
        ? null
        : calendar.calendar.dateOf(computed.get(t.id)!.startIdx!),
    computed_end_exclusive:
      computed.get(t.id)!.finishIdx === null
        ? null
        : calendar.calendar.dateOf(computed.get(t.id)!.finishIdx!),
  }));
  await owner.query(
    `INSERT INTO task(id,project_id,kind,sort_key,name,duration_days,schedule_mode,fixed_start,actual_start,actual_finish,status,progress,computed_start,computed_end_exclusive)
    SELECT id,$1,kind,sort_key,name,duration_days,schedule_mode,fixed_start,actual_start,actual_finish,status,progress,computed_start,computed_end_exclusive
    FROM jsonb_to_recordset($2::jsonb) AS r(id uuid,kind text,sort_key text,name text,duration_days int,schedule_mode text,fixed_start date,actual_start date,actual_finish date,status text,progress int,computed_start date,computed_end_exclusive date)`,
    [p.id, JSON.stringify(rows)],
  );
  await owner.query(
    'UPDATE task t SET parent_id=r.parent_id FROM jsonb_to_recordset($1::jsonb) AS r(id uuid,parent_id uuid) WHERE t.id=r.id',
    [JSON.stringify(rows)],
  );
  await owner.query(
    `INSERT INTO task_dependency(id,project_id,predecessor_id,successor_id,type,lag_days)
    SELECT id,$1,"predecessorId","successorId",type,"lagDays" FROM jsonb_to_recordset($2::jsonb) AS r(id uuid,"predecessorId" uuid,"successorId" uuid,type text,"lagDays" int)`,
    [p.id, JSON.stringify(input.dependencies)],
  );
  let revision = 1;
  const baseline = await plans().preview(p.id, revision, {});
  await plans().commit(
    p.id,
    revision++,
    {},
    baseline.previewToken,
    [...baseline.snapshot.newConflicts],
    randomUUID(),
  );
  const previewMs: number[] = [],
    commitMs: number[] = [],
    totalMs: number[] = [];
  const WARMUP = 5,
    N = 30;
  for (let n = 0; n < WARMUP + N; n++) {
    const change = {
      tasks: [{ type: 'patch', id: source.tasks[1]!.id, patch: { durationDays: n % 2 ? 2 : 3 } }],
      dependencies: [],
    };
    const start = performance.now(),
      preview = await plans().preview(p.id, revision, change),
      middle = performance.now();
    await plans().commit(
      p.id,
      revision++,
      change,
      preview.previewToken,
      [...preview.snapshot.newConflicts],
      randomUUID(),
    );
    const end = performance.now();
    if (n >= WARMUP) {
      previewMs.push(middle - start);
      commitMs.push(end - middle);
      totalMs.push(end - start);
    }
    if (n % 5 === 4)
      process.stdout.write(
        JSON.stringify({ completed: n + 1, of: WARMUP + N, totalMs: end - start }) + '\n',
      );
  }
  const stats = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return {
      p50: sorted[Math.ceil(N * 0.5) - 1],
      p95: sorted[Math.ceil(N * 0.95) - 1],
      min: sorted[0],
      max: sorted.at(-1),
    };
  };
  const report = {
    benchmark: 'plan-preview-commit-service',
    seed: 20261216,
    warmup: WARMUP,
    samples: N,
    tasks: 1000,
    groups: 100,
    dependencies: 2000,
    includes: [
      'PostgreSQL transactions',
      'server authorization',
      'calendar',
      'domain',
      'engine/rollup/hash',
      'receipt verification',
      'writes',
      'audit/outbox',
      'idempotency',
    ],
    excludes: ['HTTP transport', 'Graph revalidation', '20-user concurrency', 'UI'],
    environment: {
      node: process.version,
      v8: process.versions.v8,
      os: os.platform() + ' ' + os.release(),
      cpu: os.cpus()[0]?.model,
      cores: os.cpus().length,
    },
    datasetInputHash: initial.plan.inputHash,
    previewMs: stats(previewMs),
    commitMs: stats(commitMs),
    totalMs: stats(totalMs),
    thresholdMs: 2000,
    passed: stats(totalMs).p95! <= 2000,
  };
  mkdirSync('test-results/performance', { recursive: true });
  const reportName = process.argv[2] ?? 'plan-api';
  if (!/^[a-z0-9-]+$/.test(reportName)) throw new Error('Invalid report name');
  writeFileSync(
    'test-results/performance/' + reportName + '.json',
    JSON.stringify(report, null, 2) + '\n',
  );
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  if (!report.passed) process.exitCode = 1;
} finally {
  await pool.end();
  await owner.end();
  if (initialized) await admin.query(`DROP DATABASE "${databaseName}"`);
  await admin.end();
}
