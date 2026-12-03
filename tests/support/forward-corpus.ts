import type {
  ProjectInput,
  TaskInput,
  Dependency,
} from '../../packages/scheduling-engine/src/index.ts';
/** Valid synthetic DAGs; pseudo-random choices are passed as numbers, not ambient random/clock. */
export function forwardInput(values: readonly number[], size = 20): ProjectInput {
  const at = (i: number) => (values.length ? values[i % values.length]! : i);
  const tasks: TaskInput[] = Array.from({ length: size }, (_, i) => {
    const n = at(i),
      mode = n % 4,
      duration = (n % 6) + 1;
    const dates = ['2026-11-26', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'];
    const start = dates[Math.floor(n / 4) % dates.length]!;
    return {
      id: `T${i}`,
      kind: 'task',
      durationDays: duration,
      estimatedEffortMinutes: n % 500,
      progress: mode === 3 ? 100 : n % 100,
      ...(mode === 0
        ? { scheduleMode: 'auto' as const, notBefore: '2026-11-30' }
        : mode === 1
          ? { scheduleMode: 'manual' as const, fixedStart: start }
          : mode === 2
            ? {
                status: 'en_curso' as const,
                actualStart: start,
                ...(n % 3 === 0
                  ? { remainingDurationDays: duration, remainingAsOf: '2026-12-04' }
                  : {}),
              }
            : { status: 'completada' as const, actualStart: start, actualFinish: '2026-12-04' }),
    };
  });
  const dependencies: Dependency[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < values.length; i++) {
    let a = at(i) % size,
      b = at(i + 1) % size;
    if (a === b) continue;
    if (a > b) [a, b] = [b, a];
    const type = (['FS', 'SS', 'FF', 'SF'] as const)[at(i + 2) % 4]!,
      key = `${a},${b},${type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    dependencies.push({
      id: `D${dependencies.length}`,
      predecessorId: `T${a}`,
      successorId: `T${b}`,
      type,
      lagDays: (at(i + 3) % 7) - 3,
    });
  }
  return {
    project: { startDate: '2026-11-30', timezone: 'Europe/Madrid' },
    calendar: {
      weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
      exceptions: [
        { date: '2026-12-05', minutes: 120 },
        { date: '2026-12-08', minutes: 0 },
      ],
    },
    today: '2026-12-31',
    engineVersion: '1.1.1',
    tasks,
    dependencies,
  };
}
export function forwardCorpus(): ProjectInput[] {
  let state = 20261211;
  const inputs: ProjectInput[] = [];
  for (let n = 0; n < 100; n++) {
    const values = Array.from({ length: 100 }, () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state % 10000;
    });
    inputs.push(forwardInput(values, (n % 40) + 1));
  }
  return inputs;
}
