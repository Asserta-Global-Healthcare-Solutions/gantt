import { carryProjectConflicts } from './revision-conflicts.ts';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type {
  AuthorizationSnapshot,
  MemberChange,
  ProjectCreate,
  ProjectPatch,
  ProjectPolicy,
  ProjectOperation,
} from '@asserta/contracts';
import type { Database } from '../client.ts';
import {
  organization,
  project,
  projectMember,
  user,
  team,
  calendar,
  calendarVersion,
  calendarException,
  task,
  session,
} from '../schema/index.ts';
import { loadAuthorizationSnapshot } from './authorization-snapshot.ts';
import { appendMutationEvidence, recordFailedEvidence } from './mutation-evidence.ts';
import type { EvidenceTransaction } from './mutation-evidence.ts';

type ProjectRow = typeof project.$inferSelect;
type Tx = EvidenceTransaction;
export class ProjectServiceError extends Error {
  constructor(
    readonly status: 403 | 404 | 409 | 422,
    readonly code: string,
  ) {
    super(code);
    this.name = 'ProjectServiceError';
  }
}
function fail(status: 403 | 404 | 409 | 422, code: string): never {
  throw new ProjectServiceError(status, code);
}
export type CalendarStartPolicy = (
  version: {
    weekdayMinutes: readonly number[];
    exceptions: readonly { date: string; minutes: number }[];
  },
  start: string,
  deadline: string | null,
) => boolean;
function revision(value: number) {
  if (!Number.isSafeInteger(value) || value < 1 || value >= Number.MAX_SAFE_INTEGER)
    fail(422, 'INVALID_REVISION');
}
function view(row: ProjectRow) {
  const { createdXid: _createdXid, ...result } = row;
  void _createdXid;
  return result;
}
export function createProjectService(
  db: Database,
  context: { orgId: string; actorId: string; correlationId: string },
  clock: () => number,
  policy: ProjectPolicy,
  validStart: CalendarStartPolicy,
) {
  const { orgId, actorId, correlationId } = Object.freeze({ ...context });
  const evidenceContext = {
    orgId,
    actor: { type: 'user' as const, userId: actorId },
    correlationId,
  };
  const scope = (id: string) => ({ type: 'project', id });
  async function failed<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      const cause = error instanceof Error ? error.cause : null;
      const failure =
        cause && typeof cause === 'object' && 'code' in cause && cause.code === '23505'
          ? new ProjectServiceError(409, 'PROJECT_CONFLICT')
          : error;
      await recordFailedEvidence(
        db,
        evidenceContext,
        {
          action:
            failure instanceof ProjectServiceError
              ? 'project.operation.denied'
              : 'project.operation.failed',
          targetType: 'organization',
          targetId: orgId,
        },
        failure instanceof ProjectServiceError ? 'DENY' : 'ERROR',
      );
      throw failure;
    }
  }
  async function orgLock(tx: Tx) {
    if (
      !(
        await tx
          .select({ id: organization.id })
          .from(organization)
          .where(eq(organization.id, orgId))
          .for('no key update')
      ).length
    )
      fail(404, 'NOT_FOUND');
    await tx
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.id, actorId), eq(user.orgId, orgId)))
      .for('update');
    await tx.execute(sql`select set_config('app.actor_id',${actorId},true)`);
  }
  function requireDecision(
    snapshot: AuthorizationSnapshot,
    id: string,
    operation: ProjectOperation,
    targetId?: string,
    role?: MemberChange['role'],
  ) {
    const result = policy.decide(snapshot, actorId, id, operation, clock(), targetId, role);
    if (!result.allowed) fail(result.status, result.status === 404 ? 'NOT_FOUND' : 'FORBIDDEN');
  }
  async function locked(
    tx: Tx,
    id: string,
    expected: number,
    operation: ProjectOperation,
    targetId?: string,
    role?: MemberChange['role'],
  ) {
    revision(expected);
    const row = (
      await tx
        .select()
        .from(project)
        .where(and(eq(project.id, id), eq(project.orgId, orgId)))
        .for('update')
    )[0];
    if (targetId)
      await tx
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.id, targetId), eq(user.orgId, orgId)))
        .for('update');
    const snapshot = await loadAuthorizationSnapshot(tx, orgId);
    requireDecision(snapshot, id, operation, targetId, role);
    if (!row) fail(404, 'NOT_FOUND');
    if (row.revision !== expected) fail(409, 'REVISION_CONFLICT');
    revision(row.revision);
    return { row, snapshot };
  }
  async function validateReferences(
    tx: Tx,
    data: Pick<ProjectRow, 'teamId' | 'calendarVersionId' | 'startDate' | 'deadline'>,
  ) {
    if (
      data.teamId &&
      !(
        await tx
          .select({ id: team.id })
          .from(team)
          .where(and(eq(team.id, data.teamId), eq(team.orgId, orgId)))
      ).length
    )
      fail(422, 'INVALID_REFERENCE');
    const version = (
      await tx
        .select({ id: calendarVersion.id, weekdayMinutes: calendarVersion.weekdayMinutes })
        .from(calendarVersion)
        .innerJoin(calendar, eq(calendarVersion.calendarId, calendar.id))
        .where(and(eq(calendarVersion.id, data.calendarVersionId), eq(calendar.orgId, orgId)))
    )[0];
    if (!version) fail(422, 'INVALID_REFERENCE');
    const exceptions = await tx
      .select({ date: calendarException.date, minutes: calendarException.availableMinutes })
      .from(calendarException)
      .where(eq(calendarException.calendarVersionId, version.id));
    if (!validStart({ ...version, exceptions }, data.startDate, data.deadline))
      fail(422, 'INVALID_PROJECT_DATES');
  }
  async function event(
    tx: Tx,
    row: ProjectRow,
    action: string,
    diff: unknown,
    changedIds: string[] = [row.id],
    targetType = 'project',
    targetId = row.id,
  ) {
    await appendMutationEvidence(tx, evidenceContext, {
      action,
      targetType,
      targetId,
      projectId: row.id,
      revision: row.revision,
      diff,
      payload: { changedIds, revision: row.revision },
    });
  }
  async function revokeMemberSessions(tx: Tx, userId: string) {
    await tx
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.id, userId), eq(user.orgId, orgId)))
      .for('update');
    await tx
      .update(session)
      .set({ revokedAt: new Date(clock()) })
      .where(and(eq(session.userId, userId), isNull(session.revokedAt)));
  }
  async function bump(tx: Tx, row: ProjectRow) {
    const next = (
      await tx
        .update(project)
        .set({ revision: row.revision + 1 })
        .where(eq(project.id, row.id))
        .returning()
    )[0];
    if (!next) fail(409, 'REVISION_CONFLICT');
    await carryProjectConflicts(tx, row.id, row.revision, next.revision);
    return next;
  }
  const read = <T>(fn: (tx: Tx, s: AuthorizationSnapshot) => Promise<T>) =>
    failed(() =>
      db.transaction(async (tx) => fn(tx, await loadAuthorizationSnapshot(tx, orgId)), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    );
  return {
    list: () =>
      read(async (tx, s) => {
        const ids = s.projects
          .filter((p) => policy.can(s, actorId, 'project.read', scope(p.id), clock()))
          .map((p) => p.id);
        if (!ids.length) return [];
        return (
          await tx
            .select()
            .from(project)
            .where(and(eq(project.orgId, orgId), inArray(project.id, ids)))
            .orderBy(project.code, project.id)
        ).map(view);
      }),
    get: (id: string) =>
      read(async (tx, s) => {
        if (!policy.can(s, actorId, 'project.read', scope(id), clock())) fail(404, 'NOT_FOUND');
        const row = (
          await tx
            .select()
            .from(project)
            .where(and(eq(project.id, id), eq(project.orgId, orgId)))
        )[0];
        if (!row) fail(404, 'NOT_FOUND');
        return view(row);
      }),
    members: (id: string) =>
      read(async (tx, s) => {
        requireDecision(s, id, 'members');
        return tx
          .select({
            userId: projectMember.userId,
            role: projectMember.role,
            displayName: user.displayName,
          })
          .from(projectMember)
          .innerJoin(user, eq(projectMember.userId, user.id))
          .where(and(eq(projectMember.projectId, id), eq(user.orgId, orgId)))
          .orderBy(projectMember.userId);
      }),
    create: (input: ProjectCreate) =>
      failed(() =>
        db.transaction(async (tx) => {
          await orgLock(tx);
          const s = await loadAuthorizationSnapshot(tx, orgId);
          const requested = input.teamId
            ? { type: 'team', id: input.teamId }
            : { type: 'org', id: orgId };
          if (!policy.can(s, actorId, 'project.create', requested, clock())) fail(403, 'FORBIDDEN');
          await validateReferences(tx, {
            ...input,
            teamId: input.teamId ?? null,
            deadline: input.deadline ?? null,
          });
          const row = (
            await tx
              .insert(project)
              .values({ ...input, orgId, createdBy: actorId, revision: 1 })
              .returning()
          )[0]!;
          await tx.insert(projectMember).values({
            projectId: row.id,
            userId: actorId,
            role: 'owner',
            origin: 'project_creation',
            addedBy: actorId,
            updatedBy: actorId,
          });
          await event(tx, row, 'project.created', [
            { field: 'name' },
            { field: 'code' },
            { field: 'clientLabel' },
            { field: 'teamId', after: row.teamId },
            { field: 'deadline', after: row.deadline },
            { field: 'status', after: row.status },
            { field: 'visibility', after: row.visibility },
            { field: 'calendarVersionId', after: row.calendarVersionId },
            { field: 'startDate', after: row.startDate },
          ]);
          return view(row);
        }),
      ),
    patch: (id: string, input: ProjectPatch) =>
      failed(() =>
        db.transaction(async (tx) => {
          await orgLock(tx);
          const { row, snapshot } = await locked(tx, id, input.expectedRevision, 'edit');
          const access =
            (input.visibility !== undefined && input.visibility !== row.visibility) ||
            (input.teamId !== undefined && input.teamId !== row.teamId);
          if (access) {
            requireDecision(snapshot, id, 'access');
            if (input.confirmAccessChange !== true)
              fail(422, 'ACCESS_CHANGE_CONFIRMATION_REQUIRED');
          }
          const {
            expectedRevision: _expected,
            confirmAccessChange: _confirmation,
            ...changes
          } = input;
          void _expected;
          void _confirmation;
          const next = { ...row, ...changes, revision: row.revision + 1 };
          await validateReferences(tx, next);
          if (next.calendarVersionId !== row.calendarVersionId) fail(422, 'PLAN_PREVIEW_REQUIRED');
          if (
            (next.startDate !== row.startDate || next.deadline !== row.deadline) &&
            (await tx.select({ id: task.id }).from(task).where(eq(task.projectId, id)).limit(1))
              .length
          )
            fail(422, 'PLAN_PREVIEW_REQUIRED');
          const updated = (
            await tx
              .update(project)
              .set({ ...changes, revision: next.revision })
              .where(eq(project.id, id))
              .returning()
          )[0]!;
          const diff = Object.keys(changes)
            .filter((key) => row[key as keyof ProjectRow] !== next[key as keyof ProjectRow])
            .map((field) => ({
              field,
              before: row[field as keyof ProjectRow],
              after: next[field as keyof ProjectRow],
            }));
          await carryProjectConflicts(tx, id, row.revision, updated.revision);
          await event(tx, updated, 'project.updated', diff);
          return view(updated);
        }),
      ),
    setArchived: (
      id: string,
      expectedRevision: number,
      archived: boolean,
      restoreStatus?: 'borrador' | 'activo' | 'en_pausa' | 'completado',
    ) =>
      failed(() =>
        db.transaction(async (tx) => {
          await orgLock(tx);
          const { row } = await locked(tx, id, expectedRevision, archived ? 'archive' : 'restore');
          if (!archived && row.status === 'archivado' && !restoreStatus)
            fail(422, 'RESTORE_STATUS_REQUIRED');
          const updated = (
            await tx
              .update(project)
              .set({
                status: archived ? row.status : (restoreStatus ?? row.status),
                archivedAt: archived ? new Date(clock()) : null,
                revision: row.revision + 1,
              })
              .where(eq(project.id, id))
              .returning()
          )[0]!;
          await carryProjectConflicts(tx, id, row.revision, updated.revision);
          await event(tx, updated, archived ? 'project.archived' : 'project.restored', [
            { field: 'archivedAt' },
            { field: 'status', before: row.status, after: updated.status },
          ]);
          return view(updated);
        }),
      ),
    changeMember: (id: string, input: MemberChange, remove = false) =>
      failed(() =>
        db.transaction(async (tx) => {
          await orgLock(tx);
          const { row, snapshot } = await locked(
            tx,
            id,
            input.expectedRevision,
            remove ? 'member.remove' : 'member.upsert',
            input.userId,
            input.role,
          );
          const existing = (
            await tx
              .select()
              .from(projectMember)
              .where(and(eq(projectMember.projectId, id), eq(projectMember.userId, input.userId)))
          )[0];
          const next = await bump(tx, row);
          if (remove) {
            const assigned = await tx
              .select({ id: task.id, revision: task.revision })
              .from(task)
              .where(and(eq(task.projectId, id), eq(task.responsibleUserId, input.userId)))
              .for('update');
            if (assigned.length) {
              if (!input.responsibleReplacement) fail(422, 'RESPONSIBLE_CHOICE_REQUIRED');
              const replacement = input.responsibleReplacement.userId;
              if (replacement !== null)
                await tx
                  .select({ id: user.id })
                  .from(user)
                  .where(and(eq(user.id, replacement), eq(user.orgId, orgId)))
                  .for('update');
              const replacementSnapshot = await loadAuthorizationSnapshot(tx, orgId);
              if (
                replacement === input.userId ||
                (replacement !== null &&
                  !policy.can(replacementSnapshot, replacement, 'project.read', scope(id), clock()))
              )
                fail(422, 'INVALID_RESPONSIBLE');
              for (const assignedTask of assigned) {
                revision(assignedTask.revision);
                await tx
                  .update(task)
                  .set({
                    responsibleUserId: replacement,
                    revision: sql`${task.revision}+1`,
                    updatedAt: new Date(clock()),
                  })
                  .where(eq(task.id, assignedTask.id));
                await event(
                  tx,
                  next,
                  'task.responsible.changed',
                  [{ field: 'responsibleUserId', before: input.userId, after: replacement }],
                  [assignedTask.id],
                  'task',
                  assignedTask.id,
                );
              }
            }
            await tx
              .delete(projectMember)
              .where(and(eq(projectMember.projectId, id), eq(projectMember.userId, input.userId)));
          } else {
            if (!input.role) fail(422, 'INVALID_ROLE');
            const admin = policy.can(
              snapshot,
              input.userId,
              'platform.admin',
              { type: 'org', id: orgId },
              clock(),
            );
            const owner = snapshot.projectMembers.some(
              (m) => m.projectId === id && m.userId === actorId && m.role === 'owner',
            );
            const approvedBy = row.visibility === 'restricted' && admin && owner ? actorId : null;
            if (existing)
              await tx
                .update(projectMember)
                .set({ role: input.role, approvedBy })
                .where(
                  and(eq(projectMember.projectId, id), eq(projectMember.userId, input.userId)),
                );
            else
              await tx.insert(projectMember).values({
                projectId: id,
                userId: input.userId,
                role: input.role,
                origin: 'membership_grant',
                addedBy: actorId,
                updatedBy: actorId,
                approvedBy,
              });
          }
          await revokeMemberSessions(tx, input.userId);
          await event(tx, next, remove ? 'project.member.removed' : 'project.member.changed', [
            { field: 'userId', after: input.userId },
            { field: 'role', before: existing?.role ?? null, after: remove ? null : input.role },
          ]);
          return { id, revision: next.revision };
        }),
      ),
    transferOwnership: (id: string, input: { userId: string; expectedRevision: number }) =>
      failed(() =>
        db.transaction(async (tx) => {
          await orgLock(tx);
          const { row } = await locked(
            tx,
            id,
            input.expectedRevision,
            'ownership.transfer',
            input.userId,
          );
          const existing = (
            await tx
              .select()
              .from(projectMember)
              .where(and(eq(projectMember.projectId, id), eq(projectMember.userId, input.userId)))
          )[0];
          if (existing)
            await tx
              .update(projectMember)
              .set({ role: 'owner', origin: 'ownership_transfer', approvedBy: actorId })
              .where(and(eq(projectMember.projectId, id), eq(projectMember.userId, input.userId)));
          else
            await tx.insert(projectMember).values({
              projectId: id,
              userId: input.userId,
              role: 'owner',
              origin: 'ownership_transfer',
              addedBy: actorId,
              updatedBy: actorId,
              approvedBy: actorId,
            });
          const next = await bump(tx, row);
          await revokeMemberSessions(tx, input.userId);
          await event(tx, next, 'project.ownership.transferred', [
            { field: 'userId', after: input.userId },
            { field: 'role', before: existing?.role ?? null, after: 'owner' },
          ]);
          return { id, revision: next.revision };
        }),
      ),
  };
}
