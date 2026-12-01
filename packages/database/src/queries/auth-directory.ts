import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import type { Database } from '../client.ts';
import { authDirectoryState, auditEvent, outboxEvent, session, user } from '../schema/index.ts';

/** Actualiza evidencia Graph y revoca en una unica transaccion; nunca reactiva un perfil local. */
export function createDirectoryRepository(db: Database, correlationId: string) {
  return {
    async read(userId: string) {
      const row = (
        await db
          .select({
            id: user.id,
            oid: user.oid,
            active: user.active,
            lastCheckedAt: user.lastGraphCheckAt,
          })
          .from(user)
          .where(eq(user.id, userId))
      )[0];
      return row ? { ...row, lastCheckedAt: row.lastCheckedAt?.getTime() ?? null } : null;
    },
    async apply(
      userId: string,
      state: { enabled: boolean; userType: 'Member' | 'Guest'; validFromMs: number },
      checkedAt: number,
    ) {
      return db.transaction(async (tx) => {
        const owner = (await tx.select().from(user).where(eq(user.id, userId)).for('update'))[0];
        if (!owner) return { active: false };
        const previous = (
          await tx.select().from(authDirectoryState).where(eq(authDirectoryState.userId, userId))
        )[0];
        const validFromMs = Math.max(
          previous?.sessionsValidFromAt.getTime() ?? 0,
          state.validFromMs,
        );
        await tx
          .insert(authDirectoryState)
          .values({ userId, sessionsValidFromAt: new Date(validFromMs) })
          .onConflictDoUpdate({
            target: authDirectoryState.userId,
            set: { sessionsValidFromAt: new Date(validFromMs) },
          });
        const active = owner.active && state.enabled && state.userType === 'Member';
        await tx
          .update(user)
          .set({
            active,
            lastGraphCheckAt: sql`greatest(${user.lastGraphCheckAt},${new Date(checkedAt)})`,
          })
          .where(eq(user.id, userId));
        const revoked = await tx
          .update(session)
          .set({ revokedAt: new Date(checkedAt) })
          .where(
            and(
              eq(session.userId, userId),
              isNull(session.revokedAt),
              ...(active ? [lt(session.createdAt, new Date(validFromMs))] : []),
            ),
          )
          .returning({ idHash: session.idHash });
        if (
          revoked.length > 0 ||
          active !== owner.active ||
          validFromMs > (previous?.sessionsValidFromAt.getTime() ?? 0)
        ) {
          const action = active
            ? 'auth.directory.sessions_revoked'
            : 'auth.directory.user_disabled';
          await tx.insert(auditEvent).values({
            orgId: owner.orgId,
            actorType: 'system',
            action,
            targetType: 'user',
            targetId: userId,
            outcome: 'ALLOW',
            correlationId,
          });
          await tx.insert(outboxEvent).values({
            orgId: owner.orgId,
            eventType: action,
            aggregateType: 'user',
            aggregateId: userId,
            correlationId,
          });
        }
        return { active };
      });
    },
  };
}
