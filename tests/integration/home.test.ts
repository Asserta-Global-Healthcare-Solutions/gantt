import { randomUUID, randomBytes } from 'node:crypto';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import { createHome } from '../../apps/web/server/home/service.ts';
import { createProjects } from '../../apps/web/server/projects/service.ts';
import { createPlans } from '../../apps/web/server/plan/service.ts';
import type { TaskOperation } from '../../packages/contracts/src/index.ts';
const adminUrl = process.env.DATABASE_TEST_ADMIN_URL,
  migratorUrl = process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_APP_URL;
if (!adminUrl || !migratorUrl || !appUrl) throw new Error('Synthetic PostgreSQL17 URLs required');
const name = 'asserta_home_test_' + randomUUID().replaceAll('-', ''),
  inDatabase = (url: string) => {
    const u = new URL(url);
    u.pathname = '/' + name;
    return u.href;
  };
const admin = createPool(adminUrl, 1),
  owner = createPool(inDatabase(migratorUrl), 1),
  pool = createPool(inDatabase(appUrl), 5),
  db = createDb(pool),
  orgId = sid('org', 1),
  u = (n: number) => sid('user', n),
  now = Date.UTC(2026, 11, 4, 0),
  key = randomBytes(32);
let initialized = false;
const home = (n = 3) => createHome(db, { orgId, actorId: u(n) }, () => now),
  query = { q: '', status: 'open' as const };
beforeAll(async () => {
  expect(
    Number((await admin.query('SHOW server_version_num')).rows[0]?.server_version_num),
  ).toBeGreaterThanOrEqual(170000);
  await admin.query(`CREATE DATABASE "${name}" OWNER asserta_migrator`);
  initialized = true;
  const bootstrap = createPool(inDatabase(adminUrl), 1);
  try {
    await bootstrap.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    await bootstrap.query('GRANT USAGE,CREATE ON SCHEMA public TO asserta_migrator');
  } finally {
    await bootstrap.end();
  }
  await runMigrations(inDatabase(migratorUrl));
  await seedSynthetic(createDb(owner));
  for (const n of [3, 4])
    await owner.query(
      "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'user',$2,'project.create','org',$3,$4,'Synthetic home fixture',$5)",
      [randomUUID(), u(n), orgId, u(1), new Date(now - 1)],
    );
}, 120000);
afterAll(async () => {
  await pool.end();
  await owner.end();
  if (initialized) await admin.query(`DROP DATABASE "${name}"`);
  await admin.end();
});
async function fresh(actor = 3) {
  return createProjects(
    db,
    { orgId, actorId: u(actor), correlationId: randomUUID() },
    () => now,
  ).create({
    code: 'HOME-' + randomUUID().slice(0, 8),
    name: 'Synthetic home project',
    visibility: 'restricted',
    startDate: '2026-11-30',
    calendarVersionId: sid('calver', 1),
  });
}
async function add(pid: string, revision: number, operations: TaskOperation[], actor = 3) {
  const service = createPlans(
      db,
      { orgId, actorId: u(actor), correlationId: randomUUID() },
      () => now,
      key,
    ),
    change = { tasks: operations, dependencies: [] },
    preview = await service.preview(pid, revision, change);
  return service.commit(
    pid,
    revision,
    change,
    preview.previewToken,
    [...preview.snapshot.newConflicts],
    randomUUID(),
  );
}
const task = (
  id: string,
  name: string,
  responsibleUserId: string | null,
  kind: 'task' | 'milestone' = 'task',
  collaboratorIds: string[] = [],
): TaskOperation => ({
  type: 'create',
  id,
  parentId: null,
  beforeId: null,
  input: {
    kind,
    name,
    responsibleUserId,
    collaboratorIds,
    ...(kind === 'task'
      ? { durationDays: 2, estimatedEffortMinutes: 120 }
      : { scheduleMode: 'manual', fixedStart: '2026-12-07' }),
  },
});
describe('AP-015a personal dashboard, actual policy and engine', () => {
  it('filters unauthorized content before search/counts, including restricted projects', async () => {
    const p = await fresh(4),
      id = randomUUID();
    await add(p.id, 1, [task(id, 'SECRET-SYNTHETIC', u(4))], 4);
    const output = await home().get({ ...query, q: 'SECRET-SYNTHETIC' });
    expect(output.tasks).toEqual([]);
    expect(output.totalMatching).toBe(0);
    expect(JSON.stringify(output)).not.toContain(id);
    expect(output.projects.some((x) => x.id === p.id)).toBe(false);
  });
  it('uses engine displayed finish, responsibility/collaboration, scoped search and open totals', async () => {
    const p = await fresh(),
      a = randomUUID(),
      b = randomUUID(),
      c = randomUUID(),
      m = randomUUID();
    await add(p.id, 1, [
      task(a, 'SYN-RESP', u(3)),
      task(b, 'SYN-COLLAB', null, 'task', [u(3)]),
      task(c, 'SYN-OTHER', null),
      task(m, 'SYN-MILESTONE', null, 'milestone'),
    ]);
    const output = await home().get({ ...query, q: 'SYN-' });
    expect(output.tasks.map((t) => t.id).sort()).toEqual([a, b].sort());
    expect(output.tasks.find((t) => t.id === a)).toMatchObject({
      finish: '2026-12-01',
      today: '2026-12-04',
      overdue: true,
      relation: 'responsable',
    });
    expect(output.tasks.find((t) => t.id === b)?.relation).toBe('colaborador');
    expect(output.milestones.find((t) => t.id === m)?.finish).toBe('2026-12-07');
    expect(output.tasks.some((t) => t.id === c)).toBe(false);
    const narrowed = await home().get({ ...query, q: 'SYN-RESP' });
    expect(narrowed.totalMatching).toBe(1);
    expect(narrowed.counts).toEqual(output.counts);
    expect(JSON.stringify(output)).not.toMatch(/estimatedEffortMinutes|budget|cost|email|oid/);
  });
  it('platform admin alone does not grant content; removing membership applies on next read', async () => {
    const p = await fresh(),
      id = randomUUID();
    await add(p.id, 1, [task(id, 'REVOKE-SYN', u(3))]);
    expect((await home().get({ ...query, q: 'REVOKE-SYN' })).totalMatching).toBe(1);
    await createProjects(
      db,
      { orgId, actorId: u(3), correlationId: randomUUID() },
      () => now,
    ).transferOwnership(p.id, { expectedRevision: 2, userId: u(4) });
    await owner.query('DELETE FROM project_member WHERE project_id=$1 AND user_id=$2', [
      p.id,
      u(3),
    ]);
    expect((await home().get({ ...query, q: 'REVOKE-SYN' })).totalMatching).toBe(0);
    const adminHome = await home(1).get(query);
    expect(adminHome.tasks).toEqual([]);
    expect(adminHome.projects).toEqual([]);
  });
  it('inactive and cross-organization actors fail closed without profile/content', async () => {
    await expect(home(999).get(query)).rejects.toMatchObject({ status: 401 });
    await expect(
      createHome(db, { orgId: sid('org', 999), actorId: u(3) }, () => now).get(query),
    ).rejects.toMatchObject({ status: 401 });
    await owner.query('UPDATE "user" SET active=false WHERE id=$1', [u(10)]);
    await expect(home(10).get(query)).rejects.toMatchObject({ status: 401 });
  });
  it('only exposes current revision conflicts and does not double count immutable history', async () => {
    const p = await fresh(),
      a = randomUUID(),
      b = randomUUID(),
      dependencyId = randomUUID();
    const service = createPlans(
      db,
      { orgId, actorId: u(3), correlationId: randomUUID() },
      () => now,
      key,
    );
    const createB = task(b, 'CONFLICT-SYN', u(3));
    if (createB.type !== 'create') throw new Error('Fixture must create');
    const manualB = {
      ...createB,
      input: { ...createB.input, scheduleMode: 'manual' as const, fixedStart: '2026-11-30' },
    };
    const change = {
      tasks: [task(a, 'CONFLICT-PRED', u(3)), manualB],
      dependencies: [
        {
          type: 'put' as const,
          dependency: {
            id: dependencyId,
            predecessorId: a,
            successorId: b,
            type: 'FS' as const,
            lagDays: 0,
          },
        },
      ],
    };
    const preview = await service.preview(p.id, 1, change);
    await service.commit(
      p.id,
      1,
      change,
      preview.previewToken,
      [...preview.snapshot.newConflicts],
      randomUUID(),
    );
    let output = await home().get({ ...query, q: 'CONFLICT-SYN' });
    expect(output.conflicts.filter((c) => c.dependencyId === dependencyId)).toHaveLength(1);
    expect(output.conflicts.find((c) => c.dependencyId === dependencyId)).toMatchObject({
      taskId: b,
      kind: 'MANUAL',
      acknowledged: true,
    });
    await add(p.id, 2, [{ type: 'patch', id: b, patch: { priority: 'alta' } }]);
    output = await home().get({ ...query, q: 'CONFLICT-SYN' });
    expect(output.conflicts.filter((c) => c.dependencyId === dependencyId)).toHaveLength(1);
    expect(
      Number(
        (await owner.query('SELECT count(*) n FROM schedule_conflict WHERE project_id=$1', [p.id]))
          .rows[0]?.n,
      ),
    ).toBeGreaterThan(1);
  });
  it('completed filter and bounded result keep exact matching totals', async () => {
    const p = await fresh(),
      done = task(randomUUID(), 'DONE-HOME', u(3));
    if (done.type !== 'create') throw new Error('Fixture must create');
    const completed = {
      ...done,
      input: {
        ...done.input,
        status: 'completada' as const,
        progress: 100,
        actualStart: '2026-11-30',
        actualFinish: '2026-12-01',
      },
    };
    await add(p.id, 1, [
      completed,
      ...Array.from({ length: 101 }, (_, index) =>
        task(randomUUID(), 'BOUNDED-HOME-' + index, u(3)),
      ),
    ]);
    expect((await home().get({ ...query, q: 'DONE-HOME' })).totalMatching).toBe(0);
    const complete = await home().get({ q: 'DONE-HOME', status: 'completada' });
    expect(complete.totalMatching).toBe(1);
    expect(complete.tasks[0]?.overdue).toBe(false);
    const bounded = await home().get({ ...query, q: 'BOUNDED-HOME' });
    expect(bounded.totalMatching).toBe(101);
    expect(bounded.tasks).toHaveLength(100);
    expect(bounded.hasMore).toBe(true);
  });
});
