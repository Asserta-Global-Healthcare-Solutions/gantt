import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import { createCalendars } from '../../apps/web/server/calendars/service.ts';
const adminUrl = process.env.DATABASE_TEST_ADMIN_URL,
  migratorUrl = process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_APP_URL;
if (!adminUrl || !migratorUrl || !appUrl) throw new Error('Synthetic PostgreSQL 17 URLs required');
const databaseName = 'asserta_calendar_test_' + randomUUID().replaceAll('-', '');
const inDatabase = (value: string) => {
  const u = new URL(value);
  u.pathname = '/' + databaseName;
  return u.href;
};
const admin = createPool(adminUrl, 1),
  owner = createPool(inDatabase(migratorUrl), 1),
  pool = createPool(inDatabase(appUrl), 5),
  db = createDb(pool);
const orgId = sid('org', 1),
  u = (n: number) => sid('user', n),
  now = Date.UTC(2026, 11, 1);
const service = (actorId = u(1), correlationId: string = randomUUID()) =>
  createCalendars(db, { orgId, actorId, correlationId }, () => now);
let initialized = false;
beforeAll(async () => {
  const version = await admin.query('SHOW server_version_num');
  expect(Number(version.rows[0]?.server_version_num)).toBeGreaterThanOrEqual(170000);
  expect(Number(version.rows[0]?.server_version_num)).toBeLessThan(180000);
  await admin.query(`CREATE DATABASE "${databaseName}" OWNER asserta_migrator`);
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
  // Bootstrap SOLO de esta base temporal de tests, nunca ruta o flag de produccion.
  for (const n of [1, 9])
    await owner.query(
      "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'user',$2,'platform.admin','org',$3,$4,'Fixture sintetica de administrador',$5)",
      [randomUUID(), u(n), orgId, u(2), new Date(now - 1000)],
    );
}, 120000);
afterAll(async () => {
  await pool.end();
  await owner.end();
  if (initialized) await admin.query(`DROP DATABASE "${databaseName}"`);
  await admin.end();
});
beforeEach(async () => {
  await owner.query('UPDATE "user" SET active=true,last_graph_check_at=NULL');
  await owner.query(
    "UPDATE access_grant SET revoked_at=NULL,expires_at=NULL WHERE capability='platform.admin'",
  );
});

const snapshot = () => ({
  timezone: 'Europe/Madrid',
  weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
  exceptions: [{ date: '2026-12-25', availableMinutes: 0, reasonCode: 'FESTIVO' }],
});
const fresh = () => service().create({ ...snapshot(), name: 'Synthetic ' + randomUUID() });
const publish = (expectedVersion: number) => ({ ...snapshot(), expectedVersion });
describe('AP-017.1 PostgreSQL immutable calendar administration', () => {
  it('creates complete snapshot with server actor and atomic evidence', async () => {
    const correlationId = randomUUID();
    const row = await service(u(1), correlationId).create({
      ...snapshot(),
      name: 'Synthetic ' + randomUUID(),
    });
    expect(row.version).toBe(1);
    const version = await service().getVersion(row.calendarId, row.id);
    expect(version).toMatchObject({ ...snapshot(), createdBy: u(1), version: 1 });
    expect(version).not.toHaveProperty('createdXid');
    expect((await service().get(row.calendarId)).versions).toHaveLength(1);
    expect((await service().list()).some((c) => c.id === row.calendarId)).toBe(true);
    expect(
      (
        await pool.query(
          'SELECT action,outcome,target_id FROM audit_event WHERE correlation_id=$1',
          [correlationId],
        )
      ).rows,
    ).toEqual([{ action: 'admin.calendar.version_created', outcome: 'ALLOW', target_id: row.id }]);
    expect(
      (
        await pool.query('SELECT payload FROM outbox_event WHERE correlation_id=$1', [
          correlationId,
        ])
      ).rows,
    ).toEqual([{ payload: { changedIds: [row.calendarId, row.id] } }]);
  });
  it('publishes full replacement preserving old exceptions and project revision/calendar', async () => {
    const before = (
      await pool.query('SELECT id,calendar_version_id,revision FROM project ORDER BY id')
    ).rows;
    const row = await fresh();
    const next = await service().publish(row.calendarId, { ...publish(1), exceptions: [] });
    expect(next.version).toBe(2);
    expect((await service().getVersion(row.calendarId, row.id)).exceptions).toEqual(
      snapshot().exceptions,
    );
    expect((await service().getVersion(row.calendarId, next.id)).exceptions).toEqual([]);
    expect((await service().get(row.calendarId)).versions.map((v) => v.version)).toEqual([2, 1]);
    expect(
      (await pool.query('SELECT id,calendar_version_id,revision FROM project ORDER BY id')).rows,
    ).toEqual(before);
  });
  it('denies non-admin reads and writes before validating input', async () => {
    const row = await fresh();
    for (const action of [
      () => service(u(3)).list(),
      () => service(u(3)).get(row.calendarId),
      () => service(u(3)).getVersion(row.calendarId, row.id),
      () => service(u(3)).create({}),
      () => service(u(3)).publish(row.calendarId, {}),
    ]) {
      await expect(action()).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    }
  });
  it('denies expired/revoked grants and disabled actor', async () => {
    await owner.query('UPDATE "user" SET active=false WHERE id=$1', [u(1)]);
    await expect(service().list()).rejects.toMatchObject({ status: 403 });
    await owner.query('UPDATE "user" SET active=true WHERE id=$1', [u(1)]);
    await owner.query(
      "UPDATE access_grant SET expires_at=$1 WHERE principal_id=$2 AND capability='platform.admin'",
      [new Date(now), u(1)],
    );
    await expect(service().list()).rejects.toMatchObject({ status: 403 });
    await owner.query(
      "UPDATE access_grant SET expires_at=NULL,revoked_at=$1 WHERE principal_id=$2 AND capability='platform.admin'",
      [new Date(now), u(1)],
    );
    await expect(service().list()).rejects.toMatchObject({ status: 403 });
  });
  it('never exposes a calendar or version from another organization / calendar', async () => {
    const row = await fresh(),
      other = await fresh();
    await expect(service().getVersion(row.calendarId, other.id)).rejects.toMatchObject({
      status: 404,
    });
    const foreign = randomUUID();
    await owner.query('INSERT INTO organization(id,timezone,entra_tenant_id) VALUES($1,$2,$3)', [
      foreign,
      'Europe/Madrid',
      randomUUID(),
    ]);
    const id = randomUUID();
    await owner.query('INSERT INTO calendar(id,org_id,name) VALUES($1,$2,$3)', [
      id,
      foreign,
      'Synthetic foreign',
    ]);
    expect((await service().list()).some((c) => c.id === id)).toBe(false);
    await expect(service().get(id)).rejects.toMatchObject({ status: 404 });
    await expect(service().publish(id, publish(1))).rejects.toMatchObject({ status: 404 });
    await expect(service().getVersion(id, row.id)).rejects.toMatchObject({ status: 404 });
  });
  it('rejects invalid snapshots atomically with DENY and no success outbox', async () => {
    const correlationId = randomUUID();
    const before = (await pool.query('SELECT count(*)::int n FROM calendar')).rows[0];
    await expect(
      service(u(1), correlationId).create({
        ...snapshot(),
        name: 'Invalid',
        validFrom: '2026-01-01',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect((await pool.query('SELECT count(*)::int n FROM calendar')).rows[0]).toEqual(before);
    expect(
      (await pool.query('SELECT outcome FROM audit_event WHERE correlation_id=$1', [correlationId]))
        .rows,
    ).toEqual([{ outcome: 'DENY' }]);
    expect(
      (await pool.query('SELECT id FROM outbox_event WHERE correlation_id=$1', [correlationId]))
        .rowCount,
    ).toBe(0);
  });
  it('returns409 on duplicate names and stale versions without extra snapshots', async () => {
    const name = 'Synthetic ' + randomUUID();
    const row = await service().create({ ...snapshot(), name });
    await expect(service().create({ ...snapshot(), name })).rejects.toMatchObject({
      status: 409,
      code: 'CALENDAR_NAME_CONFLICT',
    });
    await service().publish(row.calendarId, publish(1));
    await expect(service().publish(row.calendarId, publish(1))).rejects.toMatchObject({
      status: 409,
      code: 'VERSION_CONFLICT',
    });
    expect((await service().get(row.calendarId)).versions).toHaveLength(2);
  });
  it('serializes competing publications: exactly one version and one ALLOW/outbox', async () => {
    const row = await fresh();
    const results = await Promise.allSettled([
      service().publish(row.calendarId, publish(1)),
      service(u(9)).publish(row.calendarId, publish(1)),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: { status: 409 } });
    expect((await service().get(row.calendarId)).versions.map((v) => v.version)).toEqual([2, 1]);
  });
  it('SQL triggers prevent update/delete or appending exceptions after publication', async () => {
    const row = await fresh();
    for (const query of [
      'UPDATE calendar_version SET timezone=timezone WHERE id=$1',
      'DELETE FROM calendar_version WHERE id=$1',
      'UPDATE calendar_exception SET available_minutes=1 WHERE calendar_version_id=$1',
      'DELETE FROM calendar_exception WHERE calendar_version_id=$1',
      "INSERT INTO calendar_exception(calendar_version_id,date,available_minutes,reason_code) VALUES($1,'2026-12-24',0,'FESTIVO')",
    ]) {
      await expect(pool.query(query, [row.id])).rejects.toBeDefined();
    }
    expect((await service().getVersion(row.calendarId, row.id)).exceptions).toEqual(
      snapshot().exceptions,
    );
  });
  it('revalidates actor after an observed PostgreSQL wait for Graph deactivation', async () => {
    const row = await fresh();
    const blocker = await owner.connect();
    let pending: Promise<unknown> | undefined;
    try {
      await blocker.query('BEGIN');
      const pid = (await blocker.query('SELECT pg_backend_pid() pid')).rows[0].pid as number;
      await blocker.query('SELECT id FROM "user" WHERE id=$1 FOR UPDATE', [u(1)]);
      pending = service()
        .publish(row.calendarId, publish(1))
        .then(
          (value) => ({ value }),
          (error) => ({ error: error as unknown }),
        );
      const deadline = Date.now() + 10000;
      let blocked = false;
      while (Date.now() < deadline) {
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
      await blocker.query('UPDATE "user" SET active=false WHERE id=$1', [u(1)]);
      await blocker.query('COMMIT');
      expect(await pending).toMatchObject({ error: { status: 403, code: 'FORBIDDEN' } });
      expect((await service(u(9)).get(row.calendarId)).versions).toHaveLength(1);
    } finally {
      await blocker.query('ROLLBACK');
      blocker.release();
      await pending;
    }
  });
  it('late outbox failure rolls back new calendar/version/exceptions and ALLOW audit', async () => {
    const correlationId = randomUUID();
    await owner.query(`CREATE FUNCTION test_calendar_outbox_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.correlation_id='${correlationId}'::uuid THEN RAISE EXCEPTION 'synthetic failure'; END IF; RETURN NEW; END $$`);
    await owner.query(
      'CREATE TRIGGER test_calendar_fail BEFORE INSERT ON outbox_event FOR EACH ROW EXECUTE FUNCTION test_calendar_outbox_fail()',
    );
    const counts = async () =>
      (
        await pool.query(
          'SELECT (SELECT count(*)::int FROM calendar) c,(SELECT count(*)::int FROM calendar_version) v,(SELECT count(*)::int FROM calendar_exception) e',
        )
      ).rows[0];
    const before = await counts();
    try {
      await expect(
        service(u(1), correlationId).create({ ...snapshot(), name: 'Rollback ' + randomUUID() }),
      ).rejects.toBeDefined();
      expect(await counts()).toEqual(before);
      expect(
        (
          await pool.query('SELECT outcome FROM audit_event WHERE correlation_id=$1', [
            correlationId,
          ])
        ).rows,
      ).toEqual([{ outcome: 'ERROR' }]);
      expect(
        (await pool.query('SELECT id FROM outbox_event WHERE correlation_id=$1', [correlationId]))
          .rowCount,
      ).toBe(0);
    } finally {
      await owner.query('DROP TRIGGER test_calendar_fail ON outbox_event');
      await owner.query('DROP FUNCTION test_calendar_outbox_fail()');
    }
  });
});
