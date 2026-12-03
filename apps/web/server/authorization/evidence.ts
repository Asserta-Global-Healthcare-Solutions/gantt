import { readProjectSecurityEvidence, readProjectEconomicEvidence } from '@asserta/database/audit';
import { can } from '@asserta/authorization';
import { loadAuthorizationSnapshot } from '@asserta/database/auth';
import type { createDb } from '@asserta/database/auth';
import {
  createProjectAuthorization,
  ProjectAuthorizationError,
} from '../authorization/projects.ts';

/** Internal project readers; HTTP routes/cursors for RF-33 belong to AP-056. */
export function createEvidenceReaders(
  db: ReturnType<typeof createDb>,
  identity: { userId: string; orgId: string },
  clock: () => number,
) {
  const trusted = Object.freeze({ ...identity });
  return {
    readSecurity(projectId: string) {
      return db.transaction(
        async (tx) => {
          const snapshot = await loadAuthorizationSnapshot(tx, trusted.orgId);
          const now = clock();
          const scope = { type: 'project', id: projectId } as const;
          if (!can(snapshot, trusted.userId, 'audit.read', scope, now)) {
            throw new ProjectAuthorizationError(
              can(snapshot, trusted.userId, 'project.read', scope, now) ? 403 : 404,
            );
          }
          return readProjectSecurityEvidence(tx, trusted.orgId, projectId);
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    },
    readEconomic(projectId: string) {
      return db.transaction(
        async (tx) => {
          await createProjectAuthorization(tx, trusted, clock).requireProject(
            projectId,
            'financial.read',
          );
          return readProjectEconomicEvidence(tx, projectId);
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    },
  };
}
