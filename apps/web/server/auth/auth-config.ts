import { z } from 'zod';
const seconds = (max: number) => z.coerce.number().int().positive().max(max);
const schema = z
  .object({
    APP_BASE_URL: z.url().refine((value) => {
      const u = new URL(value);
      return (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        u.pathname === '/' &&
        !u.search &&
        !u.hash
      );
    }, 'HTTPS application origin required'),
    DATABASE_APP_URL: z.url().refine((value) => {
      const u = new URL(value);
      return ['postgres:', 'postgresql:'].includes(u.protocol) && u.username === 'asserta_app';
    }, 'Limited application database role required'),
    AUTH_OIDC_TENANT_ID: z.string().uuid(),
    AUTH_OIDC_CLIENT_ID: z.string().uuid(),
    AUTH_OIDC_CLIENT_SECRET: z.string().min(1),
    AUTH_LOGIN_KEY_HEX: z.string().regex(/^[a-fA-F0-9]{64}$/),
    AUTH_SESSION_ABSOLUTE_SECONDS: seconds(28800),
    AUTH_SESSION_IDLE_SECONDS: seconds(1800),
    AUTH_GRAPH_INTERVAL_SECONDS: seconds(900),
    AUTH_GRAPH_OUTAGE_POLICY: z.enum(['fail_closed', 'bounded_grace']),
    AUTH_GRAPH_GRACE_SECONDS: seconds(1800).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.AUTH_SESSION_IDLE_SECONDS > value.AUTH_SESSION_ABSOLUTE_SECONDS)
      context.addIssue({ code: 'custom', message: 'Idle timeout exceeds absolute timeout' });
    if (
      (value.AUTH_GRAPH_OUTAGE_POLICY === 'bounded_grace') !==
      (value.AUTH_GRAPH_GRACE_SECONDS !== undefined)
    )
      context.addIssue({ code: 'custom', message: 'Graph grace must match the explicit policy' });
  });
export type AuthConfiguration = z.infer<typeof schema>;
/** No valores por defecto para decisiones corporativas ni bandera que habilite simulador. */
export function parseAuthConfiguration(
  source: Record<string, string | undefined>,
): AuthConfiguration | null {
  const authEntries = Object.entries(source).filter(
    ([key, value]) => key.startsWith('AUTH_') && value !== undefined && value !== '',
  );
  if (authEntries.length === 0) return null;
  const selected: Record<string, string | undefined> = Object.fromEntries(authEntries);
  selected.APP_BASE_URL = source.APP_BASE_URL;
  selected.DATABASE_APP_URL = source.DATABASE_APP_URL;
  return schema.parse(selected);
}
