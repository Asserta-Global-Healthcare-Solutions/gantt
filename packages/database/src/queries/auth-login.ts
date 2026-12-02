import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Database } from '../client.ts';
import { authLoginAttempt, auditEvent, organization, user } from '../schema/index.ts';

export function createLoginAttemptRepository(db: Database) {
  return {
    async create(idHash: string, createdAt: number, expiresAt: number) {
      await db
        .insert(authLoginAttempt)
        .values({ idHash, createdAt: new Date(createdAt), expiresAt: new Date(expiresAt) });
    },
    /** Compare-and-set: solo un callback puede gastar el intento, aun con procesos concurrentes. */
    async consume(idHash: string, now: number) {
      const changed = await db
        .update(authLoginAttempt)
        .set({ consumedAt: new Date(now) })
        .where(
          and(
            eq(authLoginAttempt.idHash, idHash),
            isNull(authLoginAttempt.consumedAt),
            sql`${authLoginAttempt.createdAt} <= ${new Date(now)}`,
            sql`${authLoginAttempt.expiresAt} > ${new Date(now)}`,
          ),
        )
        .returning({ idHash: authLoginAttempt.idHash });
      return changed.length === 1;
    },
  };
}
/** Identidad estable previamente habilitada; no crea usuarios ni busca por email/UPN. */
export async function findEnabledLoginUser(db: Database, tenantId: string, objectId: string) {
  const found = await db
    .select({
      id: user.id,
      orgId: user.orgId,
      tid: user.tid,
      oid: user.oid,
      displayName: user.displayName,
    })
    .from(user)
    .where(and(eq(user.tid, tenantId), eq(user.oid, objectId), eq(user.active, true)));
  return found[0] ?? null;
}
/** Fallos de protocolo sin tokens/claims ni detalles del proveedor; ALLOW lo escribe SessionRepository. */
export async function recordLoginFailure(
  db: Database,
  orgId: string,
  correlationId: string,
  outcome: 'DENY' | 'ERROR',
) {
  await db.insert(auditEvent).values({
    orgId,
    actorType: 'system',
    action: 'auth.login.failed',
    targetType: 'authentication',
    targetId: 'login',
    outcome,
    correlationId,
  });
}

export async function getAuthOrganization(db: Database, tenantId: string) {
  return (
    (
      await db
        .select({ id: organization.id })
        .from(organization)
        .where(eq(organization.entraTenantId, tenantId))
    )[0] ?? null
  );
}
export async function getEnabledAuthProfile(
  db: Database,
  userId: string,
  orgId: string,
  tenantId: string,
) {
  return (
    (
      await db
        .select({ id: user.id, displayName: user.displayName })
        .from(user)
        .where(
          and(
            eq(user.id, userId),
            eq(user.orgId, orgId),
            eq(user.tid, tenantId),
            eq(user.active, true),
          ),
        )
    )[0] ?? null
  );
}
