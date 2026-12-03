import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { TaskModel, TaskPatch } from '@asserta/contracts';
import { applyTaskOperation, TaskDomainError, orderTaskTree } from './tasks.ts';
import { keyBetween, compareTaskKeys, balancedTaskKeys } from './fractional-order.ts';
const today = '2026-12-03';
const model = (id = 'a', patch: Partial<TaskModel> = {}): TaskModel => ({
  id,
  parentId: null,
  kind: 'task',
  sortKey: 'V',
  name: 'Synthetic',
  description: null,
  priority: 'normal',
  status: 'pendiente',
  progress: 0,
  responsibleUserId: null,
  collaboratorIds: [],
  durationDays: 2,
  estimatedEffortMinutes: 120,
  scheduleMode: 'auto',
  fixedStart: null,
  notBefore: null,
  deadline: null,
  actualStart: null,
  actualFinish: null,
  remainingDurationDays: null,
  remainingAsOf: null,
  archived: false,
  ...patch,
});
const edit = (task: TaskModel, patch: TaskPatch) =>
  applyTaskOperation([task], { type: 'patch', id: task.id, patch }, today);
function rejected(run: () => unknown, code: string) {
  let actual: unknown;
  try {
    run();
  } catch (error) {
    actual = error;
  }
  expect(actual).toBeInstanceOf(TaskDomainError);
  expect(actual).toMatchObject({ code, message: code });
}
describe('AP-014 pure task operations and facts', () => {
  it('metadata patch is immutable, preserves effort and carries no computed fields', () => {
    const before = model(),
      input = JSON.stringify(before);
    const result = edit(before, { name: ' New name ', description: 'Synthetic text' });
    expect(result.tasks[0]?.name).toBe('New name');
    expect(result.tasks[0]?.estimatedEffortMinutes).toBe(120);
    expect(result.requiresPreview).toBe(false);
    expect(JSON.stringify(before)).toBe(input);
    expect(result.tasks[0]).not.toBe(before);
    expect('computedStart' in result.tasks[0]!).toBe(false);
  });
  it('creates group, task and milestone with stable IDs and requires engine preview', () => {
    let state = applyTaskOperation(
      [],
      {
        type: 'create',
        id: 'g',
        input: { kind: 'group', name: 'Group' },
        parentId: null,
        beforeId: null,
      },
      today,
    );
    state = applyTaskOperation(
      state.tasks,
      {
        type: 'create',
        id: 't',
        input: { kind: 'task', name: 'Task', durationDays: 3 },
        parentId: 'g',
        beforeId: null,
      },
      today,
    );
    state = applyTaskOperation(
      state.tasks,
      {
        type: 'create',
        id: 'm',
        input: { kind: 'milestone', name: 'Milestone' },
        parentId: 'g',
        beforeId: null,
      },
      today,
    );
    expect(state.tasks.map((t) => t.id)).toEqual(['g', 't', 'm']);
    expect(state.tasks.find((t) => t.id === 'm')?.durationDays).toBe(0);
    expect(state.requiresPreview).toBe(true);
  });
  it.each([
    [{ durationDays: 0 }, 'INVALID_DURATION'],
    [{ durationDays: 1.5 }, 'INVALID_DURATION'],
    [{ estimatedEffortMinutes: -1 }, 'INVALID_EFFORT'],
    [{ estimatedEffortMinutes: 2147483648 }, 'INVALID_EFFORT'],
    [{ progress: -1 }, 'INVALID_TASK'],
    [{ progress: 101 }, 'INVALID_TASK'],
    [{ progress: 1.5 }, 'INVALID_TASK'],
    [{ status: 'en_curso' }, 'MISSING_FACT'],
    [{ status: 'completada' }, 'MISSING_FACT'],
    [{ actualStart: '2026-12-01' }, 'STATUS_FACT_MISMATCH'],
    [{ actualFinish: '2026-12-01' }, 'STATUS_FACT_MISMATCH'],
    [{ deadline: '2026-02-29' }, 'INVALID_DATE'],
    [{ scheduleMode: 'manual' }, 'MANUAL_WITHOUT_FIXED_START'],
    [
      { scheduleMode: 'manual', fixedStart: '2026-12-01', notBefore: '2026-12-01' },
      'MANUAL_WITH_NOT_BEFORE',
    ],
    [{ remainingDurationDays: 2, remainingAsOf: '2026-12-01' }, 'INVALID_REMAINING'],
  ] as const)('rejects invalid input %j with %s', (patch, code) =>
    rejected(() => edit(model(), patch as TaskPatch), code),
  );
  it('completed task normalizes progress100, retains exact civil facts and needs preview', () => {
    const result = edit(model(), {
      status: 'completada',
      actualStart: '2026-11-30',
      actualFinish: '2026-12-02',
    });
    expect(result.tasks[0]).toMatchObject({
      progress: 100,
      actualStart: '2026-11-30',
      actualFinish: '2026-12-02',
    });
    expect(result.requiresPreview).toBe(true);
    rejected(
      () =>
        edit(model(), {
          status: 'completada',
          actualStart: '2026-11-30',
          actualFinish: '2026-12-02',
          progress: 20,
        }),
      'INVALID_PROGRESS',
    );
  });
  it('reopening clears old actualFinish, preserves actualStart and estimated effort', () => {
    const task = model('a', {
      status: 'completada',
      progress: 100,
      actualStart: '2026-11-30',
      actualFinish: '2026-12-02',
    });
    const result = edit(task, { status: 'en_curso', progress: 50 });
    expect(result.tasks[0]).toMatchObject({
      actualStart: '2026-11-30',
      actualFinish: null,
      estimatedEffortMinutes: 120,
      progress: 50,
    });
    expect(result.requiresPreview).toBe(true);
    rejected(
      () => edit(task, { status: 'en_curso', actualFinish: '2026-12-02' }),
      'STATUS_FACT_MISMATCH',
    );
  });
  it('facts and remaining pair reject future or inconsistent civil dates', () => {
    const task = model('a', { status: 'en_curso', actualStart: '2026-11-30' });
    rejected(() => edit(task, { actualStart: '2026-12-04' }), 'FACT_IN_FUTURE');
    rejected(() => edit(task, { remainingDurationDays: 2 }), 'INVALID_REMAINING');
    rejected(
      () => edit(task, { remainingDurationDays: 0, remainingAsOf: today }),
      'INVALID_REMAINING',
    );
    rejected(
      () => edit(task, { remainingDurationDays: 2, remainingAsOf: '2026-11-29' }),
      'REMAINING_BEFORE_START',
    );
    rejected(
      () => edit(task, { status: 'completada', actualFinish: '2026-11-29' }),
      'ACTUAL_ORDER',
    );
    expect(edit(task, { remainingDurationDays: 2, remainingAsOf: today }).requiresPreview).toBe(
      true,
    );
  });
  it('milestones allow only pending/done with coherent facts and no effort or remaining', () => {
    const task = model('m', { kind: 'milestone', durationDays: 0, estimatedEffortMinutes: null });
    rejected(() => edit(task, { status: 'bloqueada' }), 'MILESTONE_STATUS');
    rejected(() => edit(task, { estimatedEffortMinutes: 1 }), 'MILESTONE_EFFORT');
    expect(edit(task, { status: 'completada', actualFinish: today }).tasks[0]).toMatchObject({
      progress: 100,
      actualStart: null,
      actualFinish: today,
    });
    rejected(
      () => edit(task, { status: 'completada', actualStart: '2026-12-01', actualFinish: today }),
      'MILESTONE_FACTS',
    );
  });
  it('groups reject direct progress/state, schedule and effort fields', () => {
    const group = model('g', { kind: 'group', durationDays: null, estimatedEffortMinutes: null });
    rejected(() => edit(group, { progress: 50 }), 'DERIVED_GROUP_FIELDS');
    rejected(() => edit(group, { durationDays: 2 }), 'GROUP_SCHEDULE_FIELDS');
    expect(edit(group, { description: 'Metadata' }).requiresPreview).toBe(false);
  });
  it('free leaf progress/state and explicit effort do not alter dates; grouped changes require rollup', () => {
    expect(edit(model(), { progress: 20 }).requiresPreview).toBe(false);
    expect(edit(model(), { status: 'bloqueada' }).requiresPreview).toBe(false);
    const group = model('g', { kind: 'group', durationDays: null, estimatedEffortMinutes: null }),
      child = model('a', { parentId: 'g' });
    expect(
      applyTaskOperation([group, child], { type: 'patch', id: 'a', patch: { progress: 20 } }, today)
        .requiresPreview,
    ).toBe(true);
  });
  it('unknown fields and invalid today fail closed without copying input text', () => {
    rejected(() => edit(model(), { computedStart: 'private' } as TaskPatch), 'INVALID_TASK');
    rejected(
      () =>
        applyTaskOperation(
          [],
          { type: 'archive', id: 'missing', includeDescendants: false },
          today,
        ),
      'UNKNOWN_TASK',
    );
    rejected(
      () => applyTaskOperation([], { type: 'restore', id: 'a' }, '2026-02-29'),
      'INVALID_TODAY',
    );
  });
  it('changing one task never normalizes unrelated collaborator order or changes its revision input', () => {
    const a = model(),
      b = model('b', { collaboratorIds: ['z', 'b'] });
    const effect = applyTaskOperation(
      [a, b],
      { type: 'patch', id: 'a', patch: { name: 'Renamed' } },
      today,
    );
    expect(effect.changedIds).toEqual(['a']);
    expect(effect.tasks[1]?.collaboratorIds).toEqual(['z', 'b']);
  });
});
describe('AP-014 WBS and exact fractional ordering', () => {
  it('before/between/after keys use C order and exact strings', () => {
    for (const [left, right] of [
      [null, null],
      [null, '0V'],
      ['a0', 'a1'],
      ['V', 'W'],
      ['z', null],
    ] as const) {
      const key = keyBetween(left, right);
      if (left) expect(compareTaskKeys(left, key)).toBeLessThan(0);
      if (right) expect(compareTaskKeys(key, right)).toBeLessThan(0);
      expect(key).toMatch(/^[0-9A-Za-z]+$/);
    }
    expect(compareTaskKeys('Z', 'a')).toBeLessThan(0);
  });
  it('arbitrary repeated insertions preserve identity/order and rebalance exhausted legacy intervals', () => {
    const rows = [model('a', { sortKey: 'a' }), model('b', { sortKey: 'a0' })];
    const result = applyTaskOperation(
      rows,
      { type: 'move', id: 'b', parentId: null, beforeId: 'a' },
      today,
    );
    expect(orderTaskTree(result.tasks).map((t) => t.id)).toEqual(['b', 'a']);
    expect(result.requiresPreview).toBe(false);
    const legacy = [model('a', { sortKey: '0' }), model('b', { sortKey: 'z' })];
    const moved = applyTaskOperation(
      legacy,
      { type: 'move', id: 'b', parentId: null, beforeId: 'a' },
      today,
    );
    expect(moved.changedIds).toContain('a');
    expect(orderTaskTree(moved.tasks).map((t) => t.id)).toEqual(['b', 'a']);
  });
  it('moves preserve IDs, reject cycles/non-group parents and mark hierarchy impact', () => {
    const g = model('g', { kind: 'group', durationDays: null, estimatedEffortMinutes: null }),
      h = model('h', {
        kind: 'group',
        parentId: 'g',
        durationDays: null,
        estimatedEffortMinutes: null,
      }),
      leaf = model();
    rejected(
      () =>
        applyTaskOperation(
          [g, h, leaf],
          { type: 'move', id: 'g', parentId: 'h', beforeId: null },
          today,
        ),
      'TREE_CYCLE',
    );
    rejected(
      () =>
        applyTaskOperation(
          [g, h, leaf],
          { type: 'move', id: 'h', parentId: 'a', beforeId: null },
          today,
        ),
      'PARENT_NOT_GROUP',
    );
    const moved = applyTaskOperation(
      [g, h, leaf],
      { type: 'move', id: 'a', parentId: 'h', beforeId: null },
      today,
    );
    expect(moved.requiresPreview).toBe(true);
    expect(new Set(moved.tasks.map((t) => t.id))).toEqual(new Set(['g', 'h', 'a']));
  });
  it('archive retains facts/effort/IDs and restore is explicit with active parent', () => {
    const g = model('g', { kind: 'group', durationDays: null, estimatedEffortMinutes: null }),
      leaf = model('a', { parentId: 'g' });
    rejected(
      () =>
        applyTaskOperation(
          [g, leaf],
          { type: 'archive', id: 'g', includeDescendants: false },
          today,
        ),
      'GROUP_HAS_CHILDREN',
    );
    const result = applyTaskOperation(
      [g, leaf],
      { type: 'archive', id: 'g', includeDescendants: true },
      today,
    );
    expect(result.tasks.every((t) => t.archived)).toBe(true);
    expect(result.tasks.find((t) => t.id === 'a')?.estimatedEffortMinutes).toBe(120);
    rejected(
      () => applyTaskOperation(result.tasks, { type: 'restore', id: 'a' }, today),
      'ARCHIVED_PARENT',
    );
    expect(
      applyTaskOperation(result.tasks, { type: 'restore', id: 'g' }, today).tasks.find(
        (t) => t.id === 'a',
      )?.archived,
    ).toBe(true);
  });
  it('deep trees use iterative traversal', () => {
    const groups = Array.from({ length: 3000 }, (_, i) =>
      model('g' + i, {
        kind: 'group',
        parentId: i ? 'g' + (i - 1) : null,
        durationDays: null,
        estimatedEffortMinutes: null,
      }),
    );
    expect(orderTaskTree(groups)).toHaveLength(3000);
  });
  it('generated insertion sequences agree with an independent array-order oracle', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { minLength: 1, maxLength: 150 }), (positions) => {
        let rows: readonly TaskModel[] = [];
        const oracle: string[] = [];
        for (let i = 0; i < positions.length; i++) {
          const index = positions[i]! % (oracle.length + 1),
            id = 'n' + i,
            beforeId = oracle[index] ?? null;
          rows = applyTaskOperation(
            rows,
            {
              type: 'create',
              id,
              input: { kind: 'task', name: 'Synthetic', durationDays: 1 },
              parentId: null,
              beforeId,
            },
            today,
          ).tasks;
          oracle.splice(index, 0, id);
          expect(orderTaskTree(rows).map((t) => t.id)).toEqual(oracle);
        }
      }),
      { numRuns: 100, seed: 1401 },
    );
  });
  it('balanced keys are unique and ordered', () => {
    const keys = balancedTaskKeys(1000);
    expect(new Set(keys).size).toBe(1000);
    expect([...keys].sort(compareTaskKeys)).toEqual(keys);
  });
});

it('AP-014 group creation cannot seed caller supplied derived progress/status', () => {
  rejected(
    () =>
      applyTaskOperation(
        [],
        {
          type: 'create',
          id: 'g',
          input: { kind: 'group', name: 'Group', progress: 50 },
          parentId: null,
          beforeId: null,
        },
        today,
      ),
    'DERIVED_GROUP_FIELDS',
  );
});
