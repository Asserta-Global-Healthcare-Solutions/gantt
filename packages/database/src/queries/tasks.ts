import { carryProjectConflicts } from './revision-conflicts.ts';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type {
  TaskModel,
  TaskOperation,
  TaskEffect,
  TaskPolicy,
  TaskPatch,
} from '@asserta/contracts';
import type { Database } from '../client.ts';
import type { EvidenceTransaction } from './mutation-evidence.ts';
import { appendMutationEvidence, recordFailedEvidence } from './mutation-evidence.ts';
import { loadAuthorizationSnapshot } from './authorization-snapshot.ts';
import {
  organization,
  project,
  task,
  taskCollaborator,
  user,
  calendarVersion,
  calendar,
  session,
  scheduleConflict,
} from '../schema/index.ts';
export class TaskServiceError extends Error {
  constructor(
    readonly status: 403 | 404 | 409 | 422,
    readonly code: string,
  ) {
    super(code);
    this.name = 'TaskServiceError';
  }
}
export interface TaskLogic {
  apply(state: readonly TaskModel[], operation: TaskOperation, today: string): TaskEffect;
  order(state: readonly TaskModel[]): readonly TaskModel[];
  today(instant: number, zone: string): string;
}
type Tx = EvidenceTransaction;
export const columns = {
  id: task.id,
  projectId: task.projectId,
  parentId: task.parentId,
  kind: task.kind,
  sortKey: task.sortKey,
  name: task.name,
  description: task.description,
  priority: task.priority,
  status: task.status,
  progress: task.progress,
  responsibleUserId: task.responsibleUserId,
  durationDays: task.durationDays,
  estimatedEffortMinutes: task.estimatedEffortMinutes,
  scheduleMode: task.scheduleMode,
  fixedStart: task.fixedStart,
  notBefore: task.notBefore,
  deadline: task.deadline,
  actualStart: task.actualStart,
  actualFinish: task.actualFinish,
  remainingDurationDays: task.remainingDurationDays,
  remainingAsOf: task.remainingAsOf,
  computedStart: task.computedStart,
  computedEndExclusive: task.computedEndExclusive,
  revision: task.revision,
  archivedAt: task.archivedAt,
};
type TaskRow = Omit<typeof task.$inferSelect, 'createdAt' | 'updatedAt'>;
function fail(status: 403 | 404 | 409 | 422, code: string): never {
  throw new TaskServiceError(status, code);
}
function validRevision(value: number) {
  if (!Number.isSafeInteger(value) || value < 1 || value >= Number.MAX_SAFE_INTEGER)
    fail(422, 'INVALID_REVISION');
}
export function model(
  row: TaskRow,
  collaborators: readonly { taskId: string; userId: string }[],
): TaskModel {
  return {
    id: row.id,
    parentId: row.parentId,
    kind: row.kind as TaskModel['kind'],
    sortKey: row.sortKey,
    name: row.name,
    description: row.description,
    priority: row.priority as TaskModel['priority'],
    status: row.status as TaskModel['status'],
    progress: row.progress,
    responsibleUserId: row.responsibleUserId,
    collaboratorIds: collaborators.filter((c) => c.taskId === row.id).map((c) => c.userId),
    durationDays: row.durationDays,
    estimatedEffortMinutes: row.estimatedEffortMinutes,
    scheduleMode: row.scheduleMode as TaskModel['scheduleMode'],
    fixedStart: row.fixedStart,
    notBefore: row.notBefore,
    deadline: row.deadline,
    actualStart: row.actualStart,
    actualFinish: row.actualFinish,
    remainingDurationDays: row.remainingDurationDays,
    remainingAsOf: row.remainingAsOf,
    archived: row.archivedAt !== null,
  };
}
export const AUDIT_FIELDS = [
  'name',
  'description',
  'priority',
  'status',
  'progress',
  'responsibleUserId',
  'durationDays',
  'estimatedEffortMinutes',
  'scheduleMode',
  'fixedStart',
  'notBefore',
  'deadline',
  'actualStart',
  'actualFinish',
  'remainingDurationDays',
  'remainingAsOf',
  'sortKey',
  'parentId',
] as const;
export function createTaskService(
  db: Database,
  context: { orgId: string; actorId: string; correlationId: string },
  clock: () => number,
  policy: TaskPolicy,
  logic: TaskLogic,
) {
  const { orgId, actorId, correlationId } = Object.freeze({ ...context }),
    evidenceContext = { orgId, actor: { type: 'user' as const, userId: actorId }, correlationId };
  async function run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      await recordFailedEvidence(
        db,
        evidenceContext,
        {
          action:
            error instanceof TaskServiceError ? 'task.operation.denied' : 'task.operation.failed',
          targetType: 'organization',
          targetId: orgId,
        },
        error instanceof TaskServiceError ? 'DENY' : 'ERROR',
      );
      throw error;
    }
  }
  async function state(tx: Tx, projectId: string, lock = false) {
    const query = tx
      .select(columns)
      .from(task)
      .where(eq(task.projectId, projectId))
      .orderBy(sql`${task.sortKey} COLLATE "C"`, task.id);
    const rows = await (lock ? query.for('update') : query);
    const collaborators = await tx
      .select({ taskId: taskCollaborator.taskId, userId: taskCollaborator.userId })
      .from(taskCollaborator)
      .where(eq(taskCollaborator.projectId, projectId))
      .orderBy(taskCollaborator.userId);
    return { rows, models: rows.map((row) => model(row, collaborators)) };
  }
  function readable(
    snapshot: Awaited<ReturnType<typeof loadAuthorizationSnapshot>>,
    projectId: string,
  ) {
    if (!policy.canRead(snapshot, actorId, projectId, clock())) fail(404, 'NOT_FOUND');
  }
  function output(row: TaskRow, t: TaskModel) {
    return {
      ...t,
      computedStart: row.computedStart,
      computedEndExclusive: row.computedEndExclusive,
      revision: row.revision,
    };
  }
  const read = <T>(fn: (tx: Tx) => Promise<T>) =>
    run(() => db.transaction(fn, { isolationLevel: 'repeatable read', accessMode: 'read only' }));
  async function mutate(
    projectId: string,
    expectedRevision: number,
    operation: Extract<TaskOperation, { type: 'patch' | 'move' }>,
  ) {
    return run(() =>
      db.transaction(async (tx) => {
        const org = (
          await tx
            .select({ id: organization.id })
            .from(organization)
            .where(eq(organization.id, orgId))
            .for('no key update')
        )[0];
        if (!org) fail(404, 'NOT_FOUND');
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
        let snapshot = await loadAuthorizationSnapshot(tx, orgId);
        readable(snapshot, projectId);
        if (!p) fail(404, 'NOT_FOUND');
        const current = await state(tx, projectId, true),
          target = current.models.find((t) => t.id === operation.id);
        if (!target) fail(404, 'NOT_FOUND');
        const fields = operation.type === 'patch' ? Object.keys(operation.patch) : [];
        const decision = policy.decide(
          snapshot,
          actorId,
          { ...target, projectId },
          fields,
          operation.type === 'move',
          clock(),
        );
        if (!decision.allowed)
          fail(decision.status, decision.status === 404 ? 'NOT_FOUND' : 'FORBIDDEN');
        validRevision(expectedRevision);
        validRevision(p.revision);
        if (p.revision !== expectedRevision) fail(409, 'REVISION_CONFLICT');
        const references =
          operation.type === 'patch'
            ? [
                ...(operation.patch.responsibleUserId ? [operation.patch.responsibleUserId] : []),
                ...(operation.patch.collaboratorIds ?? []),
              ]
            : [];
        const referenceChange =
          operation.type === 'patch' &&
          ('responsibleUserId' in operation.patch || 'collaboratorIds' in operation.patch);
        const lockedReferences = referenceChange
          ? [
              ...references,
              ...target.collaboratorIds,
              ...(target.responsibleUserId ? [target.responsibleUserId] : []),
            ]
          : references;
        for (const id of [...new Set(lockedReferences)].sort())
          await tx
            .select({ id: user.id })
            .from(user)
            .where(and(eq(user.id, id), eq(user.orgId, orgId)))
            .for('update');
        if (references.length) {
          snapshot = await loadAuthorizationSnapshot(tx, orgId);
          for (const id of references)
            if (!policy.canRead(snapshot, id, projectId, clock())) fail(422, 'INVALID_TASK_USER');
        }
        const version = (
          await tx
            .select({ timezone: calendarVersion.timezone })
            .from(calendarVersion)
            .innerJoin(calendar, eq(calendarVersion.calendarId, calendar.id))
            .where(and(eq(calendarVersion.id, p.calendarVersionId), eq(calendar.orgId, orgId)))
        )[0];
        if (!version) fail(422, 'INVALID_CALENDAR');
        const effect = logic.apply(
          current.models,
          operation,
          logic.today(clock(), version.timezone),
        );
        if (effect.requiresPreview) fail(422, 'PLAN_PREVIEW_REQUIRED');
        if (!effect.changedIds.length)
          return { projectId, taskId: operation.id, revision: p.revision };
        const next = p.revision + 1;
        await carryProjectConflicts(tx, projectId, p.revision, next);
        for (const id of effect.changedIds) {
          const before = current.models.find((t) => t.id === id),
            after = effect.tasks.find((t) => t.id === id),
            row = current.rows.find((t) => t.id === id);
          if (!before || !after || !row) fail(422, 'PLAN_PREVIEW_REQUIRED');
          validRevision(row.revision);
          await tx
            .update(task)
            .set({
              name: after.name,
              description: after.description,
              priority: after.priority,
              status: after.status,
              progress: after.progress,
              responsibleUserId: after.responsibleUserId,
              durationDays: after.durationDays,
              estimatedEffortMinutes: after.estimatedEffortMinutes,
              scheduleMode: after.scheduleMode,
              fixedStart: after.fixedStart,
              notBefore: after.notBefore,
              deadline: after.deadline,
              actualStart: after.actualStart,
              actualFinish: after.actualFinish,
              remainingDurationDays: after.remainingDurationDays,
              remainingAsOf: after.remainingAsOf,
              parentId: after.parentId,
              sortKey: after.sortKey,
              revision: row.revision + 1,
              updatedAt: new Date(clock()),
            })
            .where(and(eq(task.id, id), eq(task.projectId, projectId)));
          const diff: { field: string; before?: unknown; after?: unknown }[] = AUDIT_FIELDS.filter(
            (field) => before[field] !== after[field],
          ).map((field) => ({ field, before: before[field], after: after[field] }));
          if (JSON.stringify(before.collaboratorIds) !== JSON.stringify(after.collaboratorIds)) {
            await tx
              .delete(taskCollaborator)
              .where(
                and(eq(taskCollaborator.projectId, projectId), eq(taskCollaborator.taskId, id)),
              );
            if (after.collaboratorIds.length)
              await tx
                .insert(taskCollaborator)
                .values(after.collaboratorIds.map((userId) => ({ projectId, taskId: id, userId })));
            diff.push({ field: 'collaboratorIds' });
            for (const userId of before.collaboratorIds.filter(
              (x) => !after.collaboratorIds.includes(x),
            ))
              diff.push({ field: 'userId', before: userId, after: null });
            for (const userId of after.collaboratorIds.filter(
              (x) => !before.collaboratorIds.includes(x),
            ))
              diff.push({ field: 'userId', before: null, after: userId });
          }
          const assigned = (t: TaskModel, id: string) =>
            t.responsibleUserId === id || t.collaboratorIds.includes(id);
          const affected = new Set([
            ...before.collaboratorIds,
            ...after.collaboratorIds,
            ...(before.responsibleUserId ? [before.responsibleUserId] : []),
            ...(after.responsibleUserId ? [after.responsibleUserId] : []),
          ]);
          for (const userId of affected) {
            if (
              assigned(before, userId) !== assigned(after, userId) &&
              snapshot.projectMembers.some(
                (m) => m.projectId === projectId && m.userId === userId && m.role === 'member',
              )
            )
              await tx
                .update(session)
                .set({ revokedAt: new Date(clock()) })
                .where(and(eq(session.userId, userId), isNull(session.revokedAt)));
          }
          await appendMutationEvidence(tx, evidenceContext, {
            action: operation.type === 'move' ? 'task.reordered' : 'task.updated',
            targetType: 'task',
            targetId: id,
            projectId,
            revision: next,
            diff,
            payload: { changedIds: effect.changedIds, revision: next },
          });
        }
        await tx.update(project).set({ revision: next }).where(eq(project.id, projectId));
        return { projectId, taskId: operation.id, revision: next };
      }),
    );
  }
  return {
    list: (projectId: string) =>
      read(async (tx) => {
        const snapshot = await loadAuthorizationSnapshot(tx, orgId);
        readable(snapshot, projectId);
        const p = (
          await tx
            .select({ revision: project.revision })
            .from(project)
            .where(and(eq(project.id, projectId), eq(project.orgId, orgId)))
        )[0];
        if (!p) fail(404, 'NOT_FOUND');
        const data = await state(tx, projectId);
        return {
          projectId,
          revision: p.revision,
          conflicts: await tx
            .select({
              dependencyId: scheduleConflict.dependencyId,
              successorId: scheduleConflict.successorId,
              kind: scheduleConflict.kind,
              requiredDate: scheduleConflict.requiredDate,
              actualDate: scheduleConflict.actualDate,
              deficitDays: scheduleConflict.deficitDays,
              acknowledged: sql<boolean>`${scheduleConflict.acknowledgedBy} IS NOT NULL AND ${scheduleConflict.acknowledgedAt} IS NOT NULL`,
            })
            .from(scheduleConflict)
            .where(
              and(
                eq(scheduleConflict.projectId, projectId),
                eq(scheduleConflict.revision, p.revision),
              ),
            )
            .orderBy(scheduleConflict.dependencyId),
          tasks: logic
            .order(data.models)
            .filter((t) => !t.archived)
            .map((t) =>
              output(
                data.rows.find((row) => row.id === t.id)!,
                t,
              ),
            ),
        };
      }),
    get: (projectId: string, taskId: string) =>
      read(async (tx) => {
        const snapshot = await loadAuthorizationSnapshot(tx, orgId);
        readable(snapshot, projectId);
        const p = (
          await tx
            .select({ revision: project.revision })
            .from(project)
            .where(and(eq(project.id, projectId), eq(project.orgId, orgId)))
        )[0];
        if (!p) fail(404, 'NOT_FOUND');
        const data = await state(tx, projectId),
          row = data.rows.find((t) => t.id === taskId),
          t = data.models.find((t) => t.id === taskId);
        if (!row || !t) fail(404, 'NOT_FOUND');
        return { projectId, revision: p.revision, task: output(row, t) };
      }),
    patch: (projectId: string, taskId: string, expectedRevision: number, patch: TaskPatch) =>
      mutate(projectId, expectedRevision, { type: 'patch', id: taskId, patch }),
    move: (
      projectId: string,
      taskId: string,
      expectedRevision: number,
      parentId: string | null,
      beforeId: string | null,
    ) => mutate(projectId, expectedRevision, { type: 'move', id: taskId, parentId, beforeId }),
  };
}
