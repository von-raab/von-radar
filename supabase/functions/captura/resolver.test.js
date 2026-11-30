// S99: los links cortos de TikTok (vm./vt.tiktok.com, tiktok.com/t/) se resuelven con la redirección antes de pedir la
// corrida (docs/captura-automatica.md §5.4). Con un fetch de mentira: nada sale a la red.
import { describe, test, expect, vi } from 'vitest';
import { crearResolverCorto, resolverTodos, PLAZO_TOTAL_MS } from './resolver.js';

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

// S109 (R5): de a uno y con 5 s cada uno, veinte links lentos pasaban el corte de 60 s del Radar antes de que existiera
// la fila de la corrida. Ahora van de a 8 en paralelo y con un plazo total de 20 s.
describe('resolverTodos', () => {
  test('de a 8 a la vez como mucho, y devuelve cada link con su largo (o null)', async () => {
    let enVuelo = 0, maximo = 0;
    const resolver = async link => {
      enVuelo++; maximo = Math.max(maximo, enVuelo);
      await new Promise(r => setTimeout(r, 5));
      enVuelo--;
      return link.endsWith('9/') ? null : `${link}largo`;
    };
    const links = Array.from({ length: 20 }, (_, i) => `https://vm.tiktok.com/ZM${i}/`);
    const r = await resolverTodos(links, resolver);
    expect(maximo).toBe(8);
    expect(r.size).toBe(20);
    expect(r.get('https://vm.tiktok.com/ZM0/')).toBe('https://vm.tiktok.com/ZM0/largo');
    expect(r.get('https://vm.tiktok.com/ZM9/')).toBe(null);
  });
  test('un link repetido se pide una vez; uno que lanza queda en null', async () => {
    const resolver = vi.fn(async link => { if (link.includes('malo')) throw new Error('x'); return 'largo'; });
    const r = await resolverTodos(['https://vm.tiktok.com/A/', 'https://vm.tiktok.com/A/', 'https://vm.tiktok.com/malo/'], resolver);
    expect(resolver).toHaveBeenCalledTimes(2);
    expect([...r.values()]).toEqual(['largo', null]);
  });
  test('con un plazo total de 20 s: lo que no alcanzó queda en null y no se espera más', async () => {
    vi.useFakeTimers();
    try {
      // cada uno tarda 6 s: de a 8, a los 20 s van tres tandas (6, 12 y 18 s); la cuarta no alcanza
      const resolver = link => new Promise(r => setTimeout(() => r(`${link}largo`), 6000));
      const links = Array.from({ length: 40 }, (_, i) => `https://vm.tiktok.com/ZM${i}/`);
      let listo = null;
      resolverTodos(links, resolver).then(x => { listo = x; });
      await vi.advanceTimersByTimeAsync(19_999);
      expect(listo).toBe(null);
      await vi.advanceTimersByTimeAsync(1);
      expect(listo).not.toBe(null);
      expect(listo.size).toBe(40);
      expect([...listo.values()].filter(Boolean)).toHaveLength(24);
      expect(PLAZO_TOTAL_MS).toBe(20_000);
    } finally { vi.useRealTimers(); }
  });
});
