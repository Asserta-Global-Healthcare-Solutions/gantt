import { describe, expect, it, vi } from 'vitest';
import {
  DirectoryRevocation,
  GraphDirectory,
  GraphUnavailableError,
  GraphUntrustedResponseError,
} from './graph.ts';
import type { DirectoryRepository, DirectoryState, GraphPolicy } from './graph.ts';
const oid = '33333333-3333-4333-8333-333333333333';
const initial = Date.UTC(2026, 11, 1);
function setup(policy: GraphPolicy = { mode: 'fail_closed', intervalMs: 900000 }) {
  let now = initial;
  let active = true;
  let last: number | null = null;
  const state: DirectoryState = { enabled: true, userType: 'Member', validFromMs: initial - 60000 };
  const directory = { read: vi.fn(async () => state) };
  const repository: DirectoryRepository = {
    read: async () => ({ id: 'synthetic-user', oid, active, lastCheckedAt: last }),
    apply: async (_id, s, checked) => {
      last = checked;
      active = active && s.enabled && s.userType === 'Member';
      return { active };
    },
  };
  const alert = vi.fn();
  const service = new DirectoryRevocation(directory, repository, policy, () => now, alert);
  return {
    service,
    directory,
    state,
    alert,
    advance: (ms: number) => (now += ms),
    disable: () => {
      active = false;
    },
  };
}
describe('Graph revocacion con reloj inyectado (ST-03)', () => {
  it('revalida como maximo a los 15 minutos, sin llamar Graph en cada peticion', async () => {
    const a = setup();
    await a.service.check('synthetic-user', initial);
    expect(a.directory.read).toHaveBeenCalledOnce();
    a.advance(899999);
    await a.service.check('synthetic-user', initial);
    expect(a.directory.read).toHaveBeenCalledOnce();
    a.advance(1);
    a.state.enabled = false;
    await expect(a.service.check('synthetic-user', initial)).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(a.directory.read).toHaveBeenCalledTimes(2);
  });
  it('signInSessionsValidFromDateTime posterior a la sesion la invalida', async () => {
    const a = setup();
    a.state.validFromMs = initial + 1;
    await expect(a.service.check('synthetic-user', initial)).rejects.toThrow();
  });
  it('Guest y baja local se deniegan aun con politica de gracia', async () => {
    const a = setup({ mode: 'bounded_grace', intervalMs: 900000, graceMs: 1800000 });
    a.state.userType = 'Guest';
    await expect(a.service.check('synthetic-user', initial)).rejects.toThrow();
    const b = setup();
    await b.service.check('synthetic-user', initial);
    b.disable();
    await expect(b.service.check('synthetic-user', initial)).rejects.toThrow();
  });
  it('fail_closed no permite acceso ante caida de Graph', async () => {
    const a = setup();
    await a.service.check('synthetic-user', initial);
    a.advance(900000);
    a.directory.read.mockRejectedValue(new GraphUnavailableError());
    await expect(a.service.check('synthetic-user', initial)).rejects.toThrow('GRAPH_UNAVAILABLE');
    expect(a.alert).not.toHaveBeenCalled();
  });
  it('gracia acotada exige exito previo, alerta y termina exactamente en el limite', async () => {
    const a = setup({ mode: 'bounded_grace', intervalMs: 900000, graceMs: 1800000 });
    await a.service.check('synthetic-user', initial);
    a.directory.read.mockRejectedValue(new GraphUnavailableError());
    a.advance(900000);
    await a.service.check('synthetic-user', initial);
    expect(a.alert).toHaveBeenCalledOnce();
    a.advance(900000);
    await expect(a.service.check('synthetic-user', initial)).rejects.toThrow('GRAPH_UNAVAILABLE');
  });
  it('sin exito previo y en login forzado no hay fail-open', async () => {
    const a = setup({ mode: 'bounded_grace', intervalMs: 900000, graceMs: 1800000 });
    a.directory.read.mockRejectedValue(new GraphUnavailableError());
    await expect(a.service.check('synthetic-user', initial)).rejects.toThrow();
    const b = setup({ mode: 'bounded_grace', intervalMs: 900000, graceMs: 1800000 });
    await b.service.check('synthetic-user', initial);
    b.directory.read.mockRejectedValue(new GraphUnavailableError());
    await expect(b.service.check('synthetic-user', initial, true)).rejects.toThrow();
  });
  it('respuesta no fiable nunca activa gracia', async () => {
    const a = setup({ mode: 'bounded_grace', intervalMs: 900000, graceMs: 1800000 });
    await a.service.check('synthetic-user', initial);
    a.advance(900000);
    a.directory.read.mockRejectedValue(new GraphUntrustedResponseError());
    await expect(a.service.check('synthetic-user', initial)).rejects.toThrow(
      'GRAPH_RESPONSE_REJECTED',
    );
  });
});
describe('Graph transporte minimo y validacion de respuesta', () => {
  const valid = {
    id: oid,
    accountEnabled: true,
    userType: 'Member',
    signInSessionsValidFromDateTime: '2026-11-30T00:00:00Z',
  };
  const transport = (body: unknown, status = 200) =>
    vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
    );
  it('solo GET por UUID y select minimo, sin email ni escritura; no sigue redirects', async () => {
    const send = transport(valid);
    const directory = new GraphDirectory(async () => 'synthetic-bearer', send);
    expect(await directory.read(oid)).toEqual({
      enabled: true,
      userType: 'Member',
      validFromMs: Date.parse(valid.signInSessionsValidFromDateTime),
    });
    const [url, options] = send.mock.calls[0] ?? [];
    const target = new URL(String(url));
    expect(target.origin).toBe('https://graph.microsoft.com');
    expect(target.pathname).toBe('/v1.0/users/' + oid);
    expect(target.searchParams.get('$select')).toBe(
      'id,accountEnabled,signInSessionsValidFromDateTime,userType',
    );
    expect(options?.method).toBe('GET');
    expect(options?.redirect).toBe('error');
  });
  it.each([401, 403, 302])('HTTP %s falla cerrado y no se trata como gracia', async (status) => {
    await expect(
      new GraphDirectory(async () => 'synthetic', transport({}, status)).read(oid),
    ).rejects.toThrow('GRAPH_RESPONSE_REJECTED');
  });
  it.each([429, 500, 503])('HTTP %s es indisponibilidad visible', async (status) => {
    await expect(
      new GraphDirectory(async () => 'synthetic', transport({}, status)).read(oid),
    ).rejects.toThrow('GRAPH_UNAVAILABLE');
  });
  it('404 implica identidad no habilitada', async () => {
    expect(
      (await new GraphDirectory(async () => 'synthetic', transport({}, 404)).read(oid)).enabled,
    ).toBe(false);
  });
  it.each([
    { ...valid, id: '44444444-4444-4444-8444-444444444444' },
    { ...valid, accountEnabled: undefined },
    { ...valid, userType: 'unknown' },
    { ...valid, signInSessionsValidFromDateTime: 'yesterday' },
  ])('rechaza campos ausentes o ajenos', async (body) => {
    await expect(
      new GraphDirectory(async () => 'synthetic', transport(body)).read(oid),
    ).rejects.toThrow('GRAPH_RESPONSE_REJECTED');
  });
  it('limita el tamano y nunca consulta un identificador arbitrario', async () => {
    await expect(
      new GraphDirectory(async () => 'synthetic', transport('x'.repeat(40000))).read(oid),
    ).rejects.toThrow('GRAPH_RESPONSE_REJECTED');
    const send = transport(valid);
    await expect(
      new GraphDirectory(async () => 'synthetic', send).read('../admin'),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});
