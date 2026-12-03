const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** Unicode scalar ordering agrees with PostgreSQL COLLATE C for valid UTF-8 strings. */
export function compareTaskKeys(a: string, b: string): number {
  const aa = Array.from(a, (c) => c.codePointAt(0)!),
    bb = Array.from(b, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(aa.length, bb.length); i++) {
    if (aa[i] !== bb[i]) return aa[i]! < bb[i]! ? -1 : 1;
  }
  return aa.length === bb.length ? 0 : aa.length < bb.length ? -1 : 1;
}
export class SortKeyIntervalError extends Error {
  constructor() {
    super('SORT_KEY_INTERVAL');
  }
}
/** Exact string subdivision: no decimal fractions, locale or floating-point keys. */
export function keyBetween(left: string | null, right: string | null): string {
  if (
    (left !== null && !/^[0-9A-Za-z]+$/.test(left)) ||
    (right !== null && !/^[0-9A-Za-z]+$/.test(right)) ||
    (left !== null && right !== null && compareTaskKeys(left, right) >= 0)
  )
    throw new SortKeyIntervalError();
  let lower = left ?? '',
    upper = right,
    prefix = '';
  for (let i = 0; prefix.length < 64;) {
    const lo = i < lower.length ? DIGITS.indexOf(lower[i]!) : 0;
    const hi = upper === null ? DIGITS.length : i < upper.length ? DIGITS.indexOf(upper[i]!) : -1;
    if (hi < lo) throw new SortKeyIntervalError();
    if (lo === hi) {
      prefix += DIGITS[lo];
      i++;
      continue;
    }
    if (hi - lo > 1) {
      const result = prefix + DIGITS[Math.floor((lo + hi) / 2)];
      if (
        (left === null || compareTaskKeys(left, result) < 0) &&
        (right === null || compareTaskKeys(result, right) < 0)
      )
        return result;
      throw new SortKeyIntervalError();
    }
    prefix += DIGITS[lo];
    lower = lower.slice(i + 1);
    upper = null;
    i = 0;
  }
  throw new SortKeyIntervalError();
}
export function balancedTaskKeys(count: number): string[] {
  if (!Number.isSafeInteger(count) || count < 0) throw new SortKeyIntervalError();
  const encode = (value: number) => {
    let result = '';
    do {
      result = DIGITS[value % 62] + result;
      value = Math.floor(value / 62);
    } while (value);
    return result;
  };
  const width = Math.max(4, encode(count + 1).length);
  return Array.from({ length: count }, (_, i) => encode(i + 1).padStart(width, '0') + 'V');
}
