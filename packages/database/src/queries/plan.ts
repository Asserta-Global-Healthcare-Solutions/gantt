import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type {
  PlanChange,
  PlanLogic,
  PlanPolicy,
  ConflictKey,
  PlanState,
  PlanEvaluation,
  TaskModel,
} from '@asserta/contracts';
import type { Database } from '../client.ts';
import {
  project,
  organization,
  user,
  task,
  taskCollaborator,
  taskDependency,
  calendar,
  calendarVersion,
  calendarException,
  scheduleConflict,
  idempotencyRecord,
  session,
} from '../schema/index.ts';
import { loadAuthorizationSnapshot } from './authorization-snapshot.ts';
import { columns, model, AUDIT_FIELDS } from './tasks.ts';
import { appendMutationEvidenceBatch, recordFailedEvidence } from './mutation-evidence.ts';
import type { EvidenceEvent, EvidenceTransaction } from './mutation-evidence.ts';
export class PlanServiceError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 422,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(code);
    this.name = 'PlanServiceError';
  }
}
function fail(status: 400 | 403 | 404 | 409 | 422, code: string): never {
  throw new PlanServiceError(status, code);
}
const tuple = (c: ConflictKey) => c.dependencyId + ':' + c.kind;
function revision(n: number) {
  if (!Number.isSafeInteger(n) || n < 1 || n >= Number.MAX_SAFE_INTEGER)
    fail(409, 'INVALID_REVISION');
}
export function createPlanService<
  Input,
  Snapshot extends { inputHash: string; engineVersion: string },
>(
  db: Database,
  context: { orgId: string; actorId: string; correlationId: string },
  clock: () => number,
  policy: PlanPolicy,
  logic: PlanLogic<Input, Snapshot>,
) {
  const { orgId, actorId, correlationId } = Object.freeze({ ...context });
  const evidence = { orgId, actor: { type: 'user' as const, userId: actorId }, correlationId };
  type Tx = EvidenceTransaction;
  const run = async <T>(fn: (tx: Tx) => Promise<T>) => {
    try {
      return await db.transaction(fn);
    } catch (error) {
      await recordFailedEvidence(
        db,
        evidence,
        {
          action: error instanceof PlanServiceError ? 'plan.denied' : 'plan.failed',
          targetType: 'organization',
          targetId: orgId,
        },
        error instanceof PlanServiceError ? 'DENY' : 'ERROR',
      );
      throw error;
    }
  };
  async function load(tx: Tx, projectId: string, rawChange: unknown) {
    await tx
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.id, orgId))
      .for('no key update');
    await tx
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.id, actorId), eq(user.orgId, orgId)))
      .for('update');
    const p = (
      await tx
        .select()
        .from(project)
        .where(and(eq(project.id, projectId), eq(project.orgId, orgId)))
        .for('update')
    )[0];
    const auth = await loadAuthorizationSnapshot(tx, orgId),
      now = clock();
    if (!p || !policy.canRead(auth, actorId, projectId, now)) fail(404, 'NOT_FOUND');
    if (p.archivedAt !== null || p.status === 'archivado') fail(403, 'FORBIDDEN');
    const change = logic.parse(rawChange);
    const rows = await tx
      .select(columns)
      .from(task)
      .where(eq(task.projectId, projectId))
      .orderBy(task.id);
    const collaborators = await tx
      .select()
      .from(taskCollaborator)
      .where(eq(taskCollaborator.projectId, projectId));
    const models = rows.map((r) => model(r, collaborators));
    const canEdit = policy.canEdit(auth, actorId, projectId, now);
    if (
      ((change.project && Object.keys(change.project).length) ||
        change.dependencies.length ||
        change.tasks.some((o) => o.type !== 'patch')) &&
      !canEdit
    )
      fail(403, 'FORBIDDEN');
    if (!change.tasks.length && !canEdit) fail(403, 'FORBIDDEN');
    for (const op of change.tasks) {
      if (op.type !== 'patch') continue;
      const target = models.find((t) => t.id === op.id);
      // Earlier create operations are editable only by a plan manager.
      if (!target && canEdit && change.tasks.some((o) => o.type === 'create' && o.id === op.id))
        continue;
      if (!target) fail(404, 'NOT_FOUND');
      const decision = policy.decide(
        auth,
        actorId,
        { ...target, projectId },
        Object.keys(op.patch),
        false,
        now,
      );
      if (!decision.allowed)
        fail(decision.status, decision.status === 404 ? 'NOT_FOUND' : 'FORBIDDEN');
    }
    const versionId = change.project?.calendarVersionId ?? p.calendarVersionId;
    const version = (
      await tx
        .select({
          timezone: calendarVersion.timezone,
          weekdayMinutes: calendarVersion.weekdayMinutes,
        })
        .from(calendarVersion)
        .innerJoin(calendar, eq(calendarVersion.calendarId, calendar.id))
        .where(and(eq(calendarVersion.id, versionId), eq(calendar.orgId, orgId)))
    )[0];
    if (!version) fail(422, 'INVALID_CALENDAR');
    const exceptions = await tx
      .select({ date: calendarException.date, minutes: calendarException.availableMinutes })
      .from(calendarException)
      .where(eq(calendarException.calendarVersionId, versionId))
      .orderBy(calendarException.date);
    const depRows = await tx
      .select()
      .from(taskDependency)
      .where(eq(taskDependency.projectId, projectId))
      .orderBy(taskDependency.id);
    const previous = await tx
      .select({
        dependencyId: scheduleConflict.dependencyId,
        kind: scheduleConflict.kind,
        acknowledged: sql<boolean>`${scheduleConflict.acknowledgedBy} IS NOT NULL`,
      })
      .from(scheduleConflict)
      .where(
        and(eq(scheduleConflict.projectId, projectId), eq(scheduleConflict.revision, p.revision)),
      );
    const state: PlanState = {
      project: {
        startDate: p.startDate,
        deadline: p.deadline,
        calendarVersionId: p.calendarVersionId,
      },
      calendar: { ...version, exceptions },
      tasks: models,
      dependencies: depRows.map((d) => ({
        id: d.id,
        predecessorId: d.predecessorId,
        successorId: d.successorId,
        type: d.type as 'FS' | 'SS' | 'FF' | 'SF',
        lagDays: d.lagDays,
        archived: d.archivedAt !== null,
      })),
      previousConflicts: previous.map((c) => ({
        dependencyId: c.dependencyId,
        kind: c.kind as 'MANUAL' | 'FACT',
      })),
    };
    return { p, change, rows, state, previous, depRows };
  }
  async function evaluate(tx: Tx, projectId: string, loaded: Awaited<ReturnType<typeof load>>) {
    const result = logic.evaluate(loaded.state, loaded.change, clock());
    const newIds = result.tasks
      .filter((t) => !loaded.state.tasks.some((old) => old.id === t.id))
      .map((t) => t.id);
    if (
      newIds.length &&
      (await tx.select({ id: task.id }).from(task).where(inArray(task.id, newIds))).length
    )
      fail(422, 'TASK_ID_UNAVAILABLE');
    const newDependencyIds = result.dependencies
      .filter((d) => !loaded.state.dependencies.some((old) => old.id === d.id))
      .map((d) => d.id);
    if (
      newDependencyIds.length &&
      (
        await tx
          .select({ id: taskDependency.id })
          .from(taskDependency)
          .where(inArray(taskDependency.id, newDependencyIds))
      ).length
    )
      fail(422, 'DEPENDENCY_ID_UNAVAILABLE');
    // Validate all explicit responsibility changes under identity locks, including old assignees.
    const references = new Set<string>(),
      changed = new Set<string>();
    for (const op of loaded.change.tasks) {
      if (
        op.type === 'create' ||
        (op.type === 'patch' && ('responsibleUserId' in op.patch || 'collaboratorIds' in op.patch))
      )
        changed.add(op.id);
    }
    for (const t of [...loaded.state.tasks, ...result.tasks])
      if (changed.has(t.id)) {
        if (t.responsibleUserId) references.add(t.responsibleUserId);
        for (const id of t.collaboratorIds) references.add(id);
      }
    for (const id of [...references].sort())
      await tx
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.id, id), eq(user.orgId, orgId)))
        .for('update');
    if (changed.size) {
      const auth = await loadAuthorizationSnapshot(tx, orgId);
      for (const t of result.tasks)
        if (changed.has(t.id))
          for (const id of [
            ...t.collaboratorIds,
            ...(t.responsibleUserId ? [t.responsibleUserId] : []),
          ])
            if (!policy.canRead(auth, id, projectId, clock())) fail(422, 'INVALID_TASK_USER');
    }
    return result;
  }
  const scope = (projectId: string, expectedRevision: number, change: PlanChange) => ({
    actorId,
    projectId,
    revision: expectedRevision,
    changeHash: logic.hash(change),
  });
  async function persist(
    tx: Tx,
    projectId: string,
    loaded: Awaited<ReturnType<typeof load>>,
    result: PlanEvaluation<Input, Snapshot>,
    acknowledged: ConflictKey[],
  ) {
    const next = loaded.p.revision + 1,
      now = clock();
    const known = new Map(loaded.previous.map((c) => [tuple(c as ConflictKey), c]));
    const acknowledgements = new Set(acknowledged.map(tuple));
    const currentKeys = new Set(result.conflicts.map(tuple));
    if (acknowledged.some((c) => !currentKeys.has(tuple(c)))) fail(422, 'INVALID_ACKNOWLEDGEMENT');
    if (
      result.conflicts.some(
        (c) => !known.get(tuple(c))?.acknowledged && !acknowledgements.has(tuple(c)),
      )
    )
      throw new PlanServiceError(422, 'CONFLICTS_NOT_ACKNOWLEDGED', {
        conflicts: result.conflicts.filter(
          (c) => !known.get(tuple(c))?.acknowledged && !acknowledgements.has(tuple(c)),
        ),
      });
    const derived = new Map(result.boundaries.map((t) => [t.id, t]));
    const old = new Map(loaded.state.tasks.map((t) => [t.id, t]));
    const oldRows = new Map(loaded.rows.map((t) => [t.id, t]));
    const changedIds: string[] = [];
    const values = (t: TaskModel) => ({
      name: t.name,
      description: t.description,
      priority: t.priority,
      status: t.status,
      progress:
        derived.get(t.id)?.progress ??
        (t.kind === 'group' && derived.has(t.id) ? null : t.progress),
      responsibleUserId: t.responsibleUserId,
      durationDays: t.durationDays,
      estimatedEffortMinutes: t.estimatedEffortMinutes,
      scheduleMode: t.scheduleMode,
      fixedStart: t.fixedStart,
      notBefore: t.notBefore,
      deadline: t.deadline,
      actualStart: t.actualStart,
      actualFinish: t.actualFinish,
      remainingDurationDays: t.remainingDurationDays,
      remainingAsOf: t.remainingAsOf,
      parentId: t.parentId,
      sortKey: t.sortKey,
      computedStart: derived.get(t.id)?.start ?? oldRows.get(t.id)?.computedStart ?? null,
      computedEndExclusive:
        derived.get(t.id)?.end ?? oldRows.get(t.id)?.computedEndExclusive ?? null,
      archivedAt: t.archived ? (oldRows.get(t.id)?.archivedAt ?? new Date(now)) : null,
    });
    // Parents may themselves be created in this batch: insert valid rows before final WBS links.
    const newTasks = result.tasks
      .filter((t) => !old.has(t.id))
      .map((t) => ({ id: t.id, projectId, kind: t.kind, ...values(t), parentId: null }));
    if (newTasks.length) await tx.insert(task).values(newTasks);
    const updates: ({ id: string; revision: number; updatedAt: Date } & ReturnType<
        typeof values
      >)[] = [],
      events: EvidenceEvent[] = [];
    for (const t of result.tasks) {
      const before = old.get(t.id),
        row = oldRows.get(t.id),
        v = values(t),
        d = derived.get(t.id);
      // Null group boundaries are intentional, not a fallback to stale nonempty dates.
      if (d) {
        v.computedStart = d.start;
        v.computedEndExclusive = d.end;
      }
      const changed =
        !before ||
        JSON.stringify(before) !== JSON.stringify(t) ||
        row?.computedStart !== v.computedStart ||
        row.computedEndExclusive !== v.computedEndExclusive ||
        row.progress !== v.progress;
      if (!changed) continue;
      if (row) revision(row.revision);
      changedIds.push(t.id);
      updates.push({
        id: t.id,
        ...v,
        revision: row ? row.revision + 1 : 1,
        updatedAt: new Date(now),
      });
      const diff: { field: string; before?: unknown; after?: unknown }[] = AUDIT_FIELDS.filter(
        (f) => f !== 'progress' && before?.[f] !== t[f],
      ).map((f) => ({ field: f, before: before?.[f] ?? null, after: t[f] }));
      for (const field of ['computedStart', 'computedEndExclusive', 'progress'] as const)
        if (row?.[field] !== v[field])
          diff.push({ field, before: row?.[field] ?? null, after: v[field] });
      if (!before || before.archived !== t.archived) diff.push({ field: 'archivedAt' });
      if (!before || JSON.stringify(before.collaboratorIds) !== JSON.stringify(t.collaboratorIds)) {
        if (before?.collaboratorIds.length)
          await tx
            .delete(taskCollaborator)
            .where(
              and(eq(taskCollaborator.projectId, projectId), eq(taskCollaborator.taskId, t.id)),
            );
        if (t.collaboratorIds.length)
          await tx
            .insert(taskCollaborator)
            .values(t.collaboratorIds.map((userId) => ({ projectId, taskId: t.id, userId })));
        diff.push({ field: 'collaboratorIds' });
        for (const id of new Set([...(before?.collaboratorIds ?? []), ...t.collaboratorIds]))
          if ((before?.collaboratorIds.includes(id) ?? false) !== t.collaboratorIds.includes(id))
            diff.push({
              field: 'userId',
              before: before?.collaboratorIds.includes(id) ? id : null,
              after: t.collaboratorIds.includes(id) ? id : null,
            });
      }
      events.push({
        action: !before ? 'task.created' : t.archived ? 'task.archived' : 'task.updated',
        targetType: 'task',
        targetId: t.id,
        projectId,
        revision: next,
        diff,
        payload: { changedIds: [t.id], revision: next },
      });
    }
    if (updates.length)
      await tx.execute(sql`UPDATE task t SET
      name=r.name,description=r.description,priority=r.priority,status=r.status,progress=r.progress,
      responsible_user_id=r."responsibleUserId",duration_days=r."durationDays",estimated_effort_minutes=r."estimatedEffortMinutes",
      schedule_mode=r."scheduleMode",fixed_start=r."fixedStart",not_before=r."notBefore",deadline=r.deadline,
      actual_start=r."actualStart",actual_finish=r."actualFinish",remaining_duration_days=r."remainingDurationDays",remaining_as_of=r."remainingAsOf",
      parent_id=r."parentId",sort_key=r."sortKey",computed_start=r."computedStart",computed_end_exclusive=r."computedEndExclusive",
      archived_at=r."archivedAt",revision=r.revision,updated_at=r."updatedAt"
      FROM jsonb_to_recordset(${JSON.stringify(updates)}::jsonb) AS r(id uuid,name text,description text,priority text,status text,progress integer,
      "responsibleUserId" uuid,"durationDays" integer,"estimatedEffortMinutes" integer,"scheduleMode" text,"fixedStart" date,"notBefore" date,deadline date,
      "actualStart" date,"actualFinish" date,"remainingDurationDays" integer,"remainingAsOf" date,"parentId" uuid,"sortKey" text,
      "computedStart" date,"computedEndExclusive" date,"archivedAt" timestamptz,revision bigint,"updatedAt" timestamptz)
      WHERE t.id=r.id AND t.project_id=${projectId}`);
    const oldDependencies = new Map(loaded.state.dependencies.map((d) => [d.id, d]));
    const newDependencies: (typeof taskDependency.$inferInsert)[] = [],
      dependencyUpdates: { id: string; lagDays: number; archivedAt: Date | null }[] = [];
    for (const d of result.dependencies) {
      const previous = oldDependencies.get(d.id);
      if (previous && JSON.stringify(previous) === JSON.stringify(d)) continue;
      const values = {
        projectId,
        predecessorId: d.predecessorId,
        successorId: d.successorId,
        type: d.type,
        lagDays: d.lagDays,
        archivedAt: d.archived
          ? (loaded.depRows.find((x) => x.id === d.id)?.archivedAt ?? new Date(now))
          : null,
      };
      if (previous)
        dependencyUpdates.push({ id: d.id, lagDays: d.lagDays, archivedAt: values.archivedAt });
      else newDependencies.push({ id: d.id, ...values });
      events.push({
        action: d.archived ? 'dependency.archived' : 'dependency.updated',
        targetType: 'dependency',
        targetId: d.id,
        projectId,
        revision: next,
        diff: [
          {
            field: 'predecessorId',
            before: previous?.predecessorId ?? null,
            after: d.predecessorId,
          },
          { field: 'successorId', before: previous?.successorId ?? null, after: d.successorId },
          { field: 'dependencyType', before: previous?.type ?? null, after: d.type },
          { field: 'lagDays', before: previous?.lagDays ?? null, after: d.lagDays },
          { field: 'archivedAt' },
        ],
        payload: { changedIds: [d.id], revision: next },
      });
    }
    if (newDependencies.length) await tx.insert(taskDependency).values(newDependencies);
    if (dependencyUpdates.length)
      await tx.execute(sql`UPDATE task_dependency d SET lag_days=r."lagDays",archived_at=r."archivedAt"
      FROM jsonb_to_recordset(${JSON.stringify(dependencyUpdates)}::jsonb) AS r(id uuid,"lagDays" integer,"archivedAt" timestamptz)
      WHERE d.id=r.id AND d.project_id=${projectId}`);
    if (result.conflicts.length)
      await tx.execute(sql`INSERT INTO schedule_conflict(project_id,revision,dependency_id,successor_id,kind,required_date,actual_date,deficit_days,acknowledged_by,acknowledged_at)
      SELECT ${projectId},${next},c."dependencyId",c."successorId",c.kind,c."requiredDate",c."actualDate",c."deficitDays",
      COALESCE(old.acknowledged_by,${actorId}::uuid),COALESCE(old.acknowledged_at,clock_timestamp())
      FROM jsonb_to_recordset(${JSON.stringify(result.conflicts)}::jsonb) AS c("dependencyId" uuid,"successorId" uuid,kind text,"requiredDate" date,"actualDate" date,"deficitDays" integer)
      LEFT JOIN schedule_conflict old ON old.project_id=${projectId} AND old.revision=${loaded.p.revision} AND old.dependency_id=c."dependencyId" AND old.kind=c.kind`);
    // Assignment changes and archive can remove the member's field-level permission.
    const auth = await loadAuthorizationSnapshot(tx, orgId);
    const members = auth.projectMembers.filter(
      (m) => m.projectId === projectId && m.role === 'member',
    );
    for (const m of members) {
      const assigned = (t: TaskModel | undefined) =>
        !!t &&
        !t.archived &&
        (t.responsibleUserId === m.userId || t.collaboratorIds.includes(m.userId));
      if (result.tasks.some((t) => assigned(old.get(t.id)) !== assigned(t)))
        await tx
          .update(session)
          .set({ revokedAt: new Date(now) })
          .where(and(eq(session.userId, m.userId), isNull(session.revokedAt)));
    }
    await tx
      .update(project)
      .set({ ...result.project, revision: next })
      .where(eq(project.id, projectId));
    events.push({
      action: 'plan.committed',
      targetType: 'project',
      targetId: projectId,
      projectId,
      revision: next,
      diff: (['startDate', 'deadline', 'calendarVersionId'] as const)
        .filter((f) => loaded.p[f] !== result.project[f])
        .map((f) => ({ field: f, before: loaded.p[f], after: result.project[f] })),
      payload: { changedIds, revision: next },
    });
    await appendMutationEvidenceBatch(tx, evidence, events);
    return next;
  }
  return {
    preview: (
      projectId: string,
      expectedRevision: number,
      rawChange: unknown,
      clientSnapshotHash?: string,
    ) =>
      run(async (tx) => {
        const loaded = await load(tx, projectId, rawChange);
        revision(expectedRevision);
        revision(loaded.p.revision);
        if (loaded.p.revision !== expectedRevision) fail(409, 'REVISION_CONFLICT');
        const result = await evaluate(tx, projectId, loaded);
        if (clientSnapshotHash !== undefined && clientSnapshotHash !== result.snapshotHash) {
          logic.mismatch();
          fail(422, 'PREVIEW_MISMATCH');
        }
        const oldRows = new Map(loaded.rows.map((t) => [t.id, t])),
          boundaries = new Map(result.boundaries.map((t) => [t.id, t]));
        const impact = [
          ...new Set([
            ...loaded.rows.filter((t) => t.archivedAt === null).map((t) => t.id),
            ...boundaries.keys(),
          ]),
        ]
          .sort()
          .map((id) => {
            const before = oldRows.get(id),
              after = boundaries.get(id);
            return {
              id,
              before: {
                exists: !!before,
                archived: before?.archivedAt !== null,
                start: before?.computedStart ?? null,
                end: before?.computedEndExclusive ?? null,
                progress: before?.progress ?? null,
              },
              after: {
                exists: true,
                archived: !after,
                start: after?.start ?? null,
                end: after?.end ?? null,
                progress: after?.progress ?? null,
              },
            };
          })
          .filter((t) => JSON.stringify(t.before) !== JSON.stringify(t.after));
        return {
          projectId,
          revision: expectedRevision,
          calendarVersionId: result.project.calendarVersionId,
          today: result.today,
          input: result.input,
          snapshot: result.snapshot,
          snapshotHash: result.snapshotHash,
          previewToken: logic.issue(
            scope(projectId, expectedRevision, loaded.change),
            result,
            clock(),
          ),
          impact,
        };
      }),
    commit: (
      projectId: string,
      expectedRevision: number,
      rawChange: unknown,
      previewToken: string,
      acknowledgedConflicts: ConflictKey[],
      key: string,
    ) =>
      run(async (tx) => {
        const loaded = await load(tx, projectId, rawChange),
          now = clock();
        if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(key)) fail(400, 'INVALID_IDEMPOTENCY_KEY');
        const operation = 'plan.commit:' + projectId,
          requestHash = logic.hash({
            expectedRevision,
            change: loaded.change,
            previewToken,
            acknowledgedConflicts: [...acknowledgedConflicts].sort((a, b) =>
              tuple(a) < tuple(b) ? -1 : tuple(a) > tuple(b) ? 1 : 0,
            ),
          });
        const replay = (
          await tx
            .select()
            .from(idempotencyRecord)
            .where(
              and(
                eq(idempotencyRecord.actorId, actorId),
                eq(idempotencyRecord.operation, operation),
                eq(idempotencyRecord.key, key),
              ),
            )
        )[0];
        if (replay) {
          if (replay.requestHash !== requestHash) fail(409, 'IDEMPOTENCY_KEY_REUSED');
          if (replay.expiresAt.getTime() <= now) fail(409, 'IDEMPOTENCY_KEY_EXPIRED');
          if (!replay.resultRef) throw new Error('Missing idempotency result');
          return JSON.parse(replay.resultRef) as {
            projectId: string;
            revision: number;
            inputHash: string;
            snapshotHash: string;
          };
        }
        revision(expectedRevision);
        revision(loaded.p.revision);
        if (loaded.p.revision !== expectedRevision) fail(409, 'REVISION_CONFLICT');
        const result = await evaluate(tx, projectId, loaded);
        logic.verify(previewToken, scope(projectId, expectedRevision, loaded.change), result, now);
        const next = await persist(tx, projectId, loaded, result, acknowledgedConflicts);
        const response = {
          projectId,
          revision: next,
          inputHash: result.snapshot.inputHash,
          engineVersion: result.snapshot.engineVersion,
          snapshotHash: result.snapshotHash,
        };
        await tx.insert(idempotencyRecord).values({
          actorId,
          operation,
          key,
          requestHash,
          resultRef: JSON.stringify(response),
          createdAt: new Date(now),
          expiresAt: new Date(now + 86400000),
        });
        return response;
      }),
  };
}
