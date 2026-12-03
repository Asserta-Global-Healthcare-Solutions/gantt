import type { Dependency, TaskInput } from './types.ts';

/** Stable MSD radix order. Encodes UTF-16 unit+1 in three bytes (0 is end).
 * No comparison sort; each ID prefix is visited a constant number of times.
 */
function orderedIds(input: readonly string[]): string[] {
  const ids = [...input],
    scratch: string[] = new Array(ids.length);
  const count = new Uint32Array(256),
    offset = new Uint32Array(256),
    cursor = new Uint32Array(256);
  const pending = [{ first: 0, last: ids.length, depth: 0 }];
  const digit = (id: string, depth: number) => {
    const position = Math.floor(depth / 3),
      unit = position < id.length ? id.charCodeAt(position) + 1 : 0;
    return (unit >>> ((2 - (depth % 3)) * 8)) & 255;
  };
  while (pending.length) {
    const { first, last, depth } = pending.pop()!;
    if (last - first < 2) continue;
    count.fill(0);
    for (let i = first; i < last; i++) {
      const d = digit(ids[i]!, depth);
      count[d] = count[d]! + 1;
    }
    let next = first;
    for (let d = 0; d < 256; d++) {
      offset[d] = cursor[d] = next;
      next += count[d]!;
      if (count[d]! > 1) pending.push({ first: offset[d]!, last: next, depth: depth + 1 });
    }
    for (let i = first; i < last; i++) {
      const id = ids[i]!,
        d = digit(id, depth),
        position = cursor[d]!;
      scratch[position] = id;
      cursor[d] = position + 1;
    }
    for (let i = first; i < last; i++) ids[i] = scratch[i]!;
  }
  return ids;
}
/** Lexical ranks plus hierarchical 32-bit ready masks, at most seven levels for
 * JS-indexable collections. No per-activation allocation or comparison heap.
 * Kahn remains linear in nodes/edges and ID encoding length.
 */
class ReadyIds {
  private readonly ids: readonly string[];
  private readonly ranks: Map<string, number>;
  private readonly levels: Uint32Array[] = [];
  constructor(ids: readonly string[]) {
    this.ids = orderedIds(ids);
    this.ranks = new Map(this.ids.map((id, i) => [id, i]));
    let words = Math.ceil(ids.length / 32);
    while (words > 0) {
      this.levels.push(new Uint32Array(words));
      if (words === 1) break;
      words = Math.ceil(words / 32);
    }
  }
  add(id: string): void {
    let index = this.ranks.get(id)!;
    for (const level of this.levels) {
      const word = index >>> 5,
        mask = 1 << (index & 31),
        previous = level[word]!;
      level[word] = previous | mask;
      if (previous !== 0) break;
      index = word;
    }
  }
  take(): string | undefined {
    if (!this.levels.length || this.levels.at(-1)![0] === 0) return undefined;
    let index = 0;
    for (let i = this.levels.length - 1; i >= 0; i--) {
      const word = this.levels[i]![index]!;
      index = index * 32 + 31 - Math.clz32(word & -word);
    }
    const id = this.ids[index]!;
    for (const level of this.levels) {
      const word = index >>> 5,
        mask = 1 << (index & 31);
      level[word] = level[word]! & ~mask;
      if (level[word] !== 0) break;
      index = word;
    }
    return id;
  }
}

/** Assumes referentially valid leaf/milestone edges. null means a cycle, never a partial order. */
export function dependencyOrder(
  tasks: readonly TaskInput[],
  dependencies: readonly Dependency[],
): string[] | null {
  const indegree = new Map<string, number>();
  const successors = new Map<string, string[]>();
  for (const task of tasks)
    if (task.kind !== 'group') {
      indegree.set(task.id, 0);
      successors.set(task.id, []);
    }
  for (const edge of dependencies) {
    indegree.set(edge.successorId, indegree.get(edge.successorId)! + 1);
    successors.get(edge.predecessorId)!.push(edge.successorId);
  }
  const ready = new ReadyIds([...indegree.keys()]);
  for (const [id, degree] of indegree) if (degree === 0) ready.add(id);
  const order: string[] = [];
  for (let id = ready.take(); id !== undefined; id = ready.take()) {
    order.push(id);
    for (const next of successors.get(id)!) {
      const degree = indegree.get(next)! - 1;
      indegree.set(next, degree);
      if (degree === 0) ready.add(next);
    }
  }
  return order.length === indegree.size ? order : null;
}

/** Each child has at most one parent. Iterative memoization marks all nodes whose
 * ancestor chain enters a cycle (including descendants), matching the WBS rejection rule.
 */
export function cyclicAncestry(tasks: readonly TaskInput[]): string[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const cyclic = new Map<string, boolean>();
  for (const task of tasks) {
    let current: TaskInput | undefined = task;
    const path: string[] = [];
    const seen = new Set<string>();
    while (current && !cyclic.has(current.id) && !seen.has(current.id)) {
      seen.add(current.id);
      path.push(current.id);
      current = current.parentId === undefined ? undefined : byId.get(current.parentId);
    }
    const entersCycle =
      current !== undefined && (seen.has(current.id) || cyclic.get(current.id) === true);
    for (const id of path) cyclic.set(id, entersCycle);
  }
  return tasks.filter((task) => cyclic.get(task.id)).map((task) => task.id);
}
