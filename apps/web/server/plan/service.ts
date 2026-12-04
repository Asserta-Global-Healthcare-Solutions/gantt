import { can, canEditProjectPlan, taskFieldsDecision } from '@asserta/authorization';
import { applyTaskOperation, TaskDomainError } from '@asserta/domain';
import { createPlanService, PlanServiceError } from '@asserta/database/plan';
import type { createDb } from '@asserta/database/auth';
import {
  schedulePlan,
  createCalendar,
  todayIn,
  ENGINE_CONTRACT_VERSION,
} from '@asserta/scheduling-engine';
import type { ProjectInput, TaskInput } from '@asserta/scheduling-engine';
import type { PlanChange, PlanState } from '@asserta/contracts';
import { createPlanReceipts, planHash } from './receipt.ts';
import { planChangeSchema } from './schema.ts';
export function evaluatePlan(state: PlanState, change: PlanChange, now: number) {
  const project = { ...state.project, ...change.project },
    today = todayIn(now, state.calendar.timezone);
  if (project.deadline !== null && project.deadline < project.startDate)
    throw new PlanServiceError(422, 'INVALID_PROJECT_DATES');
  let tasks = state.tasks;
  try {
    for (const op of change.tasks) tasks = [...applyTaskOperation(tasks, op, today).tasks];
  } catch (error) {
    if (error instanceof TaskDomainError) throw new PlanServiceError(422, error.code);
    throw error;
  }
  if (tasks.some((t) => t.archived && !state.tasks.some((old) => old.id === t.id)))
    throw new PlanServiceError(422, 'INVALID_OPERATION_SEQUENCE');
  const dependencies = state.dependencies.map((d) => ({ ...d }));
  for (const op of change.dependencies) {
    const id = op.type === 'put' ? op.dependency.id : op.id,
      index = dependencies.findIndex((d) => d.id === id);
    if (op.type === 'archive') {
      if (index < 0) throw new PlanServiceError(422, 'UNKNOWN_DEPENDENCY');
      dependencies[index] = { ...dependencies[index]!, archived: true };
    } else {
      const old = dependencies[index],
        d = op.dependency;
      if (
        old &&
        (old.predecessorId !== d.predecessorId ||
          old.successorId !== d.successorId ||
          old.type !== d.type)
      )
        throw new PlanServiceError(422, 'IMMUTABLE_DEPENDENCY_ID');
      if (
        dependencies.some(
          (other) =>
            other.id !== d.id &&
            other.predecessorId === d.predecessorId &&
            other.successorId === d.successorId &&
            other.type === d.type,
        )
      )
        throw new PlanServiceError(422, 'DUPLICATE_DEPENDENCY');
      const value = { ...d, archived: false };
      if (index < 0) dependencies.push(value);
      else dependencies[index] = value;
    }
  }
  const active = new Set(tasks.filter((t) => !t.archived).map((t) => t.id));
  // An explicit new link cannot silently disappear because its endpoint is archived or unknown.
  for (const op of change.dependencies)
    if (
      op.type === 'put' &&
      (!active.has(op.dependency.predecessorId) || !active.has(op.dependency.successorId))
    )
      throw new PlanServiceError(422, 'UNKNOWN_TASK');
  const taskInputs: TaskInput[] = tasks
    .filter((t) => !t.archived)
    .map((t) => {
      const input: Record<string, unknown> = {
        id: t.id,
        kind: t.kind,
        ...(t.parentId === null ? {} : { parentId: t.parentId }),
      };
      if (t.kind === 'group') {
        if (t.deadline !== null) input.deadline = t.deadline;
        return input as unknown as TaskInput;
      }
      for (const field of [
        'durationDays',
        'scheduleMode',
        'fixedStart',
        'notBefore',
        'deadline',
        'status',
        'progress',
        'actualStart',
        'actualFinish',
        'remainingDurationDays',
        'remainingAsOf',
        'estimatedEffortMinutes',
      ] as const)
        if (t[field] !== null) input[field] = t[field];
      return input as unknown as TaskInput;
    });
  const input: ProjectInput = {
    project: { startDate: project.startDate, timezone: state.calendar.timezone },
    calendar: {
      weekdayMinutes: state.calendar.weekdayMinutes,
      exceptions: state.calendar.exceptions,
    },
    today,
    engineVersion: ENGINE_CONTRACT_VERSION,
    tasks: taskInputs,
    dependencies: dependencies
      .filter((d) => !d.archived && active.has(d.predecessorId) && active.has(d.successorId))
      .map((d) => ({
        id: d.id,
        predecessorId: d.predecessorId,
        successorId: d.successorId,
        type: d.type,
        lagDays: d.lagDays,
      })),
    previousConflicts: state.previousConflicts,
  };
  const result = schedulePlan(input);
  if (!result.ok)
    throw new PlanServiceError(422, 'PLAN_VALIDATION_FAILED', { errors: result.errors });
  const calendar = createCalendar(input.calendar, project.startDate);
  if (!calendar.ok) throw new PlanServiceError(422, 'INVALID_CALENDAR');
  if (project.deadline !== null && project.deadline > calendar.calendar.horizon.limitDate)
    throw new PlanServiceError(422, 'INVALID_PROJECT_DATES');
  return {
    project,
    tasks,
    dependencies,
    input,
    snapshot: result.plan,
    snapshotHash: planHash(result.plan),
    today,
    boundaries: result.plan.tasks.map((t) => ({
      id: t.id,
      start: t.startIdx === null ? null : calendar.calendar.dateOf(t.startIdx),
      end: t.finishIdx === null ? null : calendar.calendar.dateOf(t.finishIdx),
      progress: t.progress,
    })),
    conflicts: result.plan.conflicts,
    newConflicts: result.plan.newConflicts,
  };
}
export function createPlans(
  db: ReturnType<typeof createDb>,
  context: { orgId: string; actorId: string; correlationId: string },
  clock: () => number,
  key: Uint8Array,
  mismatch: () => void = () => {},
) {
  const receipts = createPlanReceipts(key);
  return createPlanService(
    db,
    context,
    clock,
    {
      canRead: (s, a, p, n) => can(s, a, 'project.read', { type: 'project', id: p }, n),
      canEdit: canEditProjectPlan,
      decide: taskFieldsDecision,
    },
    {
      parse: (input) => {
        const result = planChangeSchema.safeParse(input);
        if (!result.success) throw new PlanServiceError(400, 'INVALID_REQUEST');
        return result.data as PlanChange;
      },
      hash: planHash,
      evaluate: evaluatePlan,
      issue: (scope, evaluation, now) =>
        receipts.issue(scope, evaluation.snapshotHash, evaluation.today, now),
      verify: (token, scope, evaluation, now) =>
        receipts.verify(token, scope, evaluation.snapshotHash, evaluation.today, now),
      mismatch,
    },
  );
}
