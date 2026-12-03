import { expect, it } from 'vitest';
import fc from 'fast-check';
import { validateProjectInput } from '../../packages/scheduling-engine/src/index.ts';
import type {
  ProjectInput,
  TaskInput,
  Dependency,
} from '../../packages/scheduling-engine/src/index.ts';
const base: ProjectInput = {
  project: { startDate: '2026-11-30', timezone: 'Europe/Madrid' },
  calendar: { weekdayMinutes: [480, 480, 480, 480, 480, 0, 0] },
  engineVersion: '1.1.1',
  tasks: [],
  dependencies: [],
};

// Independent cycle oracle: DFS colours, not the product's indegree/radix Kahn.
function dfsCycle(ids: readonly string[], edges: readonly Dependency[]): boolean {
  const adjacency = new Map(ids.map((id) => [id, [] as string[]]));
  for (const e of edges) adjacency.get(e.predecessorId)!.push(e.successorId);
  const colour = new Map<string, number>();
  function visit(id: string): boolean {
    if (colour.get(id) === 1) return true;
    if (colour.get(id) === 2) return false;
    colour.set(id, 1);
    for (const n of adjacency.get(id)!) if (visit(n)) return true;
    colour.set(id, 2);
    return false;
  }
  return ids.some(visit);
}
// Deliberately simple independent oracle: scan all remaining nodes and test prerequisites.
function minimumOrder(ids: readonly string[], edges: readonly Dependency[]): string[] {
  const remaining = new Set(ids),
    done = new Set<string>(),
    out: string[] = [];
  const predecessors = new Map(ids.map((id) => [id, [] as string[]]));
  for (const e of edges) predecessors.get(e.successorId)!.push(e.predecessorId);
  const candidates = [...ids].sort();
  while (remaining.size) {
    const next = candidates.find(
      (id) => remaining.has(id) && predecessors.get(id)!.every((p) => done.has(p)),
    );
    if (next === undefined) throw Error('cyclic oracle input');
    remaining.delete(next);
    done.add(next);
    out.push(next);
  }
  return out;
}
function graph(n: number, pairs: readonly (readonly [number, number])[], acyclic: boolean) {
  const tasks: TaskInput[] = Array.from({ length: n }, (_, i) => ({
    id: `N${i}`,
    kind: i % 7 === 0 ? 'milestone' : 'task',
    ...(i % 7 === 0 ? {} : { durationDays: 1 }),
    ...(i % 3 === 0 ? { scheduleMode: 'manual' as const, fixedStart: '2026-11-30' } : {}),
  }));
  const seen = new Set<string>();
  const dependencies: Dependency[] = [];
  for (const [a, b] of pairs) {
    let from = a % n,
      to = b % n;
    if (from === to) continue;
    if (acyclic && from > to) [from, to] = [to, from];
    const key = `${from},${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    dependencies.push({
      id: `D${dependencies.length}`,
      predecessorId: tasks[from]!.id,
      successorId: tasks[to]!.id,
      type: from % 2 === 0 ? 'FS' : 'SF',
      lagDays: (from % 5) - 2,
    });
  }
  return { ...base, tasks, dependencies };
}
const pairs = fc.array(fc.tuple(fc.nat(999), fc.nat(999)), { maxLength: 2000 });
it('PR-10: arbitrary graphs agree with independent DFS, including manual nodes', () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 90 }), pairs, (n, es) => {
      const input = graph(n, es, false);
      const expected = dfsCycle(
        input.tasks.map((t) => t.id),
        input.dependencies,
      );
      const r = validateProjectInput(input);
      expect(r.ok).toBe(!expected);
      if (!r.ok) expect(r.errors).toEqual([{ code: 'CYCLE' }]);
    }),
    { seed: 20261203, numRuns: 160 },
  );
});
it('PR-05: random DAGs up to1000 nodes match the independent minimum-order oracle under permutation', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 900, max: 1000 }),
      fc.array(fc.tuple(fc.nat(999), fc.nat(999)), { minLength: 1500, maxLength: 2000 }),
      (n, es) => {
        const input = graph(n, es, true);
        expect(
          dfsCycle(
            input.tasks.map((t) => t.id),
            input.dependencies,
          ),
        ).toBe(false);
        const expected = minimumOrder(
          input.tasks.map((t) => t.id),
          input.dependencies,
        );
        const r = validateProjectInput(input),
          permuted = validateProjectInput({
            ...input,
            tasks: [...input.tasks].reverse(),
            dependencies: [...input.dependencies].reverse(),
          });
        expect(r.ok).toBe(true);
        expect(permuted.ok).toBe(true);
        if (r.ok && permuted.ok) {
          expect(r.order).toEqual(expected);
          expect(permuted.order).toEqual(expected);
        }
      },
    ),
    { seed: 20261204, numRuns: 30 },
  );
}, 30000);

it('WBS cycles agree with independent per-node ancestor walk up to1000 nodes', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 1000 }),
      fc.array(fc.nat(1000), { minLength: 1, maxLength: 1000 }),
      (n, parents) => {
        const tasks: TaskInput[] = Array.from({ length: n }, (_, i) => ({
          id: `G${i}`,
          kind: 'group',
          ...(i % 5 === 0 ? {} : { parentId: `G${parents[i % parents.length]! % n}` }),
        }));
        const lookup = new Map(tasks.map((t) => [t.id, t]));
        const expected: string[] = [];
        for (const t of tasks) {
          const seen = new Set<string>();
          let node: TaskInput | undefined = t;
          while (node && !seen.has(node.id)) {
            seen.add(node.id);
            node = node.parentId ? lookup.get(node.parentId) : undefined;
          }
          if (node) expected.push(t.id);
        }
        const r = validateProjectInput({ ...base, tasks });
        if (!expected.length) expect(r.ok).toBe(true);
        else {
          expect(r.ok).toBe(false);
          if (!r.ok)
            expect(r.errors).toEqual(
              expected.sort().map((taskId) => ({ code: 'TREE_CYCLE', taskId })),
            );
        }
      },
    ),
    { seed: 20261205, numRuns: 100 },
  );
});
it('invalid graphs keep identical full errors under task/edge permutation', () => {
  fc.assert(
    fc.property(fc.integer({ min: 2, max: 100 }), pairs, (n, es) => {
      const input = graph(n, es, false);
      const tasks: TaskInput[] = [
        ...input.tasks,
        { id: 'bad', kind: 'task', parentId: 'missing', durationDays: 0, progress: 101 },
      ];
      const dependencies: Dependency[] = [
        ...input.dependencies,
        { id: 'bad-edge', predecessorId: 'absent', successorId: 'bad', type: 'FS', lagDays: 0.1 },
      ];
      expect(validateProjectInput({ ...input, tasks, dependencies })).toEqual(
        validateProjectInput({
          ...input,
          tasks: [...tasks].reverse(),
          dependencies: [...dependencies].reverse(),
        }),
      );
    }),
    { seed: 20261206, numRuns: 100 },
  );
});
