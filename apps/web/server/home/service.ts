import { can } from '@asserta/authorization';
import { createHomeService } from '@asserta/database/home';
import type { createDb } from '@asserta/database/auth';
import { todayIn, parseIsoDate } from '@asserta/scheduling-engine';
import { evaluatePlan } from '../plan/service.ts';
import { PlanServiceError } from '@asserta/database/plan';
export function createHome(
  db: ReturnType<typeof createDb>,
  context: { orgId: string; actorId: string },
  clock: () => number,
) {
  return createHomeService(db, context, clock, {
    can,
    today: todayIn,
    projectRows: (state, now) => {
      try {
        const result = evaluatePlan(state, { tasks: [], dependencies: [] }, now);
        return result.snapshot.tasks.flatMap((t) =>
          t.kind === 'group' || t.finish === null
            ? []
            : [
                {
                  id: t.id,
                  finish: t.finish,
                  today: result.today,
                  within14Days:
                    parseIsoDate(t.finish) >= parseIsoDate(result.today) &&
                    parseIsoDate(t.finish) <= parseIsoDate(result.today) + 14,
                },
              ],
        );
      } catch (error) {
        if (error instanceof PlanServiceError && error.status === 422) return null;
        throw error;
      }
    },
  });
}
