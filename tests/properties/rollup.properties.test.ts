import { expect, it } from 'vitest';
import fc from 'fast-check';
import { schedulePlan, scheduleForward } from '../../packages/scheduling-engine/src/index.ts';
import { rollupInput } from '../support/rollup-corpus.ts';
it('independent leaf-enumeration oracle, exact rounding, input immutability and permutation', () => {
  fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 0, max: 10000 }), { minLength: 1, maxLength: 55 }),
      (values) => {
        const input = rollupInput(values),
          before = JSON.stringify(input);
        const r = schedulePlan(input),
          f = scheduleForward(input);
        if (!r.ok || !f.ok) throw Error('invalid generated input');
        expect(JSON.stringify(input)).toBe(before);
        expect(r.plan.tasks.filter((t) => t.kind !== 'group')).toEqual(f.plan.tasks);
        expect(r.plan.inputHash).toBe(f.plan.inputHash);
        expect(r.plan.conflicts).toEqual(f.plan.conflicts);
        expect(r.plan.newConflicts).toEqual(f.plan.newConflicts);
        expect(r.plan.projectFinishIdx).toBe(f.plan.projectFinishIdx);
        for (const g of input.tasks.filter((t) => t.kind === 'group')) {
          const descendants = input.tasks.filter((t) => {
            if (t.kind === 'group') return false;
            let parent = t.parentId;
            while (parent !== undefined) {
              if (parent === g.id) return true;
              parent = input.tasks.find((t) => t.id === parent)!.parentId;
            }
            return false;
          });
          const derived = descendants.map((t) => f.plan.tasks.find((x) => x.id === t.id)!);
          const tasks = descendants.filter((t) => t.kind === 'task');
          let expected: number | null = null;
          const halfUp = (n: bigint, d: bigint) => Number(n / d + (2n * (n % d) >= d ? 1n : 0n));
          if (tasks.length) {
            const effort = tasks.every((t) => (t.estimatedEffortMinutes ?? 0) > 0);
            const weights = tasks.map((t) =>
              BigInt(effort ? t.estimatedEffortMinutes! : t.durationDays!),
            );
            expected = halfUp(
              tasks.reduce(
                (n, t, i) =>
                  n + weights[i]! * BigInt(f.plan.tasks.find((x) => x.id === t.id)!.progress),
                0n,
              ),
              weights.reduce((a, b) => a + b),
            );
          } else if (descendants.length)
            expected = halfUp(
              BigInt(descendants.filter((t) => t.status === 'completada').length) * 100n,
              BigInt(descendants.length),
            );
          expect(r.plan.tasks.find((t) => t.id === g.id)).toMatchObject({
            progress: expected,
            startIdx: derived.length ? Math.min(...derived.map((t) => t.startIdx)) : null,
            finishIdx: derived.length ? Math.max(...derived.map((t) => t.finishIdx)) : null,
            start: derived.map((t) => t.start).sort()[0] ?? null,
            finish:
              derived
                .map((t) => t.finish)
                .sort()
                .at(-1) ?? null,
          });
        }
        expect(
          schedulePlan({
            ...input,
            tasks: [...input.tasks].reverse(),
            dependencies: [...input.dependencies].reverse(),
          }),
        ).toEqual(r);
      },
    ),
    { seed: 20261220, numRuns: 200 },
  );
}, 20000);
