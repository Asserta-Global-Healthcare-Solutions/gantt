/** Evaluacion limitada a platform.admin org para AP-010; nunca concede contenido de proyectos. */
export interface AdminSnapshot {
  users: { id: string; active: boolean }[];
  teams: { id: string }[];
  members: {
    teamId: string;
    userId: string;
    addedBy: string;
    approvedBy: string | null;
    approvalStatus: string;
  }[];
  grants: {
    id: string;
    principalType: string;
    principalId: string;
    capability: string;
    scopeType: string;
    scopeId: string;
    validFrom: Date;
    expiresAt: Date | null;
    revokedAt: Date | null;
    origin: string;
    delegable: boolean;
    derivedFromGrantId: string | null;
    grantedBy: string;
  }[];
}
export function orgAdministratorIds(
  snapshot: AdminSnapshot,
  orgId: string,
  now: number,
): Set<string> {
  if (!Number.isSafeInteger(now)) throw new Error('Invalid authorization clock');
  const active = new Set(snapshot.users.filter((u) => u.active).map((u) => u.id));
  const teams = new Set(snapshot.teams.map((t) => t.id));
  const principalIncludes = (g: AdminSnapshot['grants'][number], userId: string) => {
    if (!active.has(userId)) return false;
    if (g.principalType === 'user') return g.principalId === userId;
    return (
      g.principalType === 'team' &&
      teams.has(g.principalId) &&
      snapshot.members.some(
        (m) =>
          m.teamId === g.principalId &&
          m.userId === userId &&
          m.approvalStatus === 'approved' &&
          m.addedBy !== userId &&
          m.approvedBy !== null &&
          m.approvedBy !== userId &&
          m.approvedBy !== m.addedBy,
      )
    );
  };
  const byId = new Map(snapshot.grants.map((g) => [g.id, g]));
  const valid = (g: AdminSnapshot['grants'][number], visited: Set<string>): boolean => {
    if (
      visited.has(g.id) ||
      g.capability !== 'platform.admin' ||
      g.scopeType !== 'org' ||
      g.scopeId !== orgId ||
      g.origin !== 'standard' ||
      g.revokedAt !== null ||
      !Number.isFinite(g.validFrom.getTime()) ||
      g.validFrom.getTime() > now ||
      (g.expiresAt !== null &&
        (!Number.isFinite(g.expiresAt.getTime()) || g.expiresAt.getTime() <= now))
    )
      return false;
    if (g.derivedFromGrantId === null) return true;
    const parent = byId.get(g.derivedFromGrantId);
    const chain = new Set(visited);
    chain.add(g.id);
    return (
      !!parent && parent.delegable && valid(parent, chain) && principalIncludes(parent, g.grantedBy)
    );
  };
  const result = new Set<string>();
  for (const grant of snapshot.grants)
    if (valid(grant, new Set()))
      for (const userId of active) if (principalIncludes(grant, userId)) result.add(userId);
  return result;
}
