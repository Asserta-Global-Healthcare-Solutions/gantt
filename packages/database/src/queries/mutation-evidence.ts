import { and, eq, inArray } from 'drizzle-orm';
import {
  normalizeEconomicValue,
  sanitizeAuditDiff,
  sanitizeOutboxPayload,
  AUDIT_FIELD_KINDS,
} from '@asserta/contracts';
import type { Database } from '../client.ts';
import { auditEvent, economicHistory, outboxEvent, project, task, user } from '../schema/index.ts';

export type EvidenceTransaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Only server composition supplies this identity, never an HTTP body. */
export interface EvidenceContext {
  readonly orgId: string;
  readonly actor:
    { readonly type: 'user' | 'job'; readonly userId: string } | { readonly type: 'system' };
  readonly correlationId: string;
}
export interface EvidenceEvent {
  readonly action: string;
  readonly targetType: string;
  readonly targetId: string;
  readonly projectId?: string;
  readonly revision?: number;
  readonly diff?: unknown;
  readonly payload?: unknown;
}
export interface EconomicChange {
  readonly field: string;
  readonly kind: 'amount' | 'rate';
  readonly oldValue: string | null;
  readonly newValue: string | null;
}
function invalid(): never {
  throw new Error('Invalid audit data');
}
function label(value: string) {
  if (
    typeof value !== 'string' ||
    value.length > 96 ||
    !/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)*$/.test(value)
  )
    invalid();
}
const uuid = (value: string) => {
  if (
    typeof value !== 'string' ||
    value.length !== 36 ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  )
    invalid();
};
interface VerifiedReferences {
  projectIds: ReadonlySet<string>;
  tasks: ReadonlySet<string>;
  actor: typeof user.$inferSelect | undefined;
}
async function auditValues(
  tx: EvidenceTransaction,
  context: EvidenceContext,
  event: EvidenceEvent,
  verified?: VerifiedReferences,
) {
  uuid(context.orgId);
  uuid(context.correlationId);
  uuid(event.targetId);
  label(event.action);
  label(event.targetType);
  if (event.revision !== undefined && (!Number.isSafeInteger(event.revision) || event.revision < 1))
    invalid();
  if (event.projectId !== undefined) {
    uuid(event.projectId);
    const found = verified
      ? verified.projectIds.has(event.projectId.toLowerCase())
      : (
          await tx
            .select({ id: project.id })
            .from(project)
            .where(and(eq(project.id, event.projectId), eq(project.orgId, context.orgId)))
        ).length > 0;
    if (!found) invalid();
    if (event.targetType === 'project' && event.targetId !== event.projectId) invalid();
  }
  if (event.targetType === 'project' && !event.projectId) invalid();
  if (event.targetType === 'task') {
    if (!event.projectId) invalid();
    const found = verified
      ? verified.tasks.has((event.projectId + ':' + event.targetId).toLowerCase())
      : (
          await tx
            .select({ id: task.id })
            .from(task)
            .where(and(eq(task.id, event.targetId), eq(task.projectId, event.projectId)))
        ).length > 0;
    if (!found) invalid();
  }
  const actor = verified
    ? verified.actor
    : context.actor.type === 'system'
      ? undefined
      : (
          await tx
            .select()
            .from(user)
            .where(and(eq(user.id, context.actor.userId), eq(user.orgId, context.orgId)))
        )[0];
  if (context.actor.type !== 'system' && !actor) invalid();
  return {
    orgId: context.orgId,
    projectId: event.projectId,
    actorType: context.actor.type,
    actorId: actor?.id ?? null,
    actorTid: actor?.tid ?? null,
    actorOid: actor?.oid ?? null,
    action: event.action,
    targetType: event.targetType,
    targetId: event.targetId,
    correlationId: context.correlationId,
    revision: event.revision,
    diff: sanitizeAuditDiff(event.diff ?? []),
  };
}
/** Batch of non-economic plan evidence, with identical sanitizers and authoritative references.
 * VerifiedReferences is built privately here, never supplied by callers or HTTP input.
 */
export async function appendMutationEvidenceBatch(
  tx: EvidenceTransaction,
  context: EvidenceContext,
  events: readonly EvidenceEvent[],
) {
  if (!events.length) return;
  const projectIds = [...new Set(events.flatMap((e) => (e.projectId ? [e.projectId] : [])))];
  const taskIds = events.filter((e) => e.targetType === 'task').map((e) => e.targetId);
  // Validate identifiers before using PostgreSQL casts, without echoing input.
  uuid(context.orgId);
  uuid(context.correlationId);
  for (const id of [...projectIds, ...taskIds]) uuid(id);
  const projects = projectIds.length
    ? await tx
        .select({ id: project.id })
        .from(project)
        .where(and(eq(project.orgId, context.orgId), inArray(project.id, projectIds)))
    : [];
  const targets = taskIds.length
    ? await tx
        .select({ id: task.id, projectId: task.projectId })
        .from(task)
        .where(inArray(task.id, taskIds))
    : [];
  const actor =
    context.actor.type === 'system'
      ? undefined
      : (
          await tx
            .select()
            .from(user)
            .where(and(eq(user.id, context.actor.userId), eq(user.orgId, context.orgId)))
        )[0];
  const verified: VerifiedReferences = {
    projectIds: new Set(projects.map((p) => p.id)),
    tasks: new Set(targets.map((t) => t.projectId + ':' + t.id)),
    actor,
  };
  const audits: (typeof auditEvent.$inferInsert)[] = [],
    outbox: (typeof outboxEvent.$inferInsert)[] = [];
  for (const event of events) {
    const values = await auditValues(tx, context, event, verified),
      payload = sanitizeOutboxPayload(event.payload ?? {});
    if (
      values.diff.some((d) => 'economic' in d) ||
      (payload.revision !== undefined && payload.revision !== event.revision)
    )
      invalid();
    audits.push({ ...values, outcome: 'ALLOW' });
    outbox.push({
      orgId: context.orgId,
      projectId: event.projectId,
      eventType: event.action,
      aggregateType: event.targetType,
      aggregateId: event.targetId,
      correlationId: context.correlationId,
      payload: {
        ...payload,
        ...(event.revision === undefined ? {} : { revision: event.revision }),
      },
    });
  }
  // Chunk to stay comfortably below PostgreSQL's bind-parameter limit.
  for (let i = 0; i < audits.length; i += 1000)
    await tx.insert(auditEvent).values(audits.slice(i, i + 1000));
  for (let i = 0; i < outbox.length; i += 1000)
    await tx.insert(outboxEvent).values(outbox.slice(i, i + 1000));
}
/** Caller must pass its mutation transaction. Errors propagate and roll back all four stores. */
export async function appendMutationEvidence(
  tx: EvidenceTransaction,
  context: EvidenceContext,
  event: EvidenceEvent,
  economics: readonly EconomicChange[] = [],
) {
  const values = await auditValues(tx, context, event);
  const payload = sanitizeOutboxPayload(event.payload ?? {});
  if (payload.revision !== undefined && payload.revision !== event.revision) invalid();
  const economicFields = values.diff.filter((d) => 'economic' in d).map((d) => d.field);
  if (
    new Set(economics.map((e) => e.field)).size !== economics.length ||
    economicFields.some((field) => !economics.some((e) => e.field === field))
  )
    invalid();
  const history = economics.map((change) => {
    if (
      !Object.hasOwn(AUDIT_FIELD_KINDS, change.field) ||
      AUDIT_FIELD_KINDS[change.field as keyof typeof AUDIT_FIELD_KINDS] !== 'economic'
    )
      invalid();
    if (
      change.kind !==
      (change.field === 'rate.amount' || change.field === 'rateSnapshot' ? 'rate' : 'amount')
    )
      invalid();
    if (
      !event.projectId ||
      !values.actorId ||
      !values.diff.some((d) => d.field === change.field && 'economic' in d)
    )
      invalid();
    const oldValue = normalizeEconomicValue(change.oldValue, change.kind);
    const newValue = normalizeEconomicValue(change.newValue, change.kind);
    if (oldValue === null && newValue === null) invalid();
    return {
      projectId: event.projectId,
      targetType: event.targetType,
      targetId: event.targetId,
      field: change.field,
      oldValue,
      newValue,
      actorId: values.actorId,
      correlationId: context.correlationId,
      revision: event.revision,
    };
  });
  const [audit] = await tx
    .insert(auditEvent)
    .values({ ...values, outcome: 'ALLOW' })
    .returning({ id: auditEvent.id });
  if (history.length) await tx.insert(economicHistory).values(history);
  const [outbox] = await tx
    .insert(outboxEvent)
    .values({
      orgId: context.orgId,
      projectId: event.projectId,
      eventType: event.action,
      aggregateType: event.targetType,
      aggregateId: event.targetId,
      correlationId: context.correlationId,
      payload: {
        ...payload,
        ...(event.revision === undefined ? {} : { revision: event.revision }),
      },
    })
    .returning({ id: outboxEvent.id });
  return { auditId: audit!.id, outboxId: outbox!.id };
}
/** Invoke only after the mutation transaction rejected; no exception text or outbox is persisted. */
export async function recordFailedEvidence(
  db: Database,
  context: EvidenceContext,
  event: Omit<EvidenceEvent, 'diff' | 'payload' | 'revision'>,
  outcome: 'DENY' | 'ERROR',
) {
  if (outcome !== 'DENY' && outcome !== 'ERROR') invalid();
  await db.transaction(async (tx) => {
    const values = await auditValues(tx, context, {
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId,
      ...(event.projectId === undefined ? {} : { projectId: event.projectId }),
    });
    await tx.insert(auditEvent).values({ ...values, outcome });
  });
}
