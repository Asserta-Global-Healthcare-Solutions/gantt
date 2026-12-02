import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as oidc from 'openid-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { OidcClient, createEntraOidc } from './oidc.ts';
import type { LoginFlow } from './login-flow.ts';

const tenant = '22222222-2222-4222-8222-222222222222';
const objectId = '33333333-3333-4333-8333-333333333333';
const clientId = '11111111-1111-4111-8111-111111111111';
const secret = randomBytes(32).toString('base64url');
const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const wrongPair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const codes = new Map<
  string,
  {
    nonce: string;
    challenge: string;
    claims: Record<string, unknown>;
    badSignature: boolean;
    omitToken: boolean;
  }
>();
let issuer = '';
const server = createServer(async (req, res) => {
  if (req.url === '/jwks') {
    res.setHeader('content-type', 'application/json');
    res.end(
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
  if (req.url !== '/token' || req.method !== 'POST') {
    res.writeHead(404).end();
    return;
  }
  let raw = '';
  for await (const chunk of req) {
    raw += String(chunk);
    if (raw.length > 16000) {
      res.writeHead(413).end();
      return;
    }
  }
  const form = new URLSearchParams(raw);
  const code = form.get('code') ?? '';
  const stored = codes.get(code);
  codes.delete(code);
  const verifier = form.get('code_verifier') ?? '';
  if (
    !stored ||
    form.get('client_id') !== clientId ||
    form.get('client_secret') !== secret ||
    createHash('sha256').update(verifier).digest('base64url') !== stored.challenge
  ) {
    res
      .writeHead(400, { 'content-type': 'application/json' })
      .end(JSON.stringify({ error: 'invalid_grant' }));
    return;
  }
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: issuer,
    sub: 'synthetic-subject',
    aud: clientId,
    exp: now + 60,
    iat: now,
    tid: tenant,
    oid: objectId,
    nonce: stored.nonce,
    ...stored.claims,
  };
  const header = Buffer.from(
    JSON.stringify({ alg: 'RS256', kid: 'synthetic-key', typ: 'JWT' }),
  ).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const input = `${header}.${payload}`;
  const signature = sign(
    'RSA-SHA256',
    Buffer.from(input),
    stored.badSignature ? wrongPair.privateKey : pair.privateKey,
  ).toString('base64url');
  res.writeHead(200, { 'content-type': 'application/json' }).end(
    JSON.stringify({
      access_token: randomBytes(32).toString('base64url'),
      token_type: 'Bearer',
      expires_in: 60,
      ...(stored.omitToken ? {} : { id_token: `${input}.${signature}` }),
    }),
  );
});
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});
function client() {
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
    { client_secret: secret, id_token_signed_response_alg: 'RS256' },
    oidc.ClientSecretPost(secret),
  );
  // Solo codigo de pruebas. El constructor Entra de produccion no permite HTTP ni este flag.
  oidc.allowInsecureRequests(config);
  return new OidcClient(
    config,
    tenant,
    new URL('https://app.example.invalid/api/v1/auth/callback'),
  );
}
async function attempt(
  options: { claims?: Record<string, unknown>; badSignature?: boolean; omitToken?: boolean } = {},
) {
  const adapter = client();
  const started = await adapter.begin();
  const flow: LoginFlow = {
    ...started.values,
    id: randomBytes(32).toString('base64url'),
    createdAt: Date.now(),
    expiresAt: Date.now() + 300000,
  };
  const code = randomBytes(32).toString('base64url');
  codes.set(code, {
    nonce: flow.nonce,
    challenge: started.url.searchParams.get('code_challenge') ?? '',
    claims: options.claims ?? {},
    badSignature: options.badSignature ?? false,
    omitToken: options.omitToken ?? false,
  });
  const callback = new URL('https://app.example.invalid/api/v1/auth/callback');
  callback.searchParams.set('code', code);
  callback.searchParams.set('state', flow.state);
  return { adapter, started, flow, callback };
}
describe('AP-009 OIDC real contra proveedor HTTP sintetico', () => {
  it('Authorization Code PKCE S256/state/nonce y retorno minimo tid+oid', async () => {
    const a = await attempt();
    expect(a.started.url.searchParams.get('response_type')).toBe('code');
    expect(a.started.url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(a.started.url.searchParams.get('scope')).toBe('openid');
    expect(a.started.url.searchParams.get('nonce')).toBe(a.flow.nonce);
    expect(a.started.url.searchParams.get('state')).toBe(a.flow.state);
    expect(a.started.url.href).not.toContain(a.flow.verifier);
    expect(await a.adapter.finish(a.callback, a.flow)).toEqual({ tenantId: tenant, objectId });
  });
  it.each([
    ['tenant ajeno', { tid: '44444444-4444-4444-8444-444444444444' }],
    ['audiencia incorrecta', { aud: 'other-client' }],
    ['issuer incorrecto', { iss: 'https://evil.example.invalid/' }],
    ['token caducado', { exp: 1 }],
    ['nonce incorrecto', { nonce: 'x'.repeat(43) }],
    ['oid ausente', { oid: undefined }],
    ['oid no UUID', { oid: 'someone@example.invalid' }],
    ['cuenta invitada', { acct: 1 }],
  ])('rechaza %s', async (_name, claims) => {
    const a = await attempt({ claims });
    await expect(a.adapter.finish(a.callback, a.flow)).rejects.toMatchObject({
      message: 'OIDC_REJECTED',
    });
  });
  it('rechaza firma alterada incluso en respuesta directa del token endpoint', async () => {
    const a = await attempt({ badSignature: true });
    await expect(a.adapter.finish(a.callback, a.flow)).rejects.toThrow('OIDC_REJECTED');
  });
  it('rechaza falta de ID token', async () => {
    const a = await attempt({ omitToken: true });
    await expect(a.adapter.finish(a.callback, a.flow)).rejects.toThrow('OIDC_REJECTED');
  });
  it('state incorrecto y PKCE incorrecto no autentican', async () => {
    const a = await attempt();
    a.callback.searchParams.set('state', 'z'.repeat(43));
    await expect(a.adapter.finish(a.callback, a.flow)).rejects.toThrow();
    const b = await attempt();
    await expect(
      b.adapter.finish(b.callback, { ...b.flow, verifier: 'z'.repeat(43) }),
    ).rejects.toThrow();
  });
  it('codigo ya intercambiado no se reutiliza', async () => {
    const a = await attempt();
    await a.adapter.finish(a.callback, a.flow);
    await expect(a.adapter.finish(a.callback, a.flow)).rejects.toThrow();
  });
});
describe('composicion Entra sin bypass', () => {
  it('rechaza redirect HTTP antes de cualquier red', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    try {
      await expect(
        createEntraOidc({
          tenantId: tenant,
          clientId,
          clientSecret: secret,
          redirectUri: new URL('http://localhost/callback'),
        }),
      ).rejects.toThrow();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
  it('issuer derivado de UUID y rechaza metadatos de un host diferente', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          issuer: `https://login.microsoftonline.com/${tenant}/v2.0`,
          authorization_endpoint: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
          token_endpoint: 'https://evil.example.invalid/token',
          jwks_uri: `https://login.microsoftonline.com/${tenant}/discovery/v2.0/keys`,
          response_types_supported: ['code'],
        }),
        { headers: { 'content-type': 'application/json' } },
      ),
    );
    try {
      await expect(
        createEntraOidc({
          tenantId: tenant,
          clientId,
          clientSecret: secret,
          redirectUri: new URL('https://app.example.invalid/api/v1/auth/callback'),
        }),
      ).rejects.toThrow();
      expect(spy).toHaveBeenCalledOnce();
      expect(String(spy.mock.calls[0]?.[0])).toContain('https://login.microsoftonline.com/');
    } finally {
      spy.mockRestore();
    }
  });
});
