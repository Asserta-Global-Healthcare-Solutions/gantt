import { randomUUID, randomBytes } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import { createPlans } from '../../apps/web/server/plan/service.ts';
import { createCalendars } from '../../apps/web/server/calendars/service.ts';
import type { PlanChange, TaskOperation, TaskPatch } from '../../packages/contracts/src/index.ts';
import { createTasks } from '../../apps/web/server/tasks/service.ts';
import { createProjects } from '../../apps/web/server/projects/service.ts';
import { SessionService, hashSessionId } from '../../apps/web/server/auth/session.ts';
import { createSessionRepository } from '../../packages/database/src/queries/auth-sessions.ts';
import { appendMutationEvidenceBatch } from '../../packages/database/src/queries/mutation-evidence.ts';
const adminUrl = process.env.DATABASE_TEST_ADMIN_URL,
  migratorUrl = process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_APP_URL;
if (!adminUrl || !migratorUrl || !appUrl) throw new Error('Synthetic PostgreSQL17 URLs required');
const name = 'asserta_plan_test_' + randomUUID().replaceAll('-', ''),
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
  await owner.query(
    "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'user',$2,'platform.admin','org',$3,$4,'Synthetic calendar admin',$5)",
    [randomUUID(), u(1), orgId, u(2), new Date(now - 1)],
  );
}, 120000);
afterAll(async () => {
  await pool.end();
  await owner.end();
  if (initialized) await admin.query(`DROP DATABASE "${name}"`);
  await admin.end();
});

const signingKey = randomBytes(32);
const plans = (actor = 3, instant = now, correlationId = randomUUID(), mismatch = () => {}) =>
  createPlans(db, { orgId, actorId: u(actor), correlationId }, () => instant, signingKey, mismatch);
async function fresh() {
  return projects().create({
    code: 'PLAN-' + randomUUID().slice(0, 8),
    name: 'Synthetic plan',
    visibility: 'restricted',
    startDate: '2026-11-30',
    calendarVersionId: sid('calver', 1),
  });
}
const change = (
  tasks: TaskOperation[] = [],
  dependencies: PlanChange['dependencies'] = [],
): PlanChange => ({ tasks, dependencies });
const create = (
  id: string,
  parentId: string | null = null,
  patch: TaskPatch = {},
  kind: 'task' | 'group' | 'milestone' = 'task',
): TaskOperation => ({
  type: 'create',
  id,
  parentId,
  beforeId: null,
  input: {
    kind,
    name: 'Synthetic task',
    ...(kind === 'task' ? { durationDays: 2, estimatedEffortMinutes: 120 } : {}),
    ...patch,
  },
});
const patch = (id: string, fields: TaskPatch): TaskOperation => ({
  type: 'patch',
  id,
  patch: fields,
});
const edge = (
  id: string,
  a: string,
  b: string,
  type: 'FS' | 'SS' | 'FF' | 'SF' = 'FS',
  lagDays = 0,
): PlanChange['dependencies'][number] => ({
  type: 'put',
  dependency: { id, predecessorId: a, successorId: b, type, lagDays },
});
async function confirmed(id: string, revision: number, c: PlanChange, actor = 3) {
  const preview = await plans(actor).preview(id, revision, c);
  const result = await plans(actor).commit(
    id,
    revision,
    c,
    preview.previewToken,
    [...preview.snapshot.newConflicts],
    randomUUID(),
  );
  return { preview, result };
}
const counts = async (id: string) =>
  (
    await pool.query(
      `SELECT
  (SELECT revision::int FROM project WHERE id=$1) revision,
  (SELECT count(*)::int FROM task WHERE project_id=$1) tasks,
  (SELECT count(*)::int FROM audit_event WHERE project_id=$1 AND outcome='ALLOW') audit,
  (SELECT count(*)::int FROM outbox_event WHERE project_id=$1) outbox,
  (SELECT count(*)::int FROM idempotency_record WHERE operation='plan.commit:'||$1::text) keys`,
      [id],
    )
  ).rows[0];

describe('AP-021 authoritative plan transactions', () => {
  it('batch evidence preserves actor, target and sanitizer checks with no partial inserts', async () => {
    const p = await fresh(),
      q = await fresh(),
      a = randomUUID();
    await confirmed(q.id, 1, change([create(a)]));
    const correlationId = randomUUID(),
      context = { orgId, actor: { type: 'user' as const, userId: u(3) }, correlationId };
    const valid = {
      action: 'plan.committed',
      targetType: 'project',
      targetId: p.id,
      projectId: p.id,
      revision: 1,
      payload: { revision: 1 },
    };
    for (const invalid of [
      { ...valid, targetType: 'task', targetId: a },
      { ...valid, targetId: q.id },
      { ...valid, diff: [{ field: 'unknown', after: 'private' }] },
      { ...valid, diff: [{ field: 'amount', after: '1.00' }] },
      { ...valid, payload: { revision: 2 } },
      { ...valid, payload: { private: 'not allowed' } },
    ])
      await expect(
        db.transaction((tx) => appendMutationEvidenceBatch(tx, context, [valid, invalid])),
      ).rejects.toBeDefined();
    expect(
      (await pool.query('SELECT id FROM audit_event WHERE correlation_id=$1', [correlationId]))
        .rowCount,
    ).toBe(0);
    expect(
      (await pool.query('SELECT id FROM outbox_event WHERE correlation_id=$1', [correlationId]))
        .rowCount,
    ).toBe(0);
    await expect(
      db.transaction((tx) =>
        appendMutationEvidenceBatch(
          tx,
          { ...context, actor: { type: 'user', userId: randomUUID() } },
          [valid],
        ),
      ),
    ).rejects.toBeDefined();
    await db.transaction((tx) => appendMutationEvidenceBatch(tx, context, [valid, valid]));
    expect(
      (
        await pool.query(
          'SELECT actor_id,actor_tid,actor_oid,outcome FROM audit_event WHERE correlation_id=$1',
          [correlationId],
        )
      ).rows,
    ).toEqual([
      expect.objectContaining({ actor_id: u(3), actor_tid: sid('org', 900), outcome: 'ALLOW' }),
      expect.objectContaining({ actor_id: u(3), outcome: 'ALLOW' }),
    ]);
    expect(
      (await pool.query('SELECT id FROM outbox_event WHERE correlation_id=$1', [correlationId]))
        .rowCount,
    ).toBe(2);
  });
  it('preview and cancel write no plan, acknowledgement, ALLOW/outbox or idempotency', async () => {
    const p = await fresh(),
      a = randomUUID(),
      before = await counts(p.id);
    const preview = await plans().preview(p.id, 1, change([create(a)]));
    expect(preview.snapshot.tasks).toMatchObject([
      { id: a, start: '2026-11-30', finish: '2026-12-01' },
    ]);
    expect(preview.input.today).toBe('2026-12-03');
    expect(await counts(p.id)).toEqual(before);
  });
  it('persists leaves, group rollup and exclusive boundaries without invented empty-group dates', async () => {
    const p = await fresh(),
      g = randomUUID(),
      empty = randomUUID(),
      a = randomUUID(),
      b = randomUUID();
    const c = change([
      create(g, null, {}, 'group'),
      create(empty, null, {}, 'group'),
      create(a, g, { progress: 25 }),
      create(b, g, { progress: 75 }),
    ]);
    const { preview, result } = await confirmed(p.id, 1, c);
    expect(result.revision).toBe(2);
    expect(result.inputHash).toBe(preview.snapshot.inputHash);
    expect(result.snapshotHash).toBe(preview.snapshotHash);
    const stored = await svc().list(p.id);
    expect(stored.tasks.find((t) => t.id === g)).toMatchObject({
      progress: 50,
      computedStart: '2026-11-30',
      computedEndExclusive: '2026-12-02',
    });
    expect(stored.tasks.find((t) => t.id === empty)).toMatchObject({
      progress: null,
      computedStart: null,
      computedEndExclusive: null,
    });
    await expect(
      pool.query('UPDATE task SET progress=NULL WHERE id=$1', [a]),
    ).rejects.toBeDefined();
    await expect(
      pool.query('UPDATE task SET computed_start=NULL WHERE id=$1', [a]),
    ).rejects.toBeDefined();
    const next = await confirmed(p.id, 2, change([patch(a, { progress: 50 })]));
    expect(next.preview.snapshot.tasks.find((t) => t.id === g)?.progress).toBe(63);
    expect((await svc().get(p.id, a)).task.estimatedEffortMinutes).toBe(120);
  });
  it('guards cycles and group edges before writes, including archived links restored later', async () => {
    const p = await fresh(),
      a = randomUUID(),
      b = randomUUID(),
      g = randomUUID(),
      ab = randomUUID();
    await confirmed(
      p.id,
      1,
      change([create(a), create(b), create(g, null, {}, 'group')], [edge(ab, a, b)]),
    );
    const before = await counts(p.id);
    await expect(
      plans().preview(p.id, 2, change([], [edge(randomUUID(), b, a)])),
    ).rejects.toMatchObject({
      status: 422,
      code: 'PLAN_VALIDATION_FAILED',
      details: { errors: expect.arrayContaining([{ code: 'CYCLE' }]) },
    });
    await expect(
      plans().preview(p.id, 2, change([], [edge(randomUUID(), a, g)])),
    ).rejects.toMatchObject({ status: 422 });
    expect(await counts(p.id)).toEqual(before);
    await confirmed(p.id, 2, change([], [{ type: 'archive', id: ab }]));
    expect(
      (await pool.query('SELECT archived_at FROM task_dependency WHERE id=$1', [ab])).rows[0]
        .archived_at,
    ).not.toBeNull();
    await confirmed(p.id, 3, change([], [edge(ab, a, b)]));
  });
  it('requires exact new-conflict tuples and preserves manual anchors, history and microsecond acknowledgements', async () => {
    const p = await fresh(),
      a = randomUUID(),
      b = randomUUID(),
      ab = randomUUID();
    const c = change(
      [create(a), create(b, null, { scheduleMode: 'manual', fixedStart: '2026-11-30' })],
      [edge(ab, a, b)],
    );
    const preview = await plans().preview(p.id, 1, c),
      before = await counts(p.id);
    expect(preview.snapshot.newConflicts).toMatchObject([{ dependencyId: ab, kind: 'MANUAL' }]);
    await expect(
      plans().commit(p.id, 1, c, preview.previewToken, [], randomUUID()),
    ).rejects.toMatchObject({ status: 422, code: 'CONFLICTS_NOT_ACKNOWLEDGED' });
    await expect(
      plans().commit(
        p.id,
        1,
        c,
        preview.previewToken,
        [{ dependencyId: ab, kind: 'FACT' }],
        randomUUID(),
      ),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_ACKNOWLEDGEMENT' });
    expect(await counts(p.id)).toEqual(before);
    await plans().commit(
      p.id,
      1,
      c,
      preview.previewToken,
      [{ dependencyId: ab, kind: 'MANUAL' }],
      randomUUID(),
    );
    await owner.query(
      "UPDATE schedule_conflict SET acknowledged_at='2026-12-03T00:00:00.123456Z' WHERE project_id=$1",
      [p.id],
    );
    await confirmed(p.id, 2, change([patch(a, { durationDays: 4 })]));
    const rows = (
      await pool.query(
        'SELECT revision::int,acknowledged_by,acknowledged_at::text FROM schedule_conflict WHERE project_id=$1 ORDER BY revision',
        [p.id],
      )
    ).rows;
    expect(rows).toHaveLength(2);
    expect(rows[1].acknowledged_at).toBe(rows[0].acknowledged_at);
    expect(rows[1].acknowledged_by).toBe(u(3));
    expect((await svc().get(p.id, b)).task).toMatchObject({
      fixedStart: '2026-11-30',
      computedStart: '2026-11-30',
      estimatedEffortMinutes: 120,
    });
    await confirmed(p.id, 3, change([], [{ type: 'archive', id: ab }]));
    expect(
      (await pool.query('SELECT id FROM schedule_conflict WHERE project_id=$1', [p.id])).rowCount,
    ).toBe(2);
    const restored = await plans().preview(p.id, 4, change([], [edge(ab, a, b)]));
    expect(restored.snapshot.newConflicts).toHaveLength(1);
  });
  it('preserves actual facts, projected remaining work and inclusive displayed dates', async () => {
    const p = await fresh(),
      a = randomUUID(),
      done = randomUUID(),
      running = randomUUID(),
      milestone = randomUUID();
    const c = change(
      [
        create(a),
        create(done, null, {
          status: 'completada',
          actualStart: '2026-11-28',
          actualFinish: '2026-11-29',
        }),
        create(running, null, {
          status: 'en_curso',
          actualStart: '2026-11-30',
          remainingDurationDays: 3,
          remainingAsOf: '2026-12-02',
        }),
        create(milestone, null, { status: 'completada', actualFinish: '2026-11-29' }, 'milestone'),
      ],
      [edge(randomUUID(), a, done)],
    );
    const { preview } = await confirmed(p.id, 1, c);
    expect(preview.snapshot.tasks.find((t) => t.id === done)).toMatchObject({
      class: 'FACT_DONE',
      start: '2026-11-28',
      finish: '2026-11-29',
    });
    expect(preview.snapshot.tasks.find((t) => t.id === running)).toMatchObject({
      class: 'FACT_RUNNING',
      start: '2026-11-30',
      finish: '2026-12-04',
    });
    await confirmed(p.id, 2, change([patch(a, { durationDays: 5 })]));
    expect((await svc().get(p.id, done)).task).toMatchObject({
      actualStart: '2026-11-28',
      actualFinish: '2026-11-29',
      estimatedEffortMinutes: 120,
    });
    expect((await svc().get(p.id, running)).task.remainingDurationDays).toBe(3);
  });
  it('requires a new acknowledgement when a dependency conflict changes MANUAL to FACT', async () => {
    const p = await fresh(),
      a = randomUUID(),
      b = randomUUID(),
      ab = randomUUID();
    await confirmed(
      p.id,
      1,
      change(
        [create(a), create(b, null, { scheduleMode: 'manual', fixedStart: '2026-11-30' })],
        [edge(ab, a, b)],
      ),
    );
    const c = change([patch(b, { status: 'en_curso', actualStart: '2026-11-30' })]),
      preview = await plans().preview(p.id, 2, c);
    expect(preview.snapshot.newConflicts).toMatchObject([{ dependencyId: ab, kind: 'FACT' }]);
    await expect(
      plans().commit(p.id, 2, c, preview.previewToken, [], randomUUID()),
    ).rejects.toMatchObject({ code: 'CONFLICTS_NOT_ACKNOWLEDGED' });
    await plans().commit(
      p.id,
      2,
      c,
      preview.previewToken,
      [{ dependencyId: ab, kind: 'FACT' }],
      randomUUID(),
    );
    expect(
      (
        await pool.query(
          'SELECT revision::int,kind FROM schedule_conflict WHERE project_id=$1 ORDER BY revision',
          [p.id],
        )
      ).rows,
    ).toEqual([
      { revision: 2, kind: 'MANUAL' },
      { revision: 3, kind: 'FACT' },
    ]);
  });
  it('rejects foreign IDs and invalid nested fields before persistent writes', async () => {
    const p = await fresh(),
      q = await fresh(),
      a = randomUUID();
    await confirmed(q.id, 1, change([create(a)]));
    await expect(plans().preview(p.id, 1, change([create(a)]))).rejects.toMatchObject({
      status: 422,
      code: 'TASK_ID_UNAVAILABLE',
    });
    await expect(
      plans().preview(p.id, 1, change([patch(a, { progress: 10 })])),
    ).rejects.toMatchObject({ status: 404 });
    const c = {
      tasks: [
        {
          type: 'create',
          id: randomUUID(),
          parentId: null,
          beforeId: null,
          input: { kind: 'task', name: 'Synthetic', durationDays: 2, computedStart: '2026-11-30' },
        },
      ],
      dependencies: [],
    };
    await expect(plans().preview(p.id, 1, c)).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_REQUEST',
    });
    expect((await counts(p.id)).tasks).toBe(0);
  });
  it('archives/restores tasks and moves WBS without losing links, effort or history', async () => {
    const p = await fresh(),
      g = randomUUID(),
      a = randomUUID(),
      b = randomUUID(),
      ab = randomUUID();
    await confirmed(
      p.id,
      1,
      change([create(g, null, {}, 'group'), create(a, g), create(b)], [edge(ab, a, b)]),
    );
    await confirmed(p.id, 2, change([{ type: 'move', id: b, parentId: g, beforeId: a }]));
    expect((await svc().get(p.id, b)).task.parentId).toBe(g);
    await confirmed(p.id, 3, change([{ type: 'archive', id: g, includeDescendants: true }]));
    expect((await svc().list(p.id)).tasks).toHaveLength(0);
    expect((await pool.query('SELECT id FROM task_dependency WHERE id=$1', [ab])).rowCount).toBe(1);
    await confirmed(
      p.id,
      4,
      change([
        { type: 'restore', id: g },
        { type: 'restore', id: a },
        { type: 'restore', id: b },
      ]),
    );
    expect((await svc().list(p.id)).tasks).toHaveLength(3);
    expect((await svc().get(p.id, a)).task.estimatedEffortMinutes).toBe(120);
  });
  it('serializes competing commits and replays successful requests without duplicate evidence', async () => {
    const p = await fresh(),
      a = randomUUID(),
      c = change([create(a)]),
      preview = await plans().preview(p.id, 1, c),
      key = randomUUID();
    const results = await Promise.allSettled([
      plans().commit(p.id, 1, c, preview.previewToken, [], key),
      plans().commit(p.id, 1, c, preview.previewToken, [], randomUUID()),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { status: 409, code: 'REVISION_CONFLICT' },
    });
    // Whichever concurrent request won has the stored idempotency key and same request.
    const saved = (
      await pool.query('SELECT key,result_ref FROM idempotency_record WHERE operation=$1', [
        'plan.commit:' + p.id,
      ])
    ).rows[0];
    const before = await counts(p.id);
    expect(await plans().commit(p.id, 1, c, preview.previewToken, [], saved.key)).toEqual(
      JSON.parse(saved.result_ref),
    );
    expect(await counts(p.id)).toEqual(before);
    await expect(
      plans().commit(p.id, 1, change([create(randomUUID())]), preview.previewToken, [], saved.key),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    await expect(
      plans(3, now + 86400000).commit(p.id, 1, c, preview.previewToken, [], saved.key),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_EXPIRED' });
  });
  it('rejects manipulated, expired, changed-day, cross-actor and changed-operation receipts', async () => {
    const p = await fresh(),
      a = randomUUID(),
      c = change([create(a)]),
      preview = await plans().preview(p.id, 1, c);
    for (const [instant, token] of [
      [now, preview.previewToken + 'x'],
      [now + 900000, preview.previewToken],
      [now + 86400000, preview.previewToken],
    ] as const)
      await expect(
        plans(3, instant).commit(p.id, 1, c, token, [], randomUUID()),
      ).rejects.toMatchObject({ status: 409, code: 'PREVIEW_STALE' });
    await expect(
      plans().commit(
        p.id,
        1,
        change([create(a, null, { durationDays: 5 })]),
        preview.previewToken,
        [],
        randomUUID(),
      ),
    ).rejects.toMatchObject({ code: 'PREVIEW_STALE' });
    expect((await counts(p.id)).revision).toBe(1);
  });
  it('detects client mismatch and compares full snapshot rather than accepting client dates', async () => {
    const p = await fresh(),
      c = change([create(randomUUID())]);
    let mismatches = 0;
    const preview = await plans().preview(p.id, 1, c);
    await expect(
      plans(3, now, randomUUID(), () => mismatches++).preview(p.id, 1, c, '0'.repeat(64)),
    ).rejects.toMatchObject({ status: 422, code: 'PREVIEW_MISMATCH' });
    expect(mismatches).toBe(1);
    expect((await plans().preview(p.id, 1, c, preview.snapshotHash)).snapshotHash).toBe(
      preview.snapshotHash,
    );
  });
  it('enforces member/viewer/manager fields, references, archive read-only and reauthorization before replay', async () => {
    const p = await fresh();
    let rev = 1;
    for (const [n, role] of [
      [4, 'manager'],
      [7, 'member'],
      [8, 'viewer'],
    ] as const)
      await projects().changeMember(p.id, { expectedRevision: rev++, userId: u(n), role });
    const a = randomUUID(),
      g = randomUUID();
    await confirmed(
      p.id,
      rev++,
      change([create(g, null, {}, 'group'), create(a, g, { responsibleUserId: u(7) })]),
    );
    const c = change([patch(a, { progress: 50 })]),
      preview = await plans(7).preview(p.id, rev, c),
      key = randomUUID();
    await plans(7).commit(p.id, rev++, c, preview.previewToken, [], key);
    await expect(
      plans(7).preview(p.id, rev, change([patch(a, { durationDays: 8 })])),
    ).rejects.toMatchObject({ status: 403 });
    await expect(plans(8).preview(p.id, rev, c)).rejects.toMatchObject({ status: 403 });
    await expect(plans(1).preview(p.id, rev, c)).rejects.toMatchObject({ status: 404 });
    await expect(
      plans(3).preview(p.id, rev, change([patch(a, { responsibleUserId: u(10) })])),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_TASK_USER' });
    await expect(plans(3).preview(randomUUID(), rev, c)).rejects.toMatchObject({ status: 404 });
    await expect(
      plans(4).commit(p.id, rev, c, preview.previewToken, [], randomUUID()),
    ).rejects.toMatchObject({ status: 409, code: 'PREVIEW_STALE' });
    await confirmed(p.id, rev++, change([patch(a, { responsibleUserId: null })]));
    await expect(
      plans(7).commit(p.id, rev - 2, c, preview.previewToken, [], key),
    ).rejects.toMatchObject({ status: 403 });
    await projects().setArchived(p.id, rev, true);
    await expect(plans().preview(p.id, rev + 1, change())).rejects.toMatchObject({ status: 403 });
  });
  it('revokes member sessions atomically when assignment is removed', async () => {
    const p = await fresh();
    await projects().changeMember(p.id, { expectedRevision: 1, userId: u(7), role: 'member' });
    const a = randomUUID();
    await confirmed(p.id, 2, change([create(a, null, { responsibleUserId: u(7) })]));
    const token = randomBytes(32).toString('base64url'),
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
    await confirmed(p.id, 3, change([patch(a, { responsibleUserId: null })]));
    await expect(sessions.validate(token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
  it('late outbox failure rolls back inputs, derivatives, session revocation, conflict acknowledgement and idempotency', async () => {
    const p = await fresh(),
      a = randomUUID(),
      b = randomUUID(),
      ab = randomUUID();
    await projects().changeMember(p.id, { expectedRevision: 1, userId: u(7), role: 'member' });
    await confirmed(
      p.id,
      2,
      change(
        [
          create(a, null, { responsibleUserId: u(7) }),
          create(b, null, { scheduleMode: 'manual', fixedStart: '2026-11-30' }),
        ],
        [edge(ab, a, b)],
      ),
    );
    const token = randomBytes(32).toString('base64url'),
      hash = hashSessionId(token);
    await owner.query(
      'INSERT INTO session(id_hash,user_id,created_at,last_seen_at,expires_at) VALUES($1,$2,$3,$3,$4)',
      [hash, u(7), new Date(now), new Date(now + 28800000)],
    );
    const c = change([patch(a, { durationDays: 5, responsibleUserId: null })]),
      preview = await plans().preview(p.id, 3, c),
      correlationId = randomUUID(),
      key = randomUUID(),
      before = await counts(p.id);
    await owner.query(
      `CREATE FUNCTION test_plan_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.correlation_id='${correlationId}'::uuid AND NEW.event_type='plan.committed' THEN RAISE EXCEPTION 'synthetic failure'; END IF; RETURN NEW; END $$`,
    );
    await owner.query(
      'CREATE TRIGGER test_plan_fail BEFORE INSERT ON outbox_event FOR EACH ROW EXECUTE FUNCTION test_plan_fail()',
    );
    try {
      await expect(
        plans(3, now, correlationId).commit(p.id, 3, c, preview.previewToken, [], key),
      ).rejects.toBeDefined();
      expect(await counts(p.id)).toEqual(before);
      expect((await svc().get(p.id, a)).task.durationDays).toBe(2);
      expect((await svc().get(p.id, a)).task.responsibleUserId).toBe(u(7));
      expect(
        (await pool.query('SELECT revoked_at FROM session WHERE id_hash=$1', [hash])).rows[0]
          .revoked_at,
      ).toBeNull();
      expect(
        (
          await pool.query('SELECT revision::int FROM schedule_conflict WHERE project_id=$1', [
            p.id,
          ])
        ).rows,
      ).toEqual([{ revision: 3 }]);
      expect(
        (
          await pool.query('SELECT outcome FROM audit_event WHERE correlation_id=$1', [
            correlationId,
          ])
        ).rows,
      ).toEqual([{ outcome: 'ERROR' }]);
    } finally {
      await owner.query('DROP TRIGGER test_plan_fail ON outbox_event');
      await owner.query('DROP FUNCTION test_plan_fail()');
    }
    expect((await plans().commit(p.id, 3, c, preview.previewToken, [], key)).revision).toBe(4);
    expect(
      (await pool.query('SELECT revoked_at FROM session WHERE id_hash=$1', [hash])).rows[0]
        .revoked_at,
    ).not.toBeNull();
  });
  it('switches calendar only through confirmed impact, preserving versions and rejecting nonworking starts', async () => {
    const p = await fresh(),
      a = randomUUID();
    await confirmed(p.id, 1, change([create(a)]));
    const calendars = createCalendars(
      db,
      { orgId, actorId: u(1), correlationId: randomUUID() },
      () => now,
    );
    const version = await calendars.create({
      name: 'Synthetic ' + randomUUID(),
      timezone: 'Europe/Madrid',
      weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
      exceptions: [{ date: '2026-12-01', availableMinutes: 0, reasonCode: 'FESTIVO' }],
    });
    const c: PlanChange = { ...change(), project: { calendarVersionId: version.id } },
      preview = await plans().preview(p.id, 2, c);
    expect(preview.snapshot.tasks[0]).toMatchObject({ start: '2026-11-30', finish: '2026-12-02' });
    expect((await projects().get(p.id)).calendarVersionId).toBe(sid('calver', 1));
    await plans().commit(p.id, 2, c, preview.previewToken, [], randomUUID());
    expect((await projects().get(p.id)).calendarVersionId).toBe(version.id);
    expect((await svc().get(p.id, a)).task.computedEndExclusive).toBe('2026-12-03');
    await expect(
      plans().preview(p.id, 3, { ...change(), project: { startDate: '2026-12-01' } }),
    ).rejects.toMatchObject({ status: 422 });
    await expect(
      plans().preview(p.id, 3, { ...change(), project: { calendarVersionId: randomUUID() } }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_CALENDAR' });
  });
  it('two identical concurrent retries produce one commit and the same result', async () => {
    const p = await fresh(),
      c = change([create(randomUUID())]),
      preview = await plans().preview(p.id, 1, c),
      key = randomUUID();
    const results = await Promise.all([
      plans().commit(p.id, 1, c, preview.previewToken, [], key),
      plans().commit(p.id, 1, c, preview.previewToken, [], key),
    ]);
    expect(results[0]).toEqual(results[1]);
    expect((await counts(p.id)).revision).toBe(2);
    expect((await counts(p.id)).keys).toBe(1);
    expect(
      (
        await pool.query(
          "SELECT id FROM audit_event WHERE project_id=$1 AND action='plan.committed'",
          [p.id],
        )
      ).rowCount,
    ).toBe(1);
  });
  it('observes identity lock wait and revalidates Graph-deactivated actor before commit', async () => {
    const p = await fresh(),
      c = change([create(randomUUID())]),
      preview = await plans().preview(p.id, 1, c),
      before = await counts(p.id),
      blocker = await owner.connect();
    let pending: Promise<unknown> | undefined;
    try {
      await blocker.query('BEGIN');
      const pid = (await blocker.query('SELECT pg_backend_pid() pid')).rows[0].pid as number;
      await blocker.query('SELECT id FROM "user" WHERE id=$1 FOR UPDATE', [u(3)]);
      pending = plans()
        .commit(p.id, 1, c, preview.previewToken, [], randomUUID())
        .then(
          (value) => ({ value }),
          (error) => ({ error: error as unknown }),
        );
      let blocked = false;
      const until = Date.now() + 10000;
      while (Date.now() < until) {
        blocked = (
          await pool.query(
            'SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1::int=ANY(pg_blocking_pids(pid))) blocked',
            [pid],
          )
        ).rows[0].blocked as boolean;
        if (blocked) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(blocked).toBe(true);
      await blocker.query('UPDATE "user" SET active=false WHERE id=$1', [u(3)]);
      await blocker.query('COMMIT');
      expect(await pending).toMatchObject({ error: { status: 404 } });
      expect(await counts(p.id)).toEqual(before);
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
      await pending;
      await owner.query('UPDATE "user" SET active=true WHERE id=$1', [u(3)]);
    }
  });
});
