import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = '__Host-asserta_sid';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export class AuthenticationError extends Error {
  constructor(readonly code: 'UNAUTHENTICATED' | 'CSRF_REJECTED') {
    super(code);
    this.name = 'AuthenticationError';
  }
}
export interface SessionPolicy {
  readonly absoluteMs: number;
  readonly idleMs: number;
}
export interface SessionRecord {
  readonly idHash: string;
  readonly userId: string;
  readonly createdAt: number;
  readonly lastSeenAt: number;
  readonly expiresAt: number;
  readonly revokedAt: number | null;
  readonly userActive: boolean;
}
/** Puerto de persistencia. Implementacion PostgreSQL obligatoria en la composicion real. */
export interface SessionRepository {
  find(idHash: string): Promise<SessionRecord | null>;
  /** INSERT y revocacion del ID anterior en la misma transaccion; nunca almacenar el ID opaco. */
  createReplacing(record: SessionRecord, previousHash: string | null): Promise<void>;
  /** Condicion atomica: sesion no revocada y usuario activo. No puede resucitar una sesion. */
  touchActive(idHash: string, now: number): Promise<boolean>;
  revoke(idHash: string, now: number): Promise<void>;
  revokeAll(userId: string, now: number): Promise<void>;
}
export function hashSessionId(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
function validToken(value: string | null | undefined): value is string {
  return typeof value === 'string' && TOKEN.test(value);
}
export function sessionCookie(token: string, lifetimeSeconds: number): string {
  if (!validToken(token) || !Number.isSafeInteger(lifetimeSeconds) || lifetimeSeconds < 1)
    throw new Error('Invalid session cookie input');
  return `${SESSION_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${lifetimeSeconds}`;
}
export function expiredSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
}
/** Rechaza cookies duplicadas/ambiguas en vez de escoger una identidad por orden de cabeceras. */
export function readSessionCookie(header: string | null): string | null {
  const values = (header ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE}=`))
    .map((part) => part.slice(SESSION_COOKIE.length + 1));
  return values.length === 1 && validToken(values[0]) ? values[0] : null;
}
/** Token sincronizador ligado al ID de sesion HttpOnly; no se usa un secreto global ni se persiste. */
export function csrfForSession(token: string): string {
  if (!validToken(token)) throw new AuthenticationError('UNAUTHENTICATED');
  return createHmac('sha256', token).update('asserta-csrf-v1').digest('base64url');
}
export function checkMutationCsrf(request: Request, token: string, appOrigin: string): void {
  const supplied = request.headers.get('x-asserta-csrf');
  const expected = csrfForSession(token);
  if (
    request.headers.get('origin') !== new URL(appOrigin).origin ||
    request.headers.get('sec-fetch-site') === 'cross-site' ||
    !validToken(supplied) ||
    !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
  )
    throw new AuthenticationError('CSRF_REJECTED');
}
export class SessionService {
  constructor(
    private readonly repository: SessionRepository,
    private readonly policy: SessionPolicy,
    private readonly clock: () => number,
  ) {
    for (const milliseconds of [policy.absoluteMs, policy.idleMs])
      if (!Number.isSafeInteger(milliseconds) || milliseconds <= 0)
        throw new Error('Session timeouts must be explicit positive integer milliseconds');
    if (policy.idleMs > policy.absoluteMs)
      throw new Error('Session idle timeout must not exceed absolute timeout');
    this.policy = Object.freeze({ ...policy });
  }
  private now(): number {
    const now = this.clock();
    if (!Number.isSafeInteger(now)) throw new Error('Invalid server clock');
    return now;
  }
  /** Solo tras validacion completa OIDC y usuario asignado/activo; no es una ruta de login. */
  async issue(userId: string, previous: string | null, authenticatedAt?: number): Promise<string> {
    const now = this.now();
    const issuedAt = authenticatedAt ?? now;
    if (
      !Number.isSafeInteger(issuedAt) ||
      issuedAt > now ||
      now - issuedAt >= this.policy.absoluteMs
    )
      throw new AuthenticationError('UNAUTHENTICATED');
    const token = randomBytes(32).toString('base64url');
    await this.repository.createReplacing(
      {
        idHash: hashSessionId(token),
        userId,
        createdAt: issuedAt,
        lastSeenAt: now,
        expiresAt: issuedAt + this.policy.absoluteMs,
        revokedAt: null,
        userActive: true,
      },
      validToken(previous) ? hashSessionId(previous) : null,
    );
    return token;
  }
  async validate(token: string | null): Promise<SessionRecord> {
    if (!validToken(token)) throw new AuthenticationError('UNAUTHENTICATED');
    const hash = hashSessionId(token);
    const row = await this.repository.find(hash);
    const now = this.now();
    if (
      !row ||
      !row.userActive ||
      row.revokedAt !== null ||
      now < row.createdAt ||
      now < row.lastSeenAt ||
      now >= row.expiresAt ||
      now - row.lastSeenAt >= this.policy.idleMs ||
      now - row.createdAt >= this.policy.absoluteMs
    ) {
      if (row && row.revokedAt === null) await this.repository.revoke(hash, now);
      throw new AuthenticationError('UNAUTHENTICATED');
    }
    if (!(await this.repository.touchActive(hash, now)))
      throw new AuthenticationError('UNAUTHENTICATED');
    return { ...row, lastSeenAt: now };
  }
  async revoke(token: string | null): Promise<void> {
    if (validToken(token)) await this.repository.revoke(hashSessionId(token), this.now());
  }
  async revokeAll(userId: string): Promise<void> {
    await this.repository.revokeAll(userId, this.now());
  }
}
