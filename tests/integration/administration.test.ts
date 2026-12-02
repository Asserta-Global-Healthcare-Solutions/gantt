import { orgAdministratorIds } from '../../packages/authorization/src/index.ts';
import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import { createAdministrationService } from '../../packages/database/src/queries/administration.ts';
import { createSessionRepository } from '../../packages/database/src/queries/auth-sessions.ts';
import { SessionService } from '../../apps/web/server/auth/session.ts';
const adminUrl = process.env.DATABASE_TEST_ADMIN_URL,
  migratorUrl = process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_APP_URL;
if (!adminUrl || !migratorUrl || !appUrl) throw new Error('Synthetic PostgreSQL 17 URLs required');
const databaseName = 'asserta_admin_test_' + randomUUID().replaceAll('-', '');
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
  createAdministrationService(
    db,
    { orgId, actorId, correlationId },
    () => now,
    orgAdministratorIds,
  );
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
describe('AP-010 PostgreSQL: usuarios/equipos y ST-11', () => {
  it('alta repetida por tid+oid y cambio UPN conserva identidad; no reactiva cuenta deshabilitada', async () => {
    const oid = randomUUID(),
      a = await service().upsertUser({ oid, displayName: 'Sintetico A', upn: 'a@example.invalid' });
    await service().setUserActive(a.id, false);
    const b = await service().upsertUser({
      oid,
      displayName: 'Sintetico B',
      upn: 'b@example.invalid',
    });
    expect(a.id).toBe(b.id);
    expect(
      (await pool.query('SELECT tid,oid,upn,active FROM "user" WHERE id=$1', [a.id])).rows[0],
    ).toMatchObject({ tid: sid('org', 900), oid, upn: 'b@example.invalid', active: false });
  });
  it('usuario sin grant no lee ni muta y queda DENY sin outbox de exito', async () => {
    const correlationId: string = randomUUID();
    await expect(service(u(7), correlationId).listUsers()).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(
      (await pool.query('SELECT outcome FROM audit_event WHERE correlation_id=$1', [correlationId]))
        .rows,
    ).toEqual([{ outcome: 'DENY' }]);
    expect(
      (await pool.query('SELECT id FROM outbox_event WHERE correlation_id=$1', [correlationId]))
        .rowCount,
    ).toBe(0);
  });
  it('baja invalida todas las sesiones en la siguiente peticion', async () => {
    const sessions = new SessionService(
      createSessionRepository(db, { actorId: u(1), correlationId: randomUUID() }),
      { absoluteMs: 28800000, idleMs: 1800000 },
      () => now,
    );
    const a = await sessions.issue(u(7), null),
      b = await sessions.issue(u(7), null);
    await service().setUserActive(u(7), false);
    await expect(sessions.validate(a)).rejects.toThrow();
    await expect(sessions.validate(b)).rejects.toThrow();
    await expect(sessions.issue(u(7), null)).rejects.toThrow();
  });
  it('baja de ultimo owner exige transferencia sin revelar identificadores de proyectos', async () => {
    await expect(service().setUserActive(u(3), false)).rejects.toMatchObject({
      code: 'LAST_OWNER',
    });
    expect(
      (await pool.query('SELECT active FROM "user" WHERE id=$1', [u(3)])).rows[0]?.active,
    ).toBe(true);
  });
  it('revocacion explicita no deshabilita perfil', async () => {
    const sessions = new SessionService(
      createSessionRepository(db, { actorId: u(1), correlationId: randomUUID() }),
      { absoluteMs: 28800000, idleMs: 1800000 },
      () => now,
    );
    const token = await sessions.issue(u(7), null);
    await service().revokeUserSessions(u(7));
    await expect(sessions.validate(token)).rejects.toThrow();
    expect(
      (await pool.query('SELECT active FROM "user" WHERE id=$1', [u(7)])).rows[0]?.active,
    ).toBe(true);
  });
  it('ultimo admin directo no se deshabilita: rollback sin ALLOW/outbox', async () => {
    await service().setUserActive(u(9), false);
    const correlationId: string = randomUUID();
    await expect(service(u(1), correlationId).setUserActive(u(1), false)).rejects.toMatchObject({
      code: 'LAST_ADMIN',
    });
    expect(
      (await pool.query('SELECT active FROM "user" WHERE id=$1', [u(1)])).rows[0]?.active,
    ).toBe(true);
    expect(
      (await pool.query('SELECT outcome FROM audit_event WHERE correlation_id=$1', [correlationId]))
        .rows,
    ).toEqual([{ outcome: 'DENY' }]);
    expect(
      (await pool.query('SELECT id FROM outbox_event WHERE correlation_id=$1', [correlationId]))
        .rowCount,
    ).toBe(0);
  });
  it('dos bajas concurrentes se serializan: queda exactamente un admin', async () => {
    const result = await Promise.allSettled([
      service(u(1)).setUserActive(u(1), false),
      service(u(9)).setUserActive(u(9), false),
    ]);
    expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(result.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(
      (
        await pool.query('SELECT id FROM "user" WHERE id=ANY($1::uuid[]) AND active', [
          [u(1), u(9)],
        ])
      ).rowCount,
    ).toBe(1);
  });
  it('fallo de auditoria revierte baja y sesiones', async () => {
    await expect(service(u(1), 'invalid-correlation').setUserActive(u(7), false)).rejects.toThrow();
    expect(
      (await pool.query('SELECT active FROM "user" WHERE id=$1', [u(7)])).rows[0]?.active,
    ).toBe(true);
  });
  it('admin deshabilitado, grant expirado/revocado y scope de otro org no autorizan', async () => {
    await owner.query('UPDATE "user" SET active=false WHERE id=$1', [u(1)]);
    await expect(service().listUsers()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await owner.query('UPDATE "user" SET active=true WHERE id=$1', [u(1)]);
    await owner.query(
      "UPDATE access_grant SET expires_at=$1 WHERE principal_id=$2 AND capability='platform.admin'",
      [new Date(now), u(1)],
    );
    await expect(service().listUsers()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await owner.query(
      "UPDATE access_grant SET expires_at=NULL,revoked_at=$1 WHERE principal_id=$2 AND capability='platform.admin'",
      [new Date(now), u(1)],
    );
    await expect(service().listUsers()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      createAdministrationService(
        db,
        { orgId: randomUUID(), actorId: u(1), correlationId: randomUUID() },
        () => now,
        orgAdministratorIds,
      ).listUsers(),
    ).rejects.toThrow();
  });
  it('equipo sin grants: alta/renombrado, prohibe autoasignacion y revoca al retirar miembro', async () => {
    const t = await service().createTeam('Equipo ' + randomUUID());
    await service().renameTeam(t.id, 'Renombrado ' + randomUUID());
    await expect(service().addTeamMember(t.id, u(1))).rejects.toMatchObject({
      code: 'SELF_MEMBERSHIP',
    });
    await service().addTeamMember(t.id, u(7));
    expect(
      (
        await pool.query(
          'SELECT added_by,approval_status FROM team_member WHERE team_id=$1 AND user_id=$2',
          [t.id, u(7)],
        )
      ).rows[0],
    ).toEqual({ added_by: u(1), approval_status: 'approved' });
    await service().removeTeamMember(t.id, u(7));
    expect(
      (await pool.query('SELECT user_id FROM team_member WHERE team_id=$1', [t.id])).rowCount,
    ).toBe(0);
  });
  it('equipo con grants rechaza altas hasta flujo de segundo aprobador; no crea privilegio', async () => {
    const t = await service().createTeam('Con grants ' + randomUUID());
    await owner.query(
      "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'team',$2,'platform.admin','org',$3,$4,'Fixture sintetica',$5)",
      [randomUUID(), t.id, orgId, u(2), new Date(now - 1000)],
    );
    await expect(service().addTeamMember(t.id, u(7))).rejects.toMatchObject({
      code: 'TEAM_HAS_GRANTS',
    });
    expect(
      (await pool.query('SELECT user_id FROM team_member WHERE team_id=$1', [t.id])).rowCount,
    ).toBe(0);
  });
  it('nombres de equipo en conflicto devuelven codigo de dominio sin detalles SQL', async () => {
    const name = 'Unico ' + randomUUID(),
      a = await service().createTeam(name),
      b = await service().createTeam(name + ' B');
    await expect(service().createTeam(name)).rejects.toMatchObject({ code: 'TEAM_NAME_CONFLICT' });
    await expect(service().renameTeam(b.id, name)).rejects.toMatchObject({
      code: 'TEAM_NAME_CONFLICT',
    });
    expect((await pool.query('SELECT name FROM team WHERE id=$1', [a.id])).rows[0]?.name).toBe(
      name,
    );
  });
  it('dos owners activos permiten una baja y dos bajas concurrentes dejan exactamente uno', async () => {
    const client = await owner.connect(),
      projectId = sid('project', 1);
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.actor_id',$1,true)", [u(3)]);
      await client.query(
        "INSERT INTO project_member(project_id,user_id,role,origin,added_by,updated_by) VALUES($1,$2,'owner','ownership_transfer',$3,$3) ON CONFLICT(project_id,user_id) DO UPDATE SET role='owner',origin='ownership_transfer'",
        [projectId, u(7), u(3)],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    try {
      await service().setUserActive(u(3), false);
      expect(
        (await pool.query('SELECT active FROM "user" WHERE id=$1', [u(3)])).rows[0]?.active,
      ).toBe(false);
      await service().setUserActive(u(3), true);
      const results = await Promise.allSettled([
        service().setUserActive(u(3), false),
        service(u(9)).setUserActive(u(7), false),
      ]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
      expect(
        (
          await pool.query('SELECT id FROM "user" WHERE id=ANY($1::uuid[]) AND active', [
            [u(3), u(7)],
          ])
        ).rowCount,
      ).toBe(1);
    } finally {
      await owner.query('UPDATE "user" SET active=true WHERE id=ANY($1::uuid[])', [[u(3), u(7)]]);
      await owner.query('DELETE FROM project_member WHERE project_id=$1 AND user_id=$2', [
        projectId,
        u(7),
      ]);
    }
  });
  it('retirar miembro invalida autoridad derivada; fallo de audit revierte pertenencia sin ALLOW/outbox', async () => {
    const t = await service().createTeam('Delegado ' + randomUUID()),
      parent = randomUUID(),
      child = randomUUID();
    for (const n of [7, 8])
      await owner.query(
        "INSERT INTO team_member(team_id,user_id,added_by,approval_status,approved_by) VALUES($1,$2,$3,'approved',$4)",
        [t.id, u(n), u(2), u(3)],
      );
    await owner.query(
      "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from,delegable) VALUES($1,'team',$2,'platform.admin','org',$3,$4,'Fixture delegacion',$5,true)",
      [parent, t.id, orgId, u(9), new Date(now - 1000)],
    );
    await owner.query(
      "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from,derived_from_grant_id) VALUES($1,'user',$2,'platform.admin','org',$3,$4,'Fixture derivada',$5,$6)",
      [child, u(10), orgId, u(7), new Date(now - 1000), parent],
    );
    try {
      await expect(service(u(10)).listUsers()).resolves.toBeDefined();
      await expect(
        service(u(1), 'invalid-correlation').removeTeamMember(t.id, u(7)),
      ).rejects.toThrow();
      expect(
        (
          await pool.query('SELECT user_id FROM team_member WHERE team_id=$1 AND user_id=$2', [
            t.id,
            u(7),
          ])
        ).rowCount,
      ).toBe(1);
      expect(
        (
          await pool.query(
            "SELECT id FROM outbox_event WHERE correlation_id::text='invalid-correlation'",
          )
        ).rowCount,
      ).toBe(0);
      await service().removeTeamMember(t.id, u(7));
      await expect(service(u(10)).listUsers()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    } finally {
      await owner.query('DELETE FROM team_member WHERE team_id=$1', [t.id]);
      await owner.query('UPDATE access_grant SET revoked_at=$1 WHERE id=ANY($2::uuid[])', [
        new Date(now),
        [parent, child],
      ]);
    }
  });
  it('ultimo admin heredado por equipo aprobado tampoco se puede deshabilitar', async () => {
    const t = await service().createTeam('Admin equipo ' + randomUUID());
    await owner.query(
      "INSERT INTO team_member(team_id,user_id,added_by,approval_status,approved_by) VALUES($1,$2,$3,'approved',$4)",
      [t.id, u(7), u(2), u(3)],
    );
    await owner.query(
      "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'team',$2,'platform.admin','org',$3,$4,'Fixture sintetica de equipo',$5)",
      [randomUUID(), t.id, orgId, u(9), new Date(now - 1000)],
    );
    await service().setUserActive(u(1), false);
    await service(u(9)).setUserActive(u(9), false);
    await expect(service(u(7)).setUserActive(u(7), false)).rejects.toMatchObject({
      code: 'LAST_ADMIN',
    });
  });
});
