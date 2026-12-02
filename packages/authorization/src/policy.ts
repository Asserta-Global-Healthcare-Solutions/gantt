import { AUTHORIZATION_CAPABILITIES } from '@asserta/contracts';
import type {
  AuthorizationGrant,
  AuthorizationProject,
  AuthorizationScope,
  AuthorizationSnapshot,
  ProjectAuthorizationDecision,
} from '@asserta/contracts';

const CAPABILITIES: ReadonlySet<string> = new Set(AUTHORIZATION_CAPABILITIES);
const ROLES = new Set(['owner', 'manager', 'member', 'viewer']);
const STATUSES = new Set(['borrador', 'activo', 'en_pausa', 'completado', 'archivado']);
const READ_ONLY = new Set([
  'project.read',
  'portfolio.read',
  'resource.capacity.read',
  'financial.read',
  'project.export',
  'audit.read',
]);
const time = (value: number): boolean => Number.isSafeInteger(value);
const archived = (project: AuthorizationProject): boolean =>
  project.archivedAt !== null || project.status === 'archivado';

/** Duplicate keys cannot choose a more permissive row by array order. */
function uniqueIndex<T extends { readonly id: string }>(rows: readonly T[]): Map<string, T> | null {
  const result = new Map<string, T>();
  for (const row of rows) {
    if (!row.id || result.has(row.id)) return null;
    result.set(row.id, row);
  }
  return result;
}

/** One evaluation uses only its supplied snapshot and clock, with no global cache. */
function evaluator(snapshot: AuthorizationSnapshot, now: number) {
  const users = uniqueIndex(snapshot.users);
  const teams = uniqueIndex(snapshot.teams);
  const projects = uniqueIndex(snapshot.projects);
  const grants = uniqueIndex(snapshot.grants);
  const validSnapshot = time(now) && !!users && !!teams && !!projects && !!grants;

  function scopeOrg(scope: AuthorizationScope): string | null {
    if (scope.type === 'org') return scope.id || null;
    if (scope.type === 'team') return teams?.get(scope.id)?.orgId ?? null;
    if (scope.type !== 'project') return null;
    const project = projects?.get(scope.id);
    if (
      !project ||
      !STATUSES.has(project.status) ||
      !['standard', 'restricted'].includes(project.visibility) ||
      (project.archivedAt !== null && !time(project.archivedAt)) ||
      (project.teamId !== null && teams?.get(project.teamId)?.orgId !== project.orgId)
    )
      return null;
    return project.orgId;
  }

  function covers(outer: AuthorizationScope, inner: AuthorizationScope): boolean {
    const orgId = scopeOrg(outer);
    if (orgId === null || scopeOrg(inner) !== orgId) return false;
    if (outer.type === 'org') return true;
    if (outer.type === inner.type) return outer.id === inner.id;
    return (
      outer.type === 'team' &&
      inner.type === 'project' &&
      projects?.get(inner.id)?.teamId === outer.id
    );
  }

  function teamIncludes(teamId: string, userId: string, orgId: string): boolean {
    if (teams?.get(teamId)?.orgId !== orgId || users?.get(userId)?.orgId !== orgId) return false;
    const rows = snapshot.teamMembers.filter((m) => m.teamId === teamId && m.userId === userId);
    const member = rows.length === 1 ? rows[0] : undefined;
    return (
      !!member &&
      member.approvalStatus === 'approved' &&
      member.addedBy !== userId &&
      member.approvedBy !== null &&
      member.approvedBy !== userId &&
      member.approvedBy !== member.addedBy &&
      users?.get(member.addedBy)?.orgId === orgId &&
      users.get(member.approvedBy)?.orgId === orgId
    );
  }

  function principalIncludes(grant: AuthorizationGrant, userId: string, orgId: string): boolean {
    const actor = users?.get(userId);
    if (!actor || actor.active !== true || actor.orgId !== orgId) return false;
    if (grant.principalType === 'user') return grant.principalId === userId;
    return grant.principalType === 'team' && teamIncludes(grant.principalId, userId, orgId);
  }

  function memberRole(userId: string, projectId: string): string | null {
    const rows = snapshot.projectMembers.filter(
      (m) => m.projectId === projectId && m.userId === userId,
    );
    return rows.length === 1 && rows[0] && ROLES.has(rows[0].role) ? rows[0].role : null;
  }

  function grantValid(
    grant: AuthorizationGrant,
    orgId: string,
    path: ReadonlySet<string>,
  ): boolean {
    if (
      path.has(grant.id) ||
      !CAPABILITIES.has(grant.capability) ||
      !['user', 'team'].includes(grant.principalType) ||
      !['standard', 'break_glass'].includes(grant.origin) ||
      typeof grant.delegable !== 'boolean' ||
      typeof grant.includesRestricted !== 'boolean' ||
      !time(grant.validFrom) ||
      grant.validFrom > now ||
      grant.revokedAt !== null ||
      (grant.expiresAt !== null &&
        (!time(grant.expiresAt) || grant.expiresAt <= now || grant.expiresAt <= grant.validFrom)) ||
      scopeOrg({ type: grant.scopeType, id: grant.scopeId }) !== orgId ||
      users?.get(grant.grantedBy)?.orgId !== orgId ||
      (grant.approvedBy !== null &&
        (users?.get(grant.approvedBy)?.orgId !== orgId || grant.approvedBy === grant.grantedBy))
    )
      return false;
    if (grant.principalType === 'user') {
      if (
        users?.get(grant.principalId)?.orgId !== orgId ||
        grant.principalId === grant.grantedBy ||
        grant.principalId === grant.approvedBy
      )
        return false;
    } else {
      if (
        teams?.get(grant.principalId)?.orgId !== orgId ||
        snapshot.teamMembers.some(
          (m) =>
            m.teamId === grant.principalId &&
            (m.userId === grant.grantedBy || m.userId === grant.approvedBy),
        )
      )
        return false;
    }
    const chain = new Set(path);
    chain.add(grant.id);
    if (grant.origin === 'break_glass') {
      if (
        grant.scopeType !== 'project' ||
        grant.approvedBy === null ||
        grant.expiresAt === null ||
        grant.expiresAt - grant.validFrom > 72 * 60 * 60 * 1000 ||
        !permission(
          grant.approvedBy,
          grant.capability,
          { type: grant.scopeType, id: grant.scopeId },
          chain,
        )
      )
        return false;
    }
    if (grant.derivedFromGrantId === null) return true;
    const parent = grants?.get(grant.derivedFromGrantId);
    return (
      !!parent &&
      parent.delegable &&
      parent.capability === grant.capability &&
      (!grant.includesRestricted || parent.includesRestricted || parent.scopeType === 'project') &&
      (grant.scopeType !== 'project' ||
        projects?.get(grant.scopeId)?.visibility !== 'restricted' ||
        parent.includesRestricted ||
        parent.scopeType === 'project') &&
      covers(
        { type: parent.scopeType, id: parent.scopeId },
        { type: grant.scopeType, id: grant.scopeId },
      ) &&
      grantValid(parent, orgId, chain) &&
      principalIncludes(parent, grant.grantedBy, orgId)
    );
  }

  function permission(
    userId: string,
    capability: string,
    scope: AuthorizationScope,
    path: ReadonlySet<string>,
  ): boolean {
    if (!validSnapshot || !CAPABILITIES.has(capability)) return false;
    const actor = users?.get(userId);
    const orgId = scopeOrg(scope);
    if (!actor || actor.active !== true || !orgId || actor.orgId !== orgId) return false;
    if (capability === 'platform.admin' && scope.type !== 'org') return false;
    if (capability === 'project.create' && scope.type === 'project') return false;
    const project = scope.type === 'project' ? projects?.get(scope.id) : undefined;
    if (project) {
      if (archived(project) && !READ_ONLY.has(capability)) return false;
      // P-13 is pending: no aggregate access to restricted projects is inferred here.
      if (capability === 'portfolio.read' && project.visibility === 'restricted') return false;
      const role = memberRole(userId, project.id);
      if (capability === 'project.read' && role !== null) return true;
      if (capability === 'membership.manage' && (role === 'owner' || role === 'manager'))
        return true;
    }
    return snapshot.grants.some(
      (grant) =>
        grant.capability === capability &&
        principalIncludes(grant, userId, orgId) &&
        covers({ type: grant.scopeType, id: grant.scopeId }, scope) &&
        (!project ||
          project.visibility !== 'restricted' ||
          grant.includesRestricted ||
          grant.scopeType === 'project') &&
        grantValid(grant, orgId, path),
    );
  }

  return {
    can: (userId: string, capability: string, scope: AuthorizationScope) =>
      permission(userId, capability, scope, new Set()),
    editPlan: (userId: string, projectId: string) => {
      const project = projects?.get(projectId);
      const role = memberRole(userId, projectId);
      return (
        !!project &&
        !archived(project) &&
        (role === 'owner' || role === 'manager') &&
        permission(userId, 'project.read', { type: 'project', id: projectId }, new Set())
      );
    },
  };
}

export function can(
  snapshot: AuthorizationSnapshot,
  userId: string,
  capability: string,
  scope: AuthorizationScope,
  now: number,
): boolean {
  return evaluator(snapshot, now).can(userId, capability, scope);
}
export function canEditProjectPlan(
  snapshot: AuthorizationSnapshot,
  userId: string,
  projectId: string,
  now: number,
): boolean {
  return evaluator(snapshot, now).editPlan(userId, projectId);
}
export function orgAdministratorIds(
  snapshot: AuthorizationSnapshot,
  orgId: string,
  now: number,
): ReadonlySet<string> {
  const policy = evaluator(snapshot, now);
  return new Set(
    snapshot.users
      .filter(
        (u) => u.orgId === orgId && policy.can(u.id, 'platform.admin', { type: 'org', id: orgId }),
      )
      .map((u) => u.id)
      .sort(),
  );
}
export function projectDecision(
  snapshot: AuthorizationSnapshot,
  userId: string,
  projectId: string,
  action: string,
  now: number,
): ProjectAuthorizationDecision {
  const policy = evaluator(snapshot, now);
  const scope = { type: 'project', id: projectId };
  if (!policy.can(userId, 'project.read', scope)) return { allowed: false, status: 404 };
  const allowed =
    action === 'plan.edit' ? policy.editPlan(userId, projectId) : policy.can(userId, action, scope);
  return allowed ? { allowed: true } : { allowed: false, status: 403 };
}
