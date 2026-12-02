import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../client.ts';
import { authDirectoryState, auditEvent, outboxEvent, session, user } from '../schema/index.ts';

interface NewSession {
  idHash: string;
  userId: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
}
/** Contexto de servicio: identidad interna validada, nunca email ni claims aportados por cliente. */
export interface SessionAuditContext {
  readonly actorId: string | null;
  readonly correlationId: string;
}
/** Puerto estructural de SessionService; database no importa de apps/web (A3). */
export function createSessionRepository(db: Database, context: SessionAuditContext) {
  // Captura inmutable: el llamante no puede cambiar atribucion durante una transaccion en curso.
  const { actorId, correlationId } = context;
  type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
  async function writeEvent(
    tx: Transaction,
    target: { id: string; orgId: string },
    action: string,
  ) {
    const actor = actorId ? (await tx.select().from(user).where(eq(user.id, actorId)))[0] : null;
    if (actorId && !actor) throw new Error('Invalid audit actor');
    await tx.insert(auditEvent).values({
      orgId: target.orgId,
      actorType: actor ? 'user' : 'system',
      actorId: actor?.id ?? null,
      actorTid: actor?.tid ?? null,
      actorOid: actor?.oid ?? null,
      action,
      targetType: 'user',
      targetId: target.id,
      outcome: 'ALLOW',
      correlationId,
    });
    await tx.insert(outboxEvent).values({
      orgId: target.orgId,
      eventType: action,
      aggregateType: 'user',
      aggregateId: target.id,
      correlationId,
    });
  }
  return {
    async find(idHash: string) {
      const row = (
        await db
          .select({ state: session, userActive: user.active })
          .from(session)
          .innerJoin(user, eq(user.id, session.userId))
          .where(eq(session.idHash, idHash))
      )[0];
      return row
        ? {
            idHash: row.state.idHash,
            userId: row.state.userId,
            createdAt: row.state.createdAt.getTime(),
            lastSeenAt: row.state.lastSeenAt.getTime(),
            expiresAt: row.state.expiresAt.getTime(),
            revokedAt: row.state.revokedAt?.getTime() ?? null,
            userActive: row.userActive,
          }
        : null;
    },
    async createReplacing(record: NewSession, previousHash: string | null) {
      await db.transaction(async (tx) => {
        const owner = (
          await tx.select().from(user).where(eq(user.id, record.userId)).for('update')
        )[0];
        if (!owner?.active) throw new Error('Session user is not active');
        const directory = (
          await tx
            .select()
            .from(authDirectoryState)
            .where(eq(authDirectoryState.userId, record.userId))
        )[0];
        if (directory && record.createdAt < directory.sessionsValidFromAt.getTime())
          throw new Error('Session authentication precedes directory cutoff');
        if (previousHash)
          await tx
            .update(session)
            .set({ revokedAt: new Date(record.lastSeenAt) })
            .where(and(eq(session.idHash, previousHash), isNull(session.revokedAt)));
        await tx.insert(session).values({
          idHash: record.idHash,
          userId: record.userId,
          createdAt: new Date(record.createdAt),
          lastSeenAt: new Date(record.lastSeenAt),
          expiresAt: new Date(record.expiresAt),
        });
        await writeEvent(tx, owner, 'auth.session.created');
      });
    },
    async touchActive(idHash: string, now: number) {
      const updated = await db
        .update(session)
        .set({ lastSeenAt: sql`greatest(${session.lastSeenAt}, ${new Date(now)})` })
        .where(
          and(
            eq(session.idHash, idHash),
            isNull(session.revokedAt),
            sql`${session.expiresAt} > ${new Date(now)}`,
            sql`exists (select 1 from "user" u where u.id = ${session.userId} and u.active)`,
          ),
        )
        .returning({ idHash: session.idHash });
      return updated.length === 1;
    },
    async revoke(idHash: string, now: number) {
      await db.transaction(async (tx) => {
        const revoked = await tx
          .update(session)
          .set({ revokedAt: new Date(now) })
          .where(and(eq(session.idHash, idHash), isNull(session.revokedAt)))
          .returning({ userId: session.userId });
        if (revoked.length === 0) return;
        const owner = (
          await tx
            .select()
            .from(user)
            .where(eq(user.id, revoked[0]?.userId as string))
        )[0];
        if (!owner) throw new Error('Session owner missing');
        await writeEvent(tx, owner, 'auth.session.revoked');
      });
    },
    async revokeAll(userId: string, now: number) {
      await db.transaction(async (tx) => {
        const owner = (await tx.select().from(user).where(eq(user.id, userId)).for('update'))[0];
        if (!owner) return;
        const revoked = await tx
          .update(session)
          .set({ revokedAt: new Date(now) })
          .where(and(eq(session.userId, userId), isNull(session.revokedAt)))
          .returning({ idHash: session.idHash });
        if (revoked.length > 0) await writeEvent(tx, owner, 'auth.session.revoked_all');
      });
    },
  };
}
