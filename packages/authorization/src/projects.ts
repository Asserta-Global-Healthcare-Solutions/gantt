import type {
  AuthorizationSnapshot,
  ProjectOperation,
  ProjectRole,
  ProjectAuthorizationDecision,
} from '@asserta/contracts';
import { can } from './policy.ts';

/** EP-12: closed membership policy; no membership route grants exceptional capabilities. */
export function projectOperationDecision(
  snapshot: AuthorizationSnapshot,
  actorId: string,
  projectId: string,
  operation: ProjectOperation,
  now: number,
  targetId?: string,
  desiredRole?: ProjectRole,
): ProjectAuthorizationDecision {
  const scope = { type: 'project', id: projectId };
  if (!can(snapshot, actorId, 'project.read', scope, now)) return { allowed: false, status: 404 };
  const deny = { allowed: false, status: 403 } as const;
  const project = snapshot.projects.find((p) => p.id === projectId);
  const ownRows = snapshot.projectMembers.filter(
    (m) => m.projectId === projectId && m.userId === actorId,
  );
  const own = ownRows.length === 1 ? ownRows[0]?.role : undefined;
  if (operation === 'members') return { allowed: true };
  if (own !== 'owner' && own !== 'manager') return deny;
  if (operation === 'restore')
    return project?.archivedAt !== null || project?.status === 'archivado'
      ? { allowed: true }
      : deny;
  if (project?.archivedAt !== null || project?.status === 'archivado') return deny;
  if (operation === 'edit' || operation === 'archive') return { allowed: true };
  if (operation === 'access') return own === 'owner' ? { allowed: true } : deny;
  if (!targetId || actorId === targetId || !can(snapshot, actorId, 'membership.manage', scope, now))
    return deny;
  const target = snapshot.users.find((u) => u.id === targetId && u.orgId === project?.orgId);
  if (!target) return deny;
  const targetRows = snapshot.projectMembers.filter(
    (m) => m.projectId === projectId && m.userId === targetId,
  );
  if (targetRows.length > 1) return deny;
  const current = targetRows[0]?.role;
  if (operation === 'ownership.transfer')
    return own === 'owner' && target.active && current !== 'owner' ? { allowed: true } : deny;
  if (operation !== 'member.upsert' && operation !== 'member.remove') return deny;
  if (current === 'owner' || (own === 'manager' && current === 'manager')) return deny;
  if (operation === 'member.remove') return current ? { allowed: true } : deny;
  if (!target.active || !desiredRole || !['manager', 'member', 'viewer'].includes(desiredRole))
    return deny;
  if (own === 'manager' && desiredRole !== 'member' && desiredRole !== 'viewer') return deny;
  if (
    project?.visibility === 'restricted' &&
    own !== 'owner' &&
    can(snapshot, targetId, 'platform.admin', { type: 'org', id: project.orgId }, now)
  )
    return deny;
  return { allowed: true };
}
