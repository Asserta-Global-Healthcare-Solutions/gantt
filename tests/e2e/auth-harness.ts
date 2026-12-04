import { createHome } from '../../apps/web/server/home/service.ts';
import { createHomeHandlers } from '../../apps/web/server/home/handlers.ts';
import { createTasks } from '../../apps/web/server/tasks/service.ts';
import { createPlans } from '../../apps/web/server/plan/service.ts';
import { createPlanHandlers } from '../../apps/web/server/plan/handlers.ts';
import { createTaskHandlers } from '../../apps/web/server/tasks/handlers.ts';
import { createProjects } from '../../apps/web/server/projects/service.ts';
import { createProjectHandlers } from '../../apps/web/server/projects/handlers.ts';
// SOLO pruebas: servidor OIDC/Graph sintetico + handlers de producto + PostgreSQL 17 temporal.
// Ningun modulo de apps/packages importa este fichero ni existe bandera runtime para activarlo.
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as oidc from 'openid-client';
import { createPool, createDb } from '../../packages/database/src/client.ts';
import { runMigrations } from '../../packages/database/src/migrate.ts';
import { seedSynthetic, sid } from '../../packages/database/src/seeds/synthetic.ts';
import { createSessionRepository } from '../../packages/database/src/queries/auth-sessions.ts';
import { createDirectoryRepository } from '../../packages/database/src/queries/auth-directory.ts';
import {
  createLoginAttemptRepository,
  findEnabledLoginUser,
  getEnabledAuthProfile,
  recordLoginFailure,
} from '../../packages/database/src/queries/auth-login.ts';
import { OidcClient } from '../../apps/web/server/auth/oidc.ts';
import { LoginFlowStore } from '../../apps/web/server/auth/login-flow.ts';
import { DirectoryRevocation, GraphDirectory } from '../../apps/web/server/auth/graph.ts';
import type { GraphPolicy } from '../../apps/web/server/auth/graph.ts';
import { SessionService, AuthenticationError } from '../../apps/web/server/auth/session.ts';
import { createAuthHandlers } from '../../apps/web/server/auth/handlers.ts';
import type { AuthRuntime } from '../../apps/web/server/auth/handlers.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const adminUrl = process.env.DATABASE_TEST_ADMIN_URL,
  migratorUrl = process.env.DATABASE_URL,
  appUrl = process.env.DATABASE_APP_URL;
if (!adminUrl || !migratorUrl || !appUrl)
  throw new Error('Auth E2E requires synthetic PostgreSQL 17 test URLs');
const databaseName = 'asserta_auth_e2e_' + randomUUID().replaceAll('-', '');
const inDatabase = (url: string) => {
  const u = new URL(url);
  u.pathname = '/' + databaseName;
  return u.href;
};
const admin = createPool(adminUrl, 1);
const version = await admin.query('SHOW server_version_num');
if (
  Number(version.rows[0]?.server_version_num) < 170000 ||
  Number(version.rows[0]?.server_version_num) >= 180000
)
  throw new Error('PostgreSQL 17 required');
await admin.query(`CREATE DATABASE "${databaseName}" OWNER asserta_migrator`);
const bootstrap = createPool(inDatabase(adminUrl), 1);
await bootstrap.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
await bootstrap.query('GRANT USAGE,CREATE ON SCHEMA public TO asserta_migrator');
await bootstrap.end();
await runMigrations(inDatabase(migratorUrl));
const owner = createPool(inDatabase(migratorUrl), 1);
await seedSynthetic(createDb(owner));
const pool = createPool(inDatabase(appUrl), 5);
const db = createDb(pool);
const tenant = sid('org', 900),
  orgId = sid('org', 1),
  userId = sid('user', 3);
await owner.query(
  "INSERT INTO access_grant(id,principal_type,principal_id,capability,scope_type,scope_id,granted_by,reason,valid_from) VALUES($1,'user',$2,'project.create','org',$3,$4,'Fixture sintetica AP-013',$5)",
  [randomUUID(), userId, orgId, sid('user', 1), new Date(Date.UTC(2026, 11, 1) - 1)],
);
const profile = (await pool.query('SELECT oid FROM "user" WHERE id=$1', [userId])).rows[0];
const objectId = String(profile?.oid);
const clientId = '11111111-1111-4111-8111-111111111111';
const clientSecret = randomBytes(32).toString('base64url'),
  graphBearer = randomBytes(32).toString('base64url');
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 }),
  otherPair = generateKeyPairSync('rsa', { modulusLength: 2048 });
let now = Date.UTC(2026, 11, 1),
  graphStatus = 200,
  enabled = true,
  userType: 'Member' | 'Guest' = 'Member',
  validFrom = now - 60000,
  alerts = 0,
  graphCalls = 0;
let tokenCase = 'valid';
let policy: GraphPolicy = { mode: 'fail_closed', intervalMs: 900000 };
const codes = new Map<
  string,
  { nonce: string; challenge: string; redirect: string; case: string }
>();
let issuer = '';
async function textBody(req: IncomingMessage) {
  let value = '';
  for await (const chunk of req) {
    value += String(chunk);
    if (value.length > 16000) throw new Error('Synthetic request too large');
  }
  return value;
}
const provider = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', issuer || 'http://127.0.0.1');
    if (url.pathname === '/jwks') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(
        JSON.stringify({
          keys: [
            {
              ...pair.publicKey.export({ format: 'jwk' }),
              kid: 'synthetic-key',
              use: 'sig',
              alg: 'RS256',
            },
          ],
        }),
      );
      return;
    }
    if (url.pathname === '/authorize') {
      const code = randomBytes(32).toString('base64url');
      codes.set(code, {
        nonce: url.searchParams.get('nonce') ?? '',
        challenge: url.searchParams.get('code_challenge') ?? '',
        redirect: url.searchParams.get('redirect_uri') ?? '',
        case: tokenCase,
      });
      const redirect = new URL(url.searchParams.get('redirect_uri') ?? appOrigin);
      redirect.searchParams.set('code', code);
      redirect.searchParams.set('state', url.searchParams.get('state') ?? '');
      res.writeHead(302, { location: redirect.href }).end();
      return;
    }
    if (url.pathname === '/token' && req.method === 'POST') {
      const form = new URLSearchParams(await textBody(req));
      if (form.get('client_id') !== clientId || form.get('client_secret') !== clientSecret) {
        res
          .writeHead(401, { 'content-type': 'application/json' })
          .end(JSON.stringify({ error: 'invalid_client' }));
        return;
      }
      if (form.get('grant_type') === 'client_credentials') {
        if (form.get('scope') !== 'https://graph.microsoft.com/.default') {
          res.writeHead(400).end();
          return;
        }
        res
          .writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify({ access_token: graphBearer, token_type: 'Bearer', expires_in: 60 }));
        return;
      }
      const code = form.get('code') ?? '',
        stored = codes.get(code);
      codes.delete(code);
      if (
        !stored ||
        stored.redirect !== form.get('redirect_uri') ||
        createHash('sha256')
          .update(form.get('code_verifier') ?? '')
          .digest('base64url') !== stored.challenge
      ) {
        res
          .writeHead(400, { 'content-type': 'application/json' })
          .end(JSON.stringify({ error: 'invalid_grant' }));
        return;
      }
      const seconds = Math.floor(Date.now() / 1000);
      const claims: Record<string, unknown> = {
        iss: issuer,
        aud: clientId,
        sub: 'synthetic-subject',
        iat: seconds,
        exp: seconds + 60,
        tid: tenant,
        oid: objectId,
        nonce: stored.nonce,
      };
      if (stored.case === 'wrong_tenant') claims.tid = randomUUID();
      if (stored.case === 'wrong_nonce') claims.nonce = randomBytes(32).toString('base64url');
      if (stored.case === 'unassigned') claims.oid = randomUUID();
      if (stored.case === 'guest_claim') claims.acct = 1;
      const input =
        Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'synthetic-key' })).toString('base64url') +
        '.' +
        Buffer.from(JSON.stringify(claims)).toString('base64url');
      const signature = sign(
        'RSA-SHA256',
        Buffer.from(input),
        stored.case === 'bad_signature' ? otherPair.privateKey : pair.privateKey,
      ).toString('base64url');
      res.writeHead(200, { 'content-type': 'application/json' }).end(
        JSON.stringify({
          access_token: 'synthetic-access',
          token_type: 'Bearer',
          expires_in: 60,
          id_token: input + '.' + signature,
        }),
      );
      return;
    }
    if (url.pathname === '/v1.0/users/' + objectId) {
      graphCalls++;
      if (req.headers.authorization !== 'Bearer ' + graphBearer) {
        res.writeHead(403).end();
        return;
      }
      res.writeHead(graphStatus, { 'content-type': 'application/json' }).end(
        JSON.stringify(
          graphStatus === 200
            ? {
                id: objectId,
                accountEnabled: enabled,
                userType,
                signInSessionsValidFromDateTime: new Date(validFrom).toISOString(),
              }
            : { error: 'synthetic_outage' },
        ),
      );
      return;
    }
    res.writeHead(404).end();
  } catch {
    res.writeHead(500).end();
  }
});
await new Promise<void>((resolve) => provider.listen(0, '127.0.0.1', resolve));
issuer = `http://127.0.0.1:${(provider.address() as AddressInfo).port}/`;
const appOrigin = 'http://localhost:3102';
const config = new oidc.Configuration(
  {
    issuer,
    authorization_endpoint: issuer + 'authorize',
    token_endpoint: issuer + 'token',
    jwks_uri: issuer + 'jwks',
    response_types_supported: ['code'],
    id_token_signing_alg_values_supported: ['RS256'],
    token_endpoint_auth_methods_supported: ['client_secret_post'],
  },
  clientId,
  { client_secret: clientSecret, id_token_signed_response_alg: 'RS256' },
  oidc.ClientSecretPost(clientSecret),
);
oidc.allowInsecureRequests(config); // SOLO este harness sintetico de pruebas.
const client = new OidcClient(config, tenant, new URL('/api/v1/auth/callback', appOrigin));
const graph = new GraphDirectory(
  () => client.graphAccessToken(),
  async (input, init) => {
    const u = new URL(input instanceof Request ? input.url : input.toString());
    if (u.origin !== 'https://graph.microsoft.com')
      throw new Error('Unexpected test transport target');
    return fetch(new URL(u.pathname + u.search, issuer), init);
  },
);
const sessions = (correlationId: string, actorId: string | null) =>
  new SessionService(
    createSessionRepository(db, { actorId, correlationId }),
    { absoluteMs: 28800000, idleMs: 1800000 },
    () => now,
  );
const check = (id: string, created: number, force: boolean, correlationId: string) =>
  new DirectoryRevocation(
    graph,
    createDirectoryRepository(db, correlationId),
    policy,
    () => now,
    () => {
      alerts++;
    },
  ).check(id, created, force);
const runtime: AuthRuntime = {
  home: (actorId) => createHome(db, { orgId, actorId }, () => now),
  plans: (actorId, correlationId) =>
    createPlans(db, { orgId, actorId, correlationId }, () => now, planSigningKey),
  tasks: (actorId, correlationId) => createTasks(db, { orgId, actorId, correlationId }, () => now),
  projects: (actorId, correlationId) =>
    createProjects(db, { orgId, actorId, correlationId }, () => now),
  appOrigin,
  absoluteMs: 28800000,
  clock: () => now,
  flows: new LoginFlowStore(createLoginAttemptRepository(db), randomBytes(32), () => now),
  oidc: client,
  sessions,
  admit: async (identity, authenticatedAt, correlationId) => {
    const p = await findEnabledLoginUser(db, identity.tenantId, identity.objectId);
    if (!p || p.orgId !== orgId) throw new AuthenticationError('UNAUTHENTICATED');
    await check(p.id, authenticatedAt, true, correlationId);
    return { id: p.id, displayName: p.displayName };
  },
  profile: async (id) => getEnabledAuthProfile(db, id, orgId, tenant),
  checkDirectory: async (id, created, correlationId) => check(id, created, false, correlationId),
  auditFailure: async (correlationId, outcome) =>
    recordLoginFailure(db, orgId, correlationId, outcome),
  operationalError: () => {},
};
const handlers = createAuthHandlers(async () => runtime);
const homeHandlers = createHomeHandlers(async () => runtime);
const planSigningKey = randomBytes(32);
const plans = createPlanHandlers(async () => runtime);
const projects = createProjectHandlers(async () => runtime);
const tasks = createTaskHandlers(async () => runtime);
const application = createServer(async (req, res) => {
  try {
    const path = new URL(req.url ?? '/', appOrigin).pathname;
    if (path === '/healthz') {
      res.writeHead(200).end('synthetic auth ready');
      return;
    }
    if (path === '/__fixture/reset' && req.method === 'POST') {
      now = Date.UTC(2026, 11, 1);
      graphStatus = 200;
      enabled = true;
      userType = 'Member';
      validFrom = now - 60000;
      alerts = 0;
      graphCalls = 0;
      tokenCase = 'valid';
      policy = { mode: 'fail_closed', intervalMs: 900000 };
      codes.clear();
      await sessions(randomUUID(), null).revokeAll(userId);
      await owner.query('DELETE FROM auth_directory_state WHERE user_id=$1', [userId]);
      await pool.query('UPDATE "user" SET active=true,last_graph_check_at=NULL WHERE id=$1', [
        userId,
      ]);
      res.writeHead(204).end();
      return;
    }
    if (path === '/__fixture/control' && req.method === 'POST') {
      const control = JSON.parse(await textBody(req)) as Record<string, unknown>;
      if (typeof control.advance === 'number') now += control.advance;
      if (typeof control.enabled === 'boolean') enabled = control.enabled;
      if (typeof control.status === 'number') graphStatus = control.status;
      if (typeof control.validFrom === 'number') validFrom = control.validFrom;
      if (typeof control.tokenCase === 'string') tokenCase = control.tokenCase;
      if (control.userType === 'Guest' || control.userType === 'Member')
        userType = control.userType;
      if (control.mode === 'bounded_grace')
        policy = { mode: 'bounded_grace', intervalMs: 900000, graceMs: 1800000 };
      res.writeHead(204).end();
      return;
    }
    if (path === '/__fixture/evidence') {
      const count = await pool.query('SELECT count(*)::int AS n FROM session WHERE user_id=$1', [
        userId,
      ]);
      res
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ sessions: count.rows[0]?.n, alerts, graphCalls, now }));
      return;
    }
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers))
      if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(',') : value);
    const request = new Request(new URL(req.url ?? '/', appOrigin), {
      method: req.method ?? 'GET',
      headers,
      ...(!['GET', 'HEAD'].includes(req.method ?? 'GET') ? { body: await textBody(req) } : {}),
    });
    let response: Response;
    if (path === '/api/v1/auth/login') response = await handlers.login(request);
    else if (path === '/api/v1/auth/callback') response = await handlers.callback(request);
    else if (path === '/api/v1/auth/logout') response = await handlers.logout(request);
    else if (path === '/api/v1/me/home') response = await homeHandlers.get(request);
    else if (path === '/api/v1/me') response = await handlers.me(request);
    else if (path === '/api/v1/projects')
      response = await projects.handle(request, req.method === 'POST' ? 'create' : 'list');
    else if (/^\/api\/v1\/projects\/[^/]+\/plan\/(preview|commit)$/.test(path)) {
      const parts = path.split('/');
      response = await plans.handle(
        request,
        parts[6] === 'commit' ? 'commit' : 'preview',
        parts[4]!,
      );
    } else if (/^\/api\/v1\/projects\/[^/]+\/tasks(?:\/[^/]+(?:\/move)?)?$/.test(path)) {
      const parts = path.split('/').slice(4),
        projectId = parts[0],
        taskId = parts[2];
      const operation =
        parts[3] === 'move' ? 'move' : taskId ? (req.method === 'PATCH' ? 'patch' : 'get') : 'list';
      response = await tasks.handle(request, operation, projectId, taskId);
    } else if (path.startsWith('/api/v1/projects/')) {
      const parts = path.split('/').slice(4),
        id = parts[0],
        tail = parts[1];
      const operation =
        tail === 'archive'
          ? 'archive'
          : tail === 'restore'
            ? 'restore'
            : tail === 'ownership'
              ? 'transferOwnership'
              : tail === 'members'
                ? parts[2]
                  ? 'removeMember'
                  : req.method === 'PUT'
                    ? 'changeMember'
                    : 'members'
                : req.method === 'PATCH'
                  ? 'patch'
                  : 'get';
      response = await projects.handle(request, operation, id, parts[2]);
    } else {
      res
        .writeHead(200, { 'content-type': 'text/html;charset=utf-8' })
        .end(
          '<!doctype html><title>Asserta auth synthetic test</title><a href="/api/v1/auth/login">Entrar sintetico</a>',
        );
      return;
    }
    res.statusCode = response.status;
    for (const [key, value] of response.headers)
      if (key.toLowerCase() !== 'set-cookie') res.setHeader(key, value);
    const cookies = response.headers.getSetCookie();
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res
      .writeHead(503, { 'content-type': 'application/json' })
      .end(JSON.stringify({ code: 'SYNTHETIC_HARNESS_FAILED' }));
  }
});
await new Promise<void>((resolve) => application.listen(3102, '127.0.0.1', resolve));
process.stdout.write('Synthetic auth harness ready (PostgreSQL 17, local OIDC/Graph)\n');
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  application.closeAllConnections();
  provider.closeAllConnections();
  await Promise.all([
    new Promise<void>((resolve) => application.close(() => resolve())),
    new Promise<void>((resolve) => provider.close(() => resolve())),
  ]);
  await pool.end();
  await owner.end();
  if (!/^asserta_auth_e2e_[a-f0-9]{32}$/.test(databaseName))
    throw new Error('Unsafe test database cleanup');
  await admin.query(`DROP DATABASE "${databaseName}"`);
  await admin.end();
}
process.on('SIGTERM', () => {
  void close().then(() => process.exit(0));
});
process.on('SIGINT', () => {
  void close().then(() => process.exit(0));
});
