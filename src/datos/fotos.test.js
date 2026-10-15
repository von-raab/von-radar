import { beforeEach, describe, expect, test, vi } from 'vitest';

const createSignedUrls = vi.fn();
vi.mock('./cliente.js', () => ({ supabase: { storage: { from: () => ({ createSignedUrls }) } } }));

const cargar = async () => { vi.resetModules(); return import('./fotos.js'); };
const firmar = rutas => ({ data: rutas.map(path => ({ path, signedUrl: `http://x/${path}?token=t`, error: null })), error: null });

beforeEach(() => { createSignedUrls.mockReset(); createSignedUrls.mockImplementation(async rutas => firmar(rutas)); });

describe('urlsFirmadas', () => {
  test('pide todas las rutas juntas, una sola vez y sin repetidas', async () => {
    const { urlsFirmadas } = await cargar();
    const rutas = Array.from({ length: 40 }, (_, i) => `personas/p${i % 30}.webp`);
    const urls = await urlsFirmadas(rutas);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls.mock.calls[0][0]).toHaveLength(30);
    expect(urls.size).toBe(30);
  });
  test('lo que está en memoria no se vuelve a pedir; las dos pantallas a la vez comparten la petición', async () => {
    const { urlsFirmadas, urlEnCache } = await cargar();
    await Promise.all([urlsFirmadas(['personas/a.webp']), urlsFirmadas(['personas/a.webp'])]);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    await urlsFirmadas(['personas/a.webp']);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(urlEnCache('personas/a.webp')).toContain('token=t');
  });
  test('se vuelve a pedir poco antes de que venza', async () => {
    const { urlsFirmadas } = await cargar();
    vi.useFakeTimers();
    try {
      await urlsFirmadas(['personas/a.webp']);
      vi.advanceTimersByTime(59 * 60 * 1000);
      await urlsFirmadas(['personas/a.webp']);
      expect(createSignedUrls).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });
  test('olvidarUrl obliga a pedirla de nuevo', async () => {
    const { urlsFirmadas, olvidarUrl } = await cargar();
    await urlsFirmadas(['personas/a.webp']);
    olvidarUrl('personas/a.webp');
    await urlsFirmadas(['personas/a.webp']);
    expect(createSignedUrls).toHaveBeenCalledTimes(2);
  });
  test('una ruta sin objeto no se vuelve a pedir en un minuto', async () => {
    const { urlsFirmadas } = await cargar();
    vi.useFakeTimers();
    try {
      createSignedUrls.mockResolvedValue({ data: [{ path: 'personas/a.webp', signedUrl: null, error: 'Object not found' }], error: null });
      await urlsFirmadas(['personas/a.webp']);
      await urlsFirmadas(['personas/a.webp']);
      expect(createSignedUrls).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(61 * 1000);
      await urlsFirmadas(['personas/a.webp']);
      expect(createSignedUrls).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });
  test('una ruta que no se pudo firmar queda fuera, y un error de red no lanza', async () => {
    const { urlsFirmadas } = await cargar();
    createSignedUrls.mockResolvedValueOnce({ data: [{ path: 'personas/a.webp', signedUrl: null, error: 'Object not found' }], error: null });
    expect((await urlsFirmadas(['personas/a.webp'])).size).toBe(0);
    createSignedUrls.mockRejectedValueOnce(new Error('network'));
    expect((await urlsFirmadas(['personas/b.webp'])).size).toBe(0);
  });
});
