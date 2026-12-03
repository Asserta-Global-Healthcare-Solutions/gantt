// Independent test oracle: repeated relaxation and day-by-day calendar, never Kahn/product helpers.
import type { ProjectInput } from '../../packages/scheduling-engine/src/index.ts';
import { NaiveCalendar } from './naive-calendar.ts';
export function relaxedForward(input: ProjectInput) {
  const calendar = new NaiveCalendar(
    {
      weekdayMinutes: [...input.calendar.weekdayMinutes],
      exceptions: [...(input.calendar.exceptions ?? [])],
    },
    input.project.startDate,
  );
  const tasks = new Map(input.tasks.map((t) => [t.id, t]));
  const state = new Map(
    input.tasks
      .filter((t) => t.kind !== 'group')
      .map((t) => {
        const cls =
          t.status === 'completada'
            ? 'FACT_DONE'
            : t.actualStart !== undefined
              ? 'FACT_RUNNING'
              : t.scheduleMode === 'manual'
                ? 'MANUAL'
                : 'AUTO';
        const d = t.kind === 'milestone' ? 0 : t.durationDays!;
        const s =
          cls === 'FACT_DONE' && t.kind === 'milestone'
            ? calendar.B(t.actualFinish!)
            : cls === 'FACT_DONE' || cls === 'FACT_RUNNING'
              ? calendar.B(t.actualStart!)
              : cls === 'MANUAL'
                ? calendar.B(t.fixedStart!)
                : Math.max(0, t.notBefore ? calendar.B(t.notBefore) : 0);
        const f =
          cls === 'FACT_DONE'
            ? t.kind === 'milestone'
              ? s
              : calendar.Bend(t.actualFinish!)
            : cls === 'FACT_RUNNING' && t.remainingDurationDays !== undefined
              ? calendar.B(t.remainingAsOf!) + t.remainingDurationDays
              : s + d;
        return [t.id, { s, f, cls }];
      }),
  );
  for (let pass = 0; pass <= input.tasks.length; pass++) {
    let changed = false;
    for (const e of input.dependencies) {
      const a = state.get(e.predecessorId)!,
        b = state.get(e.successorId)!,
        t = tasks.get(e.successorId)!,
        d = t.kind === 'milestone' ? 0 : t.durationDays!;
      const previousS = b.s,
        previousF = b.f;
      if (b.cls === 'AUTO') {
        const candidates = {
          FS: a.f + e.lagDays,
          SS: a.s + e.lagDays,
          FF: a.f + e.lagDays - d,
          SF: a.s + e.lagDays - d,
        };
        b.s = Math.max(b.s, candidates[e.type]);
        b.f = b.s + d;
      } else if (b.cls === 'FACT_RUNNING') {
        if (e.type === 'FF') b.f = Math.max(b.f, a.f + e.lagDays);
        if (e.type === 'SF') b.f = Math.max(b.f, a.s + e.lagDays);
      }
      changed ||= b.s !== previousS || b.f !== previousF;
    }
    if (!changed) return { state, calendar };
  }
  throw Error('relaxation did not converge');
}
