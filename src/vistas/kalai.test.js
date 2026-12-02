// Kal.AI abre rápido (2026-11-16): sus poses son archivos aparte y tutAbrir espera solo la del primer cuadro (la de
// "Pregúntame" o la del primer paso del recorrido); las otras 11 se piden recién al abrir la tarjeta, detrás, sin
// esperarlas. Sin navegador: el DOM es de mentira (solo lo que tocan tutAbrir y lo que pinta) y las imágenes también:
// cada una dice cuándo terminó de decodificarse. Todo sintético.
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ els: new Map() }));
// Un elemento de mentira por id, el mismo cada vez: así se puede mirar qué quedó pintado y si el panel abrió.
const el = id => {
  if (!h.els.has(id)) {
    const clases = new Set();
    h.els.set(id, { id, innerHTML: '', value: '', style: {}, inert: true, onclick: null, oninput: null,
      classList: { contains: c => clases.has(c), add: c => { clases.add(c); }, remove: c => { clases.delete(c); }, toggle() {} },
      removeAttribute() {}, focus() {}, contains: () => false });
  }
  return h.els.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => el(id) }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/navegacion.js', () => ({ irA: async () => {} }));
vi.mock('../ui/version.js', () => ({ esB: () => true }));
vi.mock('../ui/permisos.js', () => ({ ve: () => true, preguntaQueVe: () => true, pasosQueVe: lista => lista, nombreMenu: () => 'Más' }));
vi.mock('../estado.js', () => ({ M: { campanas: [] }, B: {}, P: [], CFG: {}, F: {}, fitER: () => ({}), erEsperado: () => 0 }));
vi.mock('./estadistica.js', () => ({ universo: () => [], Z: {} }));
vi.mock('./creadores.js', () => ({ render: () => {}, primeraPagina: () => {}, sincronizarTags: () => {} }));

// Imágenes de mentira: se anotan al crearse y su decode() termina cuando el test lo dice.
let imagenes;
class ImagenFalsa {
  constructor() { this.src = ''; this.decoding = ''; imagenes.push(this); }
  decode() { return new Promise((ok, mal) => { this.ok = ok; this.mal = mal; }); }
}
const vaciar = () => new Promise(ok => setTimeout(ok, 0));
const cargar = async () => {
  vi.resetModules();
  const { tutAbrir } = await import('./kalai.js');
  const { KAL } = await import('../ui/kal.js');
  return { tutAbrir, KAL };
};

beforeEach(() => {
  h.els.clear();
  imagenes = [];
  vi.stubGlobal('Image', ImagenFalsa);
  vi.stubGlobal('document', { activeElement: null, getElementById: () => null, querySelector: () => null, addEventListener() {} });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('tutAbrir no espera las 12 poses', () => {
  test('"Pregúntame" abre apenas está la pose de su primer cuadro; las otras 11 se piden recién ahí, sin esperarlas', async () => {
    const { tutAbrir, KAL } = await cargar();
    const abierto = tutAbrir('pregunta');
    await vaciar();
    expect(imagenes.map(i => i.src)).toEqual([KAL.piensa]);     // solo la del primer cuadro
    expect(el('tutw').classList.contains('on')).toBe(false);    // y la espera
    imagenes[0].ok();
    await vaciar();
    expect(el('tutw').classList.contains('on')).toBe(true);     // abre sin que ninguna de las otras haya llegado
    expect(el('tutCard').innerHTML).toContain(KAL.piensa);
    expect(new Set(imagenes.map(i => i.src)).size).toBe(12);    // las otras 11, pedidas detrás
    await abierto;
  });

  test('el recorrido abre con la pose de su primer paso, igual sin esperar las otras', async () => {
    const { tutAbrir, KAL } = await cargar();
    const abierto = tutAbrir('recorrido');
    await vaciar();
    expect(imagenes.map(i => i.src)).toEqual([KAL.saluda]);
    imagenes[0].ok();
    await abierto;
    expect(el('tutw').classList.contains('on')).toBe(true);
    expect(el('tutCard').innerHTML).toContain(KAL.saluda);
    expect(new Set(imagenes.map(i => i.src)).size).toBe(12);
    expect(imagenes.slice(1).every(i => typeof i.ok === 'function')).toBe(true);   // pedidas y todavía sin llegar
  });
});
