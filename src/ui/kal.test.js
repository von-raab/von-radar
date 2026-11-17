// Las poses de Kal.AI son archivos aparte desde el 2026-11-16 (antes, base64 dentro del JS). Para que Kal.AI abra
// rápido, espera solo la pose de su primer cuadro (poseLista) y pide las otras 11 detrás, sin esperarlas
// (precargarPoses); si alguien avanza antes de que lleguen, la pose aparece un instante tarde. Sin navegador: las
// imágenes son de mentira y dicen cuándo terminan.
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

describe('poseLista: la pose del primer cuadro', () => {
  test('pide solo esa pose y resuelve cuando está decodificada', async () => {
    const { poseLista, KAL } = await cargar();
    const { creadas, crear } = imagenes();
    const e = estado(poseLista('piensa', { crear }));
    expect(creadas.map(i => i.src)).toEqual([KAL.piensa]);
    await vaciar();
    expect(e.listo).toBe(false);
    creadas[0].ok();
    await vaciar();
    expect(e.listo).toBe(true);
  });

  test('si no se puede decodificar, igual resuelve (Kal.AI abre y la pose queda como esté)', async () => {
    const { poseLista } = await cargar();
    const { creadas, crear } = imagenes();
    const p = poseLista('saluda', { crear });
    creadas[0].mal(new Error('EncodingError'));
    await expect(p).resolves.toBeUndefined();
  });

  test('si no llega, a los `tope` ms resuelve igual', async () => {
    vi.useFakeTimers();
    const { poseLista } = await cargar();
    const { crear } = imagenes();
    const e = estado(poseLista('piensa', { crear, tope: 4000 }));
    await vi.advanceTimersByTimeAsync(3999);
    expect(e.listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(e.listo).toBe(true);
  });

  test('una pose ya pedida no se vuelve a pedir: la segunda vez espera la misma', async () => {
    const { poseLista } = await cargar();
    const { creadas, crear } = imagenes();
    const primera = poseLista('piensa', { crear });
    creadas[0].ok();
    await primera;
    await poseLista('piensa', { crear });
    expect(creadas).toHaveLength(1);
  });
});

describe('precargarPoses: las otras, detrás', () => {
  test('pide las que faltan sin repetir la que ya se pidió, y no espera a ninguna', async () => {
    const { poseLista, precargarPoses, KAL } = await cargar();
    const { creadas, crear } = imagenes();
    poseLista('piensa', { crear });
    expect(precargarPoses({ crear })).toBeUndefined();
    expect(creadas).toHaveLength(12);
    expect(creadas.map(i => i.src).sort()).toEqual(POSES.map(p => KAL[p]).sort());
    // otra vez: ya están todas pedidas (y referenciadas: el navegador no las suelta)
    precargarPoses({ crear });
    expect(creadas).toHaveLength(12);
  });
});
