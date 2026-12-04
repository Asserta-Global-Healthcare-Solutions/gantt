import { scheduleForward } from '../forward/schedule.ts';
import type { ForwardTask, ScheduleWarning } from '../forward/types.ts';
import type { ProjectInput, TaskInput } from '../validation/types.ts';
import type { GroupTask, PlanResult } from './types.ts';
interface Stats {
  leaves: number;
  tasks: number;
  milestones: number;
  doneMilestones: number;
  allEstimated: boolean;
  effort: bigint;
  effortProgress: bigint;
  duration: bigint;
  durationProgress: bigint;
  startIdx: number | null;
  finishIdx: number | null;
  start: string | null;
  finish: string | null;
}
const empty = (): Stats => ({
  leaves: 0,
  tasks: 0,
  milestones: 0,
  doneMilestones: 0,
  allEstimated: true,
  effort: 0n,
  effortProgress: 0n,
  duration: 0n,
  durationProgress: 0n,
  startIdx: null,
  finishIdx: null,
  start: null,
  finish: null,
});
function leafStats(input: TaskInput, task: ForwardTask): Stats {
  const s = empty();
  s.leaves = 1;
  s.startIdx = task.startIdx;
  s.finishIdx = task.finishIdx;
  s.start = task.start;
  s.finish = task.finish;
  if (task.kind === 'milestone') {
    s.milestones = 1;
    s.doneMilestones = task.class === 'FACT_DONE' ? 1 : 0;
  } else {
    s.tasks = 1;
    s.allEstimated = (input.estimatedEffortMinutes ?? 0) > 0;
    s.effort = BigInt(input.estimatedEffortMinutes ?? 0);
    s.effortProgress = s.effort * BigInt(task.progress);
    s.duration = BigInt(input.durationDays!);
    s.durationProgress = s.duration * BigInt(task.progress);
  }
  return s;
}
function merge(parent: Stats, child: Stats): void {
  parent.leaves += child.leaves;
  parent.tasks += child.tasks;
  parent.milestones += child.milestones;
  parent.doneMilestones += child.doneMilestones;
  parent.allEstimated &&= child.allEstimated;
  parent.effort += child.effort;
  parent.effortProgress += child.effortProgress;
  parent.duration += child.duration;
  parent.durationProgress += child.durationProgress;
  if (child.startIdx !== null)
    parent.startIdx =
      parent.startIdx === null ? child.startIdx : Math.min(parent.startIdx, child.startIdx);
  if (child.finishIdx !== null)
    parent.finishIdx =
      parent.finishIdx === null ? child.finishIdx : Math.max(parent.finishIdx, child.finishIdx);
  if (child.start !== null)
    parent.start = parent.start === null || child.start < parent.start ? child.start : parent.start;
  if (child.finish !== null)
    parent.finish =
      parent.finish === null || child.finish > parent.finish ? child.finish : parent.finish;
}
function rounded(numerator: bigint, denominator: bigint): number {
  return Number((2n * numerator + denominator) / (2n * denominator));
}
function progress(s: Stats): number | null {
  if (s.tasks > 0)
    return s.allEstimated
      ? rounded(s.effortProgress, s.effort)
      : rounded(s.durationProgress, s.duration);
  return s.milestones > 0 ? rounded(BigInt(s.doneMilestones) * 100n, BigInt(s.milestones)) : null;
}
function groups(input: ProjectInput, leaves: readonly ForwardTask[]): GroupTask[] {
  const byId = new Map(input.tasks.map((t) => [t.id, t])),
    leafById = new Map(leaves.map((t) => [t.id, t]));
  const stats = new Map(
    input.tasks.map((t) => [
      t.id,
      t.kind === 'group' ? empty() : leafStats(t, leafById.get(t.id)!),
    ]),
  );
  const pending = new Map(input.tasks.map((t) => [t.id, 0]));
  for (const t of input.tasks)
    if (t.parentId !== undefined) pending.set(t.parentId, pending.get(t.parentId)! + 1);
  const queue = input.tasks.filter((t) => pending.get(t.id) === 0).map((t) => t.id),
    out: GroupTask[] = [];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]!,
      t = byId.get(id)!,
      s = stats.get(id)!;
    if (t.kind === 'group')
      out.push({
        id,
        kind: 'group',
        class: 'GROUP',
        startIdx: s.startIdx,
        finishIdx: s.finishIdx,
        start: s.start,
        finish: s.finish,
        progress: progress(s),
      });
    if (t.parentId !== undefined) {
      merge(stats.get(t.parentId)!, s);
      const remaining = pending.get(t.parentId)! - 1;
      pending.set(t.parentId, remaining);
      if (remaining === 0) queue.push(t.parentId);
    }
  }
  return out;
}
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Validate/forward and roll up the same input; no externally supplied derived state is trusted. */
export function schedulePlan(input: ProjectInput): PlanResult {
  const result = scheduleForward(input);
  if (!result.ok) return result;
  const rolled = groups(input, result.plan.tasks),
    inputById = new Map(input.tasks.map((t) => [t.id, t]));
  const extra: ScheduleWarning[] = rolled
    .filter(
      (t) =>
        t.finish !== null &&
        inputById.get(t.id)!.deadline !== undefined &&
        t.finish > inputById.get(t.id)!.deadline!,
    )
    .map((t) => ({ code: 'DEADLINE_EXCEEDED', taskId: t.id }));
  return {
    ok: true,
    plan: {
      ...result.plan,
      stage: 'rollup',
      tasks: [...result.plan.tasks, ...rolled].sort((a, b) => cmp(a.id, b.id)),
      warnings: [...result.plan.warnings, ...extra].sort(
        (a, b) => cmp(a.code, b.code) || cmp(a.taskId, b.taskId),
      ),
    },
  };
}
