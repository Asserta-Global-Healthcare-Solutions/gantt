import type { ValidationError } from '../validation/types.ts';
export type ScheduleClass = 'AUTO' | 'MANUAL' | 'FACT_RUNNING' | 'FACT_DONE';
export interface ForwardTask {
  readonly id: string;
  readonly kind: 'task' | 'milestone';
  readonly class: ScheduleClass;
  readonly startIdx: number;
  readonly finishIdx: number;
  readonly start: string;
  readonly finish: string;
  readonly progress: number;
}
export interface ScheduleConflict {
  readonly dependencyId: string;
  readonly successorId: string;
  readonly kind: 'MANUAL' | 'FACT';
  readonly requiredIdx: number;
  readonly actualIdx: number;
  readonly deficitDays: number;
  readonly requiredDate: string;
  readonly actualDate: string;
}
export interface ScheduleWarning {
  readonly code:
    | 'START_OVERDUE'
    | 'DEADLINE_EXCEEDED'
    | 'MANUAL_BEFORE_PROJECT_START'
    | 'FACT_BEFORE_PROJECT_START'
    | 'FACT_ON_NON_WORKING_DAY';
  readonly taskId: string;
}
/** Forward phase only. Group rollup (AP-020) and CPM (AP-027) are absent, never fabricated. */
export interface ForwardPlan {
  readonly stage: 'forward';
  readonly engineVersion: string;
  readonly inputHash: string;
  readonly projectFinishIdx: number;
  readonly tasks: readonly ForwardTask[];
  readonly conflicts: readonly ScheduleConflict[];
  readonly newConflicts: readonly ScheduleConflict[];
  readonly warnings: readonly ScheduleWarning[];
}
export type ForwardResult =
  | { readonly ok: true; readonly plan: ForwardPlan }
  | { readonly ok: false; readonly errors: readonly ValidationError[] };
