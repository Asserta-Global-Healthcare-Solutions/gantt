import * as oidc from 'openid-client';
import { z } from 'zod';
import type { LoginFlow } from './login-flow.ts';

const uuid = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());
const identitySchema = z.object({ tenantId: uuid, objectId: uuid }).strict();
export type OidcIdentity = z.infer<typeof identitySchema>;
export class OidcUnavailableError extends Error {
  constructor() {
    super('OIDC_UNAVAILABLE');
    this.name = 'OidcUnavailableError';
  }
}
export class OidcRejectedError extends Error {
  constructor() {
    super('OIDC_REJECTED');
    this.name = 'OidcRejectedError';
  }
}
/** Adaptador de protocolo; las pruebas inyectan su Configuration local desde codigo de pruebas. */
export class OidcClient {
  private readonly tenantId: string;
  private readonly redirectUri: URL;
  constructor(
    private readonly configuration: oidc.Configuration,
    tenantId: string,
    redirectUri: URL,
  ) {
    this.tenantId = uuid.parse(tenantId);
    this.redirectUri = new URL(redirectUri);
    // RF-01/ST-02 exige firma aun para tokens recibidos directamente del endpoint TLS.
    oidc.enableNonRepudiationChecks(configuration);
    configuration.timeout = 5;
  }
  async graphAccessToken(): Promise<string> {
    try {
      const token = await oidc.clientCredentialsGrant(this.configuration, {
        scope: 'https://graph.microsoft.com/.default',
      });
      if (!token.access_token) throw new OidcRejectedError();
      return token.access_token;
    } catch (error) {
      if (
        error instanceof oidc.ResponseBodyError &&
        ['invalid_client', 'unauthorized_client', 'invalid_scope'].includes(error.error)
      )
        throw new OidcRejectedError();
      throw new OidcUnavailableError();
    }
  }
  async begin() {
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const codeChallenge = await oidc.calculatePKCECodeChallenge(verifier);
    const url = oidc.buildAuthorizationUrl(this.configuration, {
      redirect_uri: this.redirectUri.href,
      scope: 'openid',
      response_type: 'code',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state,
      nonce,
    });
    return { url, values: { state, nonce, verifier } };
  }
  async finish(requestUrl: URL, flow: LoginFlow): Promise<OidcIdentity> {
    try {
      const callback = new URL(this.redirectUri);
      callback.search = requestUrl.search;
      const tokens = await oidc.authorizationCodeGrant(this.configuration, callback, {
        expectedNonce: flow.nonce,
        expectedState: flow.state,
        pkceCodeVerifier: flow.verifier,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims) throw new OidcRejectedError();
      const identity = identitySchema.parse({ tenantId: claims.tid, objectId: claims.oid });
      if (identity.tenantId !== this.tenantId || (claims.acct !== undefined && claims.acct !== 0))
        throw new OidcRejectedError();
      return identity;
    } catch (error) {
      if (
        error instanceof TypeError ||
        (error instanceof oidc.ClientError && error.code === 'OAUTH_TIMEOUT') ||
        (error instanceof oidc.ResponseBodyError && (error.status === 429 || error.status >= 500))
      )
        throw new OidcUnavailableError();
      throw new OidcRejectedError();
    }
  }
}

export interface EntraOidcOptions {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  redirectUri: URL;
}
/** Unico constructor de produccion: tenant UUID, HTTPS y host Entra fijo; sin flag mock/insecure. */
export async function createEntraOidc(options: EntraOidcOptions): Promise<OidcClient> {
  const tenantId = uuid.parse(options.tenantId);
  const clientId = uuid.parse(options.clientId);
  if (
    !options.clientSecret ||
    options.redirectUri.protocol !== 'https:' ||
    options.redirectUri.username ||
    options.redirectUri.password ||
    options.redirectUri.hash ||
    options.redirectUri.search
  )
    throw new Error('Invalid Entra OIDC configuration');
  const issuer = new URL(`https://login.microsoftonline.com/${tenantId}/v2.0`);
  const secureFetch: NonNullable<oidc.DiscoveryRequestOptions[typeof oidc.customFetch]> = async (
    input,
    init,
  ) => {
    const target = new URL(input);
    if (
      target.protocol !== 'https:' ||
      target.hostname !== 'login.microsoftonline.com' ||
      target.port ||
      target.username ||
      target.password
    )
      throw new Error('OIDC endpoint outside approved host');
    // Este adaptador usa solo discovery/JWKS y grants form-urlencoded; sin cuerpos arbitrarios o streams.
    if (
      init.body != null &&
      typeof init.body !== 'string' &&
      !(init.body instanceof URLSearchParams)
    )
      throw new Error('Unsupported OIDC request body');
    return fetch(input, {
      method: init.method,
      headers: init.headers,
      redirect: 'error',
      body: init.body ?? null,
      ...(init.signal === undefined ? {} : { signal: init.signal }),
    });
  };
  const config = await oidc.discovery(
    issuer,
    clientId,
    { client_secret: options.clientSecret, id_token_signed_response_alg: 'RS256' },
    oidc.ClientSecretPost(options.clientSecret),
    {
      [oidc.customFetch]: secureFetch,
      execute: [oidc.enableNonRepudiationChecks],
      timeout: 5,
    },
  );
  const metadata = config.serverMetadata();
  if (metadata.issuer !== issuer.href) throw new Error('OIDC issuer mismatch');
  for (const endpoint of [
    metadata.authorization_endpoint,
    metadata.token_endpoint,
    metadata.jwks_uri,
  ]) {
    if (!endpoint) throw new Error('Missing OIDC endpoint');
    const target = new URL(endpoint);
    if (
      target.protocol !== 'https:' ||
      target.hostname !== 'login.microsoftonline.com' ||
      target.port ||
      target.username ||
      target.password
    )
      throw new Error('OIDC metadata outside approved host');
  }
  return new OidcClient(config, tenantId, options.redirectUri);
}
