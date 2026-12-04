import type { TaskModel, TaskOperation, TaskPolicy } from './tasks.ts';
import type { AuthorizationSnapshot } from './authorization.ts';
export interface PlanDependency {
  id: string;
  predecessorId: string;
  successorId: string;
  type: 'FS' | 'SS' | 'FF' | 'SF';
  lagDays: number;
  archived: boolean;
}
export interface PlanChange {
  tasks: TaskOperation[];
  dependencies: (
    { type: 'put'; dependency: Omit<PlanDependency, 'archived'> } | { type: 'archive'; id: string }
  )[];
  project?: { startDate?: string; deadline?: string | null; calendarVersionId?: string };
}
export interface ConflictKey {
  dependencyId: string;
  kind: 'MANUAL' | 'FACT';
}
export interface PlanConflict extends ConflictKey {
  successorId: string;
  requiredDate: string;
  actualDate: string;
  deficitDays: number;
}
export interface PlanProject {
  startDate: string;
  deadline: string | null;
  calendarVersionId: string;
}
export interface PlanState {
  project: PlanProject;
  calendar: {
    timezone: string;
    weekdayMinutes: number[];
    exceptions: { date: string; minutes: number }[];
  };
  tasks: TaskModel[];
  dependencies: PlanDependency[];
  previousConflicts: ConflictKey[];
}
export interface PlanEvaluation<Input, Snapshot> {
  project: PlanProject;
  tasks: readonly TaskModel[];
  dependencies: PlanDependency[];
  input: Input;
  snapshot: Snapshot;
  snapshotHash: string;
  boundaries: { id: string; start: string | null; end: string | null; progress: number | null }[];
  conflicts: readonly PlanConflict[];
  newConflicts: readonly ConflictKey[];
  today: string;
}
export interface PlanPolicy extends TaskPolicy {
  canEdit(
    snapshot: AuthorizationSnapshot,
    actorId: string,
    projectId: string,
    now: number,
  ): boolean;
}
export interface PlanReceiptScope {
  actorId: string;
  projectId: string;
  revision: number;
  changeHash: string;
}
export interface PlanLogic<Input, Snapshot> {
  parse(input: unknown): PlanChange;
  hash(input: unknown): string;
  evaluate(state: PlanState, change: PlanChange, now: number): PlanEvaluation<Input, Snapshot>;
  issue(scope: PlanReceiptScope, evaluation: PlanEvaluation<Input, Snapshot>, now: number): string;
  verify(
    token: string,
    scope: PlanReceiptScope,
    evaluation: PlanEvaluation<Input, Snapshot>,
    now: number,
  ): void;
  mismatch(): void;
}
