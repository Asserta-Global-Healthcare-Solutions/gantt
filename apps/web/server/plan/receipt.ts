import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { PlanReceiptScope } from '@asserta/contracts';
import { PlanServiceError } from '@asserta/database/plan';
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .sort()
        .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
        .map((k) => JSON.stringify(k) + ':' + canonical((value as Record<string, unknown>)[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
}
export const planHash = (value: unknown) =>
  createHash('sha256').update(canonical(value)).digest('hex');
/** No plan text or persistent draft; purpose-separated HMAC using the existing server key. */
export function createPlanReceipts(key: Uint8Array) {
  if (key.byteLength !== 32) throw new Error('Invalid receipt configuration');
  const secret = Buffer.from(key);
  const signature = (payload: string) =>
    createHmac('sha256', secret).update('asserta.plan.preview.v1\0').update(payload).digest();
  return {
    issue(scope: PlanReceiptScope, snapshotHash: string, today: string, now: number) {
      const payload = Buffer.from(
        JSON.stringify({ ...scope, snapshotHash, today, issuedAt: now, expiresAt: now + 900000 }),
      ).toString('base64url');
      return payload + '.' + signature(payload).toString('base64url');
    },
    verify(
      token: string,
      scope: PlanReceiptScope,
      snapshotHash: string,
      today: string,
      now: number,
    ) {
      const fail = (): never => {
        throw new PlanServiceError(409, 'PREVIEW_STALE');
      };
      const parts = token.split('.');
      if (parts.length !== 2 || !parts[0] || !parts[1] || token.length > 2048) fail();
      const payload = parts[0]!,
        mac = Buffer.from(parts[1]!, 'base64url'),
        expected = signature(payload);
      if (mac.length !== expected.length || !timingSafeEqual(mac, expected)) fail();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<
          string,
          unknown
        >;
      } catch {
        return fail();
      }
      if (
        !data ||
        typeof data !== 'object' ||
        Object.entries(scope).some(([k, v]) => data[k] !== v) ||
        data.snapshotHash !== snapshotHash ||
        data.today !== today ||
        !Number.isSafeInteger(data.issuedAt) ||
        !Number.isSafeInteger(data.expiresAt) ||
        (data.issuedAt as number) > now ||
        (data.expiresAt as number) <= now ||
        (data.expiresAt as number) - (data.issuedAt as number) !== 900000
      )
        fail();
    },
  };
}
