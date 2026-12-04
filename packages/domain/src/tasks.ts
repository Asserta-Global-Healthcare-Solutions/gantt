import { TASK_KINDS, TASK_STATUSES, TASK_PRIORITIES, SCHEDULE_MODES } from '@asserta/contracts';
import type { TaskModel, TaskOperation, TaskEffect, TaskPatch } from '@asserta/contracts';
import { isValidIsoDate } from '@asserta/scheduling-engine';
import {
  compareTaskKeys,
  keyBetween,
  balancedTaskKeys,
  SortKeyIntervalError,
} from './fractional-order.ts';
export class TaskDomainError extends Error {
  constructor(
    readonly code: string,
    readonly taskId: string | null = null,
  ) {
    super(code);
    this.name = 'TaskDomainError';
  }
}
function invalid(code: string, id: string | null = null): never {
  throw new TaskDomainError(code, id);
}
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
const DATES = [
  'fixedStart',
  'notBefore',
  'deadline',
  'actualStart',
  'actualFinish',
  'remainingAsOf',
] as const;
const PLAN_FIELDS = [
  'durationDays',
  'scheduleMode',
  'fixedStart',
  'notBefore',
  'deadline',
  'actualStart',
  'actualFinish',
  'remainingDurationDays',
  'remainingAsOf',
] as const;
const integer = (v: unknown, min: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= 2147483647;
function validateTask(t: TaskModel, today: string) {
  if (
    !t.id ||
    typeof t.id !== 'string' ||
    !TASK_KINDS.includes(t.kind) ||
    typeof t.name !== 'string' ||
    !t.name.trim() ||
    t.name.length > 200 ||
    !(
      t.description === null ||
      (typeof t.description === 'string' && t.description.length <= 4000)
    ) ||
    !TASK_PRIORITIES.includes(t.priority) ||
    !TASK_STATUSES.includes(t.status) ||
    !SCHEDULE_MODES.includes(t.scheduleMode) ||
    (t.kind !== 'group' && (!integer(t.progress, 0) || t.progress! > 100)) ||
    (t.kind === 'group' && t.progress !== null && (!integer(t.progress, 0) || t.progress > 100)) ||
    typeof t.archived !== 'boolean'
  )
    invalid('INVALID_TASK', t.id);
  if (
    t.responsibleUserId !== null &&
    (typeof t.responsibleUserId !== 'string' || !t.responsibleUserId)
  )
    invalid('INVALID_RESPONSIBLE', t.id);
  if (
    !Array.isArray(t.collaboratorIds) ||
    t.collaboratorIds.some((id) => typeof id !== 'string' || !id) ||
    new Set(t.collaboratorIds).size !== t.collaboratorIds.length
  )
    invalid('INVALID_COLLABORATORS', t.id);
  for (const field of DATES)
    if (t[field] !== null && (typeof t[field] !== 'string' || !isValidIsoDate(t[field])))
      invalid('INVALID_DATE', t.id);
  if (t.kind === 'group') {
    if (
      t.durationDays !== null ||
      t.estimatedEffortMinutes !== null ||
      t.fixedStart !== null ||
      t.notBefore !== null ||
      t.actualStart !== null ||
      t.actualFinish !== null ||
      t.remainingDurationDays !== null ||
      t.remainingAsOf !== null
    )
      invalid('GROUP_SCHEDULE_FIELDS', t.id);
    return;
  }
  if (
    (t.kind === 'task' && !integer(t.durationDays, 1)) ||
    (t.kind === 'milestone' && t.durationDays !== 0)
  )
    invalid('INVALID_DURATION', t.id);
  if (
    t.estimatedEffortMinutes !== null &&
    (t.kind !== 'task' || !integer(t.estimatedEffortMinutes, 0))
  )
    invalid(t.kind === 'milestone' ? 'MILESTONE_EFFORT' : 'INVALID_EFFORT', t.id);
  if (t.kind === 'milestone' && !['pendiente', 'completada'].includes(t.status))
    invalid('MILESTONE_STATUS', t.id);
  if (
    (t.actualStart !== null && t.status === 'pendiente') ||
    (t.actualFinish !== null && t.status !== 'completada')
  )
    invalid('STATUS_FACT_MISMATCH', t.id);
  if (
    (t.status === 'en_curso' && t.actualStart === null) ||
    (t.status === 'completada' &&
      (t.actualFinish === null || (t.kind === 'task' && t.actualStart === null)))
  )
    invalid('MISSING_FACT', t.id);
  if (t.actualStart !== null && t.actualFinish !== null && t.actualFinish < t.actualStart)
    invalid('ACTUAL_ORDER', t.id);
  if (t.kind === 'milestone' && t.actualStart !== null && t.actualStart !== t.actualFinish)
    invalid('MILESTONE_FACTS', t.id);
  if (
    (t.status === 'completada' && t.progress !== 100) ||
    (t.kind === 'milestone' && t.progress !== (t.status === 'completada' ? 100 : 0))
  )
    invalid('INVALID_PROGRESS', t.id);
  for (const field of ['actualStart', 'actualFinish', 'remainingAsOf'] as const)
    if (t[field] !== null && t[field] > today) invalid('FACT_IN_FUTURE', t.id);
  const running = t.actualStart !== null && t.status !== 'completada';
  if (
    (t.remainingDurationDays !== null || t.remainingAsOf !== null) &&
    (!running ||
      t.kind === 'milestone' ||
      !integer(t.remainingDurationDays, 1) ||
      t.remainingAsOf === null)
  )
    invalid('INVALID_REMAINING', t.id);
  if (t.remainingAsOf !== null && t.actualStart !== null && t.remainingAsOf < t.actualStart)
    invalid('REMAINING_BEFORE_START', t.id);
  if (t.scheduleMode === 'manual' && t.notBefore !== null) invalid('MANUAL_WITH_NOT_BEFORE', t.id);
  if (
    t.scheduleMode === 'manual' &&
    t.actualStart === null &&
    t.status !== 'completada' &&
    t.fixedStart === null
  )
    invalid('MANUAL_WITHOUT_FIXED_START', t.id);
}
function validateTree(tasks: readonly TaskModel[]) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  if (byId.size !== tasks.length) invalid('DUPLICATE_TASK');
  const done = new Set<string>();
  for (const row of tasks) {
    let current: TaskModel | undefined = row;
    const path = new Set<string>();
    while (current && !done.has(current.id)) {
      if (path.has(current.id)) invalid('TREE_CYCLE', current.id);
      path.add(current.id);
      if (current.parentId === null) break;
      const parent = byId.get(current.parentId);
      if (!parent) invalid('UNKNOWN_TASK', current.id);
      if (parent.kind !== 'group') invalid('PARENT_NOT_GROUP', current.id);
      if (!current.archived && parent.archived) invalid('ARCHIVED_PARENT', current.id);
      current = parent;
    }
    for (const id of path) done.add(id);
  }
}
function siblingOrder(a: TaskModel, b: TaskModel) {
  return compareTaskKeys(a.sortKey, b.sortKey) || compareTaskKeys(a.id, b.id);
}
function place(tasks: TaskModel[], id: string, parentId: string | null, beforeId: string | null) {
  const row = tasks.find((t) => t.id === id)!;
  const siblings = tasks
    .filter((t) => !t.archived && t.id !== id && t.parentId === parentId)
    .sort(siblingOrder);
  const index = beforeId === null ? siblings.length : siblings.findIndex((t) => t.id === beforeId);
  if (index < 0) invalid('INVALID_POSITION', id);
  const positioned = { ...row, parentId };
  try {
    const key = keyBetween(siblings[index - 1]?.sortKey ?? null, siblings[index]?.sortKey ?? null);
    tasks[tasks.findIndex((t) => t.id === id)] = { ...positioned, sortKey: key };
  } catch (error) {
    if (!(error instanceof SortKeyIntervalError)) throw error;
    siblings.splice(index, 0, positioned);
    const keys = balancedTaskKeys(siblings.length);
    const newRows = new Map(siblings.map((t, i) => [t.id, { ...t, sortKey: keys[i]! }]));
    for (let i = 0; i < tasks.length; i++) tasks[i] = newRows.get(tasks[i]!.id) ?? tasks[i]!;
  }
}
function schedulingClass(t: TaskModel) {
  return t.status === 'completada' ? 'DONE' : t.actualStart !== null ? 'RUNNING' : t.scheduleMode;
}
function previewRequired(before: TaskModel | undefined, after: TaskModel) {
  if (
    !before ||
    before.parentId !== after.parentId ||
    before.kind !== after.kind ||
    before.archived !== after.archived
  )
    return true;
  if (
    PLAN_FIELDS.some((f) => before[f] !== after[f]) ||
    schedulingClass(before) !== schedulingClass(after)
  )
    return true;
  return (
    (before.parentId !== null || after.parentId !== null) &&
    (['status', 'progress', 'estimatedEffortMinutes'] as const).some((f) => before[f] !== after[f])
  );
}
/** Changes inputs only. Computed dates/rollup remain exclusively owned by scheduling-engine. */
export function applyTaskOperation(
  state: readonly TaskModel[],
  operation: TaskOperation,
  today: string,
): TaskEffect {
  if (!isValidIsoDate(today)) invalid('INVALID_TODAY');
  validateTree(state);
  for (const t of state) validateTask(t, today);
  let tasks: TaskModel[] = state.map((t) => ({ ...t, collaboratorIds: [...t.collaboratorIds] }));
  const index = tasks.findIndex((t) => t.id === operation.id),
    old = tasks[index];
  if (operation.type !== 'create' && !old) invalid('UNKNOWN_TASK', operation.id);
  if (operation.type === 'create') {
    if (old) invalid('DUPLICATE_TASK', operation.id);
    const { kind, name, ...patch } = operation.input;
    if (typeof name !== 'string') invalid('INVALID_TASK', operation.id);
    if (kind === 'group' && ('status' in patch || 'progress' in patch))
      invalid('DERIVED_GROUP_FIELDS', operation.id);
    if (Object.keys(patch).some((k) => !FIELDS.has(k))) invalid('INVALID_TASK', operation.id);
    tasks.push({
      id: operation.id,
      parentId: operation.parentId,
      kind,
      sortKey: 'V',
      name: name.trim(),
      description: null,
      priority: 'normal',
      status: 'pendiente',
      progress: 0,
      responsibleUserId: null,
      collaboratorIds: [],
      durationDays: kind === 'milestone' ? 0 : null,
      estimatedEffortMinutes: null,
      scheduleMode: 'auto',
      fixedStart: null,
      notBefore: null,
      deadline: null,
      actualStart: null,
      actualFinish: null,
      remainingDurationDays: null,
      remainingAsOf: null,
      archived: false,
      ...patch,
    });
    const created = tasks[tasks.length - 1]!;
    if (created.status === 'completada' && patch.progress === undefined)
      tasks[tasks.length - 1] = { ...created, progress: 100 };
    place(tasks, operation.id, operation.parentId, operation.beforeId);
  } else if (operation.type === 'patch') {
    if (old!.archived) invalid('TASK_ARCHIVED', operation.id);
    const patch: TaskPatch = operation.patch;
    if (!Object.keys(patch).length || Object.keys(patch).some((k) => !FIELDS.has(k)))
      invalid('INVALID_TASK', operation.id);
    if (old!.kind === 'group' && ('status' in patch || 'progress' in patch))
      invalid('DERIVED_GROUP_FIELDS', operation.id);
    let next = { ...old!, ...patch };
    if (old!.status === 'completada' && next.status !== 'completada') {
      if (patch.actualFinish !== undefined && patch.actualFinish !== null)
        invalid('STATUS_FACT_MISMATCH', operation.id);
      next = { ...next, actualFinish: null };
    }
    if (patch.status === 'completada' && patch.progress === undefined)
      next = { ...next, progress: 100 };
    if (next.kind === 'milestone' && next.status === 'pendiente' && patch.progress === undefined)
      next = { ...next, progress: 0 };
    if (patch.name !== undefined) {
      if (typeof patch.name !== 'string') invalid('INVALID_TASK', operation.id);
      next = { ...next, name: patch.name.trim() };
    }
    tasks[index] = next;
  } else if (operation.type === 'move') {
    if (old!.archived) invalid('TASK_ARCHIVED', operation.id);
    place(tasks, operation.id, operation.parentId, operation.beforeId);
  } else if (operation.type === 'archive') {
    const ids = new Set([operation.id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of tasks)
        if (t.parentId !== null && ids.has(t.parentId) && !ids.has(t.id)) {
          ids.add(t.id);
          grew = true;
        }
    }
    if (ids.size > 1 && !operation.includeDescendants) invalid('GROUP_HAS_CHILDREN', operation.id);
    tasks = tasks.map((t) => (ids.has(t.id) ? { ...t, archived: true } : t));
  } else if (operation.type === 'restore') {
    tasks[index] = { ...old!, archived: false };
  } else invalid('INVALID_OPERATION');
  validateTree(tasks);
  for (const t of tasks) validateTask(t, today);
  const sortCollaborators =
    operation.type === 'create' ||
    (operation.type === 'patch' && operation.patch.collaboratorIds !== undefined);
  tasks = tasks.map((t) => ({
    ...t,
    collaboratorIds:
      sortCollaborators && t.id === operation.id
        ? [...t.collaboratorIds].sort(compareTaskKeys)
        : [...t.collaboratorIds],
  }));
  const previous = new Map(state.map((t) => [t.id, t]));
  const changed = tasks.filter((t) => JSON.stringify(previous.get(t.id)) !== JSON.stringify(t));
  return {
    tasks,
    changedIds: changed.map((t) => t.id).sort(compareTaskKeys),
    requiresPreview: changed.some((t) => previewRequired(previous.get(t.id), t)),
  };
}
/** Flat preorder for stable WBS rendering; no recursion limit on deep groups. */
export function orderTaskTree(tasks: readonly TaskModel[]): TaskModel[] {
  validateTree(tasks);
  const children = new Map<string | null, TaskModel[]>();
  for (const t of tasks) {
    const list = children.get(t.parentId) ?? [];
    list.push(t);
    children.set(t.parentId, list);
  }
  for (const list of children.values()) list.sort(siblingOrder);
  const stack = [...(children.get(null) ?? [])].reverse(),
    result: TaskModel[] = [];
  while (stack.length) {
    const t = stack.pop()!;
    result.push(t);
    stack.push(...[...(children.get(t.id) ?? [])].reverse());
  }
  return result;
}
