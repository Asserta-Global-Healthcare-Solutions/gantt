export { appendMutationEvidence, recordFailedEvidence } from './queries/mutation-evidence.ts';
export type {
  EvidenceContext,
  EvidenceEvent,
  EvidenceTransaction,
  EconomicChange,
} from './queries/mutation-evidence.ts';
// Runtime entry: no migrators or synthetic seeds in application bundles.
export { auditEvent, economicHistory } from './schema/index.ts';

import { and, desc, eq } from 'drizzle-orm';
import type { Database } from './client.ts';
import { auditEvent, economicHistory } from './schema/index.ts';
/** Internal queries: compose with a server-side guard using the same read transaction. */
export function readProjectSecurityEvidence(
  db: Pick<Database, 'select'>,
  orgId: string,
  projectId: string,
) {
  return db
    .select()
    .from(auditEvent)
    .where(and(eq(auditEvent.orgId, orgId), eq(auditEvent.projectId, projectId)))
    .orderBy(desc(auditEvent.occurredAt), desc(auditEvent.id))
    .limit(100);
}
export function readProjectEconomicEvidence(db: Pick<Database, 'select'>, projectId: string) {
  return db
    .select()
    .from(economicHistory)
    .where(eq(economicHistory.projectId, projectId))
    .orderBy(desc(economicHistory.occurredAt), desc(economicHistory.id))
    .limit(100);
}
