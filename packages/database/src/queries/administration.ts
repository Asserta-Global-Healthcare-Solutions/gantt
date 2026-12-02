import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import type { Database } from '../client.ts';
import {
  accessGrant,
  auditEvent,
  organization,
  outboxEvent,
  project,
  projectMember,
  session,
  team,
  teamMember,
  user,
} from '../schema/index.ts';
import { orgAdministratorIds } from './org-administrators.ts';

export class AdministrationError extends Error {
  constructor(
    public readonly code:
      | 'FORBIDDEN'
      | 'NOT_FOUND'
      | 'LAST_ADMIN'
      | 'LAST_OWNER'
      | 'SELF_MEMBERSHIP'
      | 'TEAM_HAS_GRANTS'
      | 'TEAM_NAME_CONFLICT',
  ) {
    super(code);
    this.name = 'AdministrationError';
  }
}
export interface AdministrationContext {
  orgId: string;
  actorId: string;
  correlationId: string;
}
/** No recibe un booleano isAdmin del cliente: revalida identidad/grants bajo bloqueo de organizacion. */
export function createAdministrationService(
  db: Database,
  context: AdministrationContext,
  clock: () => number,
) {
  const { orgId, actorId, correlationId } = Object.freeze({ ...context });
  type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
  async function snapshot(tx: Transaction) {
    const users = await tx
      .select({ id: user.id, active: user.active })
      .from(user)
      .where(eq(user.orgId, orgId));
    const teams = await tx.select({ id: team.id }).from(team).where(eq(team.orgId, orgId));
    const members = await tx
      .select({
        teamId: teamMember.teamId,
        userId: teamMember.userId,
        addedBy: teamMember.addedBy,
        approvedBy: teamMember.approvedBy,
        approvalStatus: teamMember.approvalStatus,
      })
      .from(teamMember)
      .innerJoin(team, eq(team.id, teamMember.teamId))
      .where(eq(team.orgId, orgId));
    // Incluye ancestros de grants derivados; el evaluador solo acepta scope org exacto.
    const grants = await tx
      .select()
      .from(accessGrant)
      .where(and(eq(accessGrant.scopeType, 'org'), eq(accessGrant.scopeId, orgId)));
    return { users, teams, members, grants };
  }
  async function event(tx: Transaction, action: string, targetType: string, targetId: string) {
    const actor = (
      await tx
        .select()
        .from(user)
        .where(and(eq(user.id, actorId), eq(user.orgId, orgId)))
    )[0];
    if (!actor?.active) throw new AdministrationError('FORBIDDEN');
    await tx.insert(auditEvent).values({
      orgId,
      actorType: 'user',
      actorId,
      actorTid: actor.tid,
      actorOid: actor.oid,
      action,
      targetType,
      targetId,
      outcome: 'ALLOW',
      correlationId,
    });
    await tx.insert(outboxEvent).values({
      orgId,
      eventType: action,
      aggregateType: targetType,
      aggregateId: targetId,
      correlationId,
    });
  }
  async function revoke(tx: Transaction, userId: string, now: number) {
    await tx
      .update(session)
      .set({ revokedAt: new Date(now) })
      .where(and(eq(session.userId, userId), isNull(session.revokedAt)));
  }
  async function run<T>(
    operation: (tx: Transaction, now: number, tenant: string) => Promise<T>,
  ): Promise<T> {
    return db
      .transaction(async (tx) => {
        const org = (
          await tx.select().from(organization).where(eq(organization.id, orgId)).for('update')
        )[0];
        const now = clock();
        if (
          !org ||
          !Number.isSafeInteger(now) ||
          !orgAdministratorIds(await snapshot(tx), orgId, now).has(actorId)
        )
          throw new AdministrationError('FORBIDDEN');
        await tx.execute(sql`select set_config('app.actor_id', ${actorId}, true)`);
        const result = await operation(tx, now, org.entraTenantId);
        if (orgAdministratorIds(await snapshot(tx), orgId, now).size === 0)
          throw new AdministrationError('LAST_ADMIN');
        return result;
      })
      .catch(async (error: unknown) => {
        const cause = error instanceof Error ? error.cause : null;
        if (
          typeof cause === 'object' &&
          cause !== null &&
          'code' in cause &&
          cause.code === '23505' &&
          'constraint' in cause &&
          cause.constraint === 'team_org_name_uq'
        )
          error = new AdministrationError('TEAM_NAME_CONFLICT');
        const actor = (
          await db
            .select()
            .from(user)
            .where(and(eq(user.id, actorId), eq(user.orgId, orgId)))
        )[0];
        await db.insert(auditEvent).values({
          orgId,
          actorType: actor ? 'user' : 'system',
          actorId: actor?.id ?? null,
          actorTid: actor?.tid ?? null,
          actorOid: actor?.oid ?? null,
          action:
            error instanceof AdministrationError
              ? 'admin.operation.denied'
              : 'admin.operation.failed',
          targetType: 'organization',
          targetId: orgId,
          outcome: error instanceof AdministrationError ? 'DENY' : 'ERROR',
          correlationId,
        });
        throw error;
      });
  }
  async function localUser(tx: Transaction, userId: string) {
    const target = (
      await tx
        .select()
        .from(user)
        .where(and(eq(user.id, userId), eq(user.orgId, orgId)))
        .for('update')
    )[0];
    if (!target) throw new AdministrationError('NOT_FOUND');
    return target;
  }
  return {
    listUsers: () =>
      run(async (tx) =>
        tx
          .select({
            id: user.id,
            tid: user.tid,
            oid: user.oid,
            displayName: user.displayName,
            upn: user.upn,
            active: user.active,
          })
          .from(user)
          .where(eq(user.orgId, orgId)),
      ),
    upsertUser: (input: { oid: string; displayName: string; upn: string }) =>
      run(async (tx, now, tenant) => {
        const existing = (
          await tx
            .select()
            .from(user)
            .where(and(eq(user.tid, tenant), eq(user.oid, input.oid)))
            .for('update')
        )[0];
        if (existing && existing.orgId !== orgId) throw new AdministrationError('FORBIDDEN');
        const profile = { displayName: input.displayName, upn: input.upn };
        const changed = existing
          ? (
              await tx
                .update(user)
                .set(profile)
                .where(eq(user.id, existing.id))
                .returning({ id: user.id })
            )[0]
          : (
              await tx
                .insert(user)
                .values({ orgId, tid: tenant, oid: input.oid, ...profile })
                .returning({ id: user.id })
            )[0];
        if (!changed) throw new Error('User write failed');
        if (existing) await revoke(tx, existing.id, now);
        await event(tx, existing ? 'admin.user.updated' : 'admin.user.created', 'user', changed.id);
        return changed;
      }),
    setUserActive: (userId: string, active: boolean) =>
      run(async (tx, now) => {
        const target = await localUser(tx, userId);
        if (!active) {
          const owned = await tx
            .select({ id: project.id })
            .from(project)
            .innerJoin(projectMember, eq(projectMember.projectId, project.id))
            .where(
              and(
                eq(project.orgId, orgId),
                eq(projectMember.userId, userId),
                eq(projectMember.role, 'owner'),
              ),
            )
            .orderBy(project.id);
          for (const candidate of owned) {
            await tx
              .select({ id: project.id })
              .from(project)
              .where(eq(project.id, candidate.id))
              .for('update');
            const replacements = await tx
              .select({ id: user.id })
              .from(projectMember)
              .innerJoin(user, eq(user.id, projectMember.userId))
              .where(
                and(
                  eq(projectMember.projectId, candidate.id),
                  eq(projectMember.role, 'owner'),
                  eq(user.active, true),
                  ne(user.id, userId),
                ),
              );
            if (replacements.length === 0) throw new AdministrationError('LAST_OWNER');
          }
        }
        // Autorrevocacion permitida solo si queda otro admin; el actor se atribuye antes de la baja.
        await event(tx, active ? 'admin.user.enabled' : 'admin.user.disabled', 'user', target.id);
        await tx.update(user).set({ active, lastGraphCheckAt: null }).where(eq(user.id, target.id));
        await revoke(tx, target.id, now);
        return { id: target.id, active };
      }),
    revokeUserSessions: (userId: string) =>
      run(async (tx, now) => {
        await localUser(tx, userId);
        await revoke(tx, userId, now);
        await event(tx, 'admin.user.sessions_revoked', 'user', userId);
      }),
    listTeams: () => run(async (tx) => tx.select().from(team).where(eq(team.orgId, orgId))),
    createTeam: (name: string) =>
      run(async (tx) => {
        const row = (await tx.insert(team).values({ orgId, name }).returning({ id: team.id }))[0];
        if (!row) throw new Error('Team write failed');
        await event(tx, 'admin.team.created', 'team', row.id);
        return row;
      }),
    renameTeam: (teamId: string, name: string) =>
      run(async (tx) => {
        const row = (
          await tx
            .update(team)
            .set({ name })
            .where(and(eq(team.id, teamId), eq(team.orgId, orgId)))
            .returning({ id: team.id })
        )[0];
        if (!row) throw new AdministrationError('NOT_FOUND');
        await event(tx, 'admin.team.renamed', 'team', teamId);
        return row;
      }),
    // Membresias con grants pertenecen al flujo de segundo aprobador de AP-011b/AP-013.
    // Hasta disponer de ese evaluador no se permite ampliar privilegios indirectamente.
    addTeamMember: (teamId: string, userId: string) =>
      run(async (tx, now) => {
        if (userId === actorId) throw new AdministrationError('SELF_MEMBERSHIP');
        await localUser(tx, userId);
        if (
          !(
            await tx
              .select()
              .from(team)
              .where(and(eq(team.id, teamId), eq(team.orgId, orgId)))
              .for('update')
          )[0]
        )
          throw new AdministrationError('NOT_FOUND');
        const grants = await tx
          .select({ id: accessGrant.id })
          .from(accessGrant)
          .where(
            and(
              eq(accessGrant.principalType, 'team'),
              eq(accessGrant.principalId, teamId),
              isNull(accessGrant.revokedAt),
            ),
          );
        if (grants.length > 0) throw new AdministrationError('TEAM_HAS_GRANTS');
        await tx
          .insert(teamMember)
          .values({
            teamId,
            userId,
            addedBy: actorId,
            approvalStatus: 'approved',
            approvedBy: null,
          })
          .onConflictDoNothing();
        await revoke(tx, userId, now);
        await event(tx, 'admin.team.member_added', 'team', teamId);
      }),
    removeTeamMember: (teamId: string, userId: string) =>
      run(async (tx, now) => {
        if (userId === actorId) throw new AdministrationError('SELF_MEMBERSHIP');
        await localUser(tx, userId);
        if (
          !(
            await tx
              .select()
              .from(team)
              .where(and(eq(team.id, teamId), eq(team.orgId, orgId)))
              .for('update')
          )[0]
        )
          throw new AdministrationError('NOT_FOUND');
        await tx
          .delete(teamMember)
          .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, userId)));
        await revoke(tx, userId, now);
        await event(tx, 'admin.team.member_removed', 'team', teamId);
      }),
  };
}
