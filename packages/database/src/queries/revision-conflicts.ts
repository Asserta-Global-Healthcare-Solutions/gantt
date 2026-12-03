import { sql } from 'drizzle-orm';
import type { EvidenceTransaction } from './mutation-evidence.ts';
/** Only for mutations already proven not to change dates/constraints or hierarchy.
 * Preserve previous rows and exact PostgreSQL acknowledgement precision; never create acknowledgements.
 */
export async function carryProjectConflicts(
  tx: EvidenceTransaction,
  projectId: string,
  sourceRevision: number,
  targetRevision: number,
) {
  await tx.execute(sql`INSERT INTO schedule_conflict(project_id,revision,dependency_id,successor_id,kind,required_date,actual_date,deficit_days,acknowledged_by,acknowledged_at)
 SELECT project_id,${targetRevision},dependency_id,successor_id,kind,required_date,actual_date,deficit_days,acknowledged_by,acknowledged_at
 FROM schedule_conflict WHERE project_id=${projectId} AND revision=${sourceRevision}`);
}
