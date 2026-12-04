import { expect, it } from 'vitest';
import { schedulePlan } from '../index.ts';
import type { ProjectInput, TaskInput, SchedulingPlan } from '../index.ts';
const base: ProjectInput = {
  project: { startDate: '2026-11-30', timezone: 'Europe/Madrid' },
  calendar: { weekdayMinutes: [480, 480, 480, 480, 480, 0, 0] },
  engineVersion: '1.1.1',
  tasks: [],
  dependencies: [],
};
function plan(tasks: readonly TaskInput[]): SchedulingPlan {
  const r = schedulePlan({ ...base, tasks });
  if (!r.ok) throw Error(JSON.stringify(r.errors));
  return r.plan;
}
const group = (id: string, parentId?: string): TaskInput => ({
  id,
  kind: 'group',
  ...(parentId ? { parentId } : {}),
});
const leaf = (id: string, patch: Partial<TaskInput> = {}): TaskInput => ({
  id,
  kind: 'task',
  durationDays: 1,
  ...patch,
});
it('empty forests, nested empty groups, ignored group status, and deadline without dates', () => {
  expect(plan([]).tasks).toEqual([]);
  const r = plan([
    { ...group('A'), status: 'completada', progress: 100, deadline: '2026-11-29' },
    group('B', 'A'),
  ]);
  expect(r.warnings).toEqual([]);
  for (const t of r.tasks)
    expect(t).toMatchObject({
      class: 'GROUP',
      start: null,
      finish: null,
      startIdx: null,
      finishIdx: null,
      progress: null,
    });
});
it.each([undefined, 0])(
  'missing or zero effort switches every descendant to duration: %s',
  (estimatedEffortMinutes) => {
    const r = plan([
      group('G'),
      group('H', 'G'),
      leaf('A', { parentId: 'H', estimatedEffortMinutes: 900, progress: 100 }),
      leaf('B', {
        parentId: 'G',
        durationDays: 3,
        ...(estimatedEffortMinutes === undefined ? {} : { estimatedEffortMinutes }),
      }),
    ]);
    expect(r.tasks.find((t) => t.id === 'G')?.progress).toBe(25);
    expect(r.tasks.find((t) => t.id === 'H')?.progress).toBe(100);
  },
);
it('exact half-up near MAX_SAFE_INTEGER with aggregate weights beyond safe integers', () => {
  const effort = Number.MAX_SAFE_INTEGER;
  const r = plan([
    group('G'),
    leaf('A', { parentId: 'G', estimatedEffortMinutes: effort, progress: 0 }),
    leaf('B', { parentId: 'G', estimatedEffortMinutes: effort - 1, progress: 1 }),
  ]);
  expect(r.tasks.find((t) => t.id === 'G')?.progress).toBe(0);
  const tie = plan([
    group('G'),
    leaf('A', { parentId: 'G', estimatedEffortMinutes: effort, progress: 0 }),
    leaf('B', { parentId: 'G', estimatedEffortMinutes: effort, progress: 1 }),
  ]);
  expect(tie.tasks.find((t) => t.id === 'G')?.progress).toBe(1);
});
it('milestone-only completion uses facts; pending milestones, mixed weights and done tasks', () => {
  const m: TaskInput = {
    id: 'M',
    kind: 'milestone',
    parentId: 'G',
    status: 'completada',
    actualFinish: '2026-12-05',
  };
  expect(
    plan([
      group('G'),
      m,
      { id: 'N', kind: 'milestone', parentId: 'G' },
      { id: 'O', kind: 'milestone', parentId: 'G' },
    ]).tasks.find((t) => t.id === 'G')?.progress,
  ).toBe(33);
  expect(
    plan([
      group('G'),
      m,
      leaf('A', {
        parentId: 'G',
        status: 'completada',
        actualStart: '2026-11-30',
        actualFinish: '2026-12-01',
      }),
    ]).tasks.find((t) => t.id === 'G')?.progress,
  ).toBe(100);
  expect(
    plan([group('G'), { id: 'N', kind: 'milestone', parentId: 'G' }]).tasks.find(
      (t) => t.id === 'G',
    )?.progress,
  ).toBe(0);
});
it('displayed actual dates and indices aggregate independently; deadline compares displayed finish', () => {
  const r = plan([
    { ...group('G'), deadline: '2026-12-04' },
    leaf('A', {
      parentId: 'G',
      status: 'completada',
      actualStart: '2026-11-29',
      actualFinish: '2026-12-05',
    }),
    { ...group('E'), deadline: '2026-12-04' },
  ]);
  expect(r.tasks.find((t) => t.id === 'G')).toMatchObject({
    start: '2026-11-29',
    finish: '2026-12-05',
    startIdx: 0,
    finishIdx: 5,
    progress: 100,
  });
  expect(r.warnings.filter((w) => w.taskId === 'G')).toEqual([
    { code: 'DEADLINE_EXCEEDED', taskId: 'G' },
  ]);
  expect(r.warnings.some((w) => w.taskId === 'E')).toBe(false);
});
it('deadline equality is allowed and nested empty groups do not influence dates or weights', () => {
  const r = plan([
    { ...group('G'), deadline: '2026-11-30' },
    group('H', 'G'),
    leaf('A', { parentId: 'G', progress: 70, estimatedEffortMinutes: 5 }),
  ]);
  expect(r.tasks.find((t) => t.id === 'G')).toMatchObject({
    start: '2026-11-30',
    finish: '2026-11-30',
    progress: 70,
  });
  expect(r.warnings).toEqual([]);
});
it('10000 nested groups use iterative aggregation', () => {
  const tasks = Array.from({ length: 10000 }, (_, i) =>
    group(`G${i}`, i ? `G${i - 1}` : undefined),
  );
  tasks.push(leaf('A', { parentId: 'G9999', progress: 37 }));
  const r = plan(tasks.reverse());
  expect(r.tasks).toHaveLength(10001);
  expect(
    r.tasks
      .filter((t) => t.kind === 'group')
      .every((t) => t.progress === 37 && t.finish === '2026-11-30'),
  ).toBe(true);
}, 20000);
it.each([
  [group('G', 'H'), group('H', 'G')],
  [group('G', 'missing')],
  [group('G'), leaf('A', { parentId: 'G', durationDays: 0 })],
])('invalid inputs never expose partial rollup %#', (...tasks) => {
  const r = schedulePlan({ ...base, tasks });
  expect(r.ok).toBe(false);
  expect(r).not.toHaveProperty('plan');
});
