import type { AuthorizationSnapshot, ProjectAuthorizationDecision } from './authorization.ts';
export const TASK_KINDS = ['group', 'task', 'milestone'] as const;
export const TASK_STATUSES = ['pendiente', 'en_curso', 'bloqueada', 'completada'] as const;
export const TASK_PRIORITIES = ['baja', 'normal', 'alta', 'urgente'] as const;
export const SCHEDULE_MODES = ['auto', 'manual'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export interface TaskModel {
  readonly id: string;
  readonly parentId: string | null;
  readonly kind: TaskKind;
  readonly sortKey: string;
  readonly name: string;
  readonly description: string | null;
  readonly priority: (typeof TASK_PRIORITIES)[number];
  readonly status: TaskStatus;
  readonly progress: number | null;
  readonly responsibleUserId: string | null;
  readonly collaboratorIds: readonly string[];
  readonly durationDays: number | null;
  readonly estimatedEffortMinutes: number | null;
  readonly scheduleMode: (typeof SCHEDULE_MODES)[number];
  readonly fixedStart: string | null;
  readonly notBefore: string | null;
  readonly deadline: string | null;
  readonly actualStart: string | null;
  readonly actualFinish: string | null;
  readonly remainingDurationDays: number | null;
  readonly remainingAsOf: string | null;
  readonly archived: boolean;
}
export type TaskPatch = Partial<
  Pick<
    TaskModel,
    | 'name'
    | 'description'
    | 'priority'
    | 'status'
    | 'progress'
    | 'responsibleUserId'
    | 'collaboratorIds'
    | 'durationDays'
    | 'estimatedEffortMinutes'
    | 'scheduleMode'
    | 'fixedStart'
    | 'notBefore'
    | 'deadline'
    | 'actualStart'
    | 'actualFinish'
    | 'remainingDurationDays'
    | 'remainingAsOf'
  >
>;
export type TaskCreate = { kind: TaskKind; name: string } & TaskPatch;
export type TaskOperation =
  | {
      readonly type: 'create';
      readonly id: string;
      readonly input: TaskCreate;
      readonly parentId: string | null;
      readonly beforeId: string | null;
    }
  | { readonly type: 'patch'; readonly id: string; readonly patch: TaskPatch }
  | {
      readonly type: 'move';
      readonly id: string;
      readonly parentId: string | null;
      readonly beforeId: string | null;
    }
  | { readonly type: 'archive'; readonly id: string; readonly includeDescendants: boolean }
  | { readonly type: 'restore'; readonly id: string };
export interface TaskEffect {
  readonly tasks: readonly TaskModel[];
  readonly changedIds: readonly string[];
  readonly requiresPreview: boolean;
}
export interface TaskAuthorizationFacts {
  readonly id: string;
  readonly projectId: string;
  readonly archived: boolean;
  readonly responsibleUserId: string | null;
  readonly collaboratorIds: readonly string[];
}
export interface TaskPolicy {
  canRead(
    snapshot: AuthorizationSnapshot,
    actorId: string,
    projectId: string,
    now: number,
  ): boolean;
  decide(
    snapshot: AuthorizationSnapshot,
    actorId: string,
    target: TaskAuthorizationFacts,
    fields: readonly string[],
    structural: boolean,
    now: number,
  ): ProjectAuthorizationDecision;
}
