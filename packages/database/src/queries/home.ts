import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { AuthorizationSnapshot, HomeDashboard, HomeTask, PlanState } from '@asserta/contracts';
import type { Database } from '../client.ts';
import { loadAuthorizationSnapshot } from './authorization-snapshot.ts';
import { columns, model } from './tasks.ts';
import {
  organization,
  user,
  project,
  task,
  taskCollaborator,
  taskDependency,
  calendarVersion,
  calendarException,
  scheduleConflict,
} from '../schema/index.ts';
export class HomeServiceError extends Error {
  constructor(
    readonly status: 401 | 400,
    readonly code: string,
  ) {
    super(code);
    this.name = 'HomeServiceError';
  }
}
export interface HomeLogic {
  can(
    snapshot: AuthorizationSnapshot,
    actorId: string,
    capability: string,
    scope: { type: string; id: string },
    now: number,
  ): boolean;
  today(instant: number, zone: string): string;
  projectRows(
    state: PlanState,
    now: number,
  ): { id: string; finish: string; today: string; within14Days: boolean }[] | null;
}
export function createHomeService(
  db: Database,
  context: { orgId: string; actorId: string },
  clock: () => number,
  logic: HomeLogic,
) {
  const { orgId, actorId } = Object.freeze({ ...context });
  return {
    get: async (query: { q: string; status: 'open' | 'all' | 'completada' }) =>
      db.transaction(
        async (tx) => {
          if (
            typeof query.q !== 'string' ||
            query.q.length > 120 ||
            !['open', 'all', 'completada'].includes(query.status)
          )
            throw new HomeServiceError(400, 'INVALID_REQUEST');
          const now = clock(),
            auth = await loadAuthorizationSnapshot(tx, orgId),
            actor = auth.users.find((u) => u.id === actorId && u.orgId === orgId && u.active);
          if (!actor) throw new HomeServiceError(401, 'UNAUTHENTICATED');
          const profile = (
            await tx
              .select({ id: user.id, displayName: user.displayName })
              .from(user)
              .where(and(eq(user.id, actorId), eq(user.orgId, orgId)))
          )[0];
          const org = (
            await tx
              .select({ timezone: organization.timezone })
              .from(organization)
              .where(eq(organization.id, orgId))
          )[0];
          if (!profile || !org) throw new HomeServiceError(401, 'UNAUTHENTICATED');
          const permitted = auth.projects
            .filter(
              (p) =>
                p.orgId === orgId &&
                logic.can(auth, actorId, 'project.read', { type: 'project', id: p.id }, now),
            )
            .map((p) => p.id);
          const output: HomeDashboard = {
            user: profile,
            today: logic.today(now, org.timezone),
            access: {
              platformAdmin: logic.can(
                auth,
                actorId,
                'platform.admin',
                { type: 'org', id: orgId },
                now,
              ),
              canCreateProject: logic.can(
                auth,
                actorId,
                'project.create',
                { type: 'org', id: orgId },
                now,
              ),
              canReadAudit: logic.can(auth, actorId, 'audit.read', { type: 'org', id: orgId }, now),
            },
            counts: { open: 0, overdue: 0, conflicts: 0, milestones: 0 },
            tasks: [],
            milestones: [],
            conflicts: [],
            projects: [],
            invalidPlanProjects: 0,
            totalMatching: 0,
            hasMore: false,
          };
          if (!permitted.length) return output;
          const projects = await tx
            .select()
            .from(project)
            .where(and(eq(project.orgId, orgId), inArray(project.id, permitted)))
            .orderBy(desc(project.createdAt), project.id);
          const rows = await tx
            .select(columns)
            .from(task)
            .where(inArray(task.projectId, permitted));
          const collaborators = await tx
            .select({ taskId: taskCollaborator.taskId, userId: taskCollaborator.userId })
            .from(taskCollaborator)
            .where(inArray(taskCollaborator.projectId, permitted));
          const dependencies = await tx
            .select()
            .from(taskDependency)
            .where(inArray(taskDependency.projectId, permitted));
          const conflicts = await tx
            .select({
              projectId: scheduleConflict.projectId,
              revision: scheduleConflict.revision,
              taskId: scheduleConflict.successorId,
              dependencyId: scheduleConflict.dependencyId,
              kind: scheduleConflict.kind,
              requiredDate: scheduleConflict.requiredDate,
              actualDate: scheduleConflict.actualDate,
              deficitDays: scheduleConflict.deficitDays,
              acknowledged: sql<boolean>`${scheduleConflict.acknowledgedBy} IS NOT NULL AND ${scheduleConflict.acknowledgedAt} IS NOT NULL`,
            })
            .from(scheduleConflict)
            .innerJoin(
              project,
              and(
                eq(project.id, scheduleConflict.projectId),
                eq(project.revision, scheduleConflict.revision),
              ),
            )
            .where(and(eq(project.orgId, orgId), inArray(scheduleConflict.projectId, permitted)));
          const versions = await tx
            .select()
            .from(calendarVersion)
            .where(
              inArray(calendarVersion.id, [...new Set(projects.map((p) => p.calendarVersionId))]),
            );
          const exceptions = await tx
            .select()
            .from(calendarException)
            .where(
              inArray(
                calendarException.calendarVersionId,
                versions.map((v) => v.id),
              ),
            );
          const allMine: HomeTask[] = [];
          for (const p of projects) {
            output.projects.push({
              id: p.id,
              code: p.code,
              name: p.name,
              visibility: p.visibility,
              status: p.archivedAt !== null ? 'archivado' : p.status,
              startDate: p.startDate,
              createdAt: p.createdAt.toISOString(),
            });
            if (p.archivedAt !== null || p.status === 'archivado') continue;
            const version = versions.find((v) => v.id === p.calendarVersionId),
              models = rows.filter((t) => t.projectId === p.id).map((t) => model(t, collaborators));
            if (!version) {
              output.invalidPlanProjects++;
              continue;
            }
            const projected = logic.projectRows(
              {
                project: {
                  startDate: p.startDate,
                  deadline: p.deadline,
                  calendarVersionId: p.calendarVersionId,
                },
                calendar: {
                  timezone: version.timezone,
                  weekdayMinutes: version.weekdayMinutes,
                  exceptions: exceptions
                    .filter((e) => e.calendarVersionId === version.id)
                    .map((e) => ({ date: e.date, minutes: e.availableMinutes })),
                },
                tasks: models,
                dependencies: dependencies
                  .filter((d) => d.projectId === p.id)
                  .map((d) => ({
                    id: d.id,
                    predecessorId: d.predecessorId,
                    successorId: d.successorId,
                    type: d.type as 'FS' | 'SS' | 'FF' | 'SF',
                    lagDays: d.lagDays,
                    archived: d.archivedAt !== null,
                  })),
                previousConflicts: [],
              },
              now,
            );
            if (projected === null) {
              output.invalidPlanProjects++;
              continue;
            }
            for (const date of projected) {
              const t = models.find((t) => t.id === date.id);
              if (!t || t.archived || t.kind === 'group') continue;
              const assigned =
                t.responsibleUserId === actorId || t.collaboratorIds.includes(actorId);
              const row = {
                id: t.id,
                projectId: p.id,
                projectCode: p.code,
                projectName: p.name,
                name: t.name,
                kind: t.kind,
                status: t.status,
                priority: t.priority,
                progress: t.progress,
                finish: date.finish,
                today: date.today,
                overdue: t.status !== 'completada' && date.finish < date.today,
              };
              if (t.kind === 'milestone' && t.status !== 'completada' && date.within14Days)
                output.milestones.push(row);
              if (!assigned) continue;
              allMine.push({
                ...row,
                relation: t.responsibleUserId === actorId ? 'responsable' : 'colaborador',
              });
              for (const c of conflicts.filter(
                (c) => c.projectId === p.id && c.revision === p.revision && c.taskId === t.id,
              ))
                output.conflicts.push({
                  taskId: t.id,
                  projectId: p.id,
                  projectCode: p.code,
                  taskName: t.name,
                  dependencyId: c.dependencyId,
                  kind: c.kind,
                  requiredDate: c.requiredDate,
                  actualDate: c.actualDate,
                  deficitDays: c.deficitDays,
                  acknowledged: c.acknowledged,
                });
            }
          }
          const compare = (a: { finish: string; id: string }, b: { finish: string; id: string }) =>
            a.finish < b.finish
              ? -1
              : a.finish > b.finish
                ? 1
                : a.id < b.id
                  ? -1
                  : a.id > b.id
                    ? 1
                    : 0;
          allMine.sort(compare);
          output.milestones.sort(compare);
          output.counts = {
            open: allMine.filter((t) => t.status !== 'completada').length,
            overdue: allMine.filter((t) => t.overdue).length,
            conflicts: output.conflicts.length,
            milestones: output.milestones.length,
          };
          const q = query.q.trim().toLocaleLowerCase('es');
          const matching = allMine.filter(
            (t) =>
              (query.status === 'all' ||
                (query.status === 'open' && t.status !== 'completada') ||
                query.status === t.status) &&
              (!q ||
                [t.name, t.projectName, t.projectCode].some((v) =>
                  v.toLocaleLowerCase('es').includes(q),
                )),
          );
          output.totalMatching = matching.length;
          output.tasks = matching.slice(0, 100);
          output.hasMore = matching.length > 100;
          output.projects = output.projects.slice(0, 50);
          output.milestones = output.milestones.slice(0, 20);
          output.conflicts = output.conflicts.slice(0, 30);
          return output;
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      ),
  };
}
