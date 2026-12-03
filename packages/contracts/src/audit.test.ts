import { describe, expect, it } from 'vitest';
import {
  AUDIT_ENUM_VALUES,
  AUDIT_FIELD_KINDS,
  normalizeEconomicValue,
  sanitizeAuditDiff,
  sanitizeOutboxPayload,
} from './audit.ts';

const ID = '00000000-0000-0000-0000-000000000001';
const OTHER_ID = 'ABCDEF12-3456-789A-BCDE-F0123456789A';
const PRIVATE = 'sensitive-fixture-do-not-copy';
function rejects(operation: () => unknown) {
  expect(operation).toThrowError(/^Invalid audit data$/);
  try {
    operation();
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain(PRIVATE);
    expect((error as Error).cause).toBeUndefined();
  }
}

describe('RF-14 / ST-13: closed audit diff without free text or financial values', () => {
  it('empty diff remains empty and neither mutates nor retains caller objects', () => {
    expect(sanitizeAuditDiff([])).toEqual([]);
    const input = [{ field: 'status', before: 'pendiente', after: 'completada' }];
    const actual = sanitizeAuditDiff(input);
    expect(actual).toEqual(input);
    expect(actual).not.toBe(input);
    expect(actual[0]).not.toBe(input[0]);
    expect(input).toEqual([{ field: 'status', before: 'pendiente', after: 'completada' }]);
  });
  it('every metadata/economic field discards strings, bodies and arbitrary nested values', () => {
    for (const [field, kind] of Object.entries(AUDIT_FIELD_KINDS)) {
      if (kind !== 'metadata' && kind !== 'economic') continue;
      const output = sanitizeAuditDiff([
        { field, before: { body: PRIVATE, token: PRIVATE }, after: PRIVATE },
      ]);
      expect(output).toEqual([kind === 'economic' ? { field, economic: true } : { field }]);
      expect(JSON.stringify(output)).not.toContain(PRIVATE);
    }
  });
  it('all enum fields accept only their closed vocabulary, with explicit null and absent values', () => {
    for (const [field, values] of Object.entries(AUDIT_ENUM_VALUES)) {
      for (const value of values)
        expect(sanitizeAuditDiff([{ field, before: null, after: value }])).toEqual([
          { field, before: null, after: value },
        ]);
      expect(sanitizeAuditDiff([{ field }])).toEqual([{ field }]);
      rejects(() => sanitizeAuditDiff([{ field, after: PRIVATE }]));
      rejects(() => sanitizeAuditDiff([{ field, after: { value: values[0] } }]));
    }
  });
  it('progress, signed lags, nonnegative minute/duration integers and booleans preserve valid scalars', () => {
    const input = [
      { field: 'progress', before: 0, after: 100 },
      { field: 'lagDays', before: -20, after: 10 },
      { field: 'durationDays', before: 0, after: 20 },
      { field: 'remainingDurationDays', after: 1 },
      { field: 'estimatedEffortMinutes', after: Number.MAX_SAFE_INTEGER },
      { field: 'revision', after: 0 },
      { field: 'active', before: false, after: true },
    ];
    expect(sanitizeAuditDiff(input)).toEqual(input);
    expect(sanitizeAuditDiff([{ field: 'progress', after: -0 }])).toEqual([
      { field: 'progress', after: 0 },
    ]);
  });
  it.each([
    ['progress', -1],
    ['progress', 101],
    ['progress', 1.5],
    ['progress', '20'],
    ['durationDays', -1],
    ['remainingDurationDays', -1],
    ['estimatedEffortMinutes', NaN],
    ['revision', Infinity],
    ['revision', Number.MAX_SAFE_INTEGER + 1],
    ['lagDays', 0.1],
    ['active', 1],
    ['active', 'true'],
    ['userId', PRIVATE],
    ['parentId', { id: ID }],
    ['status', undefined],
  ])('invalid scalar for %s fails closed', (field, after) => {
    rejects(() => sanitizeAuditDiff([{ field, after }]));
  });
  it('UUID field catalog accepts nil-compatible PostgreSQL UUIDs, uppercase and null', () => {
    for (const [field, kind] of Object.entries(AUDIT_FIELD_KINDS)) {
      if (kind !== 'uuid') continue;
      expect(sanitizeAuditDiff([{ field, before: ID, after: OTHER_ID }])).toEqual([
        { field, before: ID, after: OTHER_ID },
      ]);
      expect(sanitizeAuditDiff([{ field, after: null }])).toEqual([{ field, after: null }]);
      rejects(() => sanitizeAuditDiff([{ field, after: 'not-a-uuid' }]));
    }
  });
  it('civil dates are validated without a clock or implicit normalization', () => {
    for (const after of ['0001-01-01', '2000-02-29', '2028-02-29', '9999-12-31'])
      expect(sanitizeAuditDiff([{ field: 'startDate', after }])).toEqual([
        { field: 'startDate', after },
      ]);
    for (const after of [
      '0000-01-01',
      '1900-02-29',
      '2026-02-29',
      '2026-04-31',
      '2026-13-01',
      '2026-00-01',
      '2026-01-00',
      '2026-1-01',
      '2026-01-01T00:00:00Z',
      PRIVATE,
    ])
      rejects(() => sanitizeAuditDiff([{ field: 'actualFinish', after }]));
  });
  it.each([
    'unknown',
    'token',
    'accessToken',
    'refreshToken',
    'cookie',
    'authorization',
    'password',
    '__proto__',
    'constructor',
    PRIVATE,
  ])('unknown/private field %s is rejected, never echoed', (field) =>
    rejects(() => sanitizeAuditDiff([{ field, before: PRIVATE, after: PRIVATE }])),
  );
  it.each([
    null,
    undefined,
    {},
    PRIVATE,
    0,
    [null],
    [[]],
    [{ before: PRIVATE }],
    [{ field: 'status', after: 'activo', token: PRIVATE }],
    [{ field: 'amount', economic: true }],
  ])('invalid change envelope %j is rejected', (input) => rejects(() => sanitizeAuditDiff(input)));
  it('sparse arrays, prototypes, symbols and getters cannot bypass the closed envelope', () => {
    rejects(() => sanitizeAuditDiff(Array(1)));
    rejects(() => sanitizeAuditDiff([Object.create({ field: 'status' })]));
    rejects(() => sanitizeAuditDiff([{ field: 'status', [Symbol('secret')]: PRIVATE }]));
    let read = false;
    const input = {
      field: 'name',
      get before() {
        read = true;
        throw new Error(PRIVATE);
      },
    };
    rejects(() => sanitizeAuditDiff([input]));
    expect(read).toBe(false);
  });
  it('field catalogs and enum arrays are immutable', () => {
    expect(Object.isFrozen(AUDIT_FIELD_KINDS)).toBe(true);
    expect(Object.isFrozen(AUDIT_ENUM_VALUES)).toBe(true);
    for (const values of Object.values(AUDIT_ENUM_VALUES))
      expect(Object.isFrozen(values)).toBe(true);
  });
});

describe('ADR-010: outbox is only IDs/revision, without a private-data channel', () => {
  it('accepts empty/optional IDs/revision and copies arrays', () => {
    expect(sanitizeOutboxPayload({})).toEqual({});
    expect(sanitizeOutboxPayload({ changedIds: [] })).toEqual({ changedIds: [] });
    expect(sanitizeOutboxPayload({ revision: 0 })).toEqual({ revision: 0 });
    const changedIds = [ID, OTHER_ID];
    const actual = sanitizeOutboxPayload({ changedIds, revision: Number.MAX_SAFE_INTEGER });
    expect(actual).toEqual({ changedIds, revision: Number.MAX_SAFE_INTEGER });
    expect(actual.changedIds).not.toBe(changedIds);
  });
  it.each([
    null,
    undefined,
    [],
    PRIVATE,
    { token: PRIVATE },
    { amount: PRIVATE },
    { name: PRIVATE },
    { changedIds: PRIVATE },
    { changedIds: [null] },
    { changedIds: [PRIVATE] },
    { changedIds: [{ id: ID }] },
    { changedIds: undefined },
    { revision: undefined },
    { revision: -1 },
    { revision: 1.5 },
    { revision: '1' },
    { revision: Number.MAX_SAFE_INTEGER + 1 },
    { revision: NaN },
    { revision: Infinity },
  ])('rejects unknown keys and invalid payload %j', (input) =>
    rejects(() => sanitizeOutboxPayload(input)),
  );
  it('rejects sparse ID arrays and accessors without leaking getter errors', () => {
    rejects(() => sanitizeOutboxPayload({ changedIds: Array(1) }));
    rejects(() =>
      sanitizeOutboxPayload({
        get changedIds() {
          throw new Error(PRIVATE);
        },
      }),
    );
  });
});

describe('exact economic string domains numeric(14,2) and numeric(14,4)', () => {
  it.each([
    ['0', 'amount', '0.00'],
    ['-0', 'amount', '0.00'],
    ['-0.00', 'amount', '0.00'],
    ['1', 'amount', '1.00'],
    ['-1.2', 'amount', '-1.20'],
    ['999999999999.99', 'amount', '999999999999.99'],
    ['-999999999999.99', 'amount', '-999999999999.99'],
    ['0.01', 'amount', '0.01'],
    ['0', 'rate', '0.0000'],
    ['-0.0000', 'rate', '0.0000'],
    ['1.23', 'rate', '1.2300'],
    ['0.0001', 'rate', '0.0001'],
    ['-0.0001', 'rate', '-0.0001'],
    ['9999999999.9999', 'rate', '9999999999.9999'],
    ['-9999999999.9999', 'rate', '-9999999999.9999'],
  ] as const)('normalizes %s as %s exactly to %s', (input, kind, expected) =>
    expect(normalizeEconomicValue(input, kind)).toBe(expected),
  );
  it('null remains null and never turns into a fictitious zero', () => {
    expect(normalizeEconomicValue(null, 'amount')).toBeNull();
    expect(normalizeEconomicValue(null, 'rate')).toBeNull();
  });
  it.each([
    '',
    ' ',
    '+1',
    '.1',
    '1.',
    '01',
    '-01',
    '00.10',
    '1,00',
    '1_000',
    'NaN',
    'Infinity',
    '-Infinity',
    '1e2',
    '1E-2',
    ' 1',
    '1 ',
    '--1',
    '0x10',
    '1\n',
    PRIVATE,
  ])('rejects non-decimal string %j without echo', (input) => {
    rejects(() => normalizeEconomicValue(input, 'amount'));
    rejects(() => normalizeEconomicValue(input, 'rate'));
  });
  it.each([0, 0.1, 100, NaN, Infinity, undefined, {}, [], true, 1n])(
    'rejects any non-string non-null input %s',
    (input) => rejects(() => normalizeEconomicValue(input, 'amount')),
  );
  it('rejects overflow and excess precision including trailing zeros; never rounds', () => {
    for (const value of ['1000000000000', '-1000000000000.00', '0.001', '1.000'])
      rejects(() => normalizeEconomicValue(value, 'amount'));
    for (const value of ['10000000000', '-10000000000.0000', '0.00001', '1.00000'])
      rejects(() => normalizeEconomicValue(value, 'rate'));
    expect(normalizeEconomicValue('10000000000', 'amount')).toBe('10000000000.00');
  });
  it('rejects an unknown business domain rather than guessing a scale', () =>
    rejects(() => normalizeEconomicValue('1', 'unknown' as 'amount')));
});
