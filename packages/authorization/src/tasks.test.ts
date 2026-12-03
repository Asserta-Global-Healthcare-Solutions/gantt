import { describe, expect, it } from 'vitest';
import type { AuthorizationSnapshot, TaskAuthorizationFacts } from '@asserta/contracts';
import { taskFieldsDecision } from './tasks.ts';
const now = 1800000000000;
function fixture(): AuthorizationSnapshot {
  return {
    users: ['owner', 'manager', 'responsible', 'collaborator', 'other', 'viewer'].map((id) => ({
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
    projectMembers: [
      { projectId: 'p', userId: 'owner', role: 'owner' },
      { projectId: 'p', userId: 'manager', role: 'manager' },
      ...['responsible', 'collaborator', 'other'].map((userId) => ({
        projectId: 'p',
        userId,
        role: 'member',
      })),
      { projectId: 'p', userId: 'viewer', role: 'viewer' },
    ],
    grants: [],
  };
}
const target: TaskAuthorizationFacts = {
  id: 't',
  projectId: 'p',
  archived: false,
  responsibleUserId: 'responsible',
  collaboratorIds: ['collaborator', 'viewer'],
};
describe('P-28 closed field permissions on current server facts', () => {
  for (const actor of ['owner', 'manager', 'responsible', 'collaborator', 'other', 'viewer'])
    for (const field of [
      'status',
      'progress',
      'name',
      'estimatedEffortMinutes',
      'actualStart',
      'collaboratorIds',
    ])
      it(actor + ' editing ' + field, () => {
        const allowed =
          ['owner', 'manager'].includes(actor) ||
          (['responsible', 'collaborator'].includes(actor) &&
            ['status', 'progress'].includes(field));
        expect(taskFieldsDecision(fixture(), actor, target, [field], false, now).allowed).toBe(
          allowed,
        );
      });
  it('viewer remains read-only despite responsibility or collaboration', () => {
    expect(
      taskFieldsDecision(
        fixture(),
        'viewer',
        { ...target, responsibleUserId: 'viewer' },
        ['progress'],
        false,
        now,
      ),
    ).toEqual({ allowed: false, status: 403 });
  });
  it('structural operations require owner/manager even for assigned members', () => {
    for (const actor of ['responsible', 'collaborator'])
      expect(taskFieldsDecision(fixture(), actor, target, [], true, now)).toEqual({
        allowed: false,
        status: 403,
      });
  });
  it('revoked collaboration removes field permission without cached UI state', () => {
    expect(
      taskFieldsDecision(
        fixture(),
        'collaborator',
        { ...target, collaboratorIds: [] },
        ['progress'],
        false,
        now,
      ),
    ).toEqual({ allowed: false, status: 403 });
  });
  it('archived task/project and unknown/forbidden fields deny', () => {
    const s = fixture();
    expect(
      taskFieldsDecision(s, 'owner', { ...target, archived: true }, ['name'], false, now),
    ).toEqual({ allowed: false, status: 403 });
    expect(
      taskFieldsDecision(
        { ...s, projects: s.projects.map((p) => ({ ...p, archivedAt: now })) },
        'owner',
        target,
        ['name'],
        false,
        now,
      ),
    ).toEqual({ allowed: false, status: 403 });
    for (const field of ['computedStart', 'role', 'amount', '__proto__'])
      expect(taskFieldsDecision(s, 'owner', target, [field], false, now)).toEqual({
        allowed: false,
        status: 403,
      });
  });
  it('unknown project or inactive actor returns404', () => {
    const s = fixture();
    expect(
      taskFieldsDecision(s, 'owner', { ...target, projectId: 'missing' }, ['name'], false, now),
    ).toEqual({ allowed: false, status: 404 });
    expect(
      taskFieldsDecision(
        { ...s, users: s.users.map((u) => ({ ...u, active: false })) },
        'owner',
        target,
        ['name'],
        false,
        now,
      ),
    ).toEqual({ allowed: false, status: 404 });
  });
});
