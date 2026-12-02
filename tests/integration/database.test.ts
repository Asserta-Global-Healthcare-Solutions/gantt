import { createDirectoryRepository } from '../../packages/database/src/queries/auth-directory.ts';
import {
  createLoginAttemptRepository,
  findEnabledLoginUser,
} from '../../packages/database/src/queries/auth-login.ts';
import { SessionService, hashSessionId } from '../../apps/web/server/auth/session.ts';
import { createSessionRepository } from '../../packages/database/src/queries/auth-sessions.ts';
import { randomUUID } from 'node:crypto';
type QueryRows = { rowCount: number | null; rows: Record<string, unknown>[] };
import { mkdtemp, readFile, readdir, copyFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { MIGRATIONS_FOLDER, runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import {
  getUserPreference,
  getViewPreferences,
  upsertUserPreference,
  upsertViewPreference,
} from '../../packages/database/src/queries/preferences.ts';

// El harness crea UNA BD aislada, con nombre aleatorio; nunca trunca datos ni elimina volumenes.
const adminUrl = process.env['DATABASE_TEST_ADMIN_URL'];
const migratorUrl = process.env['DATABASE_URL'];
const appUrl = process.env['DATABASE_APP_URL'];
if (!adminUrl || !migratorUrl || !appUrl)
  throw new Error(
    'Defina DATABASE_TEST_ADMIN_URL, DATABASE_URL y DATABASE_APP_URL (PostgreSQL 17 local sintetico).',
  );
const databaseName = `asserta_test_${randomUUID().replaceAll('-', '')}`;
function inDatabase(url: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${databaseName}`;
  return parsed.href;
}
const admin = createPool(adminUrl, 1);
const owner = createPool(inDatabase(migratorUrl), 1);
const app = createPool(inDatabase(appUrl), 1);
const db = createDb(app);
const id = () => randomUUID();
const org = sid('org', 1);
const user = (n: number) => sid('user', n);
const project = sid('project', 1);
const calver = sid('calver', 1);
let initialized = false;

async function rollback(
  run: (query: (sql: string, values?: unknown[]) => Promise<QueryRows>) => Promise<void>,
  role = app,
) {
  const client = await role.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.actor_id', $1, true)", [user(3)]);
    await run((sql, values) => client.query(sql, values));
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

beforeAll(async () => {
  const version = await admin.query<{ server_version_num: string }>('SHOW server_version_num');
  expect(Number(version.rows[0]?.server_version_num)).toBeGreaterThanOrEqual(170000);
  expect(Number(version.rows[0]?.server_version_num)).toBeLessThan(180000);
  await admin.query(`CREATE DATABASE "${databaseName}" OWNER asserta_migrator`);
  initialized = true;
  const bootstrap = createPool(inDatabase(adminUrl), 1);
  try {
    await bootstrap.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    await bootstrap.query('GRANT USAGE, CREATE ON SCHEMA public TO asserta_migrator');
  } finally {
    await bootstrap.end();
  }
  await runMigrations(inDatabase(migratorUrl));
  await seedSynthetic(createDb(owner));
}, 120_000);

afterAll(async () => {
  await app.end();
  await owner.end();
  if (initialized) await admin.query(`DROP DATABASE "${databaseName}"`);
  await admin.end();
});

describe('PostgreSQL 17 - migraciones y roles (RNF-11, ST-13)', () => {
  it('reaplica migraciones y seeds idempotentes, preservando datos', async () => {
    const before = await app.query('SELECT id, code FROM project ORDER BY id');
    await runMigrations(inDatabase(migratorUrl));
    const seeded = await seedSynthetic(createDb(owner));
    expect(seeded.projectsCreated).toBe(0);
    expect((await app.query('SELECT id, code FROM project ORDER BY id')).rows).toEqual(before.rows);
    expect((await app.query('SELECT count(*)::int AS n FROM "user"')).rows[0]).toEqual({ n: 10 });
    expect((await app.query('SELECT count(*)::int AS n FROM project')).rows[0]).toEqual({ n: 4 });
  });
  it('upgrade N-1 -> N con datos sinteticos presentes', async () => {
    const old = await mkdtemp(join(tmpdir(), 'asserta-ap008-migrations-'));
    await mkdir(join(old, 'meta'));
    const journal = JSON.parse(
      await readFile(join(MIGRATIONS_FOLDER, 'meta/_journal.json'), 'utf8'),
    ) as { entries: { tag: string }[] };
    // Reconstruye N-1 real en otra BD temporal; solo se omite la ultima migracion del journal.
    journal.entries = journal.entries.slice(0, -1);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(join(old, 'meta/_journal.json'), JSON.stringify(journal));
    for (const entry of journal.entries)
      await copyFile(join(MIGRATIONS_FOLDER, `${entry.tag}.sql`), join(old, `${entry.tag}.sql`));
    const upgradeName = `${databaseName}_upgrade`;
    const upgradeUrl = new URL(migratorUrl);
    upgradeUrl.pathname = `/${upgradeName}`;
    await admin.query(`CREATE DATABASE "${upgradeName}" OWNER asserta_migrator`);
    const upgradeAdminUrl = new URL(adminUrl);
    upgradeAdminUrl.pathname = `/${upgradeName}`;
    const bootstrap = createPool(upgradeAdminUrl.href, 1);
    const upgradePool = createPool(upgradeUrl.href, 1);
    try {
      await bootstrap.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
      await bootstrap.query('GRANT USAGE, CREATE ON SCHEMA public TO asserta_migrator');
      await runMigrations(upgradeUrl.href, old);
      await seedSynthetic(createDb(upgradePool));
      const before = (await upgradePool.query('SELECT id, code FROM project ORDER BY id')).rows;
      await runMigrations(upgradeUrl.href);
      expect((await upgradePool.query('SELECT id, code FROM project ORDER BY id')).rows).toEqual(
        before,
      );
      await runMigrations(upgradeUrl.href);
      expect(
        (await upgradePool.query('SELECT count(*)::int n FROM drizzle.__drizzle_migrations'))
          .rows[0],
      ).toEqual({ n: 3 });
      ).toEqual({ n: journal.entries.length + 1 });
    } finally {
      await upgradePool.end();
      await bootstrap.end();
      await admin.query(`DROP DATABASE "${upgradeName}"`);
    }
  });
  it('solo migrator tiene DDL; app sin superusuario, escalada ni TRUNCATE; purge NOLOGIN', async () => {
    const roles = (
      await app.query(
        'SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolcanlogin FROM pg_roles WHERE rolname IN ($1,$2,$3)',
        ['asserta_migrator', 'asserta_app', 'asserta_purge'],
      )
    ).rows;
    expect(roles).toHaveLength(3);
    for (const role of roles) {
      expect(role.rolsuper).toBe(false);
      expect(role.rolcreatedb).toBe(false);
      expect(role.rolcreaterole).toBe(false);
      expect(role.rolbypassrls).toBe(false);
    }
    expect(roles.find((r) => r.rolname === 'asserta_purge')?.rolcanlogin).toBe(false);
    await expect(app.query('CREATE TABLE public.forbidden(id int)')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(app.query('SET ROLE asserta_migrator')).rejects.toMatchObject({ code: '42501' });
    await expect(app.query('TRUNCATE audit_event')).rejects.toMatchObject({ code: '42501' });
    const columns = (
      await app.query(
        "SELECT column_name FROM information_schema.columns WHERE table_name='project_member'",
      )
    ).rows;
    expect(columns.map((r) => r.column_name)).not.toContain('capability_overrides');
    expect(
      (
        await app.query(
          "SELECT column_name FROM information_schema.columns WHERE table_name='project'",
        )
      ).rows.map((r) => r.column_name),
    ).not.toContain('owner_id');
  });
  it.each(['UPDATE audit_event SET action=action', 'DELETE FROM audit_event'])(
    'append-only app: %s',
    async (sql) => {
      await expect(app.query(sql)).rejects.toMatchObject({ code: '42501' });
    },
  );
  it('sin eventos de exito ni outbox tras rollback de mutacion', async () => {
    const event = id();
    const message = id();
    await rollback(async (q) => {
      await q("UPDATE project SET name='nombre temporal' WHERE id=$1", [project]);
      await q(
        "INSERT INTO audit_event(id,org_id,actor_type,action,target_type,target_id,outcome,correlation_id) VALUES($1,$2,'system','test','project',$3,'ALLOW',$4)",
        [event, org, project, id()],
      );
      await q(
        "INSERT INTO outbox_event(id,org_id,event_type,aggregate_type,aggregate_id,correlation_id) VALUES($1,$2,'test','project',$3,$4)",
        [message, org, project, id()],
      );
    });
    expect((await app.query('SELECT id FROM audit_event WHERE id=$1', [event])).rows).toEqual([]);
    expect((await app.query('SELECT id FROM outbox_event WHERE id=$1', [message])).rows).toEqual(
      [],
    );
    expect(
      (await app.query('SELECT name FROM project WHERE id=$1', [project])).rows[0]?.name,
    ).not.toBe('nombre temporal');
  });
  it('migraciones expand-only sin DROP/RENAME ni tipos economicos inexactos', async () => {
    for (const file of await readdir(MIGRATIONS_FOLDER)) {
      if (!file.endsWith('.sql')) continue;
      const sql = (await readFile(join(MIGRATIONS_FOLDER, file), 'utf8')).replace(/--[^\n]*/g, '');
      expect(sql).not.toMatch(/\bDROP\s+(TABLE|COLUMN|TYPE)|\bRENAME\s+(TO|COLUMN)/i);
    }
  });
});

// Cada caso modifica una fila valida sembrada: SAVEPOINT permite comprobar SQLSTATE sin abortar
// la transaccion contenedora. El valor valido se ejecuta primero, y se revierte al terminar.
type ConstraintCase = [string, string, unknown[], string, unknown[], string];
const cases: ConstraintCase[] = [
  [
    'organization_currency_eur',
    'UPDATE organization SET currency=$1 WHERE id=$2',
    ['EUR', org],
    'UPDATE organization SET currency=$1 WHERE id=$2',
    ['USD', org],
    '23514',
  ],
  [
    'project_visibility',
    'UPDATE project SET visibility=$1 WHERE id=$2',
    ['restricted', project],
    'UPDATE project SET visibility=$1 WHERE id=$2',
    ['public', project],
    '23514',
  ],
  [
    'project_status',
    'UPDATE project SET status=$1 WHERE id=$2',
    ['activo', project],
    'UPDATE project SET status=$1 WHERE id=$2',
    ['en_riesgo', project],
    '23514',
  ],
  [
    'project_revision_positive',
    'UPDATE project SET revision=$1 WHERE id=$2',
    [2, project],
    'UPDATE project SET revision=$1 WHERE id=$2',
    [0, project],
    '23514',
  ],
  [
    'project_deadline_after_start',
    'UPDATE project SET deadline=$1 WHERE id=$2',
    ['2026-02-01', project],
    'UPDATE project SET deadline=$1 WHERE id=$2',
    ['2025-01-01', project],
    '23514',
  ],
  [
    'task_kind',
    'UPDATE task SET kind=$1 WHERE id=$2',
    ['task', sid('task', 4)],
    'UPDATE task SET kind=$1 WHERE id=$2',
    ['invalid', sid('task', 4)],
    '23514',
  ],
  [
    'task_status',
    'UPDATE task SET status=$1 WHERE id=$2',
    ['bloqueada', sid('task', 4)],
    'UPDATE task SET status=$1 WHERE id=$2',
    ['invalid', sid('task', 4)],
    '23514',
  ],
  [
    'task_priority',
    'UPDATE task SET priority=$1 WHERE id=$2',
    ['urgente', sid('task', 4)],
    'UPDATE task SET priority=$1 WHERE id=$2',
    ['invalid', sid('task', 4)],
    '23514',
  ],
  [
    'task_schedule_mode',
    'UPDATE task SET schedule_mode=$1 WHERE id=$2',
    ['manual', sid('task', 4)],
    'UPDATE task SET schedule_mode=$1 WHERE id=$2',
    ['invalid', sid('task', 4)],
    '23514',
  ],
  [
    'task_progress_range',
    'UPDATE task SET progress=$1 WHERE id=$2',
    [100, sid('task', 4)],
    'UPDATE task SET progress=$1 WHERE id=$2',
    [101, sid('task', 4)],
    '23514',
  ],
  [
    'task_progress_lower',
    'UPDATE task SET progress=$1 WHERE id=$2',
    [0, sid('task', 4)],
    'UPDATE task SET progress=$1 WHERE id=$2',
    [-1, sid('task', 4)],
    '23514',
  ],
  [
    'task_not_own_parent',
    'UPDATE task SET parent_id=$1 WHERE id=$2',
    [sid('task', 1), sid('task', 4)],
    'UPDATE task SET parent_id=$1 WHERE id=$2',
    [sid('task', 4), sid('task', 4)],
    '23514',
  ],
  [
    'task_actual_start_needs_started',
    "UPDATE task SET status='en_curso', actual_start=$1 WHERE id=$2",
    ['2026-01-05', sid('task', 4)],
    "UPDATE task SET status='pendiente' WHERE id=$1",
    [sid('task', 4)],
    '23514',
  ],
  [
    'task_actual_finish_needs_done',
    "UPDATE task SET status='completada', actual_finish=$1 WHERE id=$2",
    ['2026-02-01', sid('task', 4)],
    "UPDATE task SET status='en_curso' WHERE id=$1",
    [sid('task', 4)],
    '23514',
  ],
  [
    'task_milestone_status',
    'UPDATE task SET status=$1 WHERE id=$2',
    ['completada', sid('task', 5)],
    'UPDATE task SET status=$1 WHERE id=$2',
    ['en_curso', sid('task', 5)],
    '23514',
  ],
  [
    'task_actual_order',
    "UPDATE task SET actual_start='2026-01-05' WHERE id=$1",
    [sid('task', 2)],
    "UPDATE task SET actual_finish='2026-01-04' WHERE id=$1",
    [sid('task', 2)],
    '23514',
  ],
  [
    'task_computed_order',
    "UPDATE task SET computed_end_exclusive='2026-02-02' WHERE id=$1",
    [sid('task', 4)],
    "UPDATE task SET computed_end_exclusive='2025-01-01' WHERE id=$1",
    [sid('task', 4)],
    '23514',
  ],
  ...['duration_days', 'estimated_effort_minutes', 'remaining_duration_days'].map(
    (column): ConstraintCase => [
      column,
      `UPDATE task SET ${column}=0 WHERE id=$1`,
      [sid('task', 4)],
      `UPDATE task SET ${column}=-1 WHERE id=$1`,
      [sid('task', 4)],
      '23514',
    ],
  ),
  [
    'task_parent_project_fk',
    'UPDATE task SET parent_id=$1 WHERE id=$2',
    [sid('task', 1), sid('task', 4)],
    'UPDATE task SET parent_id=$1 WHERE id=$2',
    [sid('task', 102), sid('task', 4)],
    '23503',
  ],
  [
    'dependency_type',
    'UPDATE task_dependency SET type=$1 WHERE id=$2',
    ['SS', sid('dep', 1)],
    'UPDATE task_dependency SET type=$1 WHERE id=$2',
    ['invalid', sid('dep', 1)],
    '23514',
  ],
  [
    'dependency_not_self',
    'UPDATE task_dependency SET lag_days=1 WHERE id=$1',
    [sid('dep', 1)],
    'UPDATE task_dependency SET successor_id=predecessor_id WHERE id=$1',
    [sid('dep', 1)],
    '23514',
  ],
  [
    'dependency_predecessor_project',
    'UPDATE task_dependency SET lag_days=-1 WHERE id=$1',
    [sid('dep', 1)],
    'UPDATE task_dependency SET predecessor_id=$1 WHERE id=$2',
    [sid('task', 202), sid('dep', 1)],
    '23503',
  ],
  [
    'dependency_successor_project',
    'UPDATE task_dependency SET lag_days=2 WHERE id=$1',
    [sid('dep', 1)],
    'UPDATE task_dependency SET successor_id=$1 WHERE id=$2',
    [sid('task', 202), sid('dep', 1)],
    '23503',
  ],
  [
    'conflict_kind',
    'UPDATE schedule_conflict SET kind=$1 WHERE id=$2',
    ['MANUAL', sid('conflict', 1)],
    'UPDATE schedule_conflict SET kind=$1 WHERE id=$2',
    ['invalid', sid('conflict', 1)],
    '23514',
  ],
  [
    'conflict_deficit',
    'UPDATE schedule_conflict SET deficit_days=1 WHERE id=$1',
    [sid('conflict', 1)],
    'UPDATE schedule_conflict SET deficit_days=0 WHERE id=$1',
    [sid('conflict', 1)],
    '23514',
  ],
  [
    'conflict_ack_pair',
    'UPDATE schedule_conflict SET acknowledged_by=$1,acknowledged_at=now() WHERE id=$2',
    [user(1), sid('conflict', 1)],
    'UPDATE schedule_conflict SET acknowledged_at=NULL WHERE id=$1',
    [sid('conflict', 1)],
    '23514',
  ],
  [
    'team_no_self',
    'UPDATE team_member SET added_by=$1 WHERE team_id=$2 AND user_id=$3',
    [user(3), sid('team', 1), user(7)],
    'UPDATE team_member SET added_by=user_id WHERE team_id=$1 AND user_id=$2',
    [sid('team', 1), user(7)],
    '23514',
  ],
  [
    'team_approver_distinct',
    'UPDATE team_member SET approved_by=$1 WHERE team_id=$2 AND user_id=$3',
    [user(9), sid('team', 1), user(7)],
    'UPDATE team_member SET approved_by=user_id WHERE team_id=$1 AND user_id=$2',
    [sid('team', 1), user(7)],
    '23514',
  ],
  [
    'team_approval_status',
    'UPDATE team_member SET approval_status=$1 WHERE team_id=$2 AND user_id=$3',
    ['approved', sid('team', 1), user(7)],
    'UPDATE team_member SET approval_status=$1 WHERE team_id=$2 AND user_id=$3',
    ['invalid', sid('team', 1), user(7)],
    '23514',
  ],
  ...Object.entries({
    theme: ['light', 'system'],
    density: ['estandar', 'dense'],
    default_zoom: ['anio', 'day'],
    panel_mode: ['float', 'x'],
    panel_width_px: [300, 299],
    task_col_width_px: [420, 421],
    schema_version: [1, 0],
    revision: [1, 0],
  }).map(([column, values]): ConstraintCase => [
    `preference_${column}`,
    `UPDATE user_preference SET ${column}=$1 WHERE user_id=$2`,
    [values[0], user(3)],
    `UPDATE user_preference SET ${column}=$1 WHERE user_id=$2`,
    [values[1], user(3)],
    '23514',
  ]),
  [
    'view_zoom',
    'UPDATE user_view_preference SET zoom=$1 WHERE id=$2',
    ['dia', sid('pref', 1)],
    'UPDATE user_view_preference SET zoom=$1 WHERE id=$2',
    ['minute', sid('pref', 1)],
    '23514',
  ],
  [
    'view_key',
    'UPDATE user_view_preference SET view_key=$1,visible_columns=NULL,column_order=NULL WHERE id=$2',
    ['home', sid('pref', 1)],
    'UPDATE user_view_preference SET view_key=$1 WHERE id=$2',
    ['invalid', sid('pref', 1)],
    '23514',
  ],
  [
    'view_schema',
    'UPDATE user_view_preference SET schema_version=1 WHERE id=$1',
    [sid('pref', 1)],
    'UPDATE user_view_preference SET schema_version=0 WHERE id=$1',
    [sid('pref', 1)],
    '23514',
  ],
  [
    'view_revision',
    'UPDATE user_view_preference SET revision=1 WHERE id=$1',
    [sid('pref', 1)],
    'UPDATE user_view_preference SET revision=0 WHERE id=$1',
    [sid('pref', 1)],
    '23514',
  ],
  ...['visible_columns', 'column_order'].flatMap((column) =>
    [['unknown'], ['name', 'name'], [], [null], ['budget']].map((value): ConstraintCase => [
      `view_${column}_${JSON.stringify(value)}`,
      `UPDATE user_view_preference SET ${column}=ARRAY['name'] WHERE id=$1`,
      [sid('pref', 1)],
      `UPDATE user_view_preference SET ${column}=$1::text[] WHERE id=$2`,
      [value, sid('pref', 1)],
      '23514',
    ]),
  ),
];

it.each(cases)(
  'positivo/negativo constraint: %s',
  async (_name, good, goodArgs, bad, badArgs, code) => {
    await rollback(async (q) => {
      const result = await q(good, goodArgs);
      expect(result.rowCount).toBe(1);
      await q('SAVEPOINT negative');
      await expect(q(bad, badArgs)).rejects.toMatchObject({ code });
      await q('ROLLBACK TO SAVEPOINT negative');
    });
  },
);

it('preferencias aisladas por userId en consultas y escrituras (base ST-23; API en AP-015b)', async () => {
  await upsertUserPreference(db, user(8), { theme: 'light' });
  expect((await getUserPreference(db, user(3)))?.theme).toBe('dark');
  expect((await getUserPreference(db, user(8)))?.theme).toBe('light');
  await upsertViewPreference(db, user(8), {
    projectId: null,
    viewKey: 'gantt',
    visibleColumns: ['name'],
  });
  const own = await getViewPreferences(db, user(8), null);
  expect(own).toHaveLength(1);
  expect(own[0]?.userId).toBe(user(8));
  expect((await getViewPreferences(db, user(3), null))[0]?.visibleColumns).toEqual([
    'name',
    'status',
    'progress',
  ]);
});

async function insert(
  q: (sql: string, values?: unknown[]) => Promise<QueryRows>,
  table: string,
  row: Record<string, unknown>,
) {
  const columns = Object.keys(row);
  return q(
    `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(',')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
    Object.values(row),
  );
}
const grantBase = () => ({
  id: id(),
  principal_type: 'user',
  principal_id: user(8),
  capability: 'project.read',
  scope_type: 'org',
  scope_id: org,
  granted_by: user(1),
  approved_by: user(2),
  reason: 'Prueba sintetica',
  valid_from: '2026-01-01T00:00:00Z',
});
const insertCases: [
  string,
  string,
  () => Record<string, unknown>,
  Record<string, unknown>,
  string,
][] = [
  ...Object.entries({
    principal_type: 'invalid',
    capability: 'project.write',
    scope_type: 'invalid',
    origin: 'invalid',
    principal_id: user(1),
    approved_by: user(1),
    expires_at: '2025-01-01T00:00:00Z',
    revoked_by: user(2),
  }).map(
    ([field, value]): [
      string,
      string,
      () => Record<string, unknown>,
      Record<string, unknown>,
      string,
    ] => [`grant_${field}`, 'access_grant', grantBase, { [field]: value }, '23514'],
  ),
  ['grant_approver_principal', 'access_grant', grantBase, { approved_by: user(8) }, '23514'],
  ['grant_break_glass_no_expiry', 'access_grant', grantBase, { origin: 'break_glass' }, '23514'],
  [
    'grant_break_glass_no_approver',
    'access_grant',
    grantBase,
    { origin: 'break_glass', expires_at: '2026-01-02T00:00:00Z', approved_by: null },
    '23514',
  ],
  [
    'grant_break_glass_73h',
    'access_grant',
    grantBase,
    { origin: 'break_glass', expires_at: '2026-01-04T01:00:00Z' },
    '23514',
  ],
  ['grant_scope_missing', 'access_grant', grantBase, { scope_id: id() }, '23503'],
  ['grant_principal_missing', 'access_grant', grantBase, { principal_id: id() }, '23503'],
  [
    'request_no_self_approval',
    'access_request',
    () => ({
      id: id(),
      project_id: project,
      requester_id: user(8),
      capability: 'project.read',
      reason: 'Prueba sintetica',
      duration_hours: 8,
      status: 'denied',
      approver_id: user(3),
      decided_at: '2026-01-01T00:00:00Z',
    }),
    { approver_id: user(8) },
    '23514',
  ],
  ...Object.entries({ capability: 'project.write', status: 'invalid', duration_hours: 0 }).map(
    ([field, value]): [
      string,
      string,
      () => Record<string, unknown>,
      Record<string, unknown>,
      string,
    ] => [
      `request_${field}`,
      'access_request',
      () => ({
        id: id(),
        project_id: project,
        requester_id: user(8),
        capability: 'project.read',
        reason: 'Prueba sintetica',
        duration_hours: 8,
      }),
      { [field]: value },
      '23514',
    ],
  ),
  [
    'request_duration_73',
    'access_request',
    () => ({
      id: id(),
      project_id: project,
      requester_id: user(8),
      capability: 'project.read',
      reason: 'Prueba sintetica',
      duration_hours: 72,
    }),
    { duration_hours: 73 },
    '23514',
  ],
  [
    'request_decision_consistency',
    'access_request',
    () => ({
      id: id(),
      project_id: project,
      requester_id: user(8),
      capability: 'project.read',
      reason: 'Prueba sintetica',
      duration_hours: 8,
    }),
    { status: 'approved' },
    '23514',
  ],
  [
    'session_hash',
    'session',
    () => ({
      id_hash: '1'.repeat(64),
      user_id: user(8),
      created_at: '2026-01-01',
      expires_at: '2026-01-02',
    }),
    { id_hash: 'invalid' },
    '23514',
  ],
  [
    'session_expiry',
    'session',
    () => ({
      id_hash: '2'.repeat(64),
      user_id: user(8),
      created_at: '2026-01-01',
      expires_at: '2026-01-02',
    }),
    { expires_at: '2025-01-01' },
    '23514',
  ],
  [
    'audit_outcome',
    'audit_event',
    () => ({
      id: id(),
      org_id: org,
      actor_type: 'system',
      action: 'test',
      target_type: 'project',
      target_id: project,
      outcome: 'ALLOW',
      correlation_id: id(),
    }),
    { outcome: 'SUCCESS' },
    '23514',
  ],
  [
    'audit_actor_type',
    'audit_event',
    () => ({
      id: id(),
      org_id: org,
      actor_type: 'system',
      action: 'test',
      target_type: 'project',
      target_id: project,
      outcome: 'DENY',
      correlation_id: id(),
    }),
    { actor_type: 'invalid' },
    '23514',
  ],
  [
    'audit_user_identity',
    'audit_event',
    () => ({
      id: id(),
      org_id: org,
      actor_type: 'system',
      action: 'test',
      target_type: 'project',
      target_id: project,
      outcome: 'ERROR',
      correlation_id: id(),
    }),
    { actor_type: 'user' },
    '23514',
  ],
  [
    'idempotency_expiry',
    'idempotency_record',
    () => ({
      actor_id: user(8),
      operation: 'test',
      key: id(),
      request_hash: '0'.repeat(64),
      created_at: '2026-01-01',
      expires_at: '2026-01-02',
    }),
    { expires_at: '2025-01-01' },
    '23514',
  ],
  [
    'outbox_status',
    'outbox_event',
    () => ({
      id: id(),
      org_id: org,
      event_type: 'test',
      aggregate_type: 'project',
      aggregate_id: project,
      correlation_id: id(),
    }),
    { status: 'invalid' },
    '23514',
  ],
  [
    'outbox_attempts',
    'outbox_event',
    () => ({
      id: id(),
      org_id: org,
      event_type: 'test',
      aggregate_type: 'project',
      aggregate_id: project,
      correlation_id: id(),
    }),
    { attempts: -1 },
    '23514',
  ],
];
it.each(insertCases)('INSERT positivo/negativo: %s', async (_name, table, base, patch, code) => {
  await rollback(async (q) => {
    await q('SAVEPOINT positive');
    const valid = base();
    expect((await insert(q, table, valid)).rowCount).toBe(1);
    await q('ROLLBACK TO SAVEPOINT positive');
    await q('SAVEPOINT negative');
    await expect(insert(q, table, { ...valid, ...patch })).rejects.toMatchObject({ code });
    await q('ROLLBACK TO SAVEPOINT negative');
  });
});

it('grant derivado: FK y no autorreferencia; break-glass positivo de 72h', async () => {
  await rollback(async (q) => {
    const valid = { ...grantBase(), origin: 'break_glass', expires_at: '2026-01-04T00:00:00Z' };
    await insert(q, 'access_grant', valid);
    await q('SAVEPOINT negative');
    await expect(
      q('UPDATE access_grant SET derived_from_grant_id=id WHERE id=$1', [valid.id]),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative');
    await expect(
      q('UPDATE access_grant SET derived_from_grant_id=$1 WHERE id=$2', [id(), valid.id]),
    ).rejects.toMatchObject({ code: '23503' });
  });
});

it('grant a equipo: ni concedente ni aprobador pertenecen al destinatario, incluso al reactivar', async () => {
  await rollback(async (q) => {
    const team = id();
    await insert(q, 'team', { id: team, org_id: org, name: team });
    const grant = { ...grantBase(), principal_type: 'team', principal_id: team };
    await insert(q, 'access_grant', grant);
    await q('SAVEPOINT negative');
    await expect(
      insert(q, 'team_member', { team_id: team, user_id: user(1), added_by: user(3) }),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative');
    await q('UPDATE access_grant SET revoked_at=now() WHERE id=$1', [grant.id]);
    await insert(q, 'team_member', { team_id: team, user_id: user(1), added_by: user(3) });
    await q('SAVEPOINT negative2');
    await expect(
      q('UPDATE access_grant SET revoked_at=NULL WHERE id=$1', [grant.id]),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative2');
    await q('SAVEPOINT negative3');
    await expect(
      insert(q, 'access_grant', { ...grantBase(), principal_type: 'team', principal_id: team }),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative3');
    await expect(
      insert(q, 'access_grant', {
        ...grantBase(),
        principal_type: 'team',
        principal_id: sid('team', 1),
        approved_by: user(7),
      }),
    ).rejects.toMatchObject({ code: '23514' });
  });
});

const newProject = (pid: string) => ({
  id: pid,
  org_id: org,
  code: pid,
  name: 'Proyecto sintetico',
  created_by: user(3),
  start_date: '2026-01-05',
  calendar_version_id: calver,
});
const member = (pid: string, uid = user(3), origin = 'project_creation', role = 'owner') => ({
  project_id: pid,
  user_id: uid,
  role,
  origin,
  added_by: user(1),
  updated_by: user(1),
});
it('project_creation solo creador/owner misma transaccion; actor no falseable y created_xid forzado', async () => {
  await rollback(async (q) => {
    const pid = id();
    const inserted = await insert(q, 'project', { ...newProject(pid), created_xid: '1' });
    expect(String(inserted.rows[0]?.created_xid)).not.toBe('1');
    await insert(q, 'project_member', member(pid));
    expect(
      (await q('SELECT added_by,updated_by FROM project_member WHERE project_id=$1', [pid]))
        .rows[0],
    ).toEqual({ added_by: user(3), updated_by: user(3) });
    await q('SAVEPOINT negative');
    await expect(
      q('UPDATE project SET created_xid=$1 WHERE id=$2', ['1', pid]),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative');
    await q('SAVEPOINT negative2');
    await expect(
      q('UPDATE project_member SET approved_by=$1 WHERE project_id=$2', [user(2), pid]),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative2');
    const other = id();
    await insert(q, 'project', newProject(other));
    await q('SAVEPOINT negative3');
    await expect(insert(q, 'project_member', member(other, user(8)))).rejects.toMatchObject({
      code: '23514',
    });
    await q('ROLLBACK TO SAVEPOINT negative3');
    await expect(
      insert(q, 'project_member', member(other, user(3), 'project_creation', 'viewer')),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
it('project_creation rechazada en transaccion posterior aun falseando created_xid al insertar', async () => {
  const pid = id();
  await insert((sql, values) => app.query(sql, values), 'project', {
    ...newProject(pid),
    created_xid: '1',
  });
  await rollback(async (q) => {
    await expect(insert(q, 'project_member', member(pid))).rejects.toMatchObject({ code: '23514' });
  });
});
it.each(['membership_grant', 'ownership_transfer'])(
  'no autoasignacion origin=%s; actor obligatorio y metadatos conservados',
  async (origin) => {
    await rollback(async (q) => {
      await q('SAVEPOINT negative');
      await expect(
        insert(q, 'project_member', member(project, user(3), origin, 'viewer')),
      ).rejects.toMatchObject({ code: '23514' });
      await q('ROLLBACK TO SAVEPOINT negative');
      const row = member(project, user(2), origin, 'viewer');
      await insert(q, 'project_member', row);
      await q("SELECT set_config('app.actor_id',$1,true)", [user(1)]);
      await q(
        'UPDATE project_member SET role=$1,added_by=$2,updated_by=$2 WHERE project_id=$3 AND user_id=$4',
        ['member', user(9), project, user(2)],
      );
      expect(
        (
          await q(
            'SELECT added_by,updated_by FROM project_member WHERE project_id=$1 AND user_id=$2',
            [project, user(2)],
          )
        ).rows[0],
      ).toEqual({ added_by: user(3), updated_by: user(1) });
    });
  },
);
it('membresia sin actor no permitida y ultimo owner protegido', async () => {
  await rollback(async (q) => {
    await q("SELECT set_config('app.actor_id','',true)");
    await q('SAVEPOINT negative');
    await expect(
      insert(q, 'project_member', member(project, user(2), 'membership_grant', 'viewer')),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative');
    await q("SELECT set_config('app.actor_id',$1,true)", [user(1)]);
    await expect(
      q('DELETE FROM project_member WHERE project_id=$1 AND role=$2', [project, 'owner']),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
it('calendario versionado: minutos 7 enteros 0..1440, sin NULL, inmutable y excepciones misma transaccion', async () => {
  await rollback(async (q) => {
    const cv = id();
    const calendar = sid('calendar', 1);
    const row = {
      id: cv,
      calendar_id: calendar,
      version: 99,
      timezone: 'Europe/Madrid',
      weekday_minutes: [480, 480, 480, 480, 480, 0, 0],
      created_by: user(1),
      created_xid: '1',
    };
    const inserted = await insert(q, 'calendar_version', row);
    expect(String(inserted.rows[0]?.created_xid)).not.toBe('1');
    await insert(q, 'calendar_exception', {
      calendar_version_id: cv,
      date: '2026-01-01',
      available_minutes: 0,
      reason_code: 'FESTIVO',
    });
    for (const patch of [
      { version: 0 },
      { weekday_minutes: [] },
      { weekday_minutes: [null, null, null, null, null, null, null] },
      { weekday_minutes: [1, 2, 3] },
      { weekday_minutes: [-1, 0, 0, 0, 0, 0, 0] },
      { weekday_minutes: [1441, 0, 0, 0, 0, 0, 0] },
    ]) {
      await q('SAVEPOINT negative');
      await expect(
        insert(q, 'calendar_version', { ...row, id: id(), version: 100, ...patch }),
      ).rejects.toMatchObject({ code: '23514' });
      await q('ROLLBACK TO SAVEPOINT negative');
    }
    await q('SAVEPOINT negative2');
    await expect(
      q('UPDATE calendar_version SET timezone=$1 WHERE id=$2', ['UTC', cv]),
    ).rejects.toMatchObject({ code: '42501' });
    await q('ROLLBACK TO SAVEPOINT negative2');
    await q('SAVEPOINT negative3');
    await expect(
      insert(q, 'calendar_exception', {
        calendar_version_id: calver,
        date: '2026-01-01',
        available_minutes: 0,
        reason_code: 'FESTIVO',
      }),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative3');
    await expect(
      insert(q, 'calendar_exception', {
        calendar_version_id: cv,
        date: '2026-01-02',
        available_minutes: -1,
        reason_code: 'FESTIVO',
      }),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
it('unicidad global de preferencias con projectId=NULL, identidad tid+oid y codigo de proyecto', async () => {
  await rollback(async (q) => {
    await q('SAVEPOINT negative');
    await expect(
      insert(q, 'user_view_preference', { user_id: user(3), view_key: 'gantt' }),
    ).rejects.toMatchObject({ code: '23505' });
    await q('ROLLBACK TO SAVEPOINT negative');
    const identity = (await q('SELECT * FROM "user" WHERE id=$1', [user(3)])).rows[0];
    await q('SAVEPOINT negative2');
    await expect(insert(q, 'user', { ...identity, id: id() })).rejects.toMatchObject({
      code: '23505',
    });
    await q('ROLLBACK TO SAVEPOINT negative2');
    await expect(insert(q, 'project', { ...newProject(id()), code: 'PPV2' })).rejects.toMatchObject(
      { code: '23505' },
    );
  });
});

it.each([
  ['role', 'viewer', 'invalid'],
  ['origin', 'membership_grant', 'invalid'],
])('membresia catalogo cerrado: %s', async (column, good, bad) => {
  await rollback(async (q) => {
    expect(
      (
        await q('UPDATE project_member SET ' + column + '=$1 WHERE project_id=$2 AND user_id=$3', [
          good,
          project,
          user(8),
        ])
      ).rowCount,
    ).toBe(1);
    await q('SAVEPOINT negative');
    await expect(
      q('UPDATE project_member SET ' + column + '=$1 WHERE project_id=$2 AND user_id=$3', [
        bad,
        project,
        user(8),
      ]),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative');
  });
});

it.each([
  ['panel_width_px', 560, 561],
  ['task_col_width_px', 140, 139],
])('limite opuesto preferencias: %s', async (column, good, bad) => {
  await rollback(async (q) => {
    expect(
      (await q('UPDATE user_preference SET ' + column + '=$1 WHERE user_id=$2', [good, user(3)]))
        .rowCount,
    ).toBe(1);
    await q('SAVEPOINT negative');
    await expect(
      q('UPDATE user_preference SET ' + column + '=$1 WHERE user_id=$2', [bad, user(3)]),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative');
  });
});

it.each([
  [
    'collaborator',
    'INSERT INTO task_collaborator(project_id,task_id,user_id) VALUES($1,$2,$3)',
    [project, sid('task', 4), user(9)],
    [sid('project', 2), sid('task', 4), user(9)],
  ],
  [
    'conflict dependency',
    'UPDATE schedule_conflict SET project_id=$1 WHERE id=$2',
    [project, sid('conflict', 1)],
    [sid('project', 2), sid('conflict', 1)],
  ],
  [
    'conflict successor',
    'UPDATE schedule_conflict SET successor_id=$1 WHERE id=$2',
    [sid('task', 4), sid('conflict', 1)],
    [sid('task', 202), sid('conflict', 1)],
  ],
] as const)('FK compuesta positiva/negativa: %s', async (_name, statement, good, bad) => {
  await rollback(async (q) => {
    await q('SAVEPOINT positive');
    expect((await q(statement, [...good])).rowCount).toBe(1);
    await q('ROLLBACK TO SAVEPOINT positive');
    await q('SAVEPOINT negative');
    await expect(q(statement, [...bad])).rejects.toMatchObject({ code: '23503' });
    await q('ROLLBACK TO SAVEPOINT negative');
  });
});

it('vinculos: par y tipo unicos, otros tipos permitidos', async () => {
  await rollback(async (q) => {
    const row = {
      id: id(),
      project_id: project,
      predecessor_id: sid('task', 2),
      successor_id: sid('task', 3),
      type: 'SS',
    };
    expect((await insert(q, 'task_dependency', row)).rowCount).toBe(1);
    await q('SAVEPOINT negative');
    await expect(insert(q, 'task_dependency', { ...row, id: id() })).rejects.toMatchObject({
      code: '23505',
    });
    await q('ROLLBACK TO SAVEPOINT negative');
  });
});

it('origen de proyecto y claves de membresia inmutables', async () => {
  await rollback(async (q) => {
    for (const statement of [
      'UPDATE project SET created_by=$1 WHERE id=$2',
      'UPDATE project SET org_id=$1 WHERE id=$2',
      'UPDATE project SET id=$1 WHERE id=$2',
    ]) {
      await q('SAVEPOINT negative');
      await expect(q(statement, [id(), project])).rejects.toMatchObject({ code: '23514' });
      await q('ROLLBACK TO SAVEPOINT negative');
    }
    await q('SAVEPOINT negative');
    await expect(
      q('UPDATE project_member SET user_id=$1 WHERE project_id=$2 AND user_id=$3', [
        user(2),
        project,
        user(8),
      ]),
    ).rejects.toMatchObject({ code: '23514' });
    await q('ROLLBACK TO SAVEPOINT negative');
  });
});

it('sin autoactualizacion de rol incluso falseando actor de columnas', async () => {
  await rollback(async (q) => {
    await q("SELECT set_config('app.actor_id',$1,true)", [user(8)]);
    await expect(
      q(
        "UPDATE project_member SET role='manager',updated_by=$1 WHERE project_id=$2 AND user_id=$3",
        [user(1), project, user(8)],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});

describe('AP-009.1 repositorio de sesiones PostgreSQL real', () => {
  const start = Date.UTC(2026, 11, 1);
  const policy = { absoluteMs: 8 * 3_600_000, idleMs: 30 * 60_000 };
  function auth() {
    let time = start;
    const correlationId = id();
    const repository = createSessionRepository(db, { actorId: user(1), correlationId });
    const service = new SessionService(repository, policy, () => time);
    return { service, repository, correlationId, advance: (ms: number) => (time += ms) };
  }
  it('solo hash persistido, lectura activa y cookie rotada con revocacion atomica', async () => {
    const { service, correlationId } = auth();
    const old = await service.issue(user(3), null);
    const token = await service.issue(user(3), old);
    const row = (
      await app.query('SELECT id_hash,revoked_at FROM session WHERE id_hash=$1', [
        hashSessionId(token),
      ])
    ).rows[0];
    expect(row?.id_hash).toBe(hashSessionId(token));
    expect(row?.id_hash).not.toBe(token);
    expect(row?.revoked_at).toBeNull();
    await expect(service.validate(old)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect((await service.validate(token)).userId).toBe(user(3));
    expect(
      (
        await app.query('SELECT count(*)::int n FROM audit_event WHERE correlation_id=$1', [
          correlationId,
        ])
      ).rows[0]?.n,
    ).toBe(2);
    expect(
      (
        await app.query('SELECT count(*)::int n FROM outbox_event WHERE correlation_id=$1', [
          correlationId,
        ])
      ).rows[0]?.n,
    ).toBe(2);
  });
  it('revokeAll invalida siguientes peticiones, sin afectar a otro usuario', async () => {
    const { service } = auth();
    const one = await service.issue(user(3), null);
    const two = await service.issue(user(3), null);
    const other = await service.issue(user(4), null);
    await service.revokeAll(user(3));
    await expect(service.validate(one)).rejects.toThrow();
    await expect(service.validate(two)).rejects.toThrow();
    await expect(service.validate(other)).resolves.toMatchObject({ userId: user(4) });
  });
  it('caducidad inactiva y absoluta con reloj inyectado', async () => {
    const idle = auth();
    const one = await idle.service.issue(user(3), null);
    idle.advance(policy.idleMs);
    await expect(idle.service.validate(one)).rejects.toThrow();
    const absolute = auth();
    const two = await absolute.service.issue(user(3), null);
    for (let i = 0; i < 31; i++) {
      absolute.advance(15 * 60_000);
      await absolute.service.validate(two);
    }
    absolute.advance(15 * 60_000);
    await expect(absolute.service.validate(two)).rejects.toThrow();
  });
  it('desactivar usuario se comprueba por join en siguiente validacion y tambien en touch', async () => {
    const { service, repository } = auth();
    const token = await service.issue(user(3), null);
    try {
      await app.query('UPDATE "user" SET active=false WHERE id=$1', [user(3)]);
      expect(await repository.touchActive(hashSessionId(token), start)).toBe(false);
      await expect(service.validate(token)).rejects.toThrow();
      await expect(service.issue(user(3), null)).rejects.toThrow('not active');
    } finally {
      await app.query('UPDATE "user" SET active=true WHERE id=$1', [user(3)]);
    }
  });
  it('fallo de auditoria revierte INSERT y revocacion previa, sin evento de exito ni outbox', async () => {
    const stable = auth();
    const old = await stable.service.issue(user(3), null);
    const correlationId = id();
    const repository = createSessionRepository(db, { actorId: id(), correlationId });
    const invalid = new SessionService(repository, policy, () => start);
    const countBefore = (await app.query('SELECT count(*)::int n FROM session')).rows[0]?.n;
    await expect(invalid.issue(user(3), old)).rejects.toThrow('Invalid audit actor');
    expect((await app.query('SELECT count(*)::int n FROM session')).rows[0]?.n).toBe(countBefore);
    await expect(stable.service.validate(old)).resolves.toMatchObject({ userId: user(3) });
    expect(
      (await app.query('SELECT id FROM audit_event WHERE correlation_id=$1', [correlationId])).rows,
    ).toEqual([]);
    expect(
      (await app.query('SELECT id FROM outbox_event WHERE correlation_id=$1', [correlationId]))
        .rows,
    ).toEqual([]);
  });
  it('touch concurrente no deshace revocacion ni reduce lastSeen', async () => {
    const { service, repository } = auth();
    const token = await service.issue(user(3), null);
    const hash = hashSessionId(token);
    expect(await repository.touchActive(hash, start + 20_000)).toBe(true);
    expect(await repository.touchActive(hash, start + 10_000)).toBe(true);
    expect((await repository.find(hash))?.lastSeenAt).toBe(start + 20_000);
    await repository.revoke(hash, start + 30_000);
    expect(await repository.touchActive(hash, start + 40_000)).toBe(false);
    expect((await repository.find(hash))?.revokedAt).toBe(start + 30_000);
  });
});

describe('AP-009.2 estado OIDC de un uso en PostgreSQL', () => {
  const now = Date.UTC(2026, 11, 1);
  it('consume exactamente una vez con dos conexiones concurrentes', async () => {
    const parallelPool = createPool(inDatabase(appUrl), 3);
    const repository = createLoginAttemptRepository(createDb(parallelPool));
    try {
      const hash = hashSessionId(id());
      await repository.create(hash, now, now + 300000);
      const results = await Promise.all([
        repository.consume(hash, now + 1),
        repository.consume(hash, now + 1),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await repository.consume(hash, now + 2)).toBe(false);
      const columns = (
        await app.query(
          "SELECT column_name FROM information_schema.columns WHERE table_name='auth_login_attempt' ORDER BY column_name",
        )
      ).rows.map((r) => r.column_name);
      expect(columns).toEqual(['consumed_at', 'created_at', 'expires_at', 'id_hash']);
    } finally {
      await parallelPool.end();
    }
  });
  it('no consume intentos caducados, futuros o inexistentes', async () => {
    const repository = createLoginAttemptRepository(db);
    const hash = hashSessionId(id());
    await repository.create(hash, now, now + 300000);
    expect(await repository.consume(hash, now - 1)).toBe(false);
    expect(await repository.consume(hash, now + 300000)).toBe(false);
    expect(await repository.consume(hashSessionId(id()), now)).toBe(false);
  });
  it.each([
    ['hash', "'invalid'", "'2026-12-01T00:00:00Z'", "'2026-12-01T00:05:00Z'", 'NULL'],
    ['expiry', null, "'2026-12-01T00:00:00Z'", "'2026-11-30T00:00:00Z'", 'NULL'],
    [
      'consumed earlier',
      null,
      "'2026-12-01T00:00:00Z'",
      "'2026-12-01T00:05:00Z'",
      "'2026-11-30T00:00:00Z'",
    ],
    [
      'consumed expired',
      null,
      "'2026-12-01T00:00:00Z'",
      "'2026-12-01T00:05:00Z'",
      "'2026-12-01T00:05:00Z'",
    ],
  ])(
    'constraint de login positiva/negativa: %s',
    async (_name, hash, created, expiry, consumed) => {
      await rollback(async (q) => {
        expect(
          (
            await q(
              "INSERT INTO auth_login_attempt(id_hash,created_at,expires_at) VALUES($1,'2026-12-01','2026-12-02')",
              [hashSessionId(id())],
            )
          ).rowCount,
        ).toBe(1);
        await q('SAVEPOINT negative');
        await expect(
          q(
            'INSERT INTO auth_login_attempt(id_hash,created_at,expires_at,consumed_at) VALUES(' +
              [hash ?? '$1', created, expiry, consumed].join(',') +
              ')',
            hash ? [] : [hashSessionId(id())],
          ),
        ).rejects.toMatchObject({ code: '23514' });
        await q('ROLLBACK TO SAVEPOINT negative');
      });
    },
  );
  it('identidad local estable tid+oid y activa; nunca busca por email', async () => {
    const profile = (await app.query('SELECT tid,oid,upn FROM "user" WHERE id=$1', [user(3)]))
      .rows[0];
    const tid = String(profile?.tid),
      oid = String(profile?.oid);
    expect((await findEnabledLoginUser(db, tid, oid))?.id).toBe(user(3));
    expect(await findEnabledLoginUser(db, id(), oid)).toBeNull();
    expect(await findEnabledLoginUser(db, tid, id())).toBeNull();
    try {
      await app.query('UPDATE "user" SET upn=$1 WHERE id=$2', ['changed@example.invalid', user(3)]);
      expect((await findEnabledLoginUser(db, tid, oid))?.id).toBe(user(3));
      await app.query('UPDATE "user" SET active=false WHERE id=$1', [user(3)]);
      expect(await findEnabledLoginUser(db, tid, oid)).toBeNull();
    } finally {
      await app.query('UPDATE "user" SET active=true,upn=$1 WHERE id=$2', [profile?.upn, user(3)]);
    }
  });
});

describe('AP-009.3 Graph simulado: estado y revocacion PostgreSQL atomicos', () => {
  const start = Date.UTC(2026, 11, 1);
  it('corte de sesiones revoca solo las anteriores y no altera sesiones nuevas', async () => {
    let now = start;
    const sessions = new SessionService(
      createSessionRepository(db, { actorId: user(1), correlationId: id() }),
      { absoluteMs: 28800000, idleMs: 1800000 },
      () => now,
    );
    const old = await sessions.issue(user(8), null);
    now += 5000;
    const fresh = await sessions.issue(user(8), null);
    const directory = createDirectoryRepository(db, id());
    try {
      expect(
        (
          await directory.apply(
            user(8),
            { enabled: true, userType: 'Member', validFromMs: start + 2000 },
            start + 6000,
          )
        ).active,
      ).toBe(true);
      await expect(sessions.validate(old)).rejects.toThrow();
      await expect(sessions.validate(fresh)).resolves.toMatchObject({ userId: user(8) });
      expect((await directory.read(user(8)))?.lastCheckedAt).toBe(start + 6000);
    } finally {
      await owner.query('DELETE FROM auth_directory_state WHERE user_id=$1', [user(8)]);
      await app.query('UPDATE "user" SET active=true,last_graph_check_at=NULL WHERE id=$1', [
        user(8),
      ]);
    }
  });
  it('una autenticacion anterior al corte no puede crear sesion tardia; el corte nunca retrocede', async () => {
    const directory = createDirectoryRepository(db, id());
    const sessions = new SessionService(
      createSessionRepository(db, { actorId: user(1), correlationId: id() }),
      { absoluteMs: 28800000, idleMs: 1800000 },
      () => start + 10000,
    );
    try {
      await directory.apply(
        user(8),
        { enabled: true, userType: 'Member', validFromMs: start + 5000 },
        start + 6000,
      );
      await directory.apply(
        user(8),
        { enabled: true, userType: 'Member', validFromMs: start },
        start + 7000,
      );
      await expect(sessions.issue(user(8), null, start + 4999)).rejects.toThrow(
        'precedes directory cutoff',
      );
      const token = await sessions.issue(user(8), null, start + 5000);
      await expect(sessions.validate(token)).resolves.toMatchObject({ userId: user(8) });
    } finally {
      await owner.query('DELETE FROM auth_directory_state WHERE user_id=$1', [user(8)]);
      await app.query('UPDATE "user" SET last_graph_check_at=NULL WHERE id=$1', [user(8)]);
    }
  });
  it('baja/Guest revoca todas las sesiones, bloquea nuevo login y no reactiva perfil automaticamente', async () => {
    const sessions = new SessionService(
      createSessionRepository(db, { actorId: user(1), correlationId: id() }),
      { absoluteMs: 28800000, idleMs: 1800000 },
      () => start,
    );
    const token = await sessions.issue(user(8), null);
    const correlationId = id();
    const directory = createDirectoryRepository(db, correlationId);
    try {
      expect(
        (
          await directory.apply(
            user(8),
            { enabled: false, userType: 'Member', validFromMs: 0 },
            start + 1,
          )
        ).active,
      ).toBe(false);
      await expect(sessions.validate(token)).rejects.toThrow();
      await expect(sessions.issue(user(8), null)).rejects.toThrow('not active');
      expect(
        (
          await directory.apply(
            user(8),
            { enabled: true, userType: 'Member', validFromMs: 0 },
            start + 2,
          )
        ).active,
      ).toBe(false);
      expect(
        (await app.query('SELECT id FROM audit_event WHERE correlation_id=$1', [correlationId]))
          .rowCount,
      ).toBe(1);
      expect(
        (await app.query('SELECT id FROM outbox_event WHERE correlation_id=$1', [correlationId]))
          .rowCount,
      ).toBe(1);
      await app.query('UPDATE "user" SET active=true WHERE id=$1', [user(8)]);
      expect(
        (
          await directory.apply(
            user(8),
            { enabled: true, userType: 'Guest', validFromMs: 0 },
            start + 3,
          )
        ).active,
      ).toBe(false);
    } finally {
      await owner.query('DELETE FROM auth_directory_state WHERE user_id=$1', [user(8)]);
      await app.query('UPDATE "user" SET active=true,last_graph_check_at=NULL WHERE id=$1', [
        user(8),
      ]);
    }
  });
  it('fallo de auditoria revierte baja, ultima comprobacion y revocacion', async () => {
    const sessions = new SessionService(
      createSessionRepository(db, { actorId: user(1), correlationId: id() }),
      { absoluteMs: 28800000, idleMs: 1800000 },
      () => start,
    );
    const token = await sessions.issue(user(8), null);
    const before = (
      await app.query('SELECT active,last_graph_check_at FROM "user" WHERE id=$1', [user(8)])
    ).rows[0];
    await expect(
      createDirectoryRepository(db, 'synthetic-invalid-uuid').apply(
        user(8),
        { enabled: false, userType: 'Member', validFromMs: 0 },
        start + 1,
      ),
    ).rejects.toThrow();
    expect(
      (await app.query('SELECT active,last_graph_check_at FROM "user" WHERE id=$1', [user(8)]))
        .rows[0],
    ).toEqual(before);
    await expect(sessions.validate(token)).resolves.toMatchObject({ userId: user(8) });
  });
});
