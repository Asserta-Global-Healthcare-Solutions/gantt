import { describe, expect, it } from 'vitest';
import { orgAdministratorIds } from './org-administrators.ts';
import type { AdminSnapshot } from './org-administrators.ts';
const now = Date.UTC(2026, 11, 1);
function fixture(): AdminSnapshot {
  return {
    users: [
      { id: 'a', active: true },
      { id: 'b', active: true },
      { id: 'c', active: true },
    ],
    teams: [{ id: 't' }],
    members: [],
    grants: [
      {
        id: 'g',
        principalType: 'user',
        principalId: 'a',
        capability: 'platform.admin',
        scopeType: 'org',
        scopeId: 'org',
        validFrom: new Date(now - 1),
        expiresAt: null,
        revokedAt: null,
        origin: 'standard',
        delegable: true,
        derivedFromGrantId: null,
        grantedBy: 'c',
      },
    ],
  };
}
describe('AP-010: administradores efectivos org, sin permisos de contenido', () => {
  it('reconoce solo destinatario activo de grant org exacto', () => {
    const s = fixture();
    expect([...orgAdministratorIds(s, 'org', now)]).toEqual(['a']);
    expect([...orgAdministratorIds(s, 'other', now)]).toEqual([]);
  });
  for (const field of [
    'revoked',
    'expired',
    'future',
    'inactive',
    'project',
    'content',
    'break_glass',
    'unknown_principal',
  ] as const)
    it('deniega ' + field, () => {
      const s = fixture(),
        g = s.grants[0]!;
      switch (field) {
        case 'revoked':
          g.revokedAt = new Date(now);
          break;
        case 'expired':
          g.expiresAt = new Date(now);
          break;
        case 'future':
          g.validFrom = new Date(now + 1);
          break;
        case 'inactive':
          s.users[0]!.active = false;
          break;
        case 'project':
          g.scopeType = 'project';
          break;
        case 'content':
          g.capability = 'project.read';
          break;
        case 'break_glass':
          g.origin = 'break_glass';
          break;
        case 'unknown_principal':
          g.principalType = 'unknown';
          break;
      }
      expect([...orgAdministratorIds(s, 'org', now)]).toEqual([]);
    });
  it('equipo exige membresia aprobada por tercero distinto', () => {
    const s = fixture();
    s.grants[0]!.principalType = 'team';
    s.grants[0]!.principalId = 't';
    const m = {
      teamId: 't',
      userId: 'b',
      addedBy: 'a',
      approvedBy: 'c',
      approvalStatus: 'pending',
    };
    s.members.push(m);
    expect([...orgAdministratorIds(s, 'org', now)]).toEqual([]);
    m.approvalStatus = 'approved';
    expect([...orgAdministratorIds(s, 'org', now)]).toEqual(['b']);
    m.approvedBy = 'a';
    expect([...orgAdministratorIds(s, 'org', now)]).toEqual([]);
  });
  it('delegacion requiere padre vigente/delegable y concedente que conserve pertenencia', () => {
    const s = fixture(),
      parent = s.grants[0]!;
    s.grants.push({
      ...parent,
      id: 'child',
      principalId: 'b',
      grantedBy: 'a',
      derivedFromGrantId: 'g',
    });
    expect([...orgAdministratorIds(s, 'org', now)].sort()).toEqual(['a', 'b']);
    parent.delegable = false;
    expect([...orgAdministratorIds(s, 'org', now)]).toEqual(['a']);
    parent.delegable = true;
    s.users[0]!.active = false;
    expect([...orgAdministratorIds(s, 'org', now)]).toEqual([]);
  });
  it('ciclos y ancestros ausentes fallan cerrados', () => {
    const s = fixture();
    s.grants[0]!.derivedFromGrantId = 'missing';
    expect([...orgAdministratorIds(s, 'org', now)]).toEqual([]);
    s.grants[0]!.derivedFromGrantId = 'g';
    expect([...orgAdministratorIds(s, 'org', now)]).toEqual([]);
  });
  it('rechaza reloj no determinista/invalido', () => {
    expect(() => orgAdministratorIds(fixture(), 'org', NaN)).toThrow();
  });
});
