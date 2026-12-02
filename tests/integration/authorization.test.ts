import { can } from '../../packages/authorization/src/index.ts';
import type { Database } from '../../packages/database/src/client.ts';
import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import { loadAuthorizationSnapshot } from '../../packages/database/src/queries/authorization-snapshot.ts';
import { createProjectAuthorization } from '../../apps/web/server/authorization/projects.ts';
const adminUrl = process.env.DATABASE_TEST_ADMIN_URL,
  migratorUrl = process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_APP_URL;
if (!adminUrl || !migratorUrl || !appUrl) throw new Error('Synthetic PostgreSQL17 URLs required');
const name = 'asserta_authz_test_' + randomUUID().replaceAll('-', '');
const inDatabase = (value: string) => {
  const u = new URL(value);
  u.pathname = '/' + name;
  return u.href;
};
const admin = createPool(adminUrl, 1),
  owner = createPool(inDatabase(migratorUrl), 1),
  pool = createPool(inDatabase(appUrl), 3),
  db = createDb(pool);
const orgId = sid('org', 1),
  user = (n: number) => sid('user', n),
  project = (n: number) => sid('project', n),
  now = Date.UTC(2026, 11, 1);
const auth = (n: number, organization = orgId) =>
  createProjectAuthorization(db, { userId: user(n), orgId: organization }, () => now);
let initialized = false;
beforeAll(async () => {
  const v = await admin.query('SHOW server_version_num');
  expect(Number(v.rows[0]?.server_version_num)).toBeGreaterThanOrEqual(170000);
  expect(Number(v.rows[0]?.server_version_num)).toBeLessThan(180000);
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
}, 120000);
afterAll(async () => {
  await pool.end();
  await owner.end();
  if (initialized) await admin.query(`DROP DATABASE "${name}"`);
  await admin.end();
});
async function grant(
  principal: number,
  capability: string,
  scopeType: string,
  scopeId: string,
  restricted = false,
) {
  const id = randomUUID();
  await owner.query(
    "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from,includes_restricted) VALUES($1,'user',$2,$3,$4,$5,$6,'Fixture sintetica',$7,$8)",
    [id, user(principal), capability, scopeType, scopeId, user(1), new Date(now - 1), restricted],
  );
  return id;
}
describe('AP-011a: snapshots PostgreSQL y guard server-side', () => {
  it('snapshot solo incluye la organizacion solicitada y fechas numericas', async () => {
    const s = await loadAuthorizationSnapshot(db, orgId);
    expect(s.users).toHaveLength(10);
    expect(s.projects).toHaveLength(4);
    expect(s.grants.every((g) => Number.isSafeInteger(g.validFrom))).toBe(true);
    expect((await loadAuthorizationSnapshot(db, randomUUID())).users).toEqual([]);
  });
  it('platform.admin y portfolio.read no conceden contenido; desconocido/inaccesible =>404', async () => {
    for (const n of [1, 2, 9])
      await expect(auth(n).requireProject(project(1))).rejects.toMatchObject({
        status: 404,
        code: 'NOT_FOUND',
      });
    await expect(auth(3).requireProject(randomUUID())).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    await expect(auth(3, randomUUID()).requireProject(project(1))).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
  });
  it('owner y manager editan, member/viewer solo leen; accion legible denegada=>403', async () => {
    await expect(auth(3).requireProject(project(1), 'plan.edit')).resolves.toBeUndefined();
    await expect(auth(10).requireProject(project(1), 'plan.edit')).resolves.toBeUndefined();
    for (const n of [7, 8]) {
      await expect(auth(n).requireProject(project(1))).resolves.toBeUndefined();
      await expect(auth(n).requireProject(project(1), 'plan.edit')).rejects.toMatchObject({
        status: 403,
      });
      await expect(auth(n).requireProject(project(1), 'financial.read')).rejects.toMatchObject({
        status: 403,
      });
    }
  });
  it('tareas usan proyecto real, con la misma denegacion para inexistente y sin acceso', async () => {
    await expect(auth(3).requireTask(sid('task', 1))).resolves.toBeUndefined();
    await expect(auth(1).requireTask(sid('task', 1))).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    await expect(auth(3).requireTask(randomUUID())).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
  });
  it('no se consulta ni incorpora economia sin grant; revocacion efectiva en siguiente lectura', async () => {
    const pub = async () => ({ name: 'Sintetico' }),
      economic = vi.fn(async () => ({ amount: '12.34' }));
    expect(await auth(3).readProjectView(project(1), pub, economic)).toEqual({
      data: { name: 'Sintetico' },
    });
    expect(economic).not.toHaveBeenCalled();
    const id = await grant(3, 'financial.read', 'project', project(1));
    try {
      expect(await auth(3).readProjectView(project(1), pub, economic)).toEqual({
        data: { name: 'Sintetico' },
        economic: { amount: '12.34' },
      });
      await owner.query('UPDATE access_grant SET revoked_at=$1 WHERE id=$2', [new Date(now), id]);
      economic.mockClear();
      expect(await auth(3).readProjectView(project(1), pub, economic)).toEqual({
        data: { name: 'Sintetico' },
      });
      expect(economic).not.toHaveBeenCalled();
    } finally {
      await owner.query('DELETE FROM access_grant WHERE id=$1', [id]);
    }
  });
  it('grant economico/export sin lectura de proyecto no revela el recurso', async () => {
    const finance = await grant(9, 'financial.read', 'project', project(1)),
      exp = await grant(9, 'project.export', 'project', project(1));
    try {
      await expect(auth(9).requireProject(project(1), 'financial.read')).rejects.toMatchObject({
        status: 404,
      });
      await expect(auth(9).requireProject(project(1), 'project.export')).rejects.toMatchObject({
        status: 404,
      });
    } finally {
      await owner.query('DELETE FROM access_grant WHERE id=ANY($1::uuid[])', [[finance, exp]]);
    }
  });
  it('scope org no abre restringidos sin includesRestricted; scope project explicito si', async () => {
    const id = await grant(7, 'project.read', 'org', orgId);
    try {
      await expect(auth(7).requireProject(project(3))).resolves.toBeUndefined();
      await expect(auth(7).requireProject(project(4))).rejects.toMatchObject({ status: 404 });
      await owner.query('UPDATE access_grant SET includes_restricted=true WHERE id=$1', [id]);
      await expect(auth(7).requireProject(project(4))).resolves.toBeUndefined();
    } finally {
      await owner.query('DELETE FROM access_grant WHERE id=$1', [id]);
    }
    const explicit = await grant(7, 'project.read', 'project', project(4));
    try {
      await expect(auth(7).requireProject(project(4))).resolves.toBeUndefined();
    } finally {
      await owner.query('DELETE FROM access_grant WHERE id=$1', [explicit]);
    }
  });
  it('baja local se comprueba cada vez sin cache de permisos', async () => {
    await expect(auth(3).requireProject(project(1))).resolves.toBeUndefined();
    await owner.query('UPDATE "user" SET active=false WHERE id=$1', [user(3)]);
    try {
      await expect(auth(3).requireProject(project(1))).rejects.toMatchObject({ status: 404 });
    } finally {
      await owner.query('UPDATE "user" SET active=true WHERE id=$1', [user(3)]);
    }
  });
  it('archivado conserva lectura pero deniega edicion', async () => {
    await owner.query("UPDATE project SET status='archivado',archived_at=$1 WHERE id=$2", [
      new Date(now),
      project(1),
    ]);
    try {
      await expect(auth(3).requireProject(project(1))).resolves.toBeUndefined();
      await expect(auth(3).requireProject(project(1), 'plan.edit')).rejects.toMatchObject({
        status: 403,
      });
    } finally {
      await owner.query("UPDATE project SET status='activo',archived_at=NULL WHERE id=$1", [
        project(1),
      ]);
    }
  });
  it('una sola sentencia mantiene hechos coherentes antes/despues de una transicion atomica', async () => {
    const teamId = randomUUID(),
      grantId = randomUUID();
    let executions = 0;
    const reader: Pick<Database, 'execute'> = {
      execute: <TRow extends Record<string, unknown> = Record<string, unknown>>(
        query: Parameters<Database['execute']>[0],
      ) => {
        executions++;
        return db.execute<TRow>(query);
      },
    };
    await owner.query('INSERT INTO team(id,org_id,name) VALUES($1,$2,$3)', [
      teamId,
      orgId,
      'Atomic ' + teamId,
    ]);
    await owner.query(
      "INSERT INTO team_member(team_id,user_id,added_by,approval_status,approved_by) VALUES($1,$2,$3,'approved',$4)",
      [teamId, user(9), user(1), user(2)],
    );
    try {
      const before = await loadAuthorizationSnapshot(reader, orgId);
      const client = await owner.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM team_member WHERE team_id=$1', [teamId]);
        await client.query(
          "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'team',$2,'project.read','project',$3,$4,'Fixture atomica',$5)",
          [grantId, teamId, project(1), user(1), new Date(now - 1)],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      const after = await loadAuthorizationSnapshot(reader, orgId);
      expect(executions).toBe(2);
      const scope = { type: 'project', id: project(1) };
      expect(can(before, user(9), 'project.read', scope, now)).toBe(false);
      expect(can(after, user(9), 'project.read', scope, now)).toBe(false);
      expect(
        can({ ...after, teamMembers: before.teamMembers }, user(9), 'project.read', scope, now),
      ).toBe(true);
    } finally {
      await owner.query('DELETE FROM access_grant WHERE id=$1', [grantId]);
      await owner.query('DELETE FROM team_member WHERE team_id=$1', [teamId]);
      await owner.query('DELETE FROM team WHERE id=$1', [teamId]);
    }
  });
  it('tarea y permisos comparten exactamente un execute, sin lectura separada de mapping', async () => {
    let executions = 0;
    const reader: Pick<Database, 'execute'> = {
      execute: <TRow extends Record<string, unknown> = Record<string, unknown>>(
        query: Parameters<Database['execute']>[0],
      ) => {
        executions++;
        return db.execute<TRow>(query);
      },
    };
    await createProjectAuthorization(reader, { userId: user(3), orgId }, () => now).requireTask(
      sid('task', 1),
    );
    expect(executions).toBe(1);
  });
  it('timestamps PostgreSQL con microsegundos se convierten en milisegundos enteros', async () => {
    const id = await grant(3, 'financial.read', 'project', project(1));
    try {
      await owner.query(
        "UPDATE access_grant SET valid_from='2026-12-01T00:00:00.123456Z',expires_at='2026-12-02T00:00:00.987654Z' WHERE id=$1",
        [id],
      );
      await owner.query(
        "UPDATE project SET status='archivado',archived_at='2026-12-01T00:00:00.123456Z' WHERE id=$1",
        [project(1)],
      );
      const snapshot = await loadAuthorizationSnapshot(db, orgId),
        g = snapshot.grants.find((row) => row.id === id);
      expect(g?.validFrom).toBe(now + 123);
      expect(g?.expiresAt).toBe(now + 86400000 + 987);
      expect(snapshot.projects.find((row) => row.id === project(1))?.archivedAt).toBe(now + 123);
      expect(
        can(snapshot, user(3), 'financial.read', { type: 'project', id: project(1) }, now + 124),
      ).toBe(true);
      await owner.query('UPDATE access_grant SET valid_from=now(),expires_at=NULL WHERE id=$1', [
        id,
      ]);
      const defaults = await loadAuthorizationSnapshot(db, orgId);
      expect(Number.isSafeInteger(defaults.grants.find((row) => row.id === id)?.validFrom)).toBe(
        true,
      );
    } finally {
      await owner.query('DELETE FROM access_grant WHERE id=$1', [id]);
      await owner.query("UPDATE project SET status='activo',archived_at=NULL WHERE id=$1", [
        project(1),
      ]);
    }
  });
});
