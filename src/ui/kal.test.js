// Las poses de Kal.AI son archivos aparte desde el 2026-11-16 (antes, base64 dentro del JS). Para que Kal.AI se siga
// abriendo con su pose en el primer cuadro, posesListas las pide y decodifica todas al abrirlo, y recién entonces se
// pinta (vistas/kalai.js, tutAbrir). Sin navegador: las imágenes son de mentira y dicen cuándo terminan.
import { describe, test, expect, vi, afterEach } from 'vitest';

const POSES = ['saluda', 'senala', 'idea', 'pulgar', 'piensa', 'explica', 'pantalla', 'celebra', 'dato', 'sorpresa',
  'alerta', 'lupa'];

// Una imagen de mentira: anota su src y su decode() termina cuando el test lo dice.
const imagenes = () => {
  const creadas = [];
  const crear = () => {
    const img = { src: '', decoding: '' };
    img.decode = () => new Promise((ok, mal) => { img.ok = ok; img.mal = mal; });
    creadas.push(img);
    return img;
  };
  return { creadas, crear };
};
const cargar = async () => { vi.resetModules(); return import('./kal.js'); };
const estado = p => { const e = { listo: false }; p.then(() => { e.listo = true; }); return e; };
const vaciar = () => new Promise(ok => setTimeout(ok, 0));

afterEach(() => { vi.useRealTimers(); });

describe('posesListas', () => {
  test('pide las 12 poses juntas y resuelve recién cuando todas están decodificadas', async () => {
    const { posesListas, KAL } = await cargar();
    const { creadas, crear } = imagenes();
    const e = estado(posesListas({ crear }));
    expect(creadas.map(i => i.src).sort()).toEqual(POSES.map(p => KAL[p]).sort());
    creadas.slice(0, 11).forEach(i => i.ok());
    await vaciar();
    expect(e.listo).toBe(false);
    creadas[11].ok();
    await vaciar();
    expect(e.listo).toBe(true);
  });

  test('si una pose no se puede decodificar, igual resuelve (Kal.AI se abre y esa queda como esté)', async () => {
    const { posesListas } = await cargar();
    const { creadas, crear } = imagenes();
    const p = posesListas({ crear });
    creadas.forEach((i, n) => (n === 3 ? i.mal(new Error('EncodingError')) : i.ok()));
    await expect(p).resolves.toBeUndefined();
  });

  test('si una pose no llega, a los `tope` ms resuelve igual', async () => {
    vi.useFakeTimers();
    const { posesListas } = await cargar();
    const { creadas, crear } = imagenes();
    const e = estado(posesListas({ crear, tope: 4000 }));
    creadas.slice(1).forEach(i => i.ok());
    await vi.advanceTimersByTimeAsync(3999);
    expect(e.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(e.listo).toBe(true);
  });

  test('la segunda vez no pide nada de nuevo: ya están (y quedan guardadas para que el navegador no las suelte)', async () => {
    const { posesListas } = await cargar();
    const { creadas, crear } = imagenes();
    const primera = posesListas({ crear });
    creadas.forEach(i => i.ok());
    await primera;
    await posesListas({ crear });
    expect(creadas).toHaveLength(12);
  });
});
