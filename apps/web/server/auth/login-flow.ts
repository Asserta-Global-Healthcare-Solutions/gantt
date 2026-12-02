import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { hashSessionId } from './session.ts';

export const LOGIN_COOKIE = '__Host-asserta_login';
export const LOGIN_LIFETIME_MS = 5 * 60_000;
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const schema = z
  .object({
    id: token,
    state: token,
    nonce: token,
    verifier: token,
    createdAt: z.number().int(),
    expiresAt: z.number().int(),
  })
  .strict();
export type LoginFlow = Readonly<z.infer<typeof schema>>;
export interface LoginAttemptRepository {
  create(idHash: string, createdAt: number, expiresAt: number): Promise<void>;
  consume(idHash: string, now: number): Promise<boolean>;
}
export class LoginFlowError extends Error {
  constructor() {
    super('LOGIN_FLOW_REJECTED');
    this.name = 'LoginFlowError';
  }
}
/** PKCE/state/nonce viajan en cookie autenticada y cifrada; PostgreSQL impide su reutilizacion. */
export class LoginFlowStore {
  private readonly key: Buffer;
  constructor(
    private readonly repository: LoginAttemptRepository,
    key: Uint8Array,
    private readonly clock: () => number,
  ) {
    if (key.length !== 32) throw new Error('Login encryption key must contain 32 bytes');
    this.key = Buffer.from(key);
  }
  async begin(values: {
    state: string;
    nonce: string;
    verifier: string;
  }): Promise<{ flow: LoginFlow; cookie: string }> {
    const now = this.clock();
    const flow = Object.freeze(
      schema.parse({
        ...values,
        id: randomBytes(32).toString('base64url'),
        createdAt: now,
        expiresAt: now + LOGIN_LIFETIME_MS,
      }),
    );
    await this.repository.create(hashSessionId(flow.id), flow.createdAt, flow.expiresAt);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(LOGIN_COOKIE));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(flow), 'utf8'), cipher.final()]);
    const value = [iv, encrypted, cipher.getAuthTag()]
      .map((part) => part.toString('base64url'))
      .join('.');
    return {
      flow,
      cookie: `${LOGIN_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${LOGIN_LIFETIME_MS / 1000}`,
    };
  }
  async consume(cookieHeader: string | null, state: string | null): Promise<LoginFlow> {
    let flow: LoginFlow;
    try {
      const matches = (cookieHeader ?? '')
        .split(';')
        .map((s) => s.trim())
        .filter((s) => s.startsWith(`${LOGIN_COOKIE}=`));
      if (matches.length !== 1) throw new LoginFlowError();
      const value = matches[0]?.slice(LOGIN_COOKIE.length + 1) ?? '';
      if (value.length > 3000 || !/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(value))
        throw new LoginFlowError();
      const [iv, encrypted, tag] = value.split('.').map((s) => Buffer.from(s, 'base64url'));
      if (!iv || !encrypted || !tag || iv.length !== 12 || tag.length !== 16)
        throw new LoginFlowError();
      const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
      decipher.setAAD(Buffer.from(LOGIN_COOKIE));
      decipher.setAuthTag(tag);
      const clear = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
      flow = Object.freeze(schema.parse(JSON.parse(clear)));
    } catch {
      throw new LoginFlowError();
    }
    const now = this.clock();
    if (
      !Number.isSafeInteger(now) ||
      typeof state !== 'string' ||
      !/^[-_A-Za-z0-9]{43}$/.test(state) ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(flow.state)) ||
      now < flow.createdAt ||
      now >= flow.expiresAt ||
      flow.expiresAt - flow.createdAt !== LOGIN_LIFETIME_MS
    )
      throw new LoginFlowError();
    // Fuera del catch de descifrado: fallos PostgreSQL no se ocultan como credenciales invalidas.
    if (!(await this.repository.consume(hashSessionId(flow.id), now))) throw new LoginFlowError();
    return flow;
  }
}
export function clearLoginCookie(): string {
  return `${LOGIN_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
}
