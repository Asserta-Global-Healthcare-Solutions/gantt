// Semillas 100 % sinteticas e idempotentes (AP-008). Escenario PPV2/MERP/ILAB/AUDA.
// Sin datos reales, clinicos ni de terceros: nombres genericos, dominio example.invalid y UUID
// deterministas. Se puede ejecutar N veces: cada fila usa ON CONFLICT DO NOTHING o se omite si existe.
import { eq, sql } from 'drizzle-orm';
import type { Database } from '../client.ts';
import {
  accessGrant,
  accessRequest,
  auditEvent,
  calendar,
  calendarException,
  calendarVersion,
  idempotencyRecord,
  organization,
  outboxEvent,
  project,
  projectMember,
  scheduleConflict,
  task,
  taskCollaborator,
  taskDependency,
  team,
  teamMember,
  user,
  userPreference,
  userViewPreference,
} from '../schema/index.ts';

type Kind =
  | 'org'
  | 'user'
  | 'team'
  | 'calendar'
  | 'calver'
  | 'project'
  | 'task'
  | 'dep'
  | 'grant'
  | 'request'
  | 'audit'
  | 'outbox'
  | 'pref'
  | 'conflict'
  | 'corr';
const KINDS: readonly Kind[] = [
  'org',
  'user',
  'team',
  'calendar',
  'calver',
  'project',
  'task',
  'dep',
  'grant',
  'request',
  'audit',
  'outbox',
  'pref',
  'conflict',
  'corr',
];

/** UUID v4-formado y determinista: `<tipo>-<n>`. */
export function sid(kind: Kind, n: number): string {
  const k = (KINDS.indexOf(kind) + 1).toString(16).padStart(8, '0');
  return `${k}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

const TENANT = sid('org', 900);
const U = {
  admin: sid('user', 1),
  direccion: sid('user', 2),
  pmPpv2: sid('user', 3),
  pmMerp: sid('user', 4),
  pmIlab: sid('user', 5),
  pmAuda: sid('user', 6),
  miembro: sid('user', 7),
  lector: sid('user', 8),
  auditor: sid('user', 9),
  colaborador: sid('user', 10),
} as const;
const ORG = sid('org', 1);
const TEAM = sid('team', 1);
const CAL = sid('calendar', 1);
const CALVER = sid('calver', 1);
const PROJECTS = [
  { code: 'PPV2', n: 1, owner: U.pmPpv2, visibility: 'standard', status: 'activo' },
  { code: 'MERP', n: 2, owner: U.pmMerp, visibility: 'standard', status: 'activo' },
  { code: 'ILAB', n: 3, owner: U.pmIlab, visibility: 'standard', status: 'en_pausa' },
  { code: 'AUDA', n: 4, owner: U.pmAuda, visibility: 'restricted', status: 'activo' },
] as const;

export interface SeedSummary {
  users: number;
  projects: number;
  projectsCreated: number;
  tasks: number;
}

export async function seedSynthetic(db: Database): Promise<SeedSummary> {
  let projectsCreated = 0;

  await db.transaction(async (tx) => {
    await tx
      .insert(organization)
      .values({ id: ORG, entraTenantId: TENANT, timezone: 'Europe/Madrid', currency: 'EUR' })
      .onConflictDoNothing();

    const names: [keyof typeof U, string][] = [
      ['admin', 'Administrador sintetico'],
      ['direccion', 'Direccion sintetica'],
      ['pmPpv2', 'Responsable sintetico PPV2'],
      ['pmMerp', 'Responsable sintetico MERP'],
      ['pmIlab', 'Responsable sintetico ILAB'],
      ['pmAuda', 'Responsable sintetico AUDA'],
      ['miembro', 'Miembro sintetico'],
      ['lector', 'Lector sintetico'],
      ['auditor', 'Auditor sintetico'],
      ['colaborador', 'Colaborador sintetico'],
    ];
    await tx
      .insert(user)
      .values(
        names.map(([key, displayName], i) => ({
          id: U[key],
          orgId: ORG,
          tid: TENANT,
          oid: sid('user', 500 + i),
          displayName,
          upn: `${key}@example.invalid`,
        })),
      )
      .onConflictDoNothing();

    await tx
      .insert(team)
      .values({ id: TEAM, orgId: ORG, name: 'Equipo sintetico A' })
      .onConflictDoNothing();
    await tx
      .insert(teamMember)
      .values(
        [U.miembro, U.lector].map((userId) => ({
          teamId: TEAM,
          userId,
          addedBy: U.admin,
          approvalStatus: 'approved',
          approvedBy: U.direccion,
        })),
      )
      .onConflictDoNothing();

    await tx
      .insert(calendar)
      .values({ id: CAL, orgId: ORG, name: 'Calendario laboral sintetico' })
      .onConflictDoNothing();
    // La version es inmutable: sus excepciones solo se insertan en la transaccion que la crea.
    const createdVersion = await tx
      .insert(calendarVersion)
      .values({
        id: CALVER,
        calendarId: CAL,
        version: 1,
        timezone: 'Europe/Madrid',
        weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
        createdBy: U.admin,
      })
      .onConflictDoNothing()
      .returning({ id: calendarVersion.id });
    if (createdVersion.length > 0) {
      await tx.insert(calendarException).values([
        {
          calendarVersionId: CALVER,
          date: '2026-12-25',
          availableMinutes: 0,
          reasonCode: 'FESTIVO',
        },
        {
          calendarVersionId: CALVER,
          date: '2026-12-24',
          availableMinutes: 240,
          reasonCode: 'JORNADA_REDUCIDA',
        },
      ]);
    }
  });

  for (const p of PROJECTS) {
    const projectId = sid('project', p.n);
    await db.transaction(async (tx) => {
      // Todas las escrituras de membresia llevan el actor en la transaccion (trigger de BD).
      await tx.execute(sql`SELECT set_config('app.actor_id', ${p.owner}, true)`);
      const existing = await tx
        .select({ id: project.id })
        .from(project)
        .where(eq(project.id, projectId));
      if (existing.length === 0) {
        await tx.insert(project).values({
          id: projectId,
          orgId: ORG,
          code: p.code,
          name: `Proyecto sintetico ${p.code}`,
          createdBy: p.owner,
          clientLabel: 'Cliente sintetico',
          teamId: TEAM,
          visibility: p.visibility,
          status: p.status,
          startDate: '2026-01-05',
          deadline: '2026-12-18',
          calendarVersionId: CALVER,
        });
        // project_creation: misma transaccion que el INSERT del proyecto. addedBy/updatedBy son
        // obligatorios en el tipo, pero el trigger los sobrescribe con app.actor_id.
        await tx.insert(projectMember).values({
          projectId,
          userId: p.owner,
          role: 'owner',
          origin: 'project_creation',
          addedBy: p.owner,
          updatedBy: p.owner,
        });
        projectsCreated += 1;
      }
      if (p.code === 'PPV2') {
        await tx
          .insert(projectMember)
          .values([
            {
              projectId,
              userId: U.miembro,
              role: 'member',
              origin: 'membership_grant',
              addedBy: p.owner,
              updatedBy: p.owner,
            },
            {
              projectId,
              userId: U.lector,
              role: 'viewer',
              origin: 'membership_grant',
              addedBy: p.owner,
              updatedBy: p.owner,
            },
            {
              projectId,
              userId: U.colaborador,
              role: 'manager',
              origin: 'membership_grant',
              addedBy: p.owner,
              updatedBy: p.owner,
            },
          ])
          .onConflictDoNothing();
      }
    });
  }

  const ppv2 = sid('project', 1);
  const t = (n: number) => sid('task', n);
  const base = { projectId: ppv2, computedStart: '2026-01-05', computedEndExclusive: '2026-01-06' };
  const tasks = [
    {
      ...base,
      id: t(1),
      kind: 'group',
      sortKey: 'a0',
      name: 'Fase 1 (sintetica)',
      computedEndExclusive: '2026-02-02',
    },
    {
      ...base,
      id: t(2),
      parentId: t(1),
      kind: 'task',
      sortKey: 'a0',
      name: 'Analisis',
      status: 'completada',
      progress: 100,
      durationDays: 5,
      actualStart: '2026-01-05',
      actualFinish: '2026-01-09',
      computedEndExclusive: '2026-01-12',
      estimatedEffortMinutes: 2400,
    },
    {
      ...base,
      id: t(3),
      parentId: t(1),
      kind: 'task',
      sortKey: 'a1',
      name: 'Diseno',
      status: 'en_curso',
      progress: 40,
      durationDays: 10,
      actualStart: '2026-01-12',
      computedStart: '2026-01-12',
      computedEndExclusive: '2026-01-26',
      responsibleUserId: U.miembro,
      estimatedEffortMinutes: 4800,
    },
    {
      ...base,
      id: t(4),
      parentId: t(1),
      kind: 'task',
      sortKey: 'a2',
      name: 'Construccion',
      priority: 'alta',
      durationDays: 5,
      computedStart: '2026-01-26',
      computedEndExclusive: '2026-02-02',
    },
    {
      ...base,
      id: t(5),
      kind: 'milestone',
      sortKey: 'a1',
      name: 'Hito de entrega',
      durationDays: 0,
      computedStart: '2026-02-02',
      computedEndExclusive: '2026-02-02',
    },
  ];
  await db.transaction(async (tx) => {
    await tx.insert(task).values(tasks).onConflictDoNothing();
    for (const p of PROJECTS.slice(1)) {
      const pid = sid('project', p.n);
      await tx
        .insert(task)
        .values([
          {
            id: sid('task', 100 + p.n),
            projectId: pid,
            kind: 'group',
            sortKey: 'a0',
            name: 'Paquete sintetico',
            computedStart: '2026-01-05',
            computedEndExclusive: '2026-01-19',
          },
          {
            id: sid('task', 200 + p.n),
            projectId: pid,
            parentId: sid('task', 100 + p.n),
            kind: 'task',
            sortKey: 'a0',
            name: 'Tarea sintetica',
            durationDays: 10,
            computedStart: '2026-01-05',
            computedEndExclusive: '2026-01-19',
          },
        ])
        .onConflictDoNothing();
    }
    await tx
      .insert(taskDependency)
      .values([
        {
          id: sid('dep', 1),
          projectId: ppv2,
          predecessorId: t(2),
          successorId: t(3),
          type: 'FS',
          lagDays: 0,
        },
        {
          id: sid('dep', 2),
          projectId: ppv2,
          predecessorId: t(3),
          successorId: t(4),
          type: 'FS',
          lagDays: 0,
        },
        {
          id: sid('dep', 3),
          projectId: ppv2,
          predecessorId: t(4),
          successorId: t(5),
          type: 'FS',
          lagDays: 0,
        },
      ])
      .onConflictDoNothing();
    await tx
      .insert(taskCollaborator)
      .values({ taskId: t(4), userId: U.colaborador, projectId: ppv2 })
      .onConflictDoNothing();
    await tx
      .insert(scheduleConflict)
      .values({
        id: sid('conflict', 1),
        projectId: ppv2,
        revision: 1,
        dependencyId: sid('dep', 2),
        successorId: t(4),
        kind: 'FACT',
        requiredDate: '2026-01-26',
        actualDate: '2026-01-23',
        deficitDays: 2,
      })
      .onConflictDoNothing();
  });

  await db.transaction(async (tx) => {
    const auda = sid('project', 4);
    const ilab = sid('project', 3);
    const validFrom = new Date('2026-03-02T09:00:00Z');
    // Concesion estandar: la aprueba un tercero (ni concedente ni destinatario).
    await tx
      .insert(accessGrant)
      .values([
        {
          id: sid('grant', 4),
          principalType: 'user',
          principalId: U.admin,
          capability: 'platform.admin',
          scopeType: 'org',
          scopeId: ORG,
          grantedBy: U.direccion,
          reason: 'Bootstrap sintetico local (no aprobacion corporativa)',
          validFrom,
        },
        {
          id: sid('grant', 1),
          principalType: 'user',
          principalId: U.direccion,
          capability: 'portfolio.read',
          scopeType: 'org',
          scopeId: ORG,
          grantedBy: U.admin,
          approvedBy: U.auditor,
          reason: 'Visibilidad de cartera (sintetico)',
          validFrom,
        },
        {
          id: sid('grant', 2),
          principalType: 'team',
          principalId: TEAM,
          capability: 'project.read',
          scopeType: 'project',
          scopeId: ilab,
          grantedBy: U.admin,
          approvedBy: U.direccion,
          reason: 'Equipo con lectura de ILAB (sintetico)',
          validFrom,
        },
      ])
      .onConflictDoNothing();
    // Break-glass: temporal (24 h <= 72 h), aprobado por un tercero; no crea project_member.
    await tx
      .insert(accessGrant)
      .values({
        id: sid('grant', 3),
        principalType: 'user',
        principalId: U.admin,
        capability: 'project.read',
        scopeType: 'project',
        scopeId: auda,
        origin: 'break_glass',
        grantedBy: U.pmAuda,
        approvedBy: U.direccion,
        reason: 'Incidencia sintetica',
        validFrom,
        expiresAt: new Date(validFrom.getTime() + 24 * 3600 * 1000),
      })
      .onConflictDoNothing();
    await tx
      .insert(accessRequest)
      .values([
        {
          id: sid('request', 1),
          projectId: auda,
          requesterId: U.admin,
          capability: 'project.read',
          reason: 'Incidencia sintetica',
          durationHours: 24,
          status: 'approved',
          approverId: U.pmAuda,
          decidedAt: validFrom,
          grantId: sid('grant', 3),
        },
        {
          id: sid('request', 2),
          projectId: auda,
          requesterId: U.auditor,
          capability: 'project.read',
          reason: 'Revision sintetica',
          durationHours: 8,
        },
      ])
      .onConflictDoNothing();

    const occurredAt = new Date('2026-03-02T09:05:00Z');
    const evt = (n: number, outcome: 'ALLOW' | 'DENY' | 'ERROR', action: string) => ({
      id: sid('audit', n),
      orgId: ORG,
      projectId: auda,
      actorType: 'user',
      actorId: U.admin,
      actorTid: TENANT,
      actorOid: sid('user', 500),
      action,
      targetType: 'project',
      targetId: auda,
      outcome,
      occurredAt,
      correlationId: sid('corr', n),
    });
    await tx
      .insert(auditEvent)
      .values([
        evt(1, 'DENY', 'project.read'),
        evt(2, 'ALLOW', 'access_grant.break_glass.use'),
        evt(3, 'ERROR', 'project.export'),
      ])
      .onConflictDoNothing();
    await tx
      .insert(outboxEvent)
      .values({
        id: sid('outbox', 1),
        orgId: ORG,
        projectId: ppv2,
        eventType: 'task.updated',
        aggregateType: 'task',
        aggregateId: t(3),
        correlationId: sid('corr', 10),
      })
      .onConflictDoNothing();
    await tx
      .insert(idempotencyRecord)
      .values({
        actorId: U.pmPpv2,
        operation: 'task.update',
        key: 'seed-0001',
        requestHash: '0'.repeat(64),
        expiresAt: new Date('2099-01-01T00:00:00Z'),
      })
      .onConflictDoNothing();

    await tx
      .insert(userPreference)
      .values({
        userId: U.pmPpv2,
        theme: 'dark',
        density: 'compacta',
        defaultZoom: 'semana',
        navCollapsed: false,
        panelMode: 'dock',
        panelWidthPx: 360,
        taskColWidthPx: 240,
      })
      .onConflictDoNothing();
    await tx
      .insert(userViewPreference)
      .values([
        {
          id: sid('pref', 1),
          userId: U.pmPpv2,
          projectId: null,
          viewKey: 'gantt',
          zoom: 'mes',
          visibleColumns: ['name', 'status', 'progress'],
          columnOrder: ['name', 'status', 'progress'],
        },
        {
          id: sid('pref', 2),
          userId: U.pmPpv2,
          projectId: ppv2,
          viewKey: 'gantt',
          zoom: 'semana',
          visibleColumns: ['wbs', 'name', 'start', 'end'],
          columnOrder: ['name', 'wbs', 'start', 'end'],
        },
      ])
      .onConflictDoNothing();
  });

  return {
    users: 10,
    projects: PROJECTS.length,
    projectsCreated,
    tasks: tasks.length + (PROJECTS.length - 1) * 2,
  };
}
