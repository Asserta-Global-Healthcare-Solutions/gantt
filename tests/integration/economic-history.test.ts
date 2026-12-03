import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, createPool } from '../../packages/database/src/client.ts';
import { MIGRATIONS_FOLDER, runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';

// Datos sinteticos y BD propia aleatoria. Sin truncar tablas ni borrar volumenes compartidos.
function requiredUrl(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error('Synthetic PostgreSQL 17 URLs required');
  return value;
}
const adminUrl = requiredUrl('DATABASE_TEST_ADMIN_URL');
const migratorUrl = requiredUrl('DATABASE_URL');
const appUrl = requiredUrl('DATABASE_APP_URL');
const name = `asserta_economic_test_${randomUUID().replaceAll('-', '')}`;
const inDatabase = (url: string, databaseName = name) => {
  const parsed = new URL(url);
  parsed.pathname = `/${databaseName}`;
  return parsed.href;
};
const admin = createPool(adminUrl, 1);
const owner = createPool(inDatabase(migratorUrl), 1);
const pool = createPool(inDatabase(appUrl), 2);
const orgId = sid('org', 1);
const projectId = sid('project', 1);
const actorId = sid('user', 3);
let initialized = false;
type Query = (
  text: string,
  values?: unknown[],
) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;

async function rollback(run: (q: Query) => Promise<void>, role = pool) {
  const client = await role.connect();
  try {
    await client.query('BEGIN');
    await run((text, values) => client.query(text, values));
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}
const base = () => ({
  id: randomUUID(),
  project_id: projectId,
  target_type: 'project',
  target_id: projectId,
  field: 'budget.amount',
  old_value: null as string | null,
  new_value: '1.23' as string | null,
  currency: 'EUR',
  actor_id: actorId,
  correlation_id: randomUUID(),
});
async function insert(q: Query, row: Record<string, unknown> = base()) {
  const keys = Object.keys(row);
  return q(
    `INSERT INTO economic_history(${keys.map((k) => `"${k}"`).join(',')}) VALUES(${keys.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
    Object.values(row),
  );
}
async function bootstrapDatabase(databaseName: string) {
  await admin.query(`CREATE DATABASE "${databaseName}" OWNER asserta_migrator`);
  const bootstrap = createPool(inDatabase(adminUrl, databaseName), 1);
  try {
    await bootstrap.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    await bootstrap.query('GRANT USAGE,CREATE ON SCHEMA public TO asserta_migrator');
  } finally {
    await bootstrap.end();
  }
}
beforeAll(async () => {
  const version = Number(
    (await admin.query('SHOW server_version_num')).rows[0]?.server_version_num,
  );
  expect(version).toBeGreaterThanOrEqual(170000);
  expect(version).toBeLessThan(180000);
  await bootstrapDatabase(name);
  initialized = true;
  await runMigrations(inDatabase(migratorUrl));
  await seedSynthetic(createDb(owner));
}, 120_000);
afterAll(async () => {
  await pool.end();
  await owner.end();
  if (initialized) await admin.query(`DROP DATABASE "${name}"`);
  await admin.end();
});

describe('AP-012 economic_history: exactitud de ambos dominios fuente', () => {
  const valid = [
    '0',
    '0.0000',
    '-0.00',
    '1.230000',
    '999999999999.99',
    '-999999999999.99',
    '9999999999.9999',
    '-9999999999.9999',
    '10000000000.00',
    '-10000000000.00',
    '999999999999.9900',
    '0.0001',
    '-0.0001',
    '000001.2300',
  ];
  it.each(valid)(
    'conserva exactamente %s como string PostgreSQL, sin number ni redondeo',
    async (value) => {
      await rollback(async (q) => {
        const result = await insert(q, { ...base(), old_value: value, new_value: value });
        expect(typeof result.rows[0]?.old_value).toBe('string');
        expect(typeof result.rows[0]?.new_value).toBe('string');
        const equality = await q(
          'SELECT old_value=$1::numeric AS old_exact,new_value=$1::numeric AS new_exact FROM economic_history WHERE id=$2',
          [value, result.rows[0]?.id],
        );
        expect(equality.rows[0]).toEqual({ old_exact: true, new_exact: true });
      });
    },
  );
  const invalid = [
    '1000000000000',
    '-1000000000000',
    '10000000000.0001',
    '-10000000000.0001',
    '999999999999.9999',
    '0.00001',
    '-0.00001',
    'NaN',
    'Infinity',
    '-Infinity',
  ];
  it.each(invalid)('rechaza %s en ambos valores, sin truncar ni redondear', async (value) => {
    for (const column of ['old_value', 'new_value']) {
      await rollback(async (q) => {
        await expect(insert(q, { ...base(), [column]: value })).rejects.toMatchObject({
          code: '23514',
          constraint: `economic_history_${column}_exact`,
        });
      });
    }
  });
  it('permite alta/baja con un NULL, rechaza ambos NULL', async () => {
    await rollback(async (q) => {
      expect((await insert(q, { ...base(), old_value: null, new_value: '1' })).rowCount).toBe(1);
      expect((await insert(q, { ...base(), old_value: '1', new_value: null })).rowCount).toBe(1);
      await expect(
        insert(q, { ...base(), old_value: null, new_value: null }),
      ).rejects.toMatchObject({ code: '23514', constraint: 'economic_history_has_value' });
    });
  });
  it('columnas numeric sin typmod, indice compuesto y UTC por defecto servidor', async () => {
    const types = await owner.query(
      "SELECT attname,atttypmod FROM pg_attribute WHERE attrelid='economic_history'::regclass AND attname IN ('old_value','new_value') ORDER BY attname",
    );
    expect(types.rows).toEqual([
      { attname: 'new_value', atttypmod: -1 },
      { attname: 'old_value', atttypmod: -1 },
    ]);
    expect(
      (
        await owner.query(
          "SELECT indexdef FROM pg_indexes WHERE indexname='economic_history_target_idx'",
        )
      ).rows[0]?.indexdef,
    ).toContain('(project_id, target_type, target_id, occurred_at)');
    await rollback(async (q) => {
      const before = (await q('SELECT transaction_timestamp() AS now')).rows[0]?.now;
      const inserted = (await insert(q)).rows[0];
      expect(inserted?.occurred_at).toEqual(before);
      expect(inserted?.currency).toBe('EUR');
      expect(inserted?.revision).toBeNull();
    });
  });
});

describe('AP-012 economic_history: constraints y FK', () => {
  it.each([
    [{ currency: 'USD' }, '23514', 'economic_history_currency_eur'],
    [{ revision: 0 }, '23514', 'economic_history_revision_positive'],
    [{ target_type: 'comment' }, '23514', 'economic_history_target_type'],
    [{ target_id: sid('project', 2) }, '23514', 'economic_history_project_target'],
    [{ actor_id: randomUUID() }, '23503', 'economic_history_actor_project_org'],
    [{ project_id: randomUUID() }, '23503', 'economic_history_actor_project_org'],
    [{ target_type: 'task', target_id: randomUUID() }, '23503', 'economic_history_task_project'],
    [
      { target_type: 'task', target_id: sid('task', 202) },
      '23503',
      'economic_history_task_project',
    ],
    [{ field: '' }, '23514', 'economic_history_field_present'],
    [{ field: ' '.repeat(5) }, '23514', 'economic_history_field_present'],
    [{ field: 'x'.repeat(65) }, '23514', 'economic_history_field_present'],
  ] as const)('rechaza %j con constraint concreto', async (patch, code, constraint) => {
    await rollback(async (q) => {
      await expect(insert(q, { ...base(), ...patch })).rejects.toMatchObject({ code, constraint });
    });
  });
  it.each([
    'id',
    'project_id',
    'target_type',
    'target_id',
    'field',
    'currency',
    'actor_id',
    'occurred_at',
    'correlation_id',
  ])('NOT NULL de %s', async (column) => {
    await rollback(async (q) => {
      await expect(insert(q, { ...base(), [column]: null })).rejects.toMatchObject({
        code: '23502',
        column,
      });
    });
  });
  it('target UUID, correlacion UUID y revision entera', async () => {
    for (const patch of [
      { target_id: 'texto' },
      { correlation_id: 'texto' },
      { revision: '1.2' },
    ]) {
      await rollback(async (q) => {
        await expect(insert(q, { ...base(), ...patch })).rejects.toMatchObject({ code: '22P02' });
      });
    }
  });
  it('acepta task del proyecto, revision positiva y todos los tipos cerrados', async () => {
    await rollback(async (q) => {
      expect(
        (
          await insert(q, {
            ...base(),
            target_type: 'task',
            target_id: sid('task', 2),
            revision: 1,
          })
        ).rowCount,
      ).toBe(1);
      for (const type of ['rate_version', 'time_entry', 'budget', 'expense']) {
        expect(
          (await insert(q, { ...base(), target_type: type, target_id: randomUUID() })).rowCount,
        ).toBe(1);
      }
    });
  });
  it('rechaza actor existente de otra organizacion', async () => {
    await rollback(async (q) => {
      const foreignOrg = randomUUID(),
        foreignActor = randomUUID();
      await q('INSERT INTO organization(id,entra_tenant_id,timezone) VALUES($1,$2,$3)', [
        foreignOrg,
        randomUUID(),
        'UTC',
      ]);
      await q('INSERT INTO "user"(id,org_id,tid,oid,display_name,upn) VALUES($1,$2,$3,$4,$5,$6)', [
        foreignActor,
        foreignOrg,
        randomUUID(),
        randomUUID(),
        'Actor sintetico',
        'foreign@example.invalid',
      ]);
      await expect(insert(q, { ...base(), actor_id: foreignActor })).rejects.toMatchObject({
        code: '23503',
        constraint: 'economic_history_actor_project_org',
      });
    });
  });
  it('PK unica y FK sin cascada no permiten borrar actor/proyecto historico', async () => {
    await rollback(async (q) => {
      const row = base();
      await insert(q, row);
      await expect(insert(q, row)).rejects.toMatchObject({
        code: '23505',
        constraint: 'economic_history_pkey',
      });
    });
    const foreignKeys = (
      await owner.query(
        "SELECT confdeltype FROM pg_constraint WHERE conrelid='economic_history'::regclass AND contype='f'",
      )
    ).rows;
    expect(foreignKeys).toHaveLength(2);
    expect(foreignKeys.every((key) => key.confdeltype === 'a')).toBe(true);
  });
});

describe('AP-012 economic_history: append-only y migracion', () => {
  it('app solo SELECT/INSERT; rechaza UPDATE, DELETE, TRUNCATE, DDL y SET ROLE purge', async () => {
    const row = base();
    await insert((sql, values) => pool.query(sql, values), row);
    expect(
      (await pool.query('SELECT id FROM economic_history WHERE id=$1', [row.id])).rows,
    ).toEqual([{ id: row.id }]);
    const privileges = (
      await pool.query(
        "SELECT privilege_type FROM information_schema.role_table_grants WHERE grantee='asserta_app' AND table_name='economic_history' ORDER BY privilege_type",
      )
    ).rows.map((r) => r.privilege_type);
    expect(privileges).toEqual(['INSERT', 'SELECT']);
    for (const sql of [
      'UPDATE economic_history SET field=field',
      'DELETE FROM economic_history',
      'TRUNCATE economic_history',
      'ALTER TABLE economic_history ADD COLUMN forbidden int',
      'SET ROLE asserta_purge',
    ]) {
      await expect(pool.query(sql)).rejects.toMatchObject({ code: '42501' });
    }
  });
  it.each([
    'UPDATE economic_history SET field=field',
    'DELETE FROM economic_history',
    'TRUNCATE economic_history',
  ])('trigger bloquea al propietario: %s', async (sql) => {
    await expect(owner.query(sql)).rejects.toMatchObject({ code: '42501' });
  });
  it('purge NOLOGIN solo SELECT/DELETE de fixture controlada, sin purga automatica ni retencion', async () => {
    const row = base();
    await insert((sql, values) => pool.query(sql, values), row);
    const privileged = createPool(inDatabase(adminUrl), 1);
    try {
      await privileged.query('SET ROLE asserta_purge');
      expect(
        (await privileged.query('SELECT id FROM economic_history WHERE id=$1', [row.id])).rows,
      ).toEqual([{ id: row.id }]);
      expect(
        (await privileged.query('DELETE FROM economic_history WHERE id=$1', [row.id])).rowCount,
      ).toBe(1);
      await expect(
        privileged.query('UPDATE economic_history SET field=field'),
      ).rejects.toMatchObject({ code: '42501' });
      await expect(privileged.query('TRUNCATE economic_history')).rejects.toMatchObject({
        code: '42501',
      });
      await privileged.query('RESET ROLE');
    } finally {
      await privileged.end();
    }
    expect(
      (await pool.query('SELECT id FROM economic_history WHERE id=$1', [row.id])).rows,
    ).toEqual([]);
  });
  it('rollback conjunto de mutacion, audit, historial y outbox no deja filas de exito', async () => {
    const history = base(),
      audit = randomUUID(),
      outbox = randomUUID();
    await rollback(async (q) => {
      await q("UPDATE project SET name='cambio temporal sintetico' WHERE id=$1", [projectId]);
      await insert(q, history);
      await q(
        "INSERT INTO audit_event(id,org_id,project_id,actor_type,action,target_type,target_id,outcome,correlation_id) VALUES($1,$2,$3::uuid,'system','test','project',$3::text,'ALLOW',$4)",
        [audit, orgId, projectId, history.correlation_id],
      );
      await q(
        "INSERT INTO outbox_event(id,org_id,project_id,event_type,aggregate_type,aggregate_id,correlation_id) VALUES($1,$2,$3::uuid,'test','project',$3::text,$4)",
        [outbox, orgId, projectId, history.correlation_id],
      );
    });
    expect(
      (await pool.query('SELECT id FROM economic_history WHERE id=$1', [history.id])).rows,
    ).toEqual([]);
    expect((await pool.query('SELECT id FROM audit_event WHERE id=$1', [audit])).rows).toEqual([]);
    expect((await pool.query('SELECT id FROM outbox_event WHERE id=$1', [outbox])).rows).toEqual(
      [],
    );
    expect(
      (await pool.query('SELECT name FROM project WHERE id=$1', [projectId])).rows[0]?.name,
    ).not.toBe('cambio temporal sintetico');
  });
  it('upgrade desde0004 con seeds y reaplicacion conserva datos', async () => {
    const old = await mkdtemp(join(tmpdir(), 'asserta-economic-migrations-'));
    await mkdir(join(old, 'meta'));
    const journal = JSON.parse(
      await readFile(join(MIGRATIONS_FOLDER, 'meta/_journal.json'), 'utf8'),
    ) as { entries: { tag: string; idx: number }[] };
    journal.entries = journal.entries.filter((entry) => entry.idx < 5);
    await writeFile(join(old, 'meta/_journal.json'), JSON.stringify(journal));
    for (const entry of journal.entries)
      await copyFile(join(MIGRATIONS_FOLDER, `${entry.tag}.sql`), join(old, `${entry.tag}.sql`));
    const upgradeName = `${name}_upgrade`;
    await bootstrapDatabase(upgradeName);
    const upgrade = createPool(inDatabase(migratorUrl, upgradeName), 1);
    try {
      await runMigrations(inDatabase(migratorUrl, upgradeName), old);
      await seedSynthetic(createDb(upgrade));
      const before = (await upgrade.query('SELECT id,code FROM project ORDER BY id')).rows;
      await runMigrations(inDatabase(migratorUrl, upgradeName));
      expect((await upgrade.query('SELECT id,code FROM project ORDER BY id')).rows).toEqual(before);
      await runMigrations(inDatabase(migratorUrl, upgradeName));
      expect(
        (
          await upgrade.query(
            "SELECT count(*)::int n FROM information_schema.tables WHERE table_name='economic_history'",
          )
        ).rows[0],
      ).toEqual({ n: 1 });
    } finally {
      await upgrade.end();
      await admin.query(`DROP DATABASE "${upgradeName}"`);
    }
  });
});
import {
  appendMutationEvidence,
  recordFailedEvidence,
} from '../../packages/database/src/queries/mutation-evidence.ts';
import { createEvidenceReaders } from '../../apps/web/server/authorization/evidence.ts';
import {
  AUDIT_FIELD_KINDS,
  AUDIT_ENUM_VALUES,
  sanitizeAuditDiff,
} from '../../packages/contracts/src/audit.ts';
import { project as projectTable } from '../../packages/database/src/schema/index.ts';

const evidenceDb = createDb(pool);
const context = (correlationId = randomUUID()) => ({
  orgId,
  actor: { type: 'user' as const, userId: actorId },
  correlationId,
});
const event = () => ({
  action: 'project.updated',
  targetType: 'project',
  targetId: projectId,
  projectId,
  revision: 2,
  diff: [
    { field: 'name', before: 'private synthetic name' },
    { field: 'budget.amount', after: '999999999999.99' },
  ],
  payload: { changedIds: [projectId], revision: 2 },
});
const economics = [
  { field: 'budget.amount', kind: 'amount' as const, oldValue: null, newValue: '999999999999.99' },
];
async function counts(correlationId: string) {
  return (
    await pool.query(
      `SELECT
    (SELECT count(*)::int FROM audit_event WHERE correlation_id=$1) audit,
    (SELECT count(*)::int FROM economic_history WHERE correlation_id=$1) history,
    (SELECT count(*)::int FROM outbox_event WHERE correlation_id=$1) outbox`,
      [correlationId],
    )
  ).rows[0];
}

describe('AP-012 writer: atomic mutation/audit/economics/outbox', () => {
  it('commit preserves actor identity from DB, exact decimal, sanitized diff and IDs/revision only', async () => {
    const ctx = context();
    const ids = await evidenceDb.transaction(async (tx) => {
      await tx.update(projectTable).set({ revision: 2 });
      return appendMutationEvidence(tx, ctx, event(), economics);
    });
    expect(await counts(ctx.correlationId)).toEqual({ audit: 1, history: 1, outbox: 1 });
    const audit = (await pool.query('SELECT * FROM audit_event WHERE id=$1', [ids.auditId]))
      .rows[0]!;
    const actor = (await pool.query('SELECT tid,oid FROM "user" WHERE id=$1', [actorId])).rows[0]!;
    expect(audit).toMatchObject({
      actor_type: 'user',
      actor_id: actorId,
      actor_tid: actor.tid,
      actor_oid: actor.oid,
      outcome: 'ALLOW',
      revision: '2',
      diff: [{ field: 'name' }, { field: 'budget.amount', economic: true }],
    });
    expect(audit.occurred_at).toBeInstanceOf(Date);
    expect(
      (
        await pool.query('SELECT new_value FROM economic_history WHERE correlation_id=$1', [
          ctx.correlationId,
        ])
      ).rows[0]?.new_value,
    ).toBe('999999999999.99');
    expect(
      (await pool.query('SELECT payload FROM outbox_event WHERE id=$1', [ids.outboxId])).rows[0]
        ?.payload,
    ).toEqual({ changedIds: [projectId], revision: 2 });
  });
  it('throw after evidence rolls back mutation and all evidence stores', async () => {
    const ctx = context();
    await expect(
      evidenceDb.transaction(async (tx) => {
        await tx.update(projectTable).set({ revision: 800 });
        await appendMutationEvidence(tx, ctx, event(), economics);
        throw new Error('synthetic rollback');
      }),
    ).rejects.toThrow('synthetic rollback');
    expect(await counts(ctx.correlationId)).toEqual({ audit: 0, history: 0, outbox: 0 });
    expect(
      (await pool.query('SELECT revision FROM project WHERE id=$1', [projectId])).rows[0]?.revision,
    ).toBe('2');
  });
  it('outbox insert error rolls back a preceding mutation, audit and economic history', async () => {
    const ctx = context();
    await owner.query(`CREATE FUNCTION ap012_fail_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF NEW.correlation_id = '${ctx.correlationId}'::uuid THEN
        RAISE EXCEPTION 'synthetic outbox failure';
      END IF; RETURN NEW; END $$`);
    await owner.query(
      'CREATE TRIGGER ap012_fail_outbox BEFORE INSERT ON outbox_event FOR EACH ROW EXECUTE FUNCTION ap012_fail_outbox()',
    );
    try {
      await expect(
        evidenceDb.transaction(async (tx) => {
          await tx.update(projectTable).set({ revision: 900 });
          await appendMutationEvidence(tx, ctx, event(), economics);
        }),
      ).rejects.toMatchObject({ cause: { message: 'synthetic outbox failure' } });
    } finally {
      await owner.query('DROP TRIGGER ap012_fail_outbox ON outbox_event');
      await owner.query('DROP FUNCTION ap012_fail_outbox()');
    }
    expect(await counts(ctx.correlationId)).toEqual({ audit: 0, history: 0, outbox: 0 });
    expect(
      (await pool.query('SELECT revision FROM project WHERE id=$1', [projectId])).rows[0]?.revision,
    ).toBe('2');
  });
  it.each(['DENY', 'ERROR'] as const)(
    'post-rollback %s has no success, monetary values or outbox',
    async (outcome) => {
      const ctx = context();
      const evt = event();
      await expect(
        evidenceDb.transaction(async (tx) => {
          await appendMutationEvidence(tx, ctx, evt, economics);
          throw new Error('private-error-body');
        }),
      ).rejects.toThrow('private-error-body');
      await recordFailedEvidence(evidenceDb, ctx, evt, outcome);
      expect(await counts(ctx.correlationId)).toEqual({ audit: 1, history: 0, outbox: 0 });
      const actual = (
        await pool.query('SELECT outcome,diff,revision FROM audit_event WHERE correlation_id=$1', [
          ctx.correlationId,
        ])
      ).rows[0];
      expect(actual).toEqual({ outcome, diff: [], revision: null });
    },
  );
  it('system has no invented identity; job retains tid/oid of its originating user', async () => {
    for (const actor of [{ type: 'system' } as const, { type: 'job', userId: actorId } as const]) {
      const ctx = { ...context(), actor };
      await evidenceDb.transaction((tx) =>
        appendMutationEvidence(tx, ctx, { ...event(), diff: [] }),
      );
      const row = (
        await pool.query(
          'SELECT actor_type,actor_id,actor_tid,actor_oid FROM audit_event WHERE correlation_id=$1',
          [ctx.correlationId],
        )
      ).rows[0];
      expect(row?.actor_type).toBe(actor.type);
      if (actor.type === 'system')
        expect(row).toEqual({
          actor_type: 'system',
          actor_id: null,
          actor_tid: null,
          actor_oid: null,
        });
      else expect(row?.actor_id).toBe(actorId);
    }
  });
  it.each([
    { revision: 0 },
    { payload: { revision: 3 } },
    { payload: { token: 'private' } },
    { diff: [{ field: 'token', after: 'private' }] },
    { action: 'private action text' },
    { projectId: sid('project', 2) },
  ])('invalid evidence %j rolls back mutation and produces no success', async (patch) => {
    const ctx = context();
    await expect(
      evidenceDb.transaction(async (tx) => {
        await tx.update(projectTable).set({ revision: 1000 });
        await appendMutationEvidence(tx, ctx, { ...event(), ...patch }, economics);
      }),
    ).rejects.toThrow('Invalid audit data');
    expect(await counts(ctx.correlationId)).toEqual({ audit: 0, history: 0, outbox: 0 });
    expect(
      (await pool.query('SELECT revision FROM project WHERE id=$1', [projectId])).rows[0]?.revision,
    ).toBe('2');
  });
  it('absent actor is rejected without forging a system identity', async () => {
    const ctx = { ...context(), actor: { type: 'user' as const, userId: randomUUID() } };
    await expect(
      evidenceDb.transaction((tx) => appendMutationEvidence(tx, ctx, event())),
    ).rejects.toThrow('Invalid audit data');
    expect(await counts(ctx.correlationId)).toEqual({ audit: 0, history: 0, outbox: 0 });
  });
});

describe('AP-012 SQL sanitization defense in depth', () => {
  it('SQL and shared contract agree for every field kind', async () => {
    const samples: Record<string, unknown> = {
      uuid: actorId,
      date: '2028-02-29',
      boolean: true,
      integer: -3,
      nonNegativeInteger: 3,
      progress: 50,
    };
    for (const [field, kind] of Object.entries(AUDIT_FIELD_KINDS)) {
      const values = AUDIT_ENUM_VALUES[kind as keyof typeof AUDIT_ENUM_VALUES];
      const after = values ? values[0] : (samples[kind] ?? 'private');
      const safe = sanitizeAuditDiff([{ field, before: null, after }]);
      expect(
        (
          await pool.query('SELECT public.asserta_valid_audit_diff($1::jsonb) valid', [
            JSON.stringify(safe),
          ])
        ).rows[0]?.valid,
      ).toBe(true);
    }
  });
  it.each([
    [{ field: 'budget.amount', after: '1' }],
    [{ field: 'name', before: 'private' }],
    [{ field: 'token' }],
    [{ field: 'status', after: 'private' }],
    [{ field: 'status', extra: 1 }],
    [{ field: 'startDate', after: '2026-02-29' }],
    [{ field: 'startDate', after: '0000-01-01' }],
    [{ field: 'progress', after: 101 }],
    [{ field: 'userId', after: 'invalid' }],
    [{ field: 'revision', after: 9007199254740992 }],
    [{ field: 'active', after: 'true' }],
    {},
    'private',
    null,
  ])('raw SQL cannot insert unsafe diff %j', async (diff) => {
    await expect(
      pool.query(
        "INSERT INTO audit_event(org_id,actor_type,action,target_type,target_id,outcome,correlation_id,diff) VALUES($1,'system','test','project',$2,'ALLOW',$3,$4::jsonb)",
        [orgId, projectId, randomUUID(), JSON.stringify(diff)],
      ),
    ).rejects.toMatchObject({ code: '23514', constraint: 'audit_event_diff_safe' });
  });
  it.each([
    { token: 'private' },
    { changedIds: ['private'] },
    { revision: -1 },
    { revision: '2' },
    null,
    [],
  ])('raw SQL rejects private outbox %j', async (payload) => {
    await expect(
      pool.query(
        "INSERT INTO outbox_event(org_id,event_type,aggregate_type,aggregate_id,correlation_id,payload) VALUES($1,'test','project',$2,$3,$4::jsonb)",
        [orgId, projectId, randomUUID(), JSON.stringify(payload)],
      ),
    ).rejects.toMatchObject({ code: '23514', constraint: 'outbox_event_payload_safe' });
  });
});

describe('AP-012 readers: audit.read distinct from financial.read', () => {
  const now = Date.UTC(2026, 11, 3);
  const reader = (n: number) =>
    createEvidenceReaders(evidenceDb, { orgId, userId: sid('user', n) }, () => now);
  async function grant(capability: string) {
    const id = randomUUID();
    await owner.query(
      "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'user',$2,$3,'project',$4,$5,'Fixture sintetica',$6)",
      [id, actorId, capability, projectId, sid('user', 1), new Date(now - 1)],
    );
    return id;
  }
  it('project owner without explicit grants gets403; platform.admin and restricted project get404', async () => {
    await expect(reader(3).readSecurity(projectId)).rejects.toMatchObject({ status: 403 });
    await expect(reader(3).readEconomic(projectId)).rejects.toMatchObject({ status: 403 });
    await expect(reader(1).readSecurity(projectId)).rejects.toMatchObject({ status: 404 });
    await expect(reader(3).readSecurity(sid('project', 4))).rejects.toMatchObject({ status: 404 });
  });
  it('audit grant reads sanitized security only, never monetary values; revoked grant403', async () => {
    const id = await grant('audit.read');
    const rows = await reader(3).readSecurity(projectId);
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain('999999999999.99');
    expect(rows.every((r) => !('newValue' in r))).toBe(true);
    await expect(reader(3).readEconomic(projectId)).rejects.toMatchObject({ status: 403 });
    await owner.query('UPDATE access_grant SET revoked_at=$1 WHERE id=$2', [new Date(now), id]);
    await expect(reader(3).readSecurity(projectId)).rejects.toMatchObject({ status: 403 });
  });
  it('financial grant reads exact numeric strings; revocation blocks next read without cache', async () => {
    const id = await grant('financial.read');
    const rows = await reader(3).readEconomic(projectId);
    expect(rows.some((r) => r.newValue === '999999999999.99')).toBe(true);
    await expect(reader(3).readSecurity(projectId)).rejects.toMatchObject({ status: 403 });
    await owner.query('UPDATE access_grant SET revoked_at=$1 WHERE id=$2', [new Date(now), id]);
    await expect(reader(3).readEconomic(projectId)).rejects.toMatchObject({ status: 403 });
  });
});

describe('AP-012 writer: economic domain and project boundaries', () => {
  it('rate snapshot preserves four places; mismatched domains and missing history fail closed', async () => {
    const ctx = context();
    const evt = {
      ...event(),
      diff: [{ field: 'rateSnapshot', before: '0.0001', after: '9999999999.9999' }],
    };
    await evidenceDb.transaction((tx) =>
      appendMutationEvidence(tx, ctx, evt, [
        { field: 'rateSnapshot', kind: 'rate', oldValue: '0.0001', newValue: '9999999999.9999' },
      ]),
    );
    expect(
      (
        await pool.query(
          'SELECT old_value,new_value FROM economic_history WHERE correlation_id=$1',
          [ctx.correlationId],
        )
      ).rows[0],
    ).toEqual({ old_value: '0.0001', new_value: '9999999999.9999' });
    for (const changes of [
      [],
      economics,
      [{ field: 'rateSnapshot', kind: 'amount' as const, oldValue: null, newValue: '1' }],
      [{ field: 'rateSnapshot', kind: 'rate' as const, oldValue: null, newValue: '10000000000' }],
    ]) {
      const denied = context();
      await expect(
        evidenceDb.transaction((tx) => appendMutationEvidence(tx, denied, evt, changes)),
      ).rejects.toThrow('Invalid audit data');
      expect(await counts(denied.correlationId)).toEqual({ audit: 0, history: 0, outbox: 0 });
    }
  });
  it('task from another project cannot be used as evidence target', async () => {
    const ctx = context();
    await expect(
      evidenceDb.transaction((tx) =>
        appendMutationEvidence(tx, ctx, {
          ...event(),
          targetType: 'task',
          targetId: sid('task', 202),
          diff: [],
        }),
      ),
    ).rejects.toThrow('Invalid audit data');
    expect(await counts(ctx.correlationId)).toEqual({ audit: 0, history: 0, outbox: 0 });
  });
  it('local user deactivation revokes both readers with404 on their next query', async () => {
    const reader = createEvidenceReaders(evidenceDb, { orgId, userId: actorId }, () =>
      Date.UTC(2026, 11, 3),
    );
    await owner.query('UPDATE "user" SET active=false WHERE id=$1', [actorId]);
    try {
      await expect(reader.readSecurity(projectId)).rejects.toMatchObject({ status: 404 });
      await expect(reader.readEconomic(projectId)).rejects.toMatchObject({ status: 404 });
    } finally {
      await owner.query('UPDATE "user" SET active=true WHERE id=$1', [actorId]);
    }
  });
});

describe('AP-012 dedicated security auditor', () => {
  it('scoped audit.read does not require granting project content access', async () => {
    const id = randomUUID(),
      now = Date.UTC(2026, 11, 3),
      auditorId = sid('user', 9);
    await owner.query(
      "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'user',$2,'audit.read','project',$3,$4,'Fixture sintetica',$5)",
      [id, auditorId, projectId, sid('user', 1), new Date(now - 1)],
    );
    const reader = createEvidenceReaders(evidenceDb, { orgId, userId: auditorId }, () => now);
    expect((await reader.readSecurity(projectId)).length).toBeGreaterThan(0);
    await expect(reader.readEconomic(projectId)).rejects.toMatchObject({ status: 404 });
    await owner.query('UPDATE access_grant SET revoked_at=$1 WHERE id=$2', [new Date(now), id]);
    await expect(reader.readSecurity(projectId)).rejects.toMatchObject({ status: 404 });
  });
});
