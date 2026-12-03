import type * as Engine from '../../packages/scheduling-engine/src/index.ts';
import type { GoldenCase, GoldenFile } from './calendar-cases.ts';
import { validationInput } from './validation-cases.ts';
const fields = new Set(['class', 'startIdx', 'finishIdx', 'start', 'finish', 'progress']);
export function isForwardCase(file: GoldenFile, kase: GoldenCase): boolean {
  if (file.kind !== 'schedule') return false;
  if (kase.expected.outcome === 'error') return true;
  const input = validationInput(file.defaults, kase.input),
    groups = new Set(input.tasks.filter((t) => t.kind === 'group').map((t) => t.id));
  return !Object.keys((kase.expected.tasks ?? {}) as object).some((id) => groups.has(id));
}
export function fullForwardCase(file: GoldenFile, kase: GoldenCase): boolean {
  return (
    isForwardCase(file, kase) &&
    Object.values((kase.expected.tasks ?? {}) as Record<string, object>).every((t) =>
      Object.keys(t).every((k) => fields.has(k)),
    )
  );
}
export function forwardExpected(kase: GoldenCase): Record<string, unknown> {
  const tasks = kase.expected.tasks as Record<string, Record<string, unknown>> | undefined;
  return {
    ...kase.expected,
    ...(tasks
      ? {
          tasks: Object.fromEntries(
            Object.entries(tasks).map(([id, t]) => [
              id,
              Object.fromEntries(Object.entries(t).filter(([k]) => fields.has(k))),
            ]),
          ),
        }
      : {}),
  };
}
export function evaluateForwardCase(
  engine: typeof Engine,
  defaults: Record<string, unknown> | undefined,
  kase: GoldenCase,
) {
  const r = engine.scheduleForward(validationInput(defaults, kase.input));
  if (!r.ok) return { outcome: 'error', errors: [...new Set(r.errors.map((e) => e.code))].sort() };
  return {
    outcome: 'ok',
    projectFinishIdx: r.plan.projectFinishIdx,
    tasks: Object.fromEntries(r.plan.tasks.map((t) => [t.id, t])),
    warnings: r.plan.warnings,
    conflicts: r.plan.conflicts,
    newConflicts: r.plan.newConflicts.map((c) => c.dependencyId),
  };
}
