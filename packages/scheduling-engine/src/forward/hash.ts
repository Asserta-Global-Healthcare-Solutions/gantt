import type { ProjectInput } from '../validation/types.ts';
/** SHA-256, FIPS180-4 §4.1.2/4.2.2/6.2: unkeyed input fingerprint, not signatures/password storage.
 * https://csrc.nist.gov/pubs/fips/180-4/final
 * Pure integer operations; no environment crypto, TextEncoder, Node or external package.
 */
const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
export function sha256(text: string): string {
  // UTF-8 needs <=3 bytes per UTF-16 unit (a surrogate pair needs4 for2 units).
  const bytes = new Uint8Array(Math.ceil((text.length * 3 + 9) / 64) * 64);
  let length = 0;
  for (let i = 0; i < text.length; i++) {
    let cp = text.codePointAt(i)!;
    if (cp > 0xffff) i++;
    else if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 0x80) bytes[length++] = cp;
    else if (cp < 0x800) {
      bytes[length++] = 0xc0 | (cp >>> 6);
      bytes[length++] = 0x80 | (cp & 63);
    } else if (cp < 0x10000) {
      bytes[length++] = 0xe0 | (cp >>> 12);
      bytes[length++] = 0x80 | ((cp >>> 6) & 63);
      bytes[length++] = 0x80 | (cp & 63);
    } else {
      bytes[length++] = 0xf0 | (cp >>> 18);
      bytes[length++] = 0x80 | ((cp >>> 12) & 63);
      bytes[length++] = 0x80 | ((cp >>> 6) & 63);
      bytes[length++] = 0x80 | (cp & 63);
    }
  }
  const paddedLength = Math.ceil((length + 9) / 64) * 64,
    bitLength = length * 8;
  bytes[length] = 0x80;
  const high = Math.floor(bitLength / 4294967296),
    low = bitLength >>> 0;
  for (let n = 0; n < 4; n++) {
    bytes[paddedLength - 8 + n] = (high >>> (24 - n * 8)) & 255;
    bytes[paddedLength - 4 + n] = (low >>> (24 - n * 8)) & 255;
  }
  const h = new Int32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Int32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] = (bytes[j]! << 24) | (bytes[j + 1]! << 16) | (bytes[j + 2]! << 8) | bytes[j + 3]!;
    }
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!,
        y = w[i - 2]!;
      const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3),
        s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) | 0;
    }
    let a = h[0]!,
      b = h[1]!,
      c = h[2]!,
      d = h[3]!,
      e = h[4]!,
      f = h[5]!,
      g = h[6]!,
      j = h[7]!;
    for (let i = 0; i < 64; i++) {
      const t1 =
        (j + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      j = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h[0] = (h[0]! + a) | 0;
    h[1] = (h[1]! + b) | 0;
    h[2] = (h[2]! + c) | 0;
    h[3] = (h[3]! + d) | 0;
    h[4] = (h[4]! + e) | 0;
    h[5] = (h[5]! + f) | 0;
    h[6] = (h[6]! + g) | 0;
    h[7] = (h[7]! + j) | 0;
  }
  return Array.from(h, (word) => (word >>> 0).toString(16).padStart(8, '0')).join('');
}
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
function lexicalJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map((v) => lexicalJson(v)).join(',') + ']';
  if (value !== null && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + lexicalJson((value as Record<string, unknown>)[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
}
function canonical(value: unknown): string {
  let hasIndexKey = false;
  const normalize = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(normalize);
    if (v !== null && typeof v === 'object') {
      const ordered = Object.create(null) as Record<string, unknown>;
      for (const key of Object.keys(v).sort()) {
        const child = (v as Record<string, unknown>)[key];
        if (child === undefined) continue;
        if (/^(0|[1-9][0-9]*)$/.test(key)) hasIndexKey = true;
        ordered[key] = normalize(child);
      }
      return ordered;
    }
    return v;
  };
  const ordered = normalize(value);
  return hasIndexKey ? lexicalJson(value) : JSON.stringify(ordered);
}
/** Sort only set-like lists. weekdayMinutes remains a positional Monday..Sunday tuple. */
export function canonicalProjectInput(input: ProjectInput): string {
  return canonical({
    ...input,
    calendar: {
      ...input.calendar,
      ...(input.calendar.exceptions === undefined
        ? {}
        : { exceptions: [...input.calendar.exceptions].sort((a, b) => cmp(a.date, b.date)) }),
    },
    tasks: [...input.tasks].sort((a, b) => cmp(a.id, b.id)),
    dependencies: [...input.dependencies].sort((a, b) => cmp(a.id, b.id)),
    ...(input.previousConflicts === undefined
      ? {}
      : {
          previousConflicts: [...input.previousConflicts].sort(
            (a, b) => cmp(a.dependencyId, b.dependencyId) || cmp(a.kind, b.kind),
          ),
        }),
  });
}
export const hashProjectInput = (input: ProjectInput): string =>
  sha256(canonicalProjectInput(input));
