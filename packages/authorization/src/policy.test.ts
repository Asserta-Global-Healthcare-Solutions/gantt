import { describe, expect, it } from 'vitest';
import type { AuthorizationGrant, AuthorizationSnapshot } from '@asserta/contracts';
import { AUTHORIZATION_CAPABILITIES } from '@asserta/contracts';
import { can, canEditProjectPlan, orgAdministratorIds, projectDecision } from './policy.ts';

type Mutable<T> = T extends readonly (infer U)[]
  ? Mutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;
const NOW = 1_800_000_000_000;
const ORG = { type: 'org', id: 'org' };
const PROJECT = { type: 'project', id: 'project' };
function grant(fields: Partial<AuthorizationGrant> = {}): Mutable<AuthorizationGrant> {
  return {
    id: 'grant',
    principalType: 'user',
    principalId: 'alice',
    capability: 'project.read',
    scopeType: 'org',
    scopeId: 'org',
    includesRestricted: false,
    delegable: false,
    derivedFromGrantId: null,
    origin: 'standard',
    grantedBy: 'carol',
    approvedBy: null,
    validFrom: NOW - 1,
    expiresAt: null,
    revokedAt: null,
    ...fields,
  };
}
function fixture(): Mutable<AuthorizationSnapshot> {
  return {
    users: ['alice', 'bob', 'carol', 'dana']
      .map((id) => ({ id, orgId: 'org', active: true }))
      .concat([{ id: 'foreign', orgId: 'other', active: true }]),
    teams: [
      { id: 'team', orgId: 'org' },
      { id: 'second', orgId: 'org' },
      { id: 'foreignteam', orgId: 'other' },
    ],
    teamMembers: [],
    projectMembers: [],
    projects: [
      {
        id: 'project',
        orgId: 'org',
        teamId: 'team',
        visibility: 'standard',
        status: 'activo',
        archivedAt: null,
      },
      {
        id: 'restricted',
        orgId: 'org',
        teamId: 'team',
        visibility: 'restricted',
        status: 'activo',
        archivedAt: null,
      },
      {
        id: 'unrelated',
        orgId: 'org',
        teamId: 'second',
        visibility: 'standard',
        status: 'activo',
        archivedAt: null,
      },
      {
        id: 'unteamed',
        orgId: 'org',
        teamId: null,
        visibility: 'standard',
        status: 'activo',
        archivedAt: null,
      },
      {
        id: 'foreignproject',
        orgId: 'other',
        teamId: 'foreignteam',
        visibility: 'standard',
        status: 'activo',
        archivedAt: null,
      },
    ],
    grants: [],
  };
}
const allowed = (
  s: AuthorizationSnapshot,
  capability = 'project.read',
  scope = PROJECT,
  userId = 'alice',
  now = NOW,
) => can(s, userId, capability, scope, now);
function addMember(s: Mutable<AuthorizationSnapshot>, role = 'owner', projectId = 'project') {
  s.projectMembers.push({ userId: 'alice', projectId, role });
}

describe('RF-13 / ST-01: deny by default, scopes and separation of planes', () => {
  it('only a closed, exact capability authorizes; unknown users/scopes are denied', () => {
    const s = fixture();
    expect(allowed(s)).toBe(false);
    s.grants.push(grant());
    expect(allowed(s)).toBe(true);
    expect(allowed(s, 'project.write')).toBe(false);
    expect(allowed(s, 'project.read', { type: 'global', id: 'org' })).toBe(false);
    expect(allowed(s, 'project.read', { type: 'project', id: 'missing' })).toBe(false);
    expect(allowed(s, 'project.read', PROJECT, 'missing')).toBe(false);
    expect(allowed(s, 'project.read', PROJECT, 'foreign')).toBe(false);
  });
  it('platform.admin grants administration only at its organization', () => {
    const s = fixture();
    s.grants.push(grant({ capability: 'platform.admin' }));
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual(['alice']);
    expect([...orgAdministratorIds(s, 'other', NOW)]).toEqual([]);
    expect(allowed(s, 'platform.admin', ORG)).toBe(true);
    expect(allowed(s, 'platform.admin')).toBe(false);
    for (const capability of AUTHORIZATION_CAPABILITIES.filter((c) => c !== 'platform.admin'))
      expect(allowed(s, capability)).toBe(false);
    expect(canEditProjectPlan(s, 'alice', 'project', NOW)).toBe(false);
  });
  it.each(['owner', 'manager', 'member', 'viewer'])(
    'project role %s has only closed role permissions',
    (role) => {
      const s = fixture();
      addMember(s, role);
      for (const capability of AUTHORIZATION_CAPABILITIES)
        expect(allowed(s, capability), capability).toBe(
          capability === 'project.read' ||
            (capability === 'membership.manage' && ['owner', 'manager'].includes(role)),
        );
      expect(canEditProjectPlan(s, 'alice', 'project', NOW)).toBe(
        ['owner', 'manager'].includes(role),
      );
      expect(allowed(s, 'project.read', { type: 'project', id: 'unrelated' })).toBe(false);
    },
  );
  it('unknown role and duplicate membership do not authorize by array order', () => {
    const s = fixture();
    addMember(s, 'administrator');
    expect(allowed(s)).toBe(false);
    s.projectMembers[0]!.role = 'owner';
    addMember(s, 'viewer');
    expect(allowed(s)).toBe(false);
  });
  it('org scopes descend to local teams/projects but never foreign orgs', () => {
    const s = fixture();
    s.grants.push(grant());
    expect(allowed(s, 'project.read', ORG)).toBe(true);
    expect(allowed(s, 'project.read', { type: 'team', id: 'team' })).toBe(true);
    expect(allowed(s, 'project.read', { type: 'project', id: 'unteamed' })).toBe(true);
    expect(allowed(s, 'project.read', { type: 'project', id: 'foreignproject' })).toBe(false);
    expect(allowed(s, 'project.read', { type: 'org', id: 'other' })).toBe(false);
  });
  it('team scopes descend only to projects currently assigned to that team', () => {
    const s = fixture();
    s.grants.push(grant({ scopeType: 'team', scopeId: 'team' }));
    expect(allowed(s)).toBe(true);
    expect(allowed(s, 'project.read', ORG)).toBe(false);
    expect(allowed(s, 'project.read', { type: 'project', id: 'unrelated' })).toBe(false);
    s.projects[0]!.teamId = 'second';
    expect(allowed(s)).toBe(false);
  });
  it('project scope never widens to another project, team or org', () => {
    const s = fixture();
    s.grants.push(grant({ scopeType: 'project', scopeId: 'project' }));
    expect(allowed(s)).toBe(true);
    expect(allowed(s, 'project.read', { type: 'team', id: 'team' })).toBe(false);
    expect(allowed(s, 'project.read', { type: 'project', id: 'unrelated' })).toBe(false);
  });
  it('restricted projects require explicit inclusion or exact project scope; membership still reads', () => {
    const s = fixture();
    s.grants.push(grant());
    const scope = { type: 'project', id: 'restricted' };
    expect(allowed(s, 'project.read', scope)).toBe(false);
    s.grants[0]!.includesRestricted = true;
    expect(allowed(s, 'project.read', scope)).toBe(true);
    s.grants[0] = grant({ scopeType: 'project', scopeId: 'restricted' });
    expect(allowed(s, 'project.read', scope)).toBe(true);
    s.grants = [];
    addMember(s, 'viewer', 'restricted');
    expect(allowed(s, 'project.read', scope)).toBe(true);
  });
  it('P-13 pending: portfolio permission never infers aggregate access to restricted projects', () => {
    const s = fixture();
    s.grants.push(grant({ capability: 'portfolio.read', includesRestricted: true }));
    expect(allowed(s, 'portfolio.read', { type: 'project', id: 'restricted' })).toBe(false);
    expect(allowed(s, 'portfolio.read')).toBe(true);
    expect(allowed(s)).toBe(false);
  });
  it('an inactive actor immediately loses membership and all grants', () => {
    const s = fixture();
    addMember(s);
    s.grants.push(grant({ capability: 'financial.read' }));
    s.users[0]!.active = false;
    expect(allowed(s)).toBe(false);
    expect(allowed(s, 'financial.read')).toBe(false);
    expect(canEditProjectPlan(s, 'alice', 'project', NOW)).toBe(false);
  });
  it('foreign principals, issuers, approving users, or a foreign project team cannot authorize', () => {
    const s = fixture();
    s.grants.push(grant({ scopeType: 'org', scopeId: 'other' }));
    expect(allowed(s, 'project.read', { type: 'project', id: 'foreignproject' })).toBe(false);
    s.grants[0] = grant({ grantedBy: 'foreign' });
    expect(allowed(s)).toBe(false);
    s.grants[0] = grant({ approvedBy: 'foreign' });
    expect(allowed(s)).toBe(false);
    s.grants[0] = grant();
    s.projects[0]!.teamId = 'foreignteam';
    expect(allowed(s)).toBe(false);
  });
  it('standard project.create must be explicit, not inferred from admin or membership', () => {
    const s = fixture();
    addMember(s);
    s.grants.push(grant({ capability: 'project.create' }));
    expect(allowed(s, 'project.create', ORG)).toBe(true);
    expect(allowed(s, 'project.create')).toBe(false);
  });
});

describe('ST-09: economic fields, project existence and archived read-only decisions', () => {
  it('financial/export capabilities never imply project.read or each other', () => {
    const s = fixture();
    s.grants.push(grant({ capability: 'financial.write' }));
    expect(allowed(s, 'financial.write')).toBe(true);
    expect(allowed(s, 'financial.read')).toBe(false);
    expect(allowed(s)).toBe(false);
    expect(projectDecision(s, 'alice', 'project', 'financial.write', NOW)).toEqual({
      allowed: false,
      status: 404,
    });
    addMember(s, 'viewer');
    expect(projectDecision(s, 'alice', 'project', 'financial.write', NOW)).toEqual({
      allowed: true,
    });
    expect(projectDecision(s, 'alice', 'project', 'financial.read', NOW)).toEqual({
      allowed: false,
      status: 403,
    });
    s.grants[0] = grant({ capability: 'project.export' });
    s.projectMembers = [];
    expect(projectDecision(s, 'alice', 'project', 'project.export', NOW)).toEqual({
      allowed: false,
      status: 404,
    });
  });
  it('inaccessible and absent projects both return 404, a forbidden readable action returns 403', () => {
    const s = fixture();
    expect(projectDecision(s, 'alice', 'project', 'plan.edit', NOW)).toEqual({
      allowed: false,
      status: 404,
    });
    expect(projectDecision(s, 'alice', 'missing', 'project.read', NOW)).toEqual({
      allowed: false,
      status: 404,
    });
    addMember(s, 'member');
    expect(projectDecision(s, 'alice', 'project', 'plan.edit', NOW)).toEqual({
      allowed: false,
      status: 403,
    });
    expect(projectDecision(s, 'alice', 'project', 'project.read', NOW)).toEqual({ allowed: true });
    expect(projectDecision(s, 'alice', 'project', 'unknown', NOW)).toEqual({
      allowed: false,
      status: 403,
    });
  });
  it.each(['status', 'archivedAt'])(
    'archived by %s is read-only even for owner/grants',
    (field) => {
      const s = fixture();
      addMember(s);
      if (field === 'status') s.projects[0]!.status = 'archivado';
      else s.projects[0]!.archivedAt = NOW;
      s.grants.push(
        grant({ capability: 'financial.write' }),
        grant({ id: 'read', capability: 'financial.read' }),
      );
      expect(allowed(s)).toBe(true);
      expect(allowed(s, 'financial.read')).toBe(true);
      expect(allowed(s, 'financial.write')).toBe(false);
      expect(allowed(s, 'membership.manage')).toBe(false);
      expect(canEditProjectPlan(s, 'alice', 'project', NOW)).toBe(false);
      expect(projectDecision(s, 'alice', 'project', 'plan.edit', NOW)).toEqual({
        allowed: false,
        status: 403,
      });
    },
  );
  it.each(['borrador', 'activo', 'en_pausa', 'completado'])(
    'state %s does not invent an editing policy',
    (status) => {
      const s = fixture();
      addMember(s);
      s.projects[0]!.status = status;
      expect(canEditProjectPlan(s, 'alice', 'project', NOW)).toBe(true);
    },
  );
});

describe('vigency, malformed snapshots and no self-assignment', () => {
  it('validFrom is inclusive and expiresAt exclusive', () => {
    const s = fixture();
    s.grants.push(grant({ validFrom: NOW, expiresAt: NOW + 1 }));
    expect(allowed(s)).toBe(true);
    expect(allowed(s, 'project.read', PROJECT, 'alice', NOW - 1)).toBe(false);
    expect(allowed(s, 'project.read', PROJECT, 'alice', NOW + 1)).toBe(false);
  });
  it.each([
    { revokedAt: NOW },
    { revokedAt: NOW + 1 },
    { validFrom: NOW + 1 },
    { validFrom: NaN },
    { expiresAt: NOW },
    { expiresAt: NaN },
    { expiresAt: NOW - 2 },
    { origin: 'unknown' },
    { principalType: 'unknown' },
    { capability: 'project.write' },
    { scopeType: 'unknown' },
    { grantedBy: 'alice' },
    { approvedBy: 'alice' },
    { approvedBy: 'carol' },
  ])('invalid grant %j fails closed', (fields) => {
    const s = fixture();
    s.grants.push(grant(fields));
    expect(allowed(s)).toBe(false);
  });
  it.each([NaN, Infinity, 1.5])(
    'invalid clock %s fails closed without global time fallback',
    (now) => {
      const s = fixture();
      s.grants.push(grant({ capability: 'platform.admin' }));
      addMember(s);
      expect(allowed(s, 'project.read', PROJECT, 'alice', now)).toBe(false);
      expect([...orgAdministratorIds(s, 'org', now)]).toEqual([]);
    },
  );
  it('duplicate IDs and unknown project state/visibility fail closed', () => {
    for (const key of ['users', 'teams', 'projects', 'grants'] as const) {
      const s = fixture();
      s.grants.push(grant());
      if (key === 'users') s.users.push({ ...s.users[0]! });
      if (key === 'teams') s.teams.push({ ...s.teams[0]! });
      if (key === 'projects') s.projects.push({ ...s.projects[0]! });
      if (key === 'grants') s.grants.push({ ...s.grants[0]! });
      expect(allowed(s), key).toBe(false);
    }
    const s = fixture();
    s.grants.push(grant());
    s.projects[0]!.status = 'unknown';
    expect(allowed(s)).toBe(false);
    s.projects[0]!.status = 'activo';
    s.projects[0]!.visibility = 'public';
    expect(allowed(s)).toBe(false);
  });
});

describe('approved teams and delegation chains (AP-010 regression)', () => {
  function teamFixture() {
    const s = fixture();
    s.grants.push(
      grant({ capability: 'platform.admin', principalType: 'team', principalId: 'team' }),
    );
    s.teamMembers.push({
      teamId: 'team',
      userId: 'alice',
      addedBy: 'bob',
      approvedBy: 'dana',
      approvalStatus: 'approved',
    });
    return s;
  }
  it('team principal authorizes only members approved by a distinct third party', () => {
    const s = teamFixture();
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual(['alice']);
    s.teamMembers[0]!.approvalStatus = 'pending';
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
    s.teamMembers[0]!.approvalStatus = 'approved';
    s.teamMembers[0]!.approvedBy = 'bob';
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
    s.teamMembers[0]!.approvedBy = null;
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
    s.teamMembers[0]!.approvedBy = 'alice';
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
    s.teamMembers[0]!.approvedBy = 'dana';
    s.teamMembers[0]!.addedBy = 'alice';
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
  });
  it('team grants cannot be assigned or approved by anyone belonging to their recipient team', () => {
    const s = teamFixture();
    s.teamMembers.push({
      teamId: 'team',
      userId: 'carol',
      addedBy: 'bob',
      approvedBy: 'dana',
      approvalStatus: 'pending',
    });
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
    s.teamMembers.pop();
    s.grants[0]!.approvedBy = 'alice';
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
  });
  it('foreign approvers and duplicate team members cannot activate a grant', () => {
    const s = teamFixture();
    s.teamMembers[0]!.approvedBy = 'foreign';
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
    s.teamMembers[0]!.approvedBy = 'dana';
    s.teamMembers.push({ ...s.teamMembers[0]! });
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
  });
  it('derived grants require a live delegable parent and a still-authorized granting principal', () => {
    const s = fixture();
    s.grants.push(grant({ capability: 'platform.admin', delegable: true }));
    s.grants.push(
      grant({
        id: 'child',
        principalId: 'bob',
        grantedBy: 'alice',
        capability: 'platform.admin',
        derivedFromGrantId: 'grant',
      }),
    );
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual(['alice', 'bob']);
    s.grants[0]!.delegable = false;
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual(['alice']);
    s.grants[0]!.delegable = true;
    s.users[0]!.active = false;
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
  });
  it.each([
    'revoked',
    'expired',
    'future',
    'capability',
    'principal',
    'missing',
    'selfcycle',
    'cycle',
  ])('derived chain rejects %s', (failure) => {
    const s = fixture();
    s.grants.push(grant({ delegable: true }));
    s.grants.push(
      grant({ id: 'child', principalId: 'bob', grantedBy: 'alice', derivedFromGrantId: 'grant' }),
    );
    if (failure === 'revoked') s.grants[0]!.revokedAt = NOW;
    if (failure === 'expired') s.grants[0]!.expiresAt = NOW;
    if (failure === 'future') s.grants[0]!.validFrom = NOW + 1;
    if (failure === 'capability') s.grants[0]!.capability = 'financial.read';
    if (failure === 'principal') s.grants[0]!.principalId = 'dana';
    if (failure === 'missing') s.grants[1]!.derivedFromGrantId = 'absent';
    if (failure === 'selfcycle') s.grants[1]!.derivedFromGrantId = 'child';
    if (failure === 'cycle') s.grants[0]!.derivedFromGrantId = 'child';
    expect(allowed(s, 'project.read', PROJECT, 'bob')).toBe(false);
  });
  it('delegation cannot widen scope or includesRestricted', () => {
    const s = fixture();
    s.grants.push(grant({ scopeType: 'team', scopeId: 'team', delegable: true }));
    s.grants.push(
      grant({
        id: 'child',
        principalId: 'bob',
        grantedBy: 'alice',
        derivedFromGrantId: 'grant',
        scopeType: 'project',
        scopeId: 'project',
      }),
    );
    expect(allowed(s, 'project.read', PROJECT, 'bob')).toBe(true);
    s.grants[1]!.scopeType = 'org';
    s.grants[1]!.scopeId = 'org';
    expect(allowed(s, 'project.read', PROJECT, 'bob')).toBe(false);
    s.grants[1]!.scopeType = 'project';
    s.grants[1]!.scopeId = 'unrelated';
    expect(allowed(s, 'project.read', { type: 'project', id: 'unrelated' }, 'bob')).toBe(false);
    s.grants[1]!.scopeId = 'restricted';
    expect(allowed(s, 'project.read', { type: 'project', id: 'restricted' }, 'bob')).toBe(false);
    s.grants[1]!.includesRestricted = true;
    expect(allowed(s, 'project.read', { type: 'project', id: 'restricted' }, 'bob')).toBe(false);
    s.grants[0]!.includesRestricted = true;
    expect(allowed(s, 'project.read', { type: 'project', id: 'restricted' }, 'bob')).toBe(true);
  });
  it('loss of approved membership in the parent team immediately disables descendants', () => {
    const s = teamFixture();
    s.grants[0]!.delegable = true;
    s.grants.push(
      grant({
        id: 'child',
        capability: 'platform.admin',
        principalId: 'bob',
        grantedBy: 'alice',
        derivedFromGrantId: 'grant',
      }),
    );
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual(['alice', 'bob']);
    s.teamMembers = [];
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual([]);
  });
  it('input permutations cannot change effective permission or admin ordering', () => {
    const s = fixture();
    s.grants.push(
      grant({ capability: 'platform.admin' }),
      grant({ id: 'second', principalId: 'bob', capability: 'platform.admin' }),
    );
    const original = JSON.stringify(s);
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual(['alice', 'bob']);
    expect(JSON.stringify(s)).toBe(original);
    s.grants.reverse();
    s.users.reverse();
    s.projects.reverse();
    s.teams.reverse();
    expect([...orgAdministratorIds(s, 'org', NOW)]).toEqual(['alice', 'bob']);
  });
});

describe('break-glass structural enforcement only; AP-011b creates/approves grants', () => {
  function glass() {
    const s = fixture();
    addMember(s, 'owner');
    s.projectMembers[0]!.userId = 'dana';
    s.grants.push(
      grant({
        origin: 'break_glass',
        scopeType: 'project',
        scopeId: 'project',
        approvedBy: 'dana',
        expiresAt: NOW + 1,
      }),
    );
    return s;
  }
  it('valid bounded third-party approved grant reads but does not create membership', () => {
    const s = glass();
    expect(allowed(s)).toBe(true);
    expect(canEditProjectPlan(s, 'alice', 'project', NOW)).toBe(false);
  });
  it.each([
    'approval',
    'duration',
    'missing-expiry',
    'scope',
    'approver-capability',
    'approver-active',
  ])('rejects invalid %s', (failure) => {
    const s = glass();
    if (failure === 'approval') s.grants[0]!.approvedBy = null;
    if (failure === 'duration') s.grants[0]!.expiresAt = NOW + 72 * 60 * 60 * 1000;
    if (failure === 'missing-expiry') s.grants[0]!.expiresAt = null;
    if (failure === 'scope') {
      s.grants[0]!.scopeType = 'org';
      s.grants[0]!.scopeId = 'org';
    }
    if (failure === 'approver-capability') s.projectMembers = [];
    if (failure === 'approver-active') s.users.find((u) => u.id === 'dana')!.active = false;
    expect(allowed(s)).toBe(false);
  });
});
