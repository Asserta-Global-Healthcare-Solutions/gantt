/** RF-13 / ADR-004: server-owned authorization facts, never a client permission DTO. */
export const AUTHORIZATION_CAPABILITIES = [
  'platform.admin',
  'project.create',
  'project.read',
  'portfolio.read',
  'resource.capacity.read',
  'financial.read',
  'financial.write',
  'project.export',
  'audit.read',
  'integration.manage',
  'time.approve',
  'membership.manage',
] as const;
export type AuthorizationCapability = (typeof AUTHORIZATION_CAPABILITIES)[number];
export interface AuthorizationScope {
  readonly type: string;
  readonly id: string;
}
export interface AuthorizationUser {
  readonly id: string;
  readonly orgId: string;
  readonly active: boolean;
}
export interface AuthorizationTeam {
  readonly id: string;
  readonly orgId: string;
}
export interface AuthorizationTeamMember {
  readonly teamId: string;
  readonly userId: string;
  readonly addedBy: string;
  readonly approvedBy: string | null;
  readonly approvalStatus: string;
}
export interface AuthorizationProject {
  readonly id: string;
  readonly orgId: string;
  readonly teamId: string | null;
  readonly visibility: string;
  readonly status: string;
  readonly archivedAt: number | null;
}
export interface AuthorizationProjectMember {
  readonly projectId: string;
  readonly userId: string;
  readonly role: string;
}
/** Timestamps are epoch milliseconds. Text enums remain strings so unknown DB values fail closed. */
export interface AuthorizationGrant {
  readonly id: string;
  readonly principalType: string;
  readonly principalId: string;
  readonly capability: string;
  readonly scopeType: string;
  readonly scopeId: string;
  readonly includesRestricted: boolean;
  readonly delegable: boolean;
  readonly derivedFromGrantId: string | null;
  readonly origin: string;
  readonly grantedBy: string;
  readonly approvedBy: string | null;
  readonly validFrom: number;
  readonly expiresAt: number | null;
  readonly revokedAt: number | null;
}
export interface AuthorizationSnapshot {
  readonly users: readonly AuthorizationUser[];
  readonly teams: readonly AuthorizationTeam[];
  readonly teamMembers: readonly AuthorizationTeamMember[];
  readonly projects: readonly AuthorizationProject[];
  readonly projectMembers: readonly AuthorizationProjectMember[];
  readonly grants: readonly AuthorizationGrant[];
}
export type ProjectAuthorizationAction = AuthorizationCapability | 'plan.edit';
export type ProjectAuthorizationDecision =
  { readonly allowed: true } | { readonly allowed: false; readonly status: 403 | 404 };
