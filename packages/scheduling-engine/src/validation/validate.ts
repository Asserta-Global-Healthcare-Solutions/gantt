import { createCalendar, parseIsoDate } from '../calendar/index.ts';
import type { Calendar } from '../calendar/index.ts';
import { dependencyOrder, cyclicAncestry } from './graph.ts';
import { ProjectInputError } from './types.ts';
import type {
  ProjectInput,
  ProjectValidationResult,
  TaskInput,
  ValidationError,
  ValidationErrorCode,
} from './types.ts';

const integer = (value: number | undefined, min: number) =>
  Number.isSafeInteger(value) && value! >= min;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export function sortValidationErrors(errors: readonly ValidationError[]): ValidationError[] {
  return [...errors].sort(
    (a, b) =>
      compare(a.code, b.code) ||
      compare(a.taskId ?? a.dependencyId ?? '', b.taskId ?? b.dependencyId ?? ''),
  );
}
const dates = [
  'fixedStart',
  'notBefore',
  'deadline',
  'actualStart',
  'actualFinish',
  'remainingAsOf',
] as const;
function preconditions(input: ProjectInput): void {
  const require = (condition: boolean, field: string) => {
    if (!condition) throw new ProjectInputError(field);
  };
  require(typeof input.engineVersion === 'string' &&
    input.engineVersion.length > 0, 'engineVersion');
  require(typeof input.project.timezone === 'string' &&
    input.project.timezone.length > 0, 'project.timezone');
  // IANA validation belongs to todayIn at the server boundary; this function never uses Intl.
  parseIsoDate(input.project.startDate);
  if (input.today !== undefined) parseIsoDate(input.today);
  require(Array.isArray(input.tasks) && Array.isArray(input.dependencies), 'lists');
  const ids = new Set<string>();
  for (const t of input.tasks) {
    require(typeof t.id === 'string' && t.id.length > 0 && !ids.has(t.id), 'tasks.id');
    ids.add(t.id);
    require(['task', 'group', 'milestone'].includes(t.kind), 'tasks.kind');
    require(t.parentId === undefined ||
      (typeof t.parentId === 'string' && t.parentId.length > 0), 'tasks.parentId');
    require(t.status === undefined ||
      ['pendiente', 'en_curso', 'bloqueada', 'completada'].includes(t.status), 'tasks.status');
    require(t.scheduleMode === undefined ||
      ['auto', 'manual'].includes(t.scheduleMode), 'tasks.scheduleMode');
    for (const field of dates) if (t[field] !== undefined) parseIsoDate(t[field]);
    if (t.estimatedEffortMinutes !== undefined)
      require(integer(t.estimatedEffortMinutes, 0), 'tasks.estimatedEffortMinutes');
    require(t.kind !== 'group' ||
      t.estimatedEffortMinutes === undefined, 'tasks.estimatedEffortMinutes');
  }
  ids.clear();
  for (const d of input.dependencies) {
    require(typeof d.id === 'string' && d.id.length > 0 && !ids.has(d.id), 'dependencies.id');
    ids.add(d.id);
    require(typeof d.predecessorId === 'string' &&
      typeof d.successorId === 'string', 'dependencies.endpoints');
    require(['FS', 'SS', 'FF', 'SF'].includes(d.type), 'dependencies.type');
  }
}
function taskErrors(t: TaskInput, today: string | undefined): ValidationError[] {
  const errors = new Set<ValidationErrorCode>();
  const add = (code: ValidationErrorCode) => errors.add(code);
  const status = t.status ?? 'pendiente';
  const start = t.actualStart;
  const finish = t.actualFinish;
  if (t.progress !== undefined && (!integer(t.progress, 0) || t.progress > 100))
    add('INVALID_PROGRESS');
  if (t.kind === 'group') {
    if (
      ['durationDays', 'fixedStart', 'notBefore', 'actualStart', 'actualFinish'].some(
        (k) => t[k as keyof TaskInput] !== undefined,
      )
    )
      add('GROUP_SCHEDULE_FIELDS');
    if (t.remainingDurationDays !== undefined || t.remainingAsOf !== undefined)
      add('INVALID_REMAINING');
    // Status/progress are derived for groups; leaf coherence rules do not apply.
  } else {
    if (
      (t.kind === 'task' && !integer(t.durationDays, 1)) ||
      (t.kind === 'milestone' && t.durationDays !== undefined && t.durationDays !== 0)
    )
      add('INVALID_DURATION');
    if (t.kind === 'milestone' && t.estimatedEffortMinutes !== undefined) add('MILESTONE_EFFORT');
    if (t.kind === 'milestone' && start !== undefined && finish !== undefined && start !== finish)
      add('MILESTONE_FACTS');
    if (
      (start !== undefined && status === 'pendiente') ||
      (finish !== undefined && status !== 'completada')
    )
      add('STATUS_FACT_MISMATCH');
    if (t.kind === 'milestone' && status !== 'pendiente' && status !== 'completada')
      add('MILESTONE_STATUS');
    if (
      t.progress !== undefined &&
      (!integer(t.progress, 0) ||
        t.progress > 100 ||
        (status === 'completada' && t.progress !== 100) ||
        (t.kind === 'milestone' && t.progress !== (status === 'completada' ? 100 : 0)))
    )
      add('INVALID_PROGRESS');
    if (
      (status === 'en_curso' && start === undefined) ||
      (status === 'completada' &&
        (finish === undefined || (t.kind === 'task' && start === undefined)))
    )
      add('MISSING_FACT');
    if (t.scheduleMode === 'manual' && t.notBefore !== undefined) add('MANUAL_WITH_NOT_BEFORE');
    if (
      t.scheduleMode === 'manual' &&
      start === undefined &&
      status !== 'completada' &&
      t.fixedStart === undefined
    )
      add('MANUAL_WITHOUT_FIXED_START');
    const running = start !== undefined && (status === 'en_curso' || status === 'bloqueada');
    if (
      (t.remainingDurationDays !== undefined || t.remainingAsOf !== undefined) &&
      (!running ||
        t.kind === 'milestone' ||
        !integer(t.remainingDurationDays, 1) ||
        t.remainingAsOf === undefined)
    )
      add('INVALID_REMAINING');
  }
  if (start !== undefined && finish !== undefined && finish < start) add('ACTUAL_ORDER');
  if (
    today !== undefined &&
    [start, finish, t.remainingAsOf].some((date) => date !== undefined && date > today)
  )
    add('FACT_IN_FUTURE');
  if (t.remainingAsOf !== undefined && start !== undefined && t.remainingAsOf < start)
    add('REMAINING_BEFORE_START');
  return [...errors].map((code) => ({ code, taskId: t.id }));
}

/** Contract 1.1.1: complete semantic validation before any scheduling. */
export function validateProjectInput(input: ProjectInput): ProjectValidationResult {
  preconditions(input);
  const result = createCalendar(input.calendar, input.project.startDate);
  const errors: ValidationError[] = result.ok ? [] : [...result.errors];
  const byId = new Map(input.tasks.map((t) => [t.id, t]));
  for (const t of input.tasks) {
    errors.push(...taskErrors(t, input.today));
    if (t.parentId !== undefined) {
      const parent = byId.get(t.parentId);
      if (!parent) errors.push({ code: 'UNKNOWN_TASK', taskId: t.id });
      else if (parent.kind !== 'group') errors.push({ code: 'PARENT_NOT_GROUP', taskId: t.id });
    }
  }
  for (const taskId of cyclicAncestry(input.tasks)) errors.push({ code: 'TREE_CYCLE', taskId });
  const duplicates = new Map<string, string[]>();
  for (const d of input.dependencies) {
    const add = (code: ValidationErrorCode) => errors.push({ code, dependencyId: d.id });
    const from = byId.get(d.predecessorId),
      to = byId.get(d.successorId);
    if (!from || !to) add('UNKNOWN_TASK');
    if (d.predecessorId === d.successorId) add('SELF_DEPENDENCY');
    if (from?.kind === 'group' || to?.kind === 'group') add('GROUP_DEPENDENCY');
    if (!Number.isSafeInteger(d.lagDays)) add('INVALID_LAG');
    const key = JSON.stringify([d.predecessorId, d.successorId, d.type]);
    const bucket = duplicates.get(key) ?? [];
    bucket.push(d.id);
    duplicates.set(key, bucket);
  }
  // All members of a duplicate set are identified, independently of input order.
  for (const ids of duplicates.values())
    if (ids.length > 1)
      for (const dependencyId of ids) errors.push({ code: 'DUPLICATE_DEPENDENCY', dependencyId });
  const badReference = errors.some(
    (e) =>
      e.code === 'UNKNOWN_TASK' || e.code === 'SELF_DEPENDENCY' || e.code === 'GROUP_DEPENDENCY',
  );
  const order = badReference ? null : dependencyOrder(input.tasks, input.dependencies);
  if (!badReference && order === null) errors.push({ code: 'CYCLE' });
  if (errors.length > 0) return { ok: false, errors: sortValidationErrors(errors) };
  if (!result.ok || order === null) throw new Error('Unreachable validation state');
  return { ok: true, calendar: result.calendar, order };
}

/** Post-calculation stage (§8). Call only after successful validation and scheduling.
 * Tests both exclusive boundaries s/f, not the displayed inclusive finish date.
 */
export function validatePlanHorizon(
  calendar: Calendar,
  positions: readonly {
    readonly id: string;
    readonly startIdx: number;
    readonly finishIdx: number;
  }[],
): ValidationError[] {
  const errors: ValidationError[] = [];
  const ids = new Set<string>();
  for (const p of positions) {
    if (
      !p.id ||
      ids.has(p.id) ||
      !Number.isSafeInteger(p.startIdx) ||
      !Number.isSafeInteger(p.finishIdx) ||
      p.finishIdx < p.startIdx
    )
      throw new ProjectInputError('positions');
    ids.add(p.id);
    if (calendar.exceedsHorizon(p.startIdx) || calendar.exceedsHorizon(p.finishIdx))
      errors.push({ code: 'HORIZON_EXCEEDED', taskId: p.id });
  }
  return sortValidationErrors(errors);
}
