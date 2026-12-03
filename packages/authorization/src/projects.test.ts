import { describe, expect, it } from 'vitest';
import type { AuthorizationSnapshot, ProjectOperation, ProjectRole } from '@asserta/contracts';
import { projectOperationDecision } from './projects.ts';
const now = 1800000000000;
function fixture(): AuthorizationSnapshot {
  return {
    users: ['owner', 'manager', 'member', 'viewer', 'new', 'admin'].map((id) => ({
      id,
      orgId: 'org',
      active: true,
    })),
    teams: [],
    teamMembers: [],
    projects: [
      {
        id: 'p',
        orgId: 'org',
        teamId: null,
        visibility: 'restricted',
        status: 'activo',
        archivedAt: null,
      },
    ],
    projectMembers: ['owner', 'manager', 'member', 'viewer'].map((role) => ({
      projectId: 'p',
      userId: role,
      role,
    })),
    grants: [],
  };
}
const decide = (
  s: AuthorizationSnapshot,
  actor: string,
  operation: ProjectOperation,
  target?: string,
  role?: ProjectRole,
) => projectOperationDecision(s, actor, 'p', operation, now, target, role);
describe('AP-013 closed project and membership policy', () => {
  for (const actor of ['owner', 'manager', 'member', 'viewer']) {
    it(actor + ' reads membership, only owner/manager mutate metadata', () => {
      const s = fixture();
      expect(decide(s, actor, 'members')).toEqual({ allowed: true });
      expect(decide(s, actor, 'edit').allowed).toBe(['owner', 'manager'].includes(actor));
      expect(decide(s, actor, 'access').allowed).toBe(actor === 'owner');
    });
    it(actor + ' cannot change its own membership or transfer to itself', () => {
      for (const op of ['member.upsert', 'member.remove', 'ownership.transfer'] as const)
        expect(decide(fixture(), actor, op, actor, 'viewer')).toEqual({
          allowed: false,
          status: 403,
        });
    });
  }
  for (const actor of ['owner', 'manager'])
    for (const role of ['owner', 'manager', 'member', 'viewer'] as const)
      it(actor + ' assigning ' + role + ' follows closed hierarchy', () => {
        expect(decide(fixture(), actor, 'member.upsert', 'new', role).allowed).toBe(
          role !== 'owner' && (actor === 'owner' || role === 'member' || role === 'viewer'),
        );
      });
  it('owners and equal managers cannot be removed or demoted', () => {
    for (const actor of ['owner', 'manager'])
      for (const target of actor === 'owner' ? ['owner'] : ['owner', 'manager'])
        for (const op of ['member.remove', 'member.upsert'] as const)
          expect(decide(fixture(), actor, op, target, 'viewer')).toEqual({
            allowed: false,
            status: 403,
          });
  });
  it('archive only permits reads and explicit restoration; no member changes', () => {
    const s = fixture();
    const archived = { ...s, projects: s.projects.map((p) => ({ ...p, archivedAt: now })) };
    for (const op of ['edit', 'archive', 'access', 'member.upsert', 'ownership.transfer'] as const)
      expect(decide(archived, 'owner', op, 'new', 'viewer')).toEqual({
        allowed: false,
        status: 403,
      });
    expect(decide(archived, 'owner', 'restore')).toEqual({ allowed: true });
    expect(decide(archived, 'viewer', 'restore')).toEqual({ allowed: false, status: 403 });
  });
  it('unknown/inactive actors or inaccessible project fail404', () => {
    expect(decide(fixture(), 'new', 'members')).toEqual({ allowed: false, status: 404 });
    const s = fixture();
    expect(
      decide({ ...s, users: s.users.map((u) => ({ ...u, active: false })) }, 'owner', 'edit'),
    ).toEqual({ allowed: false, status: 404 });
    expect(projectOperationDecision(s, 'owner', 'missing', 'edit', now)).toEqual({
      allowed: false,
      status: 404,
    });
  });
  it('unknown role and duplicate own facts fail closed', () => {
    const s = fixture();
    expect(decide(s, 'owner', 'member.upsert', 'new', 'invalid' as ProjectRole)).toEqual({
      allowed: false,
      status: 403,
    });
    const duplicate = {
      ...s,
      projectMembers: [...s.projectMembers, { projectId: 'p', userId: 'owner', role: 'owner' }],
    };
    expect(decide(duplicate, 'owner', 'edit').allowed).toBe(false);
  });
  it('only explicit owner operation creates another owner', () => {
    expect(decide(fixture(), 'owner', 'ownership.transfer', 'new')).toEqual({ allowed: true });
    expect(decide(fixture(), 'manager', 'ownership.transfer', 'new')).toEqual({
      allowed: false,
      status: 403,
    });
  });
});
