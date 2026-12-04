import type { ForwardPlan, ForwardTask } from '../forward/types.ts';
import type { ValidationError } from '../validation/types.ts';
export interface GroupTask {
  readonly id: string;
  readonly kind: 'group';
  readonly class: 'GROUP';
  readonly startIdx: number | null;
  readonly finishIdx: number | null;
  readonly start: string | null;
  readonly finish: string | null;
  readonly progress: number | null;
}
/** P0 plan with group rollup. CPM fields remain absent until AP-027. */
export interface SchedulingPlan extends Omit<ForwardPlan, 'stage' | 'tasks'> {
  readonly stage: 'rollup';
  readonly tasks: readonly (ForwardTask | GroupTask)[];
}
export type PlanResult =
  | { readonly ok: true; readonly plan: SchedulingPlan }
  | { readonly ok: false; readonly errors: readonly ValidationError[] };
