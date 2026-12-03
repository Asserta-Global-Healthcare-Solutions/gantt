import { randomUUID, randomBytes } from 'node:crypto';
import { hashSessionId, SessionService } from '../../apps/web/server/auth/session.ts';
import { createSessionRepository } from '../../packages/database/src/queries/auth-sessions.ts';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import { createProjects } from '../../apps/web/server/projects/service.ts';
const adminUrl = process.env.DATABASE_TEST_ADMIN_URL,
  migratorUrl = process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_APP_URL;
if (!adminUrl || !migratorUrl || !appUrl) throw new Error('Synthetic PostgreSQL17 URLs required');
const name = 'asserta_projects_test_' + randomUUID().replaceAll('-', '');
const inDatabase = (url: string) => {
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
const svc = (n = 3) =>
  createProjects(db, { orgId, actorId: u(n), correlationId: randomUUID() }, () => now);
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
const input = () => ({
  code: 'SYN-' + randomUUID().slice(0, 8),
  name: 'Proyecto sintetico',
  visibility: 'restricted' as const,
  startDate: '2026-11-30',
  calendarVersionId: sid('calver', 1),
});
const fresh = () => svc().create(input());
async function assigned(projectId: string, responsibleId: string) {
  const id = randomUUID();
  await owner.query(
    "INSERT INTO task(id,project_id,kind,sort_key,name,responsible_user_id,duration_days,estimated_effort_minutes,computed_start,computed_end_exclusive) VALUES($1,$2,'task','a0','Tarea sintetica',$3,2,120,'2026-11-30','2026-12-02')",
    [id, projectId, responsibleId],
  );
  return id;
}
async function evidence(id: string) {
  return (
    await pool.query(
      "SELECT (SELECT count(*)::int FROM audit_event WHERE project_id=$1 AND outcome='ALLOW') audit,(SELECT count(*)::int FROM outbox_event WHERE project_id=$1) outbox",
      [id],
    )
  ).rows[0];
}

describe('AP-013 CRUD, dates, visibility and revision', () => {
  it('creates UUID and initial owner in same transaction with server actor and evidence', async () => {
    const row = await fresh();
    expect(row.id).toMatch(/^[a-f0-9-]{36}$/);
    expect(row.revision).toBe(1);
    expect(row.createdBy).toBe(u(3));
    expect('createdXid' in row).toBe(false);
    expect(
      (
        await owner.query(
          'SELECT role,origin,added_by,updated_by FROM project_member WHERE project_id=$1',
          [row.id],
        )
      ).rows,
    ).toEqual([{ role: 'owner', origin: 'project_creation', added_by: u(3), updated_by: u(3) }]);
    expect(await evidence(row.id)).toEqual({ audit: 1, outbox: 1 });
  });
  it('platform.admin cannot create or enumerate content by implicit privilege', async () => {
    await expect(svc(1).create(input())).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    const row = await fresh();
    await expect(svc(1).get(row.id)).rejects.toMatchObject({ status: 404 });
    expect((await svc(1).list()).some((p) => p.id === row.id)).toBe(false);
    await expect(svc(1).get(randomUUID())).rejects.toMatchObject({ status: 404 });
  });
  it.each([
    { startDate: '2026-12-05' },
    { startDate: '2026-02-29' },
    { deadline: '2026-11-29' },
    { calendarVersionId: '00000000-0000-0000-0000-000000000001' },
  ])('invalid dates/reference %j never persist', async (patch) => {
    const data = { ...input(), ...patch };
    await expect(svc().create(data)).rejects.toMatchObject({ status: 422 });
    expect((await owner.query('SELECT id FROM project WHERE code=$1', [data.code])).rows).toEqual(
      [],
    );
  });
  it('unique org code conflicts409 without a second owner or success event', async () => {
    const data = input(),
      row = await svc().create(data);
    await expect(svc().create(data)).rejects.toMatchObject({
      status: 409,
      code: 'PROJECT_CONFLICT',
    });
    expect(await evidence(row.id)).toEqual({ audit: 1, outbox: 1 });
  });
  it('metadata edit records safe diff; wrong revision409; invalid date422', async () => {
    const row = await fresh();
    const updated = await svc().patch(row.id, {
      expectedRevision: 1,
      name: 'private synthetic name',
      code: 'UPD-' + randomUUID().slice(0, 8),
      status: 'activo',
    });
    expect(updated.revision).toBe(2);
    const audit = (
      await owner.query(
        "SELECT diff FROM audit_event WHERE project_id=$1 AND action='project.updated'",
        [row.id],
      )
    ).rows[0];
    expect(audit?.diff).toContainEqual({ field: 'code' });
    expect(JSON.stringify(audit)).not.toContain('private synthetic name');
    await expect(svc().patch(row.id, { expectedRevision: 1, name: 'old' })).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      svc().patch(row.id, { expectedRevision: 2, startDate: '2026-12-05' }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_PROJECT_DATES' });
    expect(await evidence(row.id)).toEqual({ audit: 2, outbox: 2 });
  });
  it('owner confirms changes of audience; manager cannot alter visibility/team', async () => {
    const row = await fresh();
    await expect(
      svc().patch(row.id, { expectedRevision: 1, visibility: 'standard' }),
    ).rejects.toMatchObject({ status: 422, code: 'ACCESS_CHANGE_CONFIRMATION_REQUIRED' });
    await svc().changeMember(row.id, { expectedRevision: 1, userId: u(4), role: 'manager' });
    await expect(
      svc(4).patch(row.id, {
        expectedRevision: 2,
        visibility: 'standard',
        confirmAccessChange: true,
      }),
    ).rejects.toMatchObject({ status: 403 });
    const updated = await svc().patch(row.id, {
      expectedRevision: 2,
      visibility: 'standard',
      teamId: sid('team', 1),
      confirmAccessChange: true,
    });
    expect(updated.visibility).toBe('standard');
    expect(updated.teamId).toBe(sid('team', 1));
  });
  it('archive is read-only and restore preserves status without inventing a transition', async () => {
    const row = await fresh();
    await svc().patch(row.id, { expectedRevision: 1, status: 'activo' });
    const archived = await svc().setArchived(row.id, 2, true);
    expect(archived.status).toBe('activo');
    expect(archived.archivedAt).toEqual(new Date(now));
    await expect(
      svc().patch(row.id, { expectedRevision: 3, name: 'blocked' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      svc().changeMember(row.id, { expectedRevision: 3, userId: u(7), role: 'member' }),
    ).rejects.toMatchObject({ status: 403 });
    const restored = await svc().setArchived(row.id, 3, false);
    expect(restored.status).toBe('activo');
    expect(restored.archivedAt).toBeNull();
  });
  it('plan start/calendar change with tasks requires future preview; no derived dates silently changed', async () => {
    const row = await fresh(),
      taskId = await assigned(row.id, u(3));
    await expect(
      svc().patch(row.id, { expectedRevision: 1, startDate: '2026-12-01' }),
    ).rejects.toMatchObject({ status: 422, code: 'PLAN_PREVIEW_REQUIRED' });
    expect(
      (await owner.query('SELECT computed_start::text FROM task WHERE id=$1', [taskId])).rows[0]
        ?.computed_start,
    ).toBe('2026-11-30');
    expect((await svc().get(row.id)).revision).toBe(1);
  });
});

describe('AP-013 membership security and P-27', () => {
  it('owner grants manager; manager only member/viewer, never self or equal/superior', async () => {
    const row = await fresh();
    await svc().changeMember(row.id, { expectedRevision: 1, userId: u(4), role: 'manager' });
    await svc(4).changeMember(row.id, { expectedRevision: 2, userId: u(7), role: 'member' });
    await expect(
      svc(4).changeMember(row.id, { expectedRevision: 3, userId: u(8), role: 'manager' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      svc(4).changeMember(row.id, { expectedRevision: 3, userId: u(4), role: 'member' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      svc(4).changeMember(row.id, { expectedRevision: 3, userId: u(3) }, true),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      svc(7).changeMember(row.id, { expectedRevision: 3, userId: u(8), role: 'viewer' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      svc().changeMember(row.id, { expectedRevision: 3, userId: u(3) }, true),
    ).rejects.toMatchObject({ status: 403 });
  });
  it('restricted platform admin membership requires owner acting as approver', async () => {
    const row = await fresh();
    await svc().changeMember(row.id, { expectedRevision: 1, userId: u(4), role: 'manager' });
    await expect(
      svc(4).changeMember(row.id, { expectedRevision: 2, userId: u(1), role: 'viewer' }),
    ).rejects.toMatchObject({ status: 403 });
    await svc().changeMember(row.id, { expectedRevision: 2, userId: u(1), role: 'viewer' });
    expect(
      (
        await owner.query(
          'SELECT approved_by FROM project_member WHERE project_id=$1 AND user_id=$2',
          [row.id, u(1)],
        )
      ).rows[0]?.approved_by,
    ).toBe(u(3));
  });
  it('ownership transfer is explicit, by owner, preserving actor role and creation history', async () => {
    const row = await fresh();
    await svc().changeMember(row.id, { expectedRevision: 1, userId: u(4), role: 'manager' });
    await expect(
      svc(4).transferOwnership(row.id, { expectedRevision: 2, userId: u(7) }),
    ).rejects.toMatchObject({ status: 403 });
    await svc().transferOwnership(row.id, { expectedRevision: 2, userId: u(4) });
    const rows = (
      await owner.query(
        'SELECT user_id,role,origin FROM project_member WHERE project_id=$1 ORDER BY user_id',
        [row.id],
      )
    ).rows;
    expect(rows).toEqual([
      { user_id: u(3), role: 'owner', origin: 'project_creation' },
      { user_id: u(4), role: 'owner', origin: 'ownership_transfer' },
    ]);
    await expect(
      svc(4).changeMember(row.id, { expectedRevision: 3, userId: u(3), role: 'viewer' }),
    ).rejects.toMatchObject({ status: 403 });
  });
  it('removal without responsibility choice fails atomically and preserves effort/history', async () => {
    const row = await fresh();
    await svc().changeMember(row.id, { expectedRevision: 1, userId: u(7), role: 'member' });
    const taskId = await assigned(row.id, u(7));
    await expect(
      svc().changeMember(row.id, { expectedRevision: 2, userId: u(7) }, true),
    ).rejects.toMatchObject({ status: 422, code: 'RESPONSIBLE_CHOICE_REQUIRED' });
    expect((await svc().get(row.id)).revision).toBe(2);
    expect((await svc().members(row.id)).some((m) => m.userId === u(7))).toBe(true);
    expect(
      (
        await owner.query(
          'SELECT responsible_user_id,estimated_effort_minutes,revision FROM task WHERE id=$1',
          [taskId],
        )
      ).rows[0],
    ).toEqual({ responsible_user_id: u(7), estimated_effort_minutes: 120, revision: '1' });
    expect(await evidence(row.id)).toEqual({ audit: 2, outbox: 2 });
  });
  it.each([null, 3])(
    'explicit replacement %s and member removal share one revision, with audit per task and immediate404',
    async (replacement) => {
      const row = await fresh();
      await svc().changeMember(row.id, { expectedRevision: 1, userId: u(7), role: 'member' });
      const taskId = await assigned(row.id, u(7));
      await svc().changeMember(
        row.id,
        {
          expectedRevision: 2,
          userId: u(7),
          responsibleReplacement: { userId: replacement === null ? null : u(replacement) },
        },
        true,
      );
      const actual = (
        await owner.query(
          'SELECT responsible_user_id,estimated_effort_minutes,computed_start::text,revision FROM task WHERE id=$1',
          [taskId],
        )
      ).rows[0];
      expect(actual).toEqual({
        responsible_user_id: replacement === null ? null : u(replacement),
        estimated_effort_minutes: 120,
        computed_start: '2026-11-30',
        revision: '2',
      });
      await expect(svc(7).get(row.id)).rejects.toMatchObject({ status: 404 });
      const audits = (
        await owner.query(
          "SELECT revision,diff FROM audit_event WHERE project_id=$1 AND action='task.responsible.changed'",
          [row.id],
        )
      ).rows;
      expect(audits).toHaveLength(1);
      expect(audits[0]?.revision).toBe('3');
      expect(audits[0]?.diff).toEqual([
        {
          field: 'responsibleUserId',
          before: u(7),
          after: replacement === null ? null : u(replacement),
        },
      ]);
      expect(await evidence(row.id)).toEqual({ audit: 4, outbox: 4 });
    },
  );
  it('replacement must be active with project access and cannot be the removed person', async () => {
    const row = await fresh();
    await svc().changeMember(row.id, { expectedRevision: 1, userId: u(7), role: 'member' });
    await assigned(row.id, u(7));
    for (const replacement of [u(7), u(8), randomUUID()])
      await expect(
        svc().changeMember(
          row.id,
          { expectedRevision: 2, userId: u(7), responsibleReplacement: { userId: replacement } },
          true,
        ),
      ).rejects.toMatchObject({ status: 422, code: 'INVALID_RESPONSIBLE' });
  });
  it('concurrent expected revisions serialized behind an observed lock: exactly one success and one409', async () => {
    const row = await fresh(),
      gate = await owner.connect();
    let pending: PromiseSettledResult<unknown>[] = [];
    await gate.query('BEGIN');
    await gate.query('SELECT id FROM organization WHERE id=$1 FOR UPDATE', [orgId]);
    const requests = Promise.allSettled([
      svc().patch(row.id, { expectedRevision: 1, name: 'A' }),
      svc().patch(row.id, { expectedRevision: 1, name: 'B' }),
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
      pending = await requests;
    }
    expect(pending.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = pending.find((r) => r.status === 'rejected');
    expect(rejected?.status === 'rejected' && rejected.reason).toMatchObject({
      status: 409,
      code: 'REVISION_CONFLICT',
    });
    expect((await svc().get(row.id)).revision).toBe(2);
    expect(await evidence(row.id)).toEqual({ audit: 2, outbox: 2 });
  });
});

describe('AP-013 transaction and organization boundaries', () => {
  it('foreign team/calendar rejected and calendar changes require explicit future preview even without tasks', async () => {
    const foreignOrg = randomUUID(),
      foreignTeam = randomUUID(),
      foreignCalendar = randomUUID(),
      foreignVersion = randomUUID();
    await owner.query(
      "INSERT INTO organization(id,entra_tenant_id,timezone) VALUES($1,$2,'Europe/Madrid')",
      [foreignOrg, randomUUID()],
    );
    await owner.query("INSERT INTO team(id,org_id,name) VALUES($1,$2,'Foreign synthetic')", [
      foreignTeam,
      foreignOrg,
    ]);
    await owner.query("INSERT INTO calendar(id,org_id,name) VALUES($1,$2,'Foreign synthetic')", [
      foreignCalendar,
      foreignOrg,
    ]);
    await owner.query(
      "INSERT INTO calendar_version(id,calendar_id,version,timezone,weekday_minutes,created_by) VALUES($1,$2,1,'Europe/Madrid',ARRAY[480,480,480,480,480,0,0],$3)",
      [foreignVersion, foreignCalendar, u(3)],
    );
    await expect(svc().create({ ...input(), teamId: foreignTeam })).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      svc().create({ ...input(), calendarVersionId: foreignVersion }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_REFERENCE' });
    const otherVersion = randomUUID();
    await owner.query(
      "INSERT INTO calendar_version(id,calendar_id,version,timezone,weekday_minutes,created_by) VALUES($1,$2,2,'Europe/Madrid',ARRAY[480,480,480,480,480,0,0],$3)",
      [otherVersion, sid('calendar', 1), u(3)],
    );
    const row = await fresh();
    await expect(
      svc().patch(row.id, { expectedRevision: 1, calendarVersionId: otherVersion }),
    ).rejects.toMatchObject({ status: 422, code: 'PLAN_PREVIEW_REQUIRED' });
    await expect(
      svc().patch(row.id, { expectedRevision: 1, teamId: foreignTeam, confirmAccessChange: true }),
    ).rejects.toMatchObject({ status: 422, code: 'INVALID_REFERENCE' });
  });
  it('late outbox failure rolls back task choice, membership, revision, audit and outbox together', async () => {
    const row = await fresh();
    await svc().changeMember(row.id, { expectedRevision: 1, userId: u(7), role: 'member' });
    const taskId = await assigned(row.id, u(7));
    const sessionHash = randomBytes(32).toString('hex');
    await owner.query(
      'INSERT INTO session(id_hash,user_id,created_at,last_seen_at,expires_at) VALUES($1,$2,$3,$3,$4)',
      [sessionHash, u(7), new Date(now), new Date(now + 28800000)],
    );
    await owner.query(
      `CREATE FUNCTION ap013_fail_member() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.project_id='${row.id}'::uuid AND NEW.event_type='project.member.removed' THEN RAISE EXCEPTION 'synthetic membership failure'; END IF; RETURN NEW; END $$`,
    );
    await owner.query(
      'CREATE TRIGGER ap013_fail_member BEFORE INSERT ON outbox_event FOR EACH ROW EXECUTE FUNCTION ap013_fail_member()',
    );
    try {
      await expect(
        svc().changeMember(
          row.id,
          { expectedRevision: 2, userId: u(7), responsibleReplacement: { userId: null } },
          true,
        ),
      ).rejects.toMatchObject({ cause: { message: 'synthetic membership failure' } });
    } finally {
      await owner.query('DROP TRIGGER ap013_fail_member ON outbox_event');
      await owner.query('DROP FUNCTION ap013_fail_member()');
    }
    expect(
      (await owner.query('SELECT revoked_at FROM session WHERE id_hash=$1', [sessionHash])).rows[0]
        ?.revoked_at,
    ).toBeNull();
    expect((await svc().get(row.id)).revision).toBe(2);
    expect((await svc().members(row.id)).some((m) => m.userId === u(7))).toBe(true);
    expect(
      (await owner.query('SELECT responsible_user_id,revision FROM task WHERE id=$1', [taskId]))
        .rows[0],
    ).toEqual({ responsible_user_id: u(7), revision: '1' });
    expect(await evidence(row.id)).toEqual({ audit: 2, outbox: 2 });
  });
});

describe('AP-013 local session revocation on membership changes', () => {
  it('revokes opaque sessions in the same transaction, without relying on Entra CAE', async () => {
    const row = await fresh();
    await svc().changeMember(row.id, { expectedRevision: 1, userId: u(7), role: 'member' });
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
    expect((await sessions.validate(token)).userId).toBe(u(7));
    await svc().changeMember(row.id, { expectedRevision: 2, userId: u(7) }, true);
    await expect(sessions.validate(token)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(
      (await owner.query('SELECT revoked_at FROM session WHERE id_hash=$1', [hash])).rows[0]
        ?.revoked_at,
    ).toEqual(new Date(now));
  });
});

it('AP-013 restore of legacy status=archivado requires explicit destination status', async () => {
  const row = await fresh();
  await owner.query("UPDATE project SET status='archivado' WHERE id=$1", [row.id]);
  await expect(svc().setArchived(row.id, 1, false)).rejects.toMatchObject({
    status: 422,
    code: 'RESTORE_STATUS_REQUIRED',
  });
  expect((await svc().setArchived(row.id, 1, false, 'activo')).status).toBe('activo');
});

it('AP-013 mutation waits for actor revocation and rejects it; org lock permits FK audit insertion', async () => {
  const row = await fresh(),
    gate = await owner.connect();
  let result: PromiseSettledResult<unknown>[] = [];
  await gate.query('BEGIN');
  await gate.query('SELECT id FROM "user" WHERE id=$1 FOR UPDATE', [u(3)]);
  const pending = Promise.allSettled([
    svc().patch(row.id, { expectedRevision: 1, name: 'Must not persist' }),
  ]);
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
    await gate.query('UPDATE "user" SET active=false WHERE id=$1', [u(3)]);
    await gate.query(
      "INSERT INTO audit_event(org_id,actor_type,action,target_type,target_id,outcome,correlation_id) VALUES($1,'system','test.actor.disabled','user',$2,'ALLOW',$3)",
      [orgId, u(3), randomUUID()],
    );
    await gate.query('COMMIT');
  } finally {
    await gate.query('ROLLBACK');
    gate.release();
    result = await pending;
    await owner.query('UPDATE "user" SET active=true WHERE id=$1', [u(3)]);
  }
  expect(result[0]?.status === 'rejected' && result[0].reason).toMatchObject({ status: 404 });
  expect((await svc().get(row.id)).name).toBe('Proyecto sintetico');
  expect(await evidence(row.id)).toEqual({ audit: 1, outbox: 1 });
});
