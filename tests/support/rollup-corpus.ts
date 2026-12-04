import { forwardInput } from './forward-corpus.ts';
import type { ProjectInput, TaskInput } from '../../packages/scheduling-engine/src/index.ts';
/** Arbitrary parent-before-child forest, including empty groups and mixed estimate coverage. */
export function rollupInput(values: readonly number[]): ProjectInput {
  const source = forwardInput(values, Math.max(1, values.length));
  const at = (i: number) => values[i % values.length] ?? i;
  const groups: TaskInput[] = Array.from({ length: 8 }, (_, i) => ({
    id: `G${i}`,
    kind: 'group',
    ...(i && at(i) % 3 ? { parentId: `G${at(i) % i}` } : {}),
  }));
  const tasks: TaskInput[] = source.tasks.map((t, i) => ({
    ...t,
    ...(at(i) % 5 ? { parentId: `G${at(i) % 8}` } : {}),
    estimatedEffortMinutes: at(i) % 7 === 0 ? 0 : at(i) + 1,
  }));
  tasks.push(
    { id: 'M0', kind: 'milestone', parentId: `G${at(0) % 8}` },
    {
      id: 'M1',
      kind: 'milestone',
      parentId: `G${at(1) % 8}`,
      status: 'completada',
      actualFinish: '2026-12-05',
    },
  );
  return { ...source, tasks: [...groups, ...tasks] };
}
