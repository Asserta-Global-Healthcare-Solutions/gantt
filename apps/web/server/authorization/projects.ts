import { can, projectDecision } from '@asserta/authorization';
import { loadAuthorizationSnapshot } from '@asserta/database/auth';
import type { createDb } from '@asserta/database/auth';
type Reader = Pick<ReturnType<typeof createDb>, 'execute'>;
type Action = Parameters<typeof projectDecision>[3];
export class ProjectAuthorizationError extends Error {
  readonly code: 'NOT_FOUND' | 'FORBIDDEN';
  constructor(readonly status: 403 | 404) {
    super(status === 404 ? 'NOT_FOUND' : 'FORBIDDEN');
    this.code = status === 404 ? 'NOT_FOUND' : 'FORBIDDEN';
    this.name = 'ProjectAuthorizationError';
  }
}
/** Componer con identidad de sesion y lector transaccional del servidor; nunca con snapshot/actor de JSON. */
export function createProjectAuthorization(
  db: Reader,
  identity: { userId: string; orgId: string },
  clock: () => number,
) {
  const { userId, orgId } = Object.freeze({ ...identity });
  return {
    async requireProject(projectId: string, action: Action = 'project.read') {
      const snapshot = await loadAuthorizationSnapshot(db, orgId);
      const decision = projectDecision(snapshot, userId, projectId, action, clock());
      if (!decision.allowed) throw new ProjectAuthorizationError(decision.status);
    },
    async requireTask(taskId: string, action: Action = 'project.read') {
      const snapshot = await loadAuthorizationSnapshot(db, orgId, taskId);
      const projectId = snapshot.taskProjects.find((task) => task.taskId === taskId)?.projectId;
      const decision = projectDecision(snapshot, userId, projectId ?? '', action, clock());
      if (!decision.allowed) throw new ProjectAuthorizationError(decision.status);
    },
    /** Carga separada: sin financial.read no se consulta ni incorpora la proyeccion economica. */
    async readProjectView<TPublic, TEconomic>(
      projectId: string,
      loadPublic: () => Promise<TPublic>,
      loadEconomic: () => Promise<TEconomic>,
    ): Promise<{ data: TPublic; economic?: TEconomic }> {
      const snapshot = await loadAuthorizationSnapshot(db, orgId),
        now = clock();
      const decision = projectDecision(snapshot, userId, projectId, 'project.read', now);
      if (!decision.allowed) throw new ProjectAuthorizationError(decision.status);
      const data = await loadPublic();
      if (!can(snapshot, userId, 'financial.read', { type: 'project', id: projectId }, now))
        return { data };
      return { data, economic: await loadEconomic() };
    },
  };
}
