export interface HomeTask {
  id: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  name: string;
  kind: 'task' | 'milestone';
  status: string;
  priority: string;
  progress: number | null;
  finish: string;
  today: string;
  relation: 'responsable' | 'colaborador';
  overdue: boolean;
}
export interface HomeConflict {
  taskId: string;
  projectId: string;
  projectCode: string;
  taskName: string;
  dependencyId: string;
  kind: string;
  requiredDate: string;
  actualDate: string;
  deficitDays: number;
  acknowledged: boolean;
}
export interface HomeProject {
  id: string;
  code: string;
  name: string;
  visibility: string;
  status: string;
  startDate: string;
  createdAt: string;
}
export interface HomeDashboard {
  user: { id: string; displayName: string };
  today: string;
  access: { platformAdmin: boolean; canCreateProject: boolean; canReadAudit: boolean };
  counts: { open: number; overdue: number; conflicts: number; milestones: number };
  tasks: HomeTask[];
  milestones: Omit<HomeTask, 'relation'>[];
  conflicts: HomeConflict[];
  projects: HomeProject[];
  invalidPlanProjects: number;
  totalMatching: number;
  hasMore: boolean;
}
