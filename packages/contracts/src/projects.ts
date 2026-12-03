import type {
  AuthorizationSnapshot,
  AuthorizationScope,
  ProjectAuthorizationDecision,
} from './authorization.ts';
export type ProjectRole = 'owner' | 'manager' | 'member' | 'viewer';
export type ProjectOperation =
  | 'edit'
  | 'access'
  | 'archive'
  | 'restore'
  | 'members'
  | 'member.upsert'
  | 'member.remove'
  | 'ownership.transfer';
export interface ProjectPolicy {
  can(
    snapshot: AuthorizationSnapshot,
    userId: string,
    capability: string,
    scope: AuthorizationScope,
    now: number,
  ): boolean;
  decide(
    snapshot: AuthorizationSnapshot,
    userId: string,
    projectId: string,
    operation: ProjectOperation,
    now: number,
    targetId?: string,
    role?: ProjectRole,
  ): ProjectAuthorizationDecision;
}
export interface ProjectCreate {
  code: string;
  name: string;
  clientLabel?: string | null;
  teamId?: string | null;
  visibility: 'standard' | 'restricted';
  startDate: string;
  deadline?: string | null;
  calendarVersionId: string;
}
export interface ProjectPatch {
  expectedRevision: number;
  code?: string;
  name?: string;
  clientLabel?: string | null;
  teamId?: string | null;
  visibility?: 'standard' | 'restricted';
  startDate?: string;
  deadline?: string | null;
  calendarVersionId?: string;
  status?: 'borrador' | 'activo' | 'en_pausa' | 'completado';
  confirmAccessChange?: boolean;
}
/** An explicit null means unassigned; omission never clears responsibility implicitly. */
export interface MemberChange {
  expectedRevision: number;
  userId: string;
  role?: Exclude<ProjectRole, 'owner'>;
  responsibleReplacement?: { userId: string | null };
}
