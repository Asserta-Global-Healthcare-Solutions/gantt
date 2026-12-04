import { ENGINE_CONTRACT_VERSION } from '../../packages/scheduling-engine/src/index.ts';
import type {
  ProjectInput,
  TaskInput,
  Dependency,
} from '../../packages/scheduling-engine/src/index.ts';
/** AP-019 dataset preserved for size=1000, same RNG calls/seed and topology. */
export function performanceInput(size = 1000): ProjectInput {
  const SEED = 20261216;
  let state = SEED;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
  const id = (n: number) => `00000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
  const tasks: TaskInput[] = Array.from({ length: size }, (_, i) => ({
    id: id(i),
    kind: i % 20 === 0 ? 'milestone' : 'task',
    ...(i % 20 === 0 ? {} : { durationDays: (i % 3) + 1 }),
    ...(i % 31 === 0
      ? { scheduleMode: 'manual' as const, fixedStart: '2026-12-01' }
      : i % 43 === 0
        ? { status: 'en_curso' as const, actualStart: '2026-11-30' }
        : i % 47 === 0
          ? { status: 'completada' as const, actualStart: '2026-11-30', actualFinish: '2026-12-01' }
          : {}),
  }));
  // Milestones are never running (schema constraint).
  for (let i = 0; i < tasks.length; i++) {
    if (tasks[i]!.kind === 'milestone' && tasks[i]!.status === 'en_curso')
      tasks[i] = { id: id(i), kind: 'milestone' };
    if (tasks[i]!.kind === 'milestone' && tasks[i]!.status === 'completada')
      tasks[i] = { id: id(i), kind: 'milestone', status: 'completada', actualFinish: '2026-12-01' };
  }
  const dependencies: Dependency[] = [],
    seen = new Set<string>();
  function add(a: number, b: number, type: Dependency['type'], lagDays: number) {
    const key = `${a},${b},${type}`;
    if (seen.has(key)) return;
    seen.add(key);
    dependencies.push({
      id: `d${dependencies.length}`,
      predecessorId: id(a),
      successorId: id(b),
      type,
      lagDays,
    });
  }
  for (let i = 1; i < size; i++) add(i - 1, i, 'FS', 0);
  while (dependencies.length < 2000) {
    let a = random() % size,
      b = random() % size;
    if (a === b) continue;
    if (a > b) [a, b] = [b, a];
    add(a, b, (['FS', 'SS', 'FF', 'SF'] as const)[random() % 4]!, (random() % 5) - 2);
  }
  const input: ProjectInput = {
    project: { startDate: '2026-11-30', timezone: 'Europe/Madrid' },
    calendar: {
      weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
      exceptions: [{ date: '2026-12-08', minutes: 0 }],
    },
    today: '2026-12-02',
    engineVersion: ENGINE_CONTRACT_VERSION,
    tasks,
    dependencies,
  };
  return input;
}
