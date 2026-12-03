import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import fc from 'fast-check';
import {
  scheduleForward,
  canonicalProjectInput,
  hashProjectInput,
  ProjectInputError,
} from '../index.ts';
import type { ProjectInput, TaskInput, Dependency, ForwardPlan } from '../index.ts';
import { sha256 } from './hash.ts';
const base: ProjectInput = {
  project: { startDate: '2026-11-30', timezone: 'Europe/Madrid' },
  calendar: { weekdayMinutes: [480, 480, 480, 480, 480, 0, 0] },
  engineVersion: '1.1.1',
  today: '2026-12-31',
  tasks: [],
  dependencies: [],
};
const task = (id: string, patch: Partial<TaskInput> = {}): TaskInput => ({
  id,
  kind: 'task',
  durationDays: 2,
  ...patch,
});
const edge = (type: Dependency['type'], lagDays = 0): Dependency => ({
  id: 'd',
  predecessorId: 'A',
  successorId: 'B',
  type,
  lagDays,
});
const plan = (patch: Partial<ProjectInput> = {}): ForwardPlan => {
  const r = scheduleForward({ ...base, ...patch });
  if (!r.ok) throw Error(JSON.stringify(r.errors));
  return r.plan;
};
const withoutToday = () => {
  const p = { ...base };
  delete (p as { today?: string }).today;
  return p;
};
function freeze<T>(x: T): T {
  if (x && typeof x === 'object') {
    Object.freeze(x);
    for (const v of Object.values(x)) freeze(v);
  }
  return x;
}
it.each([
  ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
  ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
  [
    'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  ],
])('SHA256 known vector %j', (text, expected) => expect(sha256(text!)).toBe(expected));
it('SHA256 block boundaries, Unicode, unpaired surrogates and long payload match node:crypto', () => {
  for (const text of [
    'a'.repeat(1_000_000),
    'é中😀',
    '\ud800',
    '\udc00',
    ...Array.from({ length: 140 }, (_, n) => 'x'.repeat(n)),
  ])
    expect(sha256(text)).toBe(createHash('sha256').update(text).digest('hex'));
  fc.assert(
    fc.property(fc.string({ maxLength: 300 }), (text) => {
      expect(sha256(text)).toBe(createHash('sha256').update(text).digest('hex'));
    }),
    { seed: 20261210, numRuns: 100 },
  );
});
it('canonical keys/lists are independent of input order; positional weekdays are preserved', () => {
  const input = {
    ...base,
    tasks: [task('B'), task('A')],
    dependencies: [
      { ...edge('FS'), id: 'z' },
      { ...edge('SS'), id: 'a' },
    ],
    calendar: {
      weekdayMinutes: [480, 480, 480, 480, 480, 0, 0],
      exceptions: [
        { date: '2026-12-08', minutes: 0 },
        { date: '2026-12-05', minutes: 120 },
      ],
    },
    previousConflicts: [
      { dependencyId: 'z', kind: 'FACT' as const },
      { dependencyId: 'a', kind: 'MANUAL' as const },
    ],
  };
  const reversed = {
    ...input,
    tasks: [...input.tasks].reverse(),
    dependencies: [...input.dependencies].reverse(),
    calendar: { ...input.calendar, exceptions: [...input.calendar.exceptions].reverse() },
    previousConflicts: [...input.previousConflicts].reverse(),
  };
  expect(hashProjectInput(input)).toBe(hashProjectInput(reversed));
  expect(hashProjectInput(input)).toBe(
    createHash('sha256').update(canonicalProjectInput(input)).digest('hex'),
  );
  expect(hashProjectInput(input)).not.toBe(hashProjectInput({ ...input, engineVersion: 'other' }));
  expect(hashProjectInput(input)).not.toBe(
    hashProjectInput({
      ...input,
      calendar: { ...input.calendar, weekdayMinutes: [...input.calendar.weekdayMinutes].reverse() },
    }),
  );
});
it('canonical serialization handles own prototype-like keys, omitted fields and quoted IDs', () => {
  const input = {
    ...base,
    unused: undefined,
    tasks: [task('__proto__'), task('"😀')],
  };
  expect(JSON.parse(canonicalProjectInput(input)).tasks[1].id).toBe('__proto__');
  expect(canonicalProjectInput(input)).not.toContain('undefined');
});
it('empty phase has no invented CPM/group fields', () => {
  const p = plan();
  expect(p).toMatchObject({
    stage: 'forward',
    projectFinishIdx: 0,
    tasks: [],
    conflicts: [],
    newConflicts: [],
    warnings: [],
  });
  expect('totalFloat' in p).toBe(false);
  expect(plan({ tasks: [{ id: 'G', kind: 'group' }] }).tasks).toEqual([]);
});
it.each([
  ['FS', 0, 2],
  ['SS', 0, 0],
  ['FF', 0, 0],
  ['SF', 0, 0],
  ['FS', -3, 0],
  ['SS', 2, 2],
  ['FF', 3, 3],
  ['SF', 3, 1],
] as const)('AUTO %s lag%s -> start%s', (type, lag, start) => {
  const p = plan({ tasks: [task('A'), task('B')], dependencies: [edge(type, lag)] });
  expect(p.tasks[1]).toMatchObject({ class: 'AUTO', startIdx: start, finishIdx: start + 2 });
  expect(p.conflicts).toEqual([]);
});
it('notBefore takes maximum, today never reschedules and progress never changes dates', () => {
  const input = {
    tasks: [task('A', { notBefore: '2026-12-05', progress: 99, status: 'bloqueada' })],
  };
  const p = plan(input);
  expect(p.tasks[0]).toMatchObject({
    class: 'AUTO',
    start: '2026-12-07',
    startIdx: 5,
    progress: 99,
  });
  expect(plan({ ...input, today: '2026-12-10' }).tasks).toEqual(p.tasks);
});
it.each(['FS', 'SS', 'FF', 'SF'] as const)('manual stays anchored with %s conflicts', (type) => {
  const p = plan({
    tasks: [
      task('A', { durationDays: 5 }),
      task('B', { scheduleMode: 'manual', fixedStart: '2026-11-30' }),
    ],
    dependencies: [edge(type, 5)],
  });
  expect(p.tasks[1]).toMatchObject({ class: 'MANUAL', startIdx: 0, finishIdx: 2 });
  expect(p.conflicts[0]?.kind).toBe('MANUAL');
});
it.each(['FS', 'SS', 'FF', 'SF'] as const)(
  'FACT_RUNNING anchors start, applies only finish bounds: %s',
  (type) => {
    const p = plan({
      tasks: [
        task('A', { durationDays: 5 }),
        task('B', {
          status: 'en_curso',
          actualStart: '2026-11-30',
          remainingDurationDays: 1,
          remainingAsOf: '2026-12-01',
        }),
      ],
      dependencies: [edge(type, 5)],
    });
    expect(p.tasks[1]?.startIdx).toBe(0);
    expect(p.tasks[1]?.finishIdx).toBe(type === 'FF' ? 10 : type === 'SF' ? 5 : 2);
    expect(p.conflicts.length).toBe(type === 'FS' || type === 'SS' ? 1 : 0);
  },
);
it('done tasks preserve real weekend dates, done milestone uses B not Bend', () => {
  const p = plan({
    tasks: [
      task('A', { status: 'completada', actualStart: '2026-12-03', actualFinish: '2026-12-05' }),
      { id: 'M', kind: 'milestone', status: 'completada', actualFinish: '2026-12-05' },
    ],
  });
  expect(p.tasks[0]).toMatchObject({
    startIdx: 3,
    finishIdx: 5,
    start: '2026-12-03',
    finish: '2026-12-05',
    progress: 100,
  });
  expect(p.tasks[1]).toMatchObject({
    startIdx: 5,
    finishIdx: 5,
    start: '2026-12-05',
    finish: '2026-12-05',
    progress: 100,
  });
  expect(p.warnings.filter((w) => w.code === 'FACT_ON_NON_WORKING_DAY')).toHaveLength(2);
});
it('completion ignores duration/constraints, project T excludes done unless all done', () => {
  const done = task('A', {
    status: 'completada',
    actualStart: '2026-12-03',
    actualFinish: '2026-12-07',
    durationDays: 100,
  });
  expect(plan({ tasks: [done, task('B')] }).projectFinishIdx).toBe(2);
  expect(plan({ tasks: [done] }).projectFinishIdx).toBe(6);
});
it('negative anchors remain negative; warnings are deduplicated and sorted', () => {
  const p = plan({
    tasks: [
      task('B', { scheduleMode: 'manual', fixedStart: '2026-11-26', deadline: '2026-11-25' }),
      task('A', { status: 'completada', actualStart: '2026-11-28', actualFinish: '2026-11-29' }),
    ],
  });
  expect(p.tasks[1]?.startIdx).toBe(-2);
  expect(p.warnings).toEqual([
    { code: 'DEADLINE_EXCEEDED', taskId: 'B' },
    { code: 'FACT_BEFORE_PROJECT_START', taskId: 'A' },
    { code: 'FACT_ON_NON_WORKING_DAY', taskId: 'A' },
    { code: 'MANUAL_BEFORE_PROJECT_START', taskId: 'B' },
    { code: 'START_OVERDUE', taskId: 'B' },
  ]);
  expect(
    plan({ tasks: [task('B', { scheduleMode: 'manual', fixedStart: '2026-11-26' })] })
      .projectFinishIdx,
  ).toBe(0);
});
it('no today means no overdue warning; deadline uses real displayed finish', () => {
  const input = { ...withoutToday(), tasks: [task('A', { deadline: '2026-12-01' })] };
  const r = scheduleForward(input);
  if (!r.ok) throw Error('valid');
  expect(r.plan.warnings).toEqual([]);
});
it('new conflict identity is (dependencyId,kind), not just ID', () => {
  const tasks = [
      task('A', { durationDays: 5 }),
      task('B', { scheduleMode: 'manual', fixedStart: '2026-11-30' }),
    ],
    dependencies = [edge('FS')];
  const p = plan({ tasks, dependencies, previousConflicts: [{ dependencyId: 'd', kind: 'FACT' }] });
  expect(p.newConflicts).toEqual(p.conflicts);
  expect(
    plan({ tasks, dependencies, previousConflicts: [{ dependencyId: 'd', kind: 'MANUAL' }] })
      .newConflicts,
  ).toEqual([]);
});
it('validation and horizon reject without partial output or date conversion', () => {
  const bad = scheduleForward({ ...base, tasks: [task('A', { durationDays: 0 })] });
  expect(bad).toEqual({ ok: false, errors: [{ code: 'INVALID_DURATION', taskId: 'A' }] });
  expect(scheduleForward({ ...base, tasks: [task('A', { durationDays: 2147483647 })] })).toEqual({
    ok: false,
    errors: [{ code: 'HORIZON_EXCEEDED', taskId: 'A' }],
  });
  expect(
    scheduleForward({
      ...base,
      tasks: [task('A'), task('B')],
      dependencies: [edge('FS', 2147483647)],
    }),
  ).toEqual({ ok: false, errors: [{ code: 'HORIZON_EXCEEDED', taskId: 'B' }] });
});
it('unsafe arithmetic is explicit instead of returning rounded indices', () => {
  expect(() =>
    plan({ tasks: [task('A'), task('B')], dependencies: [edge('FS', Number.MAX_SAFE_INTEGER)] }),
  ).toThrow(ProjectInputError);
});
it('input facts, effort and arrays stay unchanged; repeated results equal by bytes', () => {
  const input = freeze({
    ...base,
    tasks: [
      task('A', { estimatedEffortMinutes: 123 }),
      task('B', { scheduleMode: 'manual', fixedStart: '2026-11-30' }),
    ],
    dependencies: [edge('FS')],
  });
  const original = JSON.stringify(input);
  expect(scheduleForward(input)).toEqual(scheduleForward(input));
  expect(JSON.stringify(input)).toBe(original);
});

it('canonical numeric keys use lexical order too', () => {
  const input = { ...base, extra: JSON.parse('{"2":"b","10":"a","__proto__":"safe"}') as unknown };
  expect(canonicalProjectInput(input)).toContain('"extra":{"10":"a","2":"b","__proto__":"safe"}');
});
