import type * as Engine from '../../packages/scheduling-engine/src/index.ts';
import type { GoldenCase, GoldenFile } from './calendar-cases.ts';
import { validationInput } from './validation-cases.ts';
export function groupPlanCase(file: GoldenFile, kase: GoldenCase): boolean {
  if (file.kind !== 'schedule') return false;
  const input = validationInput(file.defaults, kase.input),
    groups = new Set(input.tasks.filter((t) => t.kind === 'group').map((t) => t.id));
  return (
    Object.keys(kase.expected.tasks ?? {}).some((id) => groups.has(id)) &&
    Object.values(kase.expected.tasks as Record<string, object>).every((task) =>
      Object.keys(task).every((k) =>
        ['class', 'startIdx', 'finishIdx', 'start', 'finish', 'progress'].includes(k),
      ),
    )
  );
}
export function evaluatePlanCase(
  engine: typeof Engine,
  defaults: Record<string, unknown> | undefined,
  kase: GoldenCase,
) {
  const r = engine.schedulePlan(validationInput(defaults, kase.input));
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
