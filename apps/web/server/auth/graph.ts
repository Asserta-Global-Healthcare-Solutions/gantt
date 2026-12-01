import { z } from 'zod';
import { AuthenticationError } from './session.ts';

const uuid = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());
export interface DirectoryState {
  enabled: boolean;
  userType: 'Member' | 'Guest';
  validFromMs: number;
}
export interface DirectoryReader {
  read(objectId: string): Promise<DirectoryState>;
}
export class GraphUnavailableError extends Error {
  constructor() {
    super('GRAPH_UNAVAILABLE');
    this.name = 'GraphUnavailableError';
  }
}
export class GraphUntrustedResponseError extends Error {
  constructor() {
    super('GRAPH_RESPONSE_REJECTED');
    this.name = 'GraphUntrustedResponseError';
  }
}
const graphUserSchema = z
  .object({
    id: uuid,
    accountEnabled: z.boolean(),
    userType: z.enum(['Member', 'Guest']),
    signInSessionsValidFromDateTime: z.iso.datetime({ offset: true }),
  })
  .strict();
/** Siempre consulta Graph v1.0 por oid; la composicion real no admite URL base alternativa. */
export class GraphDirectory implements DirectoryReader {
  constructor(
    private readonly token: () => Promise<string>,
    private readonly transport: typeof fetch = fetch,
  ) {}
  async read(objectId: string): Promise<DirectoryState> {
    const oid = uuid.parse(objectId);
    const url = new URL(`https://graph.microsoft.com/v1.0/users/${oid}`);
    url.searchParams.set('$select', 'id,accountEnabled,signInSessionsValidFromDateTime,userType');
    let response: Response;
    try {
      const bearer = await this.token();
      if (!bearer || /[\r\n]/.test(bearer)) throw new GraphUntrustedResponseError();
      response = await this.transport(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      if (error instanceof GraphUntrustedResponseError) throw error;
      throw new GraphUnavailableError();
    }
    if (response.status === 404) return { enabled: false, userType: 'Member', validFromMs: 0 };
    if (response.status === 429 || response.status >= 500) throw new GraphUnavailableError();
    if (!response.ok || !response.body) throw new GraphUntrustedResponseError();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > 32768) {
          await reader.cancel();
          throw new GraphUntrustedResponseError();
        }
        chunks.push(part.value);
      }
      const raw = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
      const user = graphUserSchema.parse({
        id: raw.id,
        accountEnabled: raw.accountEnabled,
        userType: raw.userType,
        signInSessionsValidFromDateTime: raw.signInSessionsValidFromDateTime,
      });
      if (user.id !== oid) throw new GraphUntrustedResponseError();
      const validFromMs = Date.parse(user.signInSessionsValidFromDateTime);
      if (!Number.isSafeInteger(validFromMs)) throw new GraphUntrustedResponseError();
      return { enabled: user.accountEnabled, userType: user.userType, validFromMs };
    } catch {
      throw new GraphUntrustedResponseError();
    } finally {
      reader.releaseLock();
    }
  }
}
export interface DirectoryProfile {
  id: string;
  oid: string;
  active: boolean;
  lastCheckedAt: number | null;
}
export interface DirectoryRepository {
  read(userId: string): Promise<DirectoryProfile | null>;
  apply(userId: string, state: DirectoryState, checkedAt: number): Promise<{ active: boolean }>;
}
export type GraphPolicy =
  | { mode: 'fail_closed'; intervalMs: number }
  | { mode: 'bounded_grace'; intervalMs: number; graceMs: number };
/** P-37 se elige explicitamente: no hay politica permissiva por defecto ni alta durante una caida. */
export class DirectoryRevocation {
  private readonly policy: GraphPolicy;
  constructor(
    private readonly directory: DirectoryReader,
    private readonly repository: DirectoryRepository,
    policy: GraphPolicy,
    private readonly clock: () => number,
    private readonly alert: () => void,
  ) {
    if (
      !['fail_closed', 'bounded_grace'].includes(policy.mode) ||
      !Number.isSafeInteger(policy.intervalMs) ||
      policy.intervalMs <= 0 ||
      policy.intervalMs > 900000
    )
      throw new Error('Invalid Graph revalidation policy');
    if (
      policy.mode === 'bounded_grace' &&
      (!Number.isSafeInteger(policy.graceMs) || policy.graceMs <= 0 || policy.graceMs > 1800000)
    )
      throw new Error('Invalid bounded Graph grace');
    this.policy = Object.freeze({ ...policy });
  }
  async check(userId: string, issuedAt: number, force = false): Promise<void> {
    const profile = await this.repository.read(userId);
    const now = this.clock();
    if (!Number.isSafeInteger(now) || !Number.isSafeInteger(issuedAt))
      throw new GraphUntrustedResponseError();
    if (!profile?.active) throw new AuthenticationError('UNAUTHENTICATED');
    if (profile.lastCheckedAt !== null && profile.lastCheckedAt > now)
      throw new GraphUntrustedResponseError();
    if (
      !force &&
      profile.lastCheckedAt !== null &&
      now - profile.lastCheckedAt < this.policy.intervalMs
    )
      return;
    let state: DirectoryState;
    try {
      state = await this.directory.read(profile.oid);
    } catch (error) {
      if (
        error instanceof GraphUnavailableError &&
        !force &&
        this.policy.mode === 'bounded_grace' &&
        profile.lastCheckedAt !== null &&
        now - profile.lastCheckedAt < this.policy.graceMs
      ) {
        this.alert();
        return;
      }
      throw error;
    }
    const checkedAt = this.clock();
    if (!Number.isSafeInteger(checkedAt) || checkedAt < now)
      throw new GraphUntrustedResponseError();
    const applied = await this.repository.apply(profile.id, state, checkedAt);
    if (
      !applied.active ||
      !state.enabled ||
      state.userType !== 'Member' ||
      issuedAt < state.validFromMs
    )
      throw new AuthenticationError('UNAUTHENTICATED');
  }
}
