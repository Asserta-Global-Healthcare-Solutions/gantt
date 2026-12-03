import { can, projectOperationDecision } from '@asserta/authorization';
import { createProjectService } from '@asserta/database/projects';
import type { createDb } from '@asserta/database/auth';
import { createCalendar, isValidIsoDate } from '@asserta/scheduling-engine';

export function createProjects(
  db: ReturnType<typeof createDb>,
  context: { orgId: string; actorId: string; correlationId: string },
  clock: () => number,
) {
  return createProjectService(
    db,
    context,
    clock,
    { can, decide: projectOperationDecision },
    (version, start, deadline) => {
      if (
        !isValidIsoDate(start) ||
        (deadline !== null && (!isValidIsoDate(deadline) || deadline < start))
      )
        return false;
      const result = createCalendar(version, start);
      return (
        result.ok &&
        result.calendar.isWorkingDay(start) &&
        (deadline === null || deadline <= result.calendar.horizon.limitDate)
      );
    },
  );
}
