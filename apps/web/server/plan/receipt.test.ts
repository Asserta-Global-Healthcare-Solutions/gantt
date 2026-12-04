import { randomBytes } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { createPlanReceipts, planHash } from './receipt.ts';
const scope = { actorId: 'actor', projectId: 'project', revision: 42, changeHash: 'c'.repeat(64) },
  hash = 'a'.repeat(64),
  today = '2026-12-03',
  now = 1796256000000;
describe('stateless plan receipts', () => {
  it('uses canonical SHA256 insensitive to object key order, without reordering operation arrays', () => {
    expect(planHash({ a: 1, b: [2, 3] })).toBe(planHash({ b: [2, 3], a: 1 }));
    expect(planHash({ a: [1, 2] })).not.toBe(planHash({ a: [2, 1] }));
  });
  it('binds actor/project/revision/change/snapshot/day and expires at15minutes', () => {
    const receipts = createPlanReceipts(randomBytes(32)),
      token = receipts.issue(scope, hash, today, now);
    expect(() => receipts.verify(token, scope, hash, today, now + 899999)).not.toThrow();
    for (const patch of [
      { actorId: 'other' },
      { projectId: 'other' },
      { revision: 43 },
      { changeHash: 'other' },
    ])
      expect(() => receipts.verify(token, { ...scope, ...patch }, hash, today, now)).toThrow(
        'PREVIEW_STALE',
      );
    expect(() => receipts.verify(token, scope, 'x'.repeat(64), today, now)).toThrow(
      'PREVIEW_STALE',
    );
    expect(() => receipts.verify(token, scope, hash, '2026-12-04', now)).toThrow('PREVIEW_STALE');
    for (const time of [now - 1, now + 900000])
      expect(() => receipts.verify(token, scope, hash, today, time)).toThrow('PREVIEW_STALE');
  });
  it('rejects modified payload, signature, wrong key and malformed tokens', () => {
    const receipts = createPlanReceipts(randomBytes(32)),
      token = receipts.issue(scope, hash, today, now);
    for (const invalid of [
      '',
      token + 'x',
      'x.' + token.split('.')[1],
      token + '.extra',
      'x'.repeat(2049),
    ])
      expect(() => receipts.verify(invalid, scope, hash, today, now)).toThrow('PREVIEW_STALE');
    expect(() =>
      createPlanReceipts(randomBytes(32)).verify(token, scope, hash, today, now),
    ).toThrow('PREVIEW_STALE');
    expect(() => createPlanReceipts(randomBytes(31))).toThrow('Invalid receipt configuration');
  });
});
