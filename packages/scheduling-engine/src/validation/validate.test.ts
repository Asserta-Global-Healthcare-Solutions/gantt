import { describe, expect, it } from 'vitest';
import {
  createCalendar,
  CalendarInputError,
  validateProjectInput,
  validatePlanHorizon,
  ProjectInputError,
  VALIDATION_ERROR_CODES,
} from '../index.ts';
import type { ProjectInput, TaskInput, Dependency } from '../index.ts';

const base: ProjectInput = {
  project: { startDate: '2026-11-30', timezone: 'Europe/Madrid' },
  calendar: { weekdayMinutes: [480, 480, 480, 480, 480, 0, 0] },
  engineVersion: '1.1.1',
  today: '2026-12-01',
  tasks: [],
  dependencies: [],
};
const task = (id: string, patch: Partial<TaskInput> = {}): TaskInput => ({
  id,
  kind: 'task',
  durationDays: 1,
  ...patch,
});
const edge = (
  id: string,
  from: string,
  to: string,
  patch: Partial<Dependency> = {},
): Dependency => ({ id, predecessorId: from, successorId: to, type: 'FS', lagDays: 0, ...patch });
const errors = (patch: Partial<ProjectInput>) => {
  const r = validateProjectInput({ ...base, ...patch });
  expect(r.ok).toBe(false);
  if (r.ok) throw Error('expected invalid');
  expect('order' in r).toBe(false);
  expect('calendar' in r).toBe(false);
  return r.errors;
};
const codes = (patch: Partial<ProjectInput>) =>
  [...new Set(errors(patch).map((e) => e.code))].sort();
const order = (tasks: readonly TaskInput[], dependencies: readonly Dependency[] = []) => {
  const r = validateProjectInput({ ...base, tasks, dependencies });
  expect(r.ok).toBe(true);
  if (!r.ok) throw Error(JSON.stringify(r.errors));
  return r.order;
};
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) freeze(v);
  }
  return value;
}

describe('AP-018 validation contract', () => {
  it('catalog has exactly25 unique semantic codes', () => {
    expect(VALIDATION_ERROR_CODES).toHaveLength(25);
    expect(new Set(VALIDATION_ERROR_CODES).size).toBe(25);
  });
  it('empty project is valid; groups never enter dependency order', () => {
    expect(order([{ id: 'G', kind: 'group' }])).toEqual([]);
    expect(order([])).toEqual([]);
  });
  it('global minimum ready ID, including newly released IDs and prefixes', () => {
    expect(
      order(
        [task('Z'), task('B'), task('A'), task('AA'), task('a'), task('á'), task('😀')],
        [edge('d', 'B', 'A')],
      ),
    ).toEqual(['AA', 'B', 'A', 'Z', 'a', 'á', '😀']);
  });
  it('zero UTF16 units, prefix and separator-like IDs retain exact order', () => {
    const ids = ['x|FS', 'x', 'x\u0000', 'x\u0000A', '__proto__', 'constructor', 'é', '😀', 'a😀'];
    expect(order(ids.map((id) => task(id)))).toEqual([...ids].sort());
  });
  it('same pair with different dependency types is allowed and counted separately', () => {
    expect(
      order(
        [task('A'), task('B')],
        [edge('1', 'A', 'B'), edge('2', 'A', 'B', { type: 'FF', lagDays: -3 })],
      ),
    ).toEqual(['A', 'B']);
  });
  it('duplicate edges flag every member identically under permutation', () => {
    const tasks = [task('A'), task('B')],
      ds = [edge('z', 'A', 'B'), edge('a', 'A', 'B')];
    expect(errors({ tasks, dependencies: ds })).toEqual([
      { code: 'DUPLICATE_DEPENDENCY', dependencyId: 'a' },
      { code: 'DUPLICATE_DEPENDENCY', dependencyId: 'z' },
    ]);
    expect(errors({ tasks, dependencies: [...ds].reverse() })).toEqual(
      errors({ tasks, dependencies: ds }),
    );
  });
  it('tuple keys cannot alias IDs containing separators', () => {
    expect(
      order(
        [task('a|b'), task('c'), task('a'), task('b|c')],
        [edge('1', 'a|b', 'c'), edge('2', 'a', 'b|c')],
      ),
    ).toEqual(['a', 'a|b', 'b|c', 'c']);
  });
  it('collects calendar, task, parent and dependency errors before rejecting', () => {
    expect(
      errors({
        calendar: { weekdayMinutes: [0, 0, 0, 0, 0, 0, 0] },
        tasks: [task('B', { durationDays: 0, progress: 101, parentId: 'missing' })],
        dependencies: [edge('d', 'missing', 'B', { lagDays: 0.1 })],
      }),
    ).toEqual([
      { code: 'CALENDAR_NO_WORKING_DAYS' },
      { code: 'INVALID_DURATION', taskId: 'B' },
      { code: 'INVALID_LAG', dependencyId: 'd' },
      { code: 'INVALID_PROGRESS', taskId: 'B' },
      { code: 'UNKNOWN_TASK', taskId: 'B' },
      { code: 'UNKNOWN_TASK', dependencyId: 'd' },
    ]);
  });
  it.each(['unknown', 'self', 'group', 'parent'] as const)(
    'reference error %s suppresses CYCLE, not TREE_CYCLE or other rules',
    (mode) => {
      const tasks = [task('A'), task('B'), { id: 'G', kind: 'group' as const, parentId: 'G' }];
      const dependencies = [edge('1', 'A', 'B'), edge('2', 'B', 'A')];
      if (mode === 'unknown') dependencies.push(edge('3', 'X', 'A'));
      if (mode === 'self') dependencies.push(edge('3', 'A', 'A'));
      if (mode === 'group') dependencies.push(edge('3', 'G', 'A'));
      if (mode === 'parent') tasks.push(task('C', { parentId: 'X' }));
      const found = codes({ tasks, dependencies });
      expect(found).toContain('TREE_CYCLE');
      expect(found).not.toContain('CYCLE');
    },
  );
  it('invalid lag does not suppress cycle detection', () => {
    expect(
      codes({
        tasks: [task('A'), task('B')],
        dependencies: [edge('1', 'A', 'B', { lagDays: 0.1 }), edge('2', 'B', 'A')],
      }),
    ).toEqual(['CYCLE', 'INVALID_LAG']);
  });
  it('cycles are rejected through manual, running and done tasks', () => {
    expect(
      codes({
        tasks: [
          task('A', { scheduleMode: 'manual', fixedStart: '2026-11-30' }),
          task('B', { status: 'en_curso', actualStart: '2026-11-30' }),
          task('C', {
            status: 'completada',
            actualStart: '2026-11-30',
            actualFinish: '2026-11-30',
          }),
        ],
        dependencies: [edge('1', 'A', 'B'), edge('2', 'B', 'C'), edge('3', 'C', 'A')],
      }),
    ).toEqual(['CYCLE']);
  });
  it('WBS flags cyclic ancestry deterministically, including descendants but not separate branches', () => {
    expect(
      errors({
        tasks: [
          { id: 'G', kind: 'group', parentId: 'H' },
          { id: 'H', kind: 'group', parentId: 'G' },
          task('C', { parentId: 'G' }),
          task('Z'),
        ],
      }),
    ).toEqual(['C', 'G', 'H'].map((taskId) => ({ code: 'TREE_CYCLE', taskId })));
  });
  it('deep WBS and chain of1000 dependencies do not recurse', () => {
    const groups: TaskInput[] = Array.from({ length: 10000 }, (_, i) => ({
      id: `G${i}`,
      kind: 'group',
      ...(i === 0 ? {} : { parentId: `G${i - 1}` }),
    }));
    expect(order(groups)).toEqual([]);
    const tasks = Array.from({ length: 1000 }, (_, i) => task(`T${i}`));
    expect(
      order(
        tasks,
        tasks.slice(1).map((t, i) => edge(`d${i}`, tasks[i]!.id, t.id)),
      ),
    ).toEqual(tasks.map((t) => t.id));
  });
  it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'invalid task duration %s',
    (durationDays) => {
      expect(codes({ tasks: [task('A', { durationDays })] })).toEqual(['INVALID_DURATION']);
    },
  );
  it.each([0, -2, 1.5, NaN, Infinity])('invalid running remainder %s', (remainingDurationDays) => {
    expect(
      codes({
        tasks: [
          task('A', {
            status: 'en_curso',
            actualStart: '2026-11-30',
            remainingAsOf: '2026-12-01',
            remainingDurationDays,
          }),
        ],
      }),
    ).toEqual(['INVALID_REMAINING']);
  });
  it.each([{}, { remainingDurationDays: 1 }, { remainingAsOf: '2026-11-30' }])(
    'remainder pair and class validated: %j',
    (patch) => {
      const t = task('A', { ...patch });
      if (Object.keys(patch).length === 0) expect(order([t])).toEqual(['A']);
      else expect(codes({ tasks: [t] })).toEqual(['INVALID_REMAINING']);
    },
  );
  it('running blocked task may use remainder; blocked without facts is auto/manual', () => {
    expect(
      order([
        task('A', {
          status: 'bloqueada',
          actualStart: '2026-11-30',
          remainingDurationDays: 1,
          remainingAsOf: '2026-12-01',
        }),
        task('B', { status: 'bloqueada' }),
      ]),
    ).toEqual(['A', 'B']);
  });
  it('group schedule fields and remainder rejected, derived progress/status are not leaf inputs', () => {
    expect(
      codes({
        tasks: [
          {
            id: 'G',
            kind: 'group',
            durationDays: 0,
            actualStart: '2026-11-30',
            remainingAsOf: '2026-12-01',
            progress: 50,
            status: 'en_curso',
          },
        ],
      }),
    ).toEqual(['GROUP_SCHEDULE_FIELDS', 'INVALID_REMAINING']);
    expect(
      order([
        { id: 'G', kind: 'group', deadline: '2026-12-01', status: 'completada', progress: 100 },
      ]),
    ).toEqual([]);
  });
  it('group progress still obeys the input range', () => {
    expect(codes({ tasks: [{ id: 'G', kind: 'group', progress: 101 }] })).toEqual([
      'INVALID_PROGRESS',
    ]);
  });
  it('milestone effort0 is still explicit effort; completed milestone needs only finish', () => {
    expect(codes({ tasks: [{ id: 'M', kind: 'milestone', estimatedEffortMinutes: 0 }] })).toEqual([
      'MILESTONE_EFFORT',
    ]);
    expect(
      order([{ id: 'M', kind: 'milestone', status: 'completada', actualFinish: '2026-11-30' }]),
    ).toEqual(['M']);
  });
  it('all applicable milestone errors are accumulated once', () => {
    expect(
      codes({
        tasks: [
          {
            id: 'M',
            kind: 'milestone',
            durationDays: 2,
            status: 'en_curso',
            actualStart: '2026-11-30',
            actualFinish: '2026-12-01',
            progress: 50,
            remainingDurationDays: 1,
            remainingAsOf: '2026-12-01',
          },
        ],
      }),
    ).toEqual([
      'INVALID_DURATION',
      'INVALID_PROGRESS',
      'INVALID_REMAINING',
      'MILESTONE_FACTS',
      'MILESTONE_STATUS',
      'STATUS_FACT_MISMATCH',
    ]);
  });
  it('manual actual facts override need for fixedStart but not notBefore prohibition', () => {
    expect(
      order([task('A', { scheduleMode: 'manual', status: 'en_curso', actualStart: '2026-11-30' })]),
    ).toEqual(['A']);
    expect(
      codes({
        tasks: [
          task('A', {
            scheduleMode: 'manual',
            status: 'en_curso',
            actualStart: '2026-11-30',
            notBefore: '2026-11-30',
          }),
        ],
      }),
    ).toEqual(['MANUAL_WITH_NOT_BEFORE']);
  });
  it('today omitted skips future checks only; equality is allowed', () => {
    expect(
      codes({ tasks: [task('A', { status: 'en_curso', actualStart: '2026-12-02' })] }),
    ).toEqual(['FACT_IN_FUTURE']);
    const withoutToday = { ...base };
    delete (withoutToday as { today?: string }).today;
    expect(
      validateProjectInput({
        ...withoutToday,
        tasks: [task('A', { status: 'en_curso', actualStart: '2026-12-02' })],
      }).ok,
    ).toBe(true);
    expect(order([task('A', { status: 'en_curso', actualStart: '2026-12-01' })])).toEqual(['A']);
  });
  it('does not mutate, normalize progress/effort or expose caller arrays as order', () => {
    const input = freeze({
      ...base,
      tasks: [
        task('A', { estimatedEffortMinutes: 123 }),
        {
          id: 'M',
          kind: 'milestone' as const,
          status: 'completada' as const,
          actualFinish: '2026-11-30',
        },
      ],
    });
    const before = JSON.stringify(input);
    expect(validateProjectInput(input).ok).toBe(true);
    expect(JSON.stringify(input)).toBe(before);
    expect(input.tasks[0]!.progress).toBeUndefined();
  });
  it.each([
    { tasks: [task('A'), task('A')] },
    { dependencies: [edge('d', 'A', 'B'), edge('d', 'B', 'A')] },
    { tasks: [task('A', { status: 'other' as NonNullable<TaskInput['status']> })] },
    { tasks: [task('A', { estimatedEffortMinutes: -1 })] },
    { tasks: [{ id: 'G', kind: 'group', estimatedEffortMinutes: 1 }] },
  ] as Partial<ProjectInput>[])('structural preconditions fail explicitly %j', (patch) => {
    expect(() => validateProjectInput({ ...base, ...patch })).toThrow(ProjectInputError);
  });
  it('malformed dates fail explicitly instead of lexically comparing them', () => {
    expect(() =>
      validateProjectInput({ ...base, tasks: [task('A', { actualStart: '2026-02-29' })] }),
    ).toThrow(CalendarInputError);
  });
  it('horizon is a separate post-calculation check of exclusive boundaries', () => {
    const r = createCalendar(base.calendar, base.project.startDate);
    if (!r.ok) throw Error('calendar');
    const k = r.calendar.horizon.maxIndex;
    expect(
      validatePlanHorizon(r.calendar, [
        { id: 'ok', startIdx: -1, finishIdx: k },
        { id: 'bad', startIdx: k, finishIdx: k + 1 },
      ]),
    ).toEqual([{ code: 'HORIZON_EXCEEDED', taskId: 'bad' }]);
    expect(
      validateProjectInput({ ...base, tasks: [task('long', { durationDays: 10000 })] }).ok,
    ).toBe(true);
  });
  it.each([
    { id: 'A', startIdx: 2, finishIdx: 1 },
    { id: 'A', startIdx: NaN, finishIdx: 3 },
  ])('invalid calculated position is an explicit precondition %j', (p) => {
    const r = createCalendar(base.calendar, base.project.startDate);
    if (!r.ok) throw Error('calendar');
    expect(() => validatePlanHorizon(r.calendar, [p])).toThrow(ProjectInputError);
  });
});

it('radix ranks retain Unicode edge units and ready masks span more than1024 leaves', () => {
  const ids = ['\uffff', '\u0000', '\u0100', '😀', 'a', 'aa'];
  expect(order(ids.map((id) => task(id)))).toEqual([...ids].sort());
  const many = Array.from({ length: 4097 }, (_, i) => task(`N${i}`));
  expect(order(many)).toEqual(many.map((t) => t.id).sort());
});
