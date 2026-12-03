import { validateProjectInput, validatePlanHorizon } from '../validation/index.ts';
import { ProjectInputError } from '../validation/types.ts';
import type { ProjectInput, TaskInput, Dependency } from '../validation/types.ts';
import type { Calendar } from '../calendar/index.ts';
import type {
  ForwardTask,
  ForwardResult,
  ScheduleClass,
  ScheduleConflict,
  ScheduleWarning,
} from './types.ts';
import { hashProjectInput } from './hash.ts';
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
function exact(value: number): number {
  if (!Number.isSafeInteger(value)) throw new ProjectInputError('calculatedIndex');
  return value;
}
function taskScheduleClass(task: TaskInput): ScheduleClass {
  if (task.status === 'completada') return 'FACT_DONE';
  if (task.actualStart !== undefined) return 'FACT_RUNNING';
  return task.scheduleMode === 'manual' ? 'MANUAL' : 'AUTO';
}
interface Position {
  id: string;
  kind: 'task' | 'milestone';
  class: ScheduleClass;
  startIdx: number;
  finishIdx: number;
}
function required(edge: Dependency, predecessor: Position): number {
  return exact(
    (edge.type === 'FS' || edge.type === 'FF' ? predecessor.finishIdx : predecessor.startIdx) +
      edge.lagDays,
  );
}
function positions(input: ProjectInput, calendar: Calendar, order: readonly string[]): Position[] {
  const tasks = new Map(input.tasks.map((t) => [t.id, t]));
  const incoming = new Map(order.map((id) => [id, [] as Dependency[]]));
  for (const d of input.dependencies) incoming.get(d.successorId)!.push(d);
  const computed = new Map<string, Position>();
  for (const id of order) {
    const t = tasks.get(id)!,
      cls = taskScheduleClass(t),
      duration = t.kind === 'milestone' ? 0 : t.durationDays!;
    let start: number, finish: number;
    if (cls === 'FACT_DONE') {
      if (t.kind === 'milestone') start = finish = calendar.B(t.actualFinish!);
      else {
        start = calendar.B(t.actualStart!);
        finish = calendar.Bend(t.actualFinish!);
      }
    } else if (cls === 'MANUAL') {
      start = calendar.B(t.fixedStart!);
      finish = exact(start + duration);
    } else if (cls === 'FACT_RUNNING') {
      start = calendar.B(t.actualStart!);
      finish =
        t.remainingDurationDays !== undefined
          ? exact(calendar.B(t.remainingAsOf!) + t.remainingDurationDays)
          : exact(start + duration);
      for (const edge of incoming.get(id)!)
        if (edge.type === 'FF' || edge.type === 'SF')
          finish = Math.max(finish, required(edge, computed.get(edge.predecessorId)!));
    } else {
      start = Math.max(0, t.notBefore === undefined ? 0 : calendar.B(t.notBefore));
      for (const edge of incoming.get(id)!) {
        const bound = required(edge, computed.get(edge.predecessorId)!);
        start = Math.max(
          start,
          edge.type === 'FF' || edge.type === 'SF' ? exact(bound - duration) : bound,
        );
      }
      finish = exact(start + duration);
    }
    computed.set(id, {
      id,
      kind: t.kind as 'task' | 'milestone',
      class: cls,
      startIdx: start,
      finishIdx: finish,
    });
  }
  return [...computed.values()];
}
function shown(t: TaskInput, p: Position, calendar: Calendar): ForwardTask {
  const start =
    p.class === 'FACT_DONE' && t.kind === 'milestone'
      ? t.actualFinish!
      : p.class === 'FACT_DONE' || p.class === 'FACT_RUNNING'
        ? t.actualStart!
        : calendar.dateOf(p.startIdx);
  const finish =
    p.class === 'FACT_DONE'
      ? t.actualFinish!
      : calendar.dateOf(t.kind === 'milestone' ? p.startIdx : p.finishIdx - 1);
  const progress = t.status === 'completada' ? 100 : t.kind === 'milestone' ? 0 : (t.progress ?? 0);
  return { ...p, start, finish, progress };
}
function warnings(
  t: TaskInput,
  p: ForwardTask,
  calendar: Calendar,
  today: string | undefined,
): ScheduleWarning[] {
  const codes: ScheduleWarning['code'][] = [];
  if ((p.class === 'AUTO' || p.class === 'MANUAL') && today !== undefined && p.start < today)
    codes.push('START_OVERDUE');
  if (t.deadline !== undefined && p.finish > t.deadline) codes.push('DEADLINE_EXCEEDED');
  if (p.class === 'MANUAL' && p.startIdx < 0) codes.push('MANUAL_BEFORE_PROJECT_START');
  const facts = [t.actualStart, t.actualFinish].filter(
    (date): date is string => date !== undefined,
  );
  if (facts.some((date) => date < calendar.projectStartDate))
    codes.push('FACT_BEFORE_PROJECT_START');
  if (facts.some((date) => !calendar.isWorkingDay(date))) codes.push('FACT_ON_NON_WORKING_DAY');
  return codes.map((code) => ({ code, taskId: t.id }));
}
/** Complete forward pipeline. Never writes, acknowledges conflicts, or invents later-phase fields. */
export function scheduleForward(input: ProjectInput): ForwardResult {
  const validated = validateProjectInput(input);
  if (!validated.ok) return validated;
  const { calendar, order } = validated;
  const computed = positions(input, calendar, order);
  const horizonErrors = validatePlanHorizon(calendar, computed);
  if (horizonErrors.length) return { ok: false, errors: horizonErrors };
  const byId = new Map(computed.map((t) => [t.id, t]));
  const conflicts: ScheduleConflict[] = [];
  for (const edge of input.dependencies) {
    const a = byId.get(edge.predecessorId)!,
      b = byId.get(edge.successorId)!;
    const bound = required(edge, a),
      actual = edge.type === 'FS' || edge.type === 'SS' ? b.startIdx : b.finishIdx;
    if (actual >= bound) continue;
    if (
      b.class === 'AUTO' ||
      (b.class === 'FACT_RUNNING' && (edge.type === 'FF' || edge.type === 'SF'))
    )
      throw new Error('Internal forward constraint violation');
    conflicts.push({
      dependencyId: edge.id,
      successorId: b.id,
      kind: b.class === 'MANUAL' ? 'MANUAL' : 'FACT',
      requiredIdx: bound,
      actualIdx: actual,
      deficitDays: exact(bound - actual),
      requiredDate: calendar.dateOf(bound),
      actualDate: calendar.dateOf(actual),
    });
  }
  conflicts.sort((a, b) => cmp(a.dependencyId, b.dependencyId));
  const previous = new Set(
    (input.previousConflicts ?? []).map((c) => JSON.stringify([c.dependencyId, c.kind])),
  );
  const inputById = new Map(input.tasks.map((t) => [t.id, t]));
  const tasks = computed
    .map((p) => shown(inputById.get(p.id)!, p, calendar))
    .sort((a, b) => cmp(a.id, b.id));
  const allWarnings = tasks
    .flatMap((p) => warnings(inputById.get(p.id)!, p, calendar, input.today))
    .sort((a, b) => cmp(a.code, b.code) || cmp(a.taskId, b.taskId));
  const unfinished = tasks.filter((t) => t.class !== 'FACT_DONE'),
    forFinish = unfinished.length ? unfinished : tasks;
  let projectFinishIdx = forFinish[0]?.finishIdx ?? 0;
  for (const t of forFinish) projectFinishIdx = Math.max(projectFinishIdx, t.finishIdx);
  return {
    ok: true,
    plan: {
      stage: 'forward',
      engineVersion: input.engineVersion,
      inputHash: hashProjectInput(input),
      projectFinishIdx,
      tasks,
      conflicts,
      newConflicts: conflicts.filter(
        (c) => !previous.has(JSON.stringify([c.dependencyId, c.kind])),
      ),
      warnings: allWarnings,
    },
  };
}
