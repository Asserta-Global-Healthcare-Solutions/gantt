import { randomUUID, randomBytes } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import { createTasks } from '../../apps/web/server/tasks/service.ts';
import { createProjects } from '../../apps/web/server/projects/service.ts';
import { SessionService, hashSessionId } from '../../apps/web/server/auth/session.ts';
import { createSessionRepository } from '../../packages/database/src/queries/auth-sessions.ts';
const adminUrl = process.env.DATABASE_TEST_ADMIN_URL,
  migratorUrl = process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_APP_URL;
if (!adminUrl || !migratorUrl || !appUrl) throw new Error('Synthetic PostgreSQL17 URLs required');
const name = 'asserta_tasks_test_' + randomUUID().replaceAll('-', ''),
  inDatabase = (url: string) => {
    const u = new URL(url);
    u.pathname = '/' + name;
    return u.href;
  };
const admin = createPool(adminUrl, 1),
  owner = createPool(inDatabase(migratorUrl), 1),
  pool = createPool(inDatabase(appUrl), 5),
  db = createDb(pool);
const orgId = sid('org', 1),
  u = (n: number) => sid('user', n),
  now = Date.UTC(2026, 11, 3);
const svc = (n = 3, instant = now) =>
  createTasks(db, { orgId, actorId: u(n), correlationId: randomUUID() }, () => instant);
const projects = () =>
  createProjects(db, { orgId, actorId: u(3), correlationId: randomUUID() }, () => now);
let initialized = false;
beforeAll(async () => {
  const v = Number((await admin.query('SHOW server_version_num')).rows[0]?.server_version_num);
  expect(v).toBeGreaterThanOrEqual(170000);
  expect(v).toBeLessThan(180000);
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
  await owner.query(
    "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'user',$2,'project.create','org',$3,$4,'Fixture sintetica',$5)",
    [randomUUID(), u(3), orgId, u(1), new Date(now - 1)],
  );
}, 120000);
afterAll(async () => {
  await pool.end();
  await owner.end();
  if (initialized) await admin.query(`DROP DATABASE "${name}"`);
  await admin.end();
});
async function fresh() {
  const p = await projects().create({
    code: 'TASK-' + randomUUID().slice(0, 8),
    name: 'Synthetic task project',
    visibility: 'restricted',
    startDate: '2026-11-30',
    calendarVersionId: sid('calver', 1),
  });
  let rev = 1;
  for (const [n, role] of [
    [4, 'manager'],
    [7, 'member'],
    [8, 'viewer'],
    [10, 'member'],
  ] as const)
    await projects().changeMember(p.id, { expectedRevision: rev++, userId: u(n), role });
  return { ...p, revision: rev };
}
async function fixtureTask(projectId: string, patch: Record<string, unknown> = {}) {
  const data = {
    id: randomUUID(),
    project_id: projectId,
    kind: 'task',
    sort_key: 'a0',
    name: 'Synthetic task',
    duration_days: 2,
    estimated_effort_minutes: 120,
    responsible_user_id: u(7),
    computed_start: '2026-11-30',
    computed_end_exclusive: '2026-12-02',
    ...patch,
  };
  const keys = Object.keys(data);
  await owner.query(
    `INSERT INTO task(${keys.map((k) => '"' + k + '"').join(',')}) VALUES(${keys.map((_, i) => '$' + (i + 1)).join(',')})`,
    Object.values(data),
  );
  return data.id;
}
async function collateral(taskId: string, projectId: string, member = 10) {
  await owner.query('INSERT INTO task_collaborator(task_id,project_id,user_id) VALUES($1,$2,$3)', [
    taskId,
    projectId,
    u(member),
  ]);
}
async function counts(id: string) {
  return (
    await owner.query(
      "SELECT (SELECT count(*)::int FROM audit_event WHERE project_id=$1 AND target_type='task' AND outcome='ALLOW') audit,(SELECT count(*)::int FROM outbox_event WHERE project_id=$1 AND aggregate_type='task') outbox",
      [id],
    )
  ).rows[0];
}
describe('AP-014.1 real persistence: metadata, P-28 and read boundaries', () => {
  it('list/detail use project revision, WBS order, preserved estimates and no economic projection', async () => {
    const p = await fresh(),
      g = await fixtureTask(p.id, {
        kind: 'group',
        duration_days: null,
        estimated_effort_minutes: null,
        responsible_user_id: null,
      }),
      t = await fixtureTask(p.id, { parent_id: g });
    await collateral(t, p.id);
    const list = await svc(8).list(p.id);
    expect(list.revision).toBe(5);
    expect(list.tasks.map((t) => t.id)).toEqual([g, t]);
    expect(list.tasks[1]).toMatchObject({
      estimatedEffortMinutes: 120,
      collaboratorIds: [u(10)],
      computedStart: '2026-11-30',
    });
    const detail = await svc().get(p.id, t);
    expect(detail).toMatchObject({ revision: 5, task: { id: t, revision: 1 } });
    expect(Object.keys(detail.task)).not.toContain('cost');
  });
  it('owner updates text/responsibility/collaborators atomically without changing effort or computed dates', async () => {
    const p = await fresh(),
      t = await fixtureTask(p.id);
    const result = await svc().patch(p.id, t, 5, {
      name: 'private-name',
      description: 'private-description',
      responsibleUserId: u(10),
      collaboratorIds: [u(7)],
    });
    expect(result.revision).toBe(6);
    const detail = await svc().get(p.id, t);
    expect(detail.task).toMatchObject({
      name: 'private-name',
      estimatedEffortMinutes: 120,
      computedStart: '2026-11-30',
      computedEndExclusive: '2026-12-02',
      responsibleUserId: u(10),
      collaboratorIds: [u(7)],
    });
    const audit = (
      await owner.query("SELECT diff FROM audit_event WHERE target_id=$1 AND outcome='ALLOW'", [t])
    ).rows[0]?.diff;
    expect(JSON.stringify(audit)).not.toContain('private-name');
    expect(JSON.stringify(audit)).not.toContain('private-description');
    expect(audit).toContainEqual({ field: 'collaboratorIds' });
    expect(await counts(p.id)).toEqual({ audit: 1, outbox: 1 });
  });
  it.each([7, 10])('assigned member %i edits leaf status/progress only', async (n) => {
    const p = await fresh(),
      t = await fixtureTask(p.id);
    await collateral(t, p.id);
    expect((await svc(n).patch(p.id, t, 5, { progress: 35, status: 'bloqueada' })).revision).toBe(
      6,
    );
    expect((await svc().get(p.id, t)).task).toMatchObject({
      progress: 35,
      status: 'bloqueada',
      estimatedEffortMinutes: 120,
    });
    for (const patch of [
      { name: 'Denied' },
      { estimatedEffortMinutes: 1 },
      { actualStart: '2026-12-01' },
    ])
      await expect(svc(n).patch(p.id, t, 6, patch)).rejects.toMatchObject({ status: 403 });
  });
  it('viewer remains read-only even when made a collaborator; unrelated member denied', async () => {
    const p = await fresh(),
      t = await fixtureTask(p.id);
    await collateral(t, p.id, 8);
    await expect(svc(8).patch(p.id, t, 5, { progress: 1 })).rejects.toMatchObject({ status: 403 });
    await expect(svc(10).patch(p.id, t, 5, { progress: 1 })).rejects.toMatchObject({ status: 403 });
  });
  it('platform admin and cross-project task IDs cannot enumerate or mutate', async () => {
    const p = await fresh(),
      other = await fresh(),
      t = await fixtureTask(other.id);
    for (const action of [
      () => svc(1).list(p.id),
      () => svc(1).get(p.id, t),
      () => svc().get(p.id, t),
      () => svc().patch(p.id, t, 5, { name: 'Denied' }),
    ])
      await expect(action()).rejects.toMatchObject({ status: 404 });
  });
  it('inactive/inaccessible/unknown task references fail422 and preserve revision/data', async () => {
    const p = await fresh(),
      t = await fixtureTask(p.id);
    for (const id of [u(1), randomUUID()]) {
      await expect(svc().patch(p.id, t, 5, { responsibleUserId: id })).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_TASK_USER',
      });
      await expect(svc().patch(p.id, t, 5, { collaboratorIds: [id] })).rejects.toMatchObject({
        status: 422,
      });
    }
    expect((await svc().list(p.id)).revision).toBe(5);
    expect(await counts(p.id)).toEqual({ audit: 0, outbox: 0 });
  });
  it('revision conflict409 creates no task success or outbox', async () => {
    const p = await fresh(),
      t = await fixtureTask(p.id);
    await svc().patch(p.id, t, 5, { priority: 'alta' });
    await expect(svc().patch(p.id, t, 5, { name: 'stale' })).rejects.toMatchObject({
      status: 409,
      code: 'REVISION_CONFLICT',
    });
    expect(await counts(p.id)).toEqual({ audit: 1, outbox: 1 });
  });
  it('archived project or task stays read-only and archived detail preserves facts/effort', async () => {
    const p = await fresh(),
      t = await fixtureTask(p.id, { archived_at: new Date(now) });
    expect((await svc().list(p.id)).tasks).toEqual([]);
    expect((await svc().get(p.id, t)).task.archived).toBe(true);
    await expect(svc().patch(p.id, t, 5, { name: 'Denied' })).rejects.toMatchObject({
      status: 403,
    });
    await owner.query('UPDATE task SET archived_at=NULL WHERE id=$1', [t]);
    await projects().setArchived(p.id, 5, true);
    await expect(svc().patch(p.id, t, 6, { name: 'Denied' })).rejects.toMatchObject({
      status: 403,
    });
  });
  it('responsibility changes invalidate edit grants and opaque sessions in same transaction', async () => {
    const p = await fresh(),
      t = await fixtureTask(p.id),
      token = randomBytes(32).toString('base64url'),
      hash = hashSessionId(token);
    await owner.query(
      'INSERT INTO session(id_hash,user_id,created_at,last_seen_at,expires_at) VALUES($1,$2,$3,$3,$4)',
      [hash, u(7), new Date(now), new Date(now + 28800000)],
    );
    const sessions = new SessionService(
      createSessionRepository(db, { actorId: null, correlationId: randomUUID() }),
      { absoluteMs: 28800000, idleMs: 1800000 },
      () => now,
    );
    expect((await sessions.validate(token)).userId).toBe(u(7));
    await svc().patch(p.id, t, 5, { responsibleUserId: null });
    await expect(svc(7).patch(p.id, t, 6, { progress: 1 })).rejects.toMatchObject({ status: 403 });
    await expect(sessions.validate(token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});
describe('AP-014.1 gates engine impact and reorders exact keys', () => {
  it('group progress, class/fact changes and remaining work do not persist before engine preview', async () => {
    const p = await fresh(),
      g = await fixtureTask(p.id, {
        kind: 'group',
        duration_days: null,
        estimated_effort_minutes: null,
        responsible_user_id: null,
      }),
      t = await fixtureTask(p.id, { parent_id: g });
    await expect(svc(7).patch(p.id, t, 5, { progress: 40 })).rejects.toMatchObject({
      status: 422,
      code: 'PLAN_PREVIEW_REQUIRED',
    });
    await expect(
      svc().patch(p.id, t, 5, { status: 'en_curso', actualStart: '2026-12-01' }),
    ).rejects.toMatchObject({ status: 422, code: 'PLAN_PREVIEW_REQUIRED' });
    expect((await svc().get(p.id, t)).task).toMatchObject({
      progress: 0,
      status: 'pendiente',
      actualStart: null,
    });
    expect(await counts(p.id)).toEqual({ audit: 0, outbox: 0 });
  });
  it('server today uses IANA calendar zone and never accepts a future fact', async () => {
    const p = await fresh(),
      t = await fixtureTask(p.id),
      late = Date.UTC(2026, 11, 3, 23, 30);
    await expect(
      svc(3, late).patch(p.id, t, 5, { status: 'en_curso', actualStart: '2026-12-04' }),
    ).rejects.toMatchObject({ code: 'PLAN_PREVIEW_REQUIRED' });
    await expect(
      svc(3, late).patch(p.id, t, 5, { status: 'en_curso', actualStart: '2026-12-05' }),
    ).rejects.toMatchObject({ code: 'FACT_IN_FUTURE' });
  });
  it('same-parent reordering preserves IDs/dates and rebalance handles exhausted legacy prefix', async () => {
    const p = await fresh(),
      a = await fixtureTask(p.id, { sort_key: '0' }),
      b = await fixtureTask(p.id, { sort_key: 'z' });
    await svc().move(p.id, b, 5, null, a);
    const list = await svc().list(p.id);
    expect(list.tasks.map((t) => t.id)).toEqual([b, a]);
    expect(
      list.tasks.every((t) => t.computedStart === '2026-11-30' && t.estimatedEffortMinutes === 120),
    ).toBe(true);
    expect(list.revision).toBe(6);
    expect(await counts(p.id)).toEqual({ audit: 2, outbox: 2 });
  });
  it('moving parent requires preview, cycles reject and member cannot reorder', async () => {
    const p = await fresh(),
      g = await fixtureTask(p.id, {
        kind: 'group',
        duration_days: null,
        estimated_effort_minutes: null,
        responsible_user_id: null,
      }),
      t = await fixtureTask(p.id);
    await expect(svc().move(p.id, t, 5, g, null)).rejects.toMatchObject({
      code: 'PLAN_PREVIEW_REQUIRED',
    });
    await expect(svc().move(p.id, g, 5, g, null)).rejects.toMatchObject({ code: 'TREE_CYCLE' });
    await expect(svc(7).move(p.id, t, 5, null, g)).rejects.toMatchObject({ status: 403 });
  });
  it('late outbox failure rolls back text, collaborator rows, revision, sessions and all success evidence', async () => {
    const p = await fresh(),
      t = await fixtureTask(p.id);
    await collateral(t, p.id);
    const hash = randomBytes(32).toString('hex');
    await owner.query(
      'INSERT INTO session(id_hash,user_id,created_at,last_seen_at,expires_at) VALUES($1,$2,$3,$3,$4)',
      [hash, u(10), new Date(now), new Date(now + 28800000)],
    );
    await owner.query(
      `CREATE FUNCTION ap014_fail_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.project_id='${p.id}'::uuid AND NEW.event_type='task.updated' THEN RAISE EXCEPTION 'synthetic task outbox failure'; END IF; RETURN NEW; END $$`,
    );
    await owner.query(
      'CREATE TRIGGER ap014_fail_outbox BEFORE INSERT ON outbox_event FOR EACH ROW EXECUTE FUNCTION ap014_fail_outbox()',
    );
    try {
      await expect(
        svc().patch(p.id, t, 5, { name: 'Must rollback', collaboratorIds: [] }),
      ).rejects.toMatchObject({ cause: { message: 'synthetic task outbox failure' } });
    } finally {
      await owner.query('DROP TRIGGER ap014_fail_outbox ON outbox_event');
      await owner.query('DROP FUNCTION ap014_fail_outbox()');
    }
    const after = await svc().get(p.id, t);
    expect(after).toMatchObject({
      revision: 5,
      task: { name: 'Synthetic task', collaboratorIds: [u(10)] },
    });
    expect(
      (await owner.query('SELECT revoked_at FROM session WHERE id_hash=$1', [hash])).rows[0]
        ?.revoked_at,
    ).toBeNull();
    expect(await counts(p.id)).toEqual({ audit: 0, outbox: 0 });
  });
});

it('AP-014 concurrent metadata edits wait behind observed lock, one success and one409', async () => {
  const p = await fresh(),
    t = await fixtureTask(p.id),
    gate = await owner.connect();
  let result: PromiseSettledResult<unknown>[] = [];
  await gate.query('BEGIN');
  await gate.query('SELECT id FROM organization WHERE id=$1 FOR UPDATE', [orgId]);
  const pending = Promise.allSettled([
    svc().patch(p.id, t, 5, { name: 'A' }),
    svc().patch(p.id, t, 5, { name: 'B' }),
  ]);
  try {
    let waiting = 0;
    for (let i = 0; i < 100 && waiting < 2; i++) {
      waiting = Number(
        (
          await admin.query(
            "SELECT count(*)::int n FROM pg_stat_activity WHERE datname=$1 AND usename='asserta_app' AND wait_event_type='Lock'",
            [name],
          )
        ).rows[0]?.n,
      );
      if (waiting < 2) await new Promise((r) => setTimeout(r, 20));
    }
    expect(waiting).toBe(2);
  } finally {
    await gate.query('ROLLBACK');
    gate.release();
    result = await pending;
  }
  expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const rejected = result.find((r) => r.status === 'rejected');
  expect(rejected?.status === 'rejected' && rejected.reason).toMatchObject({
    status: 409,
    code: 'REVISION_CONFLICT',
  });
  expect((await svc().get(p.id, t)).revision).toBe(6);
  expect(await counts(p.id)).toEqual({ audit: 1, outbox: 1 });
});
it('AP-014 new responsible is revalidated after observed user lock and deactivation', async () => {
  const p = await fresh(),
    t = await fixtureTask(p.id),
    gate = await owner.connect();
  let result: PromiseSettledResult<unknown>[] = [];
  await gate.query('BEGIN');
  await gate.query('SELECT id FROM "user" WHERE id=$1 FOR UPDATE', [u(10)]);
  const pending = Promise.allSettled([svc().patch(p.id, t, 5, { responsibleUserId: u(10) })]);
  try {
    let waiting = 0;
    for (let i = 0; i < 100 && waiting < 1; i++) {
      waiting = Number(
        (
          await admin.query(
            "SELECT count(*)::int n FROM pg_stat_activity WHERE datname=$1 AND usename='asserta_app' AND wait_event_type='Lock'",
            [name],
          )
        ).rows[0]?.n,
      );
      if (!waiting) await new Promise((r) => setTimeout(r, 20));
    }
    expect(waiting).toBe(1);
    await gate.query('UPDATE "user" SET active=false WHERE id=$1', [u(10)]);
    await gate.query(
      "INSERT INTO audit_event(org_id,actor_type,action,target_type,target_id,outcome,correlation_id) VALUES($1,'system','test.task.user_disabled','user',$2,'ALLOW',$3)",
      [orgId, u(10), randomUUID()],
    );
    await gate.query('COMMIT');
  } finally {
    await gate.query('ROLLBACK');
    gate.release();
    result = await pending;
    await owner.query('UPDATE "user" SET active=true WHERE id=$1', [u(10)]);
  }
  expect(result[0]?.status === 'rejected' && result[0].reason).toMatchObject({
    status: 422,
    code: 'INVALID_TASK_USER',
  });
  expect((await svc().get(p.id, t)).task.responsibleUserId).toBe(u(7));
  expect(await counts(p.id)).toEqual({ audit: 0, outbox: 0 });
});

it('AP-014 non-plan task/project/membership revisions preserve conflicts, acknowledgements and history', async () => {
  const p = await fresh(),
    a = await fixtureTask(p.id),
    b = await fixtureTask(p.id, { sort_key: 'a1' }),
    dep = randomUUID();
  await owner.query(
    "INSERT INTO task_dependency(id,project_id,predecessor_id,successor_id,type,lag_days) VALUES($1,$2,$3,$4,'FS',0)",
    [dep, p.id, a, b],
  );
  await owner.query(
    "INSERT INTO schedule_conflict(project_id,revision,dependency_id,successor_id,kind,required_date,actual_date,deficit_days,acknowledged_by,acknowledged_at) VALUES($1,5,$2,$3,'FACT','2026-12-02','2026-11-30',2,$4,'2026-12-01T10:00:00.123456Z')",
    [p.id, dep, b, u(3)],
  );
  const original = (
    await owner.query(
      'SELECT dependency_id,successor_id,kind,required_date::text,actual_date::text,deficit_days,acknowledged_by,acknowledged_at::text FROM schedule_conflict WHERE project_id=$1 AND revision=5',
      [p.id],
    )
  ).rows[0];
  await svc().patch(p.id, a, 5, { name: 'Metadata keeps conflicts' });
  await svc().move(p.id, b, 6, null, a);
  await projects().patch(p.id, { expectedRevision: 7, name: 'Project keeps conflicts' });
  await projects().changeMember(p.id, { expectedRevision: 8, userId: u(8), role: 'viewer' });
  await projects().setArchived(p.id, 9, true);
  await projects().setArchived(p.id, 10, false);
  for (let revision = 5; revision <= 11; revision++)
    expect(
      (
        await owner.query(
          'SELECT dependency_id,successor_id,kind,required_date::text,actual_date::text,deficit_days,acknowledged_by,acknowledged_at::text FROM schedule_conflict WHERE project_id=$1 AND revision=$2',
          [p.id, revision],
        )
      ).rows,
    ).toEqual([original]);
  expect((await svc().list(p.id)).conflicts).toEqual([
    {
      dependencyId: dep,
      successorId: b,
      kind: 'FACT',
      requiredDate: '2026-12-02',
      actualDate: '2026-11-30',
      deficitDays: 2,
      acknowledged: true,
    },
  ]);
});
