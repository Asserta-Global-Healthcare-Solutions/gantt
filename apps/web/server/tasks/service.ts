import { can, taskFieldsDecision } from '@asserta/authorization';
import { applyTaskOperation, orderTaskTree, TaskDomainError } from '@asserta/domain';
import { todayIn } from '@asserta/scheduling-engine';
import { createTaskService, TaskServiceError } from '@asserta/database/tasks';
import type { createDb } from '@asserta/database/auth';
export function createTasks(
  db: ReturnType<typeof createDb>,
  context: { orgId: string; actorId: string; correlationId: string },
  clock: () => number,
) {
  return createTaskService(
    db,
    context,
    clock,
    {
      canRead: (snapshot, actor, projectId, now) =>
        can(snapshot, actor, 'project.read', { type: 'project', id: projectId }, now),
      decide: taskFieldsDecision,
    },
    {
      apply: (state, operation, today) => {
        try {
          return applyTaskOperation(state, operation, today);
        } catch (error) {
          if (error instanceof TaskDomainError) throw new TaskServiceError(422, error.code);
          throw error;
        }
      },
      order: orderTaskTree,
      today: todayIn,
    },
  );
}
