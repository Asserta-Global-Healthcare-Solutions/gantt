// Marcador del paquete @asserta/authorization. Evaluador deny-by-default con alcance org/team/project (AP-011a)
export const PACKAGE_NAME = '@asserta/authorization' as const;

export { can, canEditProjectPlan, orgAdministratorIds, projectDecision } from './policy.ts';

export type {
  AuthorizationSnapshot,
  AuthorizationCapability,
  AuthorizationScope,
  ProjectAuthorizationAction,
  ProjectAuthorizationDecision,
} from '@asserta/contracts';

export { projectOperationDecision } from './projects.ts';

export { taskFieldsDecision } from './tasks.ts';
