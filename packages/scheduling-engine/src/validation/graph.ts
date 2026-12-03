import type { Dependency, TaskInput } from './types.ts';

interface Node {
  zero?: Node;
  one?: Node;
  id?: string;
}
/** Prefix-free binary encoding: end=0, each UTF-16 unit=1 + 16 bits.
 * Minimum ready ID in O(ID length), without locale, recursion, sorting or scanning V.
 * IDs are unique (validated at the boundary); an ID is inserted once by Kahn.
 */
class ReadyIds {
  private root: Node = {};
  add(id: string): void {
    let node = this.root;
    for (let i = 0; i < id.length; i++) {
      node = node.one ??= {};
      const unit = id.charCodeAt(i);
      for (let bit = 15; bit >= 0; bit--) {
        node = (unit & (1 << bit)) === 0 ? (node.zero ??= {}) : (node.one ??= {});
      }
    }
    (node.zero ??= {}).id = id;
  }
  take(): string | undefined {
    let node = this.root;
    const path: { parent: Node; branch: 'zero' | 'one' }[] = [];
    while (node.id === undefined) {
      const branch = node.zero ? 'zero' : 'one';
      const child = node[branch];
      if (!child) return undefined;
      path.push({ parent: node, branch });
      node = child;
    }
    const id = node.id;
    delete node.id;
    for (let i = path.length - 1; i >= 0; i--) {
      const { parent, branch } = path[i]!;
      if (node.zero || node.one || node.id !== undefined) break;
      delete parent[branch];
      node = parent;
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
  const ready = new ReadyIds();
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
