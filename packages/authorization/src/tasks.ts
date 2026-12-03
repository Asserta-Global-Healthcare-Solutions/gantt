import type {
  AuthorizationSnapshot,
  TaskAuthorizationFacts,
  ProjectAuthorizationDecision,
} from '@asserta/contracts';
import { can } from './policy.ts';
const FIELDS = new Set([
  'name',
  'description',
  'priority',
  'status',
  'progress',
  'responsibleUserId',
  'collaboratorIds',
  'durationDays',
  'estimatedEffortMinutes',
  'scheduleMode',
  'fixedStart',
  'notBefore',
  'deadline',
  'actualStart',
  'actualFinish',
  'remainingDurationDays',
  'remainingAsOf',
]);
/** P-28 grants fields to assigned members, never access or permissions to a viewer. */
export function taskFieldsDecision(
  snapshot: AuthorizationSnapshot,
  actorId: string,
  target: TaskAuthorizationFacts,
  fields: readonly string[],
  structural: boolean,
  now: number,
): ProjectAuthorizationDecision {
  if (!can(snapshot, actorId, 'project.read', { type: 'project', id: target.projectId }, now))
    return { allowed: false, status: 404 };
  const deny = { allowed: false, status: 403 } as const;
  const project = snapshot.projects.find((p) => p.id === target.projectId);
  if (target.archived || project?.archivedAt !== null || project?.status === 'archivado')
    return deny;
  const rows = snapshot.projectMembers.filter(
    (m) => m.projectId === target.projectId && m.userId === actorId,
  );
  const role = rows.length === 1 ? rows[0]?.role : null;
  if (fields.some((field) => !FIELDS.has(field))) return deny;
  if (role === 'owner' || role === 'manager') return { allowed: true };
  if (
    role !== 'member' ||
    structural ||
    !fields.length ||
    fields.some((field) => field !== 'status' && field !== 'progress')
  )
    return deny;
  return target.responsibleUserId === actorId || target.collaboratorIds.includes(actorId)
    ? { allowed: true }
    : deny;
}
