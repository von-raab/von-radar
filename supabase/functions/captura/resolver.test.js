// S99: los links cortos de TikTok (vm./vt.tiktok.com, tiktok.com/t/) se resuelven con la redirección antes de pedir la
// corrida (docs/captura-automatica.md §5.4). Con un fetch de mentira: nada sale a la red.
import { describe, test, expect, vi } from 'vitest';
import { crearResolverCorto } from './resolver.js';

const redireccion = (location, status = 301) => new Response(null, { status, headers: location ? { Location: location } : {} });

describe('crearResolverCorto', () => {
  test('pide el link sin seguir la redirección y toma Location', async () => {
    const f = vi.fn(async () => redireccion('https://www.tiktok.com/@sintetica_03/video/7300000000000000001?_r=1'));
    const resolver = crearResolverCorto(f);
    expect(await resolver('https://vm.tiktok.com/ZMsint01/')).toBe('https://www.tiktok.com/@sintetica_03/video/7300000000000000001?_r=1');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://vm.tiktok.com/ZMsint01/');
    expect(init.redirect).toBe('manual');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  test('una Location relativa se arma con el host', async () => {
    const resolver = crearResolverCorto(async () => redireccion('/@sintetica_03/video/7300000000000000001'));
    expect(await resolver('https://www.tiktok.com/t/ZTsint03/')).toBe('https://www.tiktok.com/@sintetica_03/video/7300000000000000001');
  });
  test('solo resuelve links cortos de TikTok (no se usa para pedir cualquier URL)', async () => {
    const f = vi.fn(async () => redireccion('https://example.com/'));
    const resolver = crearResolverCorto(f);
    expect(await resolver('https://example.com/redirige')).toBe(null);
    expect(await resolver('http://vm.tiktok.com/ZMsint01/')).toBe(null);   // solo https
    expect(await resolver('https://www.tiktok.com/@sintetica_03/video/1')).toBe(null);
    expect(f).not.toHaveBeenCalled();
  });
  test('sin redirección, con error o sin red: null (la pieza queda sin resolver y no se cobra)', async () => {
    expect(await crearResolverCorto(async () => new Response('ok', { status: 200 }))('https://vm.tiktok.com/ZM1/')).toBe(null);
    expect(await crearResolverCorto(async () => redireccion(null))('https://vm.tiktok.com/ZM1/')).toBe(null);
    expect(await crearResolverCorto(async () => { throw new TypeError('red'); })('https://vm.tiktok.com/ZM1/')).toBe(null);
  });
});
