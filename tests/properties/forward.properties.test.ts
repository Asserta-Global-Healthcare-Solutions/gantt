import { expect, it } from 'vitest';
import fc from 'fast-check';
import { scheduleForward, createCalendar } from '../../packages/scheduling-engine/src/index.ts';
import type { ForwardPlan, ProjectInput } from '../../packages/scheduling-engine/src/index.ts';
import { forwardInput } from '../support/forward-corpus.ts';
import { relaxedForward } from '../support/relaxed-forward.ts';
const arb = fc
  .array(fc.nat(9999), { minLength: 80, maxLength: 150 })
  .map((values) => forwardInput(values, 24));
function run(input: ProjectInput): ForwardPlan {
  const r = scheduleForward(input);
  if (!r.ok) throw Error(JSON.stringify(r.errors));
  return r.plan;
}
it('PR-01..06/08: forward equals independent relaxation/calendar, exact conflict set, fixed anchors and ASAP', () => {
  fc.assert(
    fc.property(arb, (input) => {
      const p = run(input),
        oracle = relaxedForward(input),
        byId = new Map(p.tasks.map((t) => [t.id, t]));
      for (const t of p.tasks) {
        const expected = oracle.state.get(t.id)!;
        expect([t.class, t.startIdx, t.finishIdx]).toEqual([expected.cls, expected.s, expected.f]);
        if (t.class === 'AUTO') expect(t.startIdx).toBeGreaterThanOrEqual(0);
        const original = input.tasks.find((v) => v.id === t.id)!;
        if (t.class === 'FACT_DONE') {
          expect(t.start).toBe(original.actualStart);
          expect(t.finish).toBe(original.actualFinish);
        }
        if (t.class === 'FACT_RUNNING') expect(t.start).toBe(original.actualStart);
        if (t.class === 'MANUAL') expect(t.startIdx).toBe(oracle.calendar.B(original.fixedStart!));
        if (t.class === 'AUTO') {
          const candidates = [0, original.notBefore ? oracle.calendar.B(original.notBefore) : 0];
          for (const d of input.dependencies.filter((d) => d.successorId === t.id)) {
            const a = byId.get(d.predecessorId)!;
            candidates.push(
              (d.type === 'FS'
                ? a.finishIdx
                : d.type === 'SS'
                  ? a.startIdx
                  : d.type === 'FF'
                    ? a.finishIdx - original.durationDays!
                    : a.startIdx - original.durationDays!) + d.lagDays,
            );
          }
          expect(candidates).toContain(t.startIdx);
        }
      }
      const expected = [];
      for (const d of input.dependencies) {
        const a = oracle.state.get(d.predecessorId)!,
          b = oracle.state.get(d.successorId)!;
        const required = (d.type === 'FS' || d.type === 'FF' ? a.f : a.s) + d.lagDays,
          actual = d.type === 'FS' || d.type === 'SS' ? b.s : b.f;
        if (actual < required) {
          expect(b.cls).not.toBe('AUTO');
          if (b.cls === 'FACT_RUNNING') expect(['FS', 'SS']).toContain(d.type);
          expected.push({
            dependencyId: d.id,
            successorId: d.successorId,
            kind: b.cls === 'MANUAL' ? 'MANUAL' : 'FACT',
            requiredIdx: required,
            actualIdx: actual,
            deficitDays: required - actual,
            requiredDate: oracle.calendar.dateOf(required),
            actualDate: oracle.calendar.dateOf(actual),
          });
        }
      }
      expected.sort((a, b) => (a.dependencyId < b.dependencyId ? -1 : 1));
      expect(p.conflicts).toEqual(expected);
    }),
    { seed: 20261212, numRuns: 250 },
  );
}, 30000);
it('PR-05/07a: permutations identical; increasing lag never advances AUTO or changes fixed starts/facts', () => {
  fc.assert(
    fc.property(arb, (input) => {
      const p = run(input);
      expect(
        run({
          ...input,
          tasks: [...input.tasks].reverse(),
          dependencies: [...input.dependencies].reverse(),
          calendar: {
            ...input.calendar,
            exceptions: [...(input.calendar.exceptions ?? [])].reverse(),
          },
        }),
      ).toEqual(p);
      if (!input.dependencies.length) return;
      const changed = run({
        ...input,
        dependencies: input.dependencies.map((d, i) =>
          i === 0 ? { ...d, lagDays: d.lagDays + 2 } : d,
        ),
      });
      for (let i = 0; i < p.tasks.length; i++) {
        const a = p.tasks[i]!,
          b = changed.tasks[i]!;
        if (a.class === 'AUTO') expect(b.startIdx).toBeGreaterThanOrEqual(a.startIdx);
        else expect(b.startIdx).toBe(a.startIdx);
        if (a.class === 'FACT_DONE' || a.class === 'MANUAL') expect(b.finishIdx).toBe(a.finishIdx);
      }
    }),
    { seed: 20261213, numRuns: 150 },
  );
}, 30000);
it('PR-07b/11: extending a duration without incoming FF/SF never advances AUTO; unreachable nodes stay fixed', () => {
  fc.assert(
    fc.property(arb, (input) => {
      const target = input.tasks.find(
        (t) =>
          t.kind === 'task' &&
          !input.dependencies.some(
            (e) => e.successorId === t.id && (e.type === 'FF' || e.type === 'SF'),
          ),
      )!;
      const p = run(input),
        changed = run({
          ...input,
          tasks: input.tasks.map((t) =>
            t.id === target.id ? { ...t, durationDays: t.durationDays! + 2 } : t,
          ),
        });
      const reachable = new Set([target.id]);
      for (let round = 0; round < input.tasks.length; round++)
        for (const d of input.dependencies)
          if (reachable.has(d.predecessorId)) reachable.add(d.successorId);
      for (let i = 0; i < p.tasks.length; i++) {
        const a = p.tasks[i]!,
          b = changed.tasks[i]!;
        if (a.class === 'AUTO') expect(b.startIdx).toBeGreaterThanOrEqual(a.startIdx);
        if (!reachable.has(a.id))
          expect([b.startIdx, b.finishIdx]).toEqual([a.startIdx, a.finishIdx]);
      }
    }),
    { seed: 20261214, numRuns: 150 },
  );
}, 30000);
it('PR-10: cycles rejected even through manual/facts; no partial plan', () => {
  fc.assert(
    fc.property(arb, (input) => {
      const c = createCalendar(input.calendar, input.project.startDate);
      expect(c.ok).toBe(true);
      const tasks = input.tasks.slice(0, 3),
        dependencies = tasks.map((t, i) => ({
          id: `cycle${i}`,
          predecessorId: t.id,
          successorId: tasks[(i + 1) % 3]!.id,
          type: 'FS' as const,
          lagDays: 0,
        }));
      expect(scheduleForward({ ...input, tasks, dependencies })).toEqual({
        ok: false,
        errors: [{ code: 'CYCLE' }],
      });
    }),
    { seed: 20261215, numRuns: 100 },
  );
});
