import type { Calendar, CalendarVersion, ISODate } from '../calendar/index.ts';

export const VALIDATION_ERROR_CODES = [
  'CALENDAR_NO_WORKING_DAYS',
  'PROJECT_START_NON_WORKING',
  'UNKNOWN_TASK',
  'PARENT_NOT_GROUP',
  'TREE_CYCLE',
  'GROUP_SCHEDULE_FIELDS',
  'INVALID_DURATION',
  'MILESTONE_EFFORT',
  'MILESTONE_FACTS',
  'STATUS_FACT_MISMATCH',
  'MILESTONE_STATUS',
  'INVALID_PROGRESS',
  'MANUAL_WITH_NOT_BEFORE',
  'MANUAL_WITHOUT_FIXED_START',
  'MISSING_FACT',
  'ACTUAL_ORDER',
  'FACT_IN_FUTURE',
  'INVALID_REMAINING',
  'REMAINING_BEFORE_START',
  'SELF_DEPENDENCY',
  'GROUP_DEPENDENCY',
  'INVALID_LAG',
  'DUPLICATE_DEPENDENCY',
  'CYCLE',
  'HORIZON_EXCEEDED',
] as const;
export type ValidationErrorCode = (typeof VALIDATION_ERROR_CODES)[number];
export interface ValidationError {
  readonly code: ValidationErrorCode;
  readonly taskId?: string;
  readonly dependencyId?: string;
}
export interface TaskInput {
  readonly id: string;
  readonly parentId?: string;
  readonly kind: 'task' | 'milestone' | 'group';
  readonly durationDays?: number;
  readonly scheduleMode?: 'auto' | 'manual';
  readonly fixedStart?: ISODate;
  readonly notBefore?: ISODate;
  readonly deadline?: ISODate;
  readonly status?: 'pendiente' | 'en_curso' | 'bloqueada' | 'completada';
  readonly progress?: number;
  readonly actualStart?: ISODate;
  readonly actualFinish?: ISODate;
  readonly remainingDurationDays?: number;
  readonly remainingAsOf?: ISODate;
  readonly estimatedEffortMinutes?: number;
}
export interface Dependency {
  readonly id: string;
  readonly predecessorId: string;
  readonly successorId: string;
  readonly type: 'FS' | 'SS' | 'FF' | 'SF';
  readonly lagDays: number;
}
export interface ProjectInput {
  readonly project: { readonly startDate: ISODate; readonly timezone: string };
  readonly calendar: CalendarVersion;
  readonly today?: ISODate;
  readonly tasks: readonly TaskInput[];
  readonly dependencies: readonly Dependency[];
  readonly previousConflicts?: readonly {
    readonly dependencyId: string;
    readonly kind: 'MANUAL' | 'FACT';
  }[];
  readonly engineVersion: string;
}
/** No partial topological order/calendar escapes when any semantic rule fails. */
export type ProjectValidationResult =
  | { readonly ok: true; readonly calendar: Calendar; readonly order: readonly string[] }
  | { readonly ok: false; readonly errors: readonly ValidationError[] };

/** Schema precondition, not an extra semantic ValidationError code. Never includes input values. */
export class ProjectInputError extends Error {
  readonly code = 'INVALID_PROJECT_INPUT';
  readonly field: string;
  constructor(field: string) {
    super(`Invalid project input: ${field}`);
    this.name = 'ProjectInputError';
    this.field = field;
  }
}
