import type * as Engine from '../../packages/scheduling-engine/src/index.ts';
import type { GoldenCase, GoldenFile } from './calendar-cases.ts';

export function validationInput(
  defaults: Record<string, unknown> | undefined,
  input: Record<string, unknown>,
): Engine.ProjectInput {
  const merged = {
    tasks: [],
    dependencies: [],
    engineVersion: '1.1.1',
    ...defaults,
    ...input,
  } as Record<string, unknown>;
  // Golden JSON uses null to explicitly remove inherited today. Engine optional is undefined.
  if (merged.today === null) delete merged.today;
  return merged as unknown as Engine.ProjectInput;
}
export function isPrecalculationError(file: GoldenFile, kase: GoldenCase): boolean {
  return (
    file.kind === 'schedule' &&
    kase.expected.outcome === 'error' &&
    Array.isArray(kase.expected.errors) &&
    !kase.expected.errors.includes('HORIZON_EXCEEDED')
  );
}
export function evaluateValidationCase(
  engine: typeof Engine,
  defaults: Record<string, unknown> | undefined,
  kase: GoldenCase,
) {
  const result = engine.validateProjectInput(validationInput(defaults, kase.input));
  return result.ok
    ? { outcome: 'ok', order: result.order }
    : { outcome: 'error', errors: [...new Set(result.errors.map((e) => e.code))].sort() };
}
/** Serializable projection only: Calendar functions are deliberately not serialized. */
export function validationProjection(
  engine: typeof Engine,
  inputs: readonly Engine.ProjectInput[],
) {
  return inputs.map((input) => {
    const result = engine.validateProjectInput(input);
    return result.ok ? { ok: true, order: result.order } : result;
  });
}
export function validationCorpus(): Engine.ProjectInput[] {
  const base: Engine.ProjectInput = {
    project: { startDate: '2026-11-30', timezone: 'Europe/Madrid' },
    calendar: { weekdayMinutes: [480, 480, 480, 480, 480, 0, 0] },
    engineVersion: '1.1.1',
    today: '2026-12-01',
    tasks: [],
    dependencies: [],
  };
  const inputs: Engine.ProjectInput[] = [];
  for (let size = 1; size <= 100; size++) {
    const tasks: Engine.TaskInput[] = Array.from({ length: size }, (_, i) => ({
      id: `T${i}`,
      kind: 'task',
      durationDays: 1,
      ...(i % 3 === 0 ? { scheduleMode: 'manual' as const, fixedStart: '2026-11-30' } : {}),
    }));
    const dependencies: Engine.Dependency[] = tasks.slice(1).map((t, i) => ({
      id: `d${i}`,
      predecessorId: tasks[i]!.id,
      successorId: t.id,
      type: 'FS',
      lagDays: 0,
    }));
    inputs.push({ ...base, tasks, dependencies });
    inputs.push({
      ...base,
      tasks: [...tasks].reverse(),
      dependencies: [
        ...dependencies,
        {
          id: 'cycle',
          predecessorId: tasks.at(-1)!.id,
          successorId: tasks[0]!.id,
          type: 'SF' as const,
          lagDays: -1,
        },
      ].reverse(),
    });
  }
  inputs.push({
    ...base,
    tasks: [
      { id: 'G', kind: 'group', parentId: 'G' },
      {
        id: 'A',
        kind: 'task',
        durationDays: 0,
        progress: 101,
        parentId: 'missing',
        actualStart: '2027-01-01',
      },
    ],
    dependencies: [{ id: 'bad', predecessorId: 'G', successorId: 'A', type: 'SS', lagDays: 0.5 }],
  });
  return inputs;
}
