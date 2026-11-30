// El veredicto del duelo, en palabras (auditoría 2026-11-17, hueco-vistas-secundarias-sin-dueno-6): con tres creadores
// decía "Los dos"; sin ningún indicador de rendimiento con dato decía "Empate en 0 de 0… rinden parecido"; y cuando el
// que gana por seguidor entrega MENOS alcance por cada mil seguidores que el más grande, decía "×0,82 más alcance".
// veredictoDuelo es pura: recibe lo que cmpCuerpo ya contó (cmpFilas) y devuelve el título y el texto. Datos sintéticos.
import { describe, test, expect, beforeAll, vi } from 'vitest';
import { fijarDatos } from '../datos/memoria.js';
vi.mock('../ui/capa.js', () => ({ abrirCapa: () => {}, cerrarCapa: () => {} }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));

// duelo.js lee estado.js al importarse: primero unos datos mínimos (como kalai-preguntas.test.js)
let veredictoDuelo, abrirModal, cerrarDuelo;
beforeAll(async () => {
  fijarDatos({ meta: { bench: { emv_imp: 10, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5 } }, personas: [] },
    { email: 'sintetico@example.com', rol: 'equipo', nombre: null });
  ({ veredictoDuelo, abrirModal, cerrarDuelo } = await import('./duelo.js'));
});

const texto = html => String(html).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const base = { nombres: ['ana', 'beto'], wins: [0, 0], winsRend: [0, 0], totRend: 0,
  segs: [10000, 10000], alc: [null, null] };

describe('veredictoDuelo', () => {
  test('sin indicadores de rendimiento con dato no habla de empate ni de que rinden parecido', () => {
    const v = veredictoDuelo(base);
    expect(v.mejor).toBe(-1);
    expect(texto(v.html)).toContain('No hay indicadores de rendimiento con dato para comparar');
    expect(texto(v.html)).not.toMatch(/0 de 0|rinden parecido|Empate/);
    expect(v.titulo).not.toMatch(/Empate/);
  });

  test('con tres creadores empatados dice "los tres", nunca "los dos"', () => {
    const v = veredictoDuelo({ ...base, nombres: ['ana', 'beto', 'caro'], wins: [2, 2, 2], winsRend: [1, 1, 1],
      totRend: 3, segs: [10000, 12000, 11000], alc: [100, 100, 100] });
    expect(v.mejor).toBe(-1);
    expect(v.titulo).toBe('Empate técnico');
    expect(texto(v.html)).toMatch(/Los tres rinden parecido/);
    expect(texto(v.html)).not.toMatch(/los dos/i);
  });

  test('con tres, si empatan dos, nombra a los dos que empatan y no dice que los tres rinden parecido', () => {
    const v = veredictoDuelo({ ...base, nombres: ['ana', 'beto', 'caro'], wins: [2, 2, 0], winsRend: [2, 2, 0],
      totRend: 4, segs: [10000, 12000, 11000], alc: [100, 100, 100] });
    expect(v.mejor).toBe(-1);
    const t = texto(v.html);
    expect(t).toContain('ana y beto');
    expect(t).not.toMatch(/los tres|los dos/i);
  });

  test('con tres, el ganador más grande es "el más grande de los tres"', () => {
    const v = veredictoDuelo({ ...base, nombres: ['ana', 'beto', 'caro'], wins: [5, 1, 0], winsRend: [3, 1, 0],
      totRend: 4, segs: [90000, 12000, 11000], alc: [100, 90, 80] });
    expect(v.mejor).toBe(0);
    expect(texto(v.html)).toContain('el más grande de los tres');
    expect(texto(v.html)).not.toMatch(/de los dos/);
  });

  test('con tres, "casi del mismo tamaño" nombra a quienes compara', () => {
    const v = veredictoDuelo({ ...base, nombres: ['ana', 'beto', 'caro'], wins: [4, 1, 0], winsRend: [3, 1, 0],
      totRend: 4, segs: [10000, 11000, 5000], alc: [100, 90, 80] });
    expect(v.mejor).toBe(0);
    const t = texto(v.html);
    expect(t).toMatch(/ana y beto son casi del mismo tamaño/);
    expect(t).not.toMatch(/Los dos/);
  });

  test('si el que gana entrega menos alcance por cada mil seguidores que el más grande, no dice "×0,82 más"', () => {
    const v = veredictoDuelo({ ...base, wins: [4, 2], winsRend: [3, 1], totRend: 4,
      segs: [10000, 50000], alc: [82, 100] });
    expect(v.mejor).toBe(0);
    const t = texto(v.html);
    expect(t).toContain('rinde mejor por seguidor');
    expect(t).not.toMatch(/×0,8\d? más alcance/);
    expect(t).not.toMatch(/más alcance/);
  });

  test('si entrega más alcance por cada mil seguidores, lo dice con su cifra', () => {
    const v = veredictoDuelo({ ...base, wins: [4, 2], winsRend: [3, 1], totRend: 4,
      segs: [10000, 50000], alc: [150, 100] });
    expect(texto(v.html)).toMatch(/×1,5 más alcance por cada mil seguidores/);
  });

  test('si el alcance es igual al redondear, no dice "×1 más"', () => {
    const v = veredictoDuelo({ ...base, wins: [4, 2], winsRend: [3, 1], totRend: 4,
      segs: [10000, 50000], alc: [100.2, 100] });
    expect(texto(v.html)).not.toMatch(/más alcance/);
  });

  test('con dos, el caso de siempre sigue igual: gana uno y se dice cuántos indicadores', () => {
    const v = veredictoDuelo({ ...base, wins: [5, 2], winsRend: [3, 1], totRend: 4,
      segs: [50000, 10000], alc: [100, 90] });
    expect(v.mejor).toBe(0);
    expect(v.titulo).toBe('Rinde mejor: ana');
    const t = texto(v.html);
    expect(t).toContain('ana gana en 3 de 4 indicadores de rendimiento');
    expect(t).toContain('el más grande de los dos');
  });

  test('escapa los nombres', () => {
    const v = veredictoDuelo({ ...base, nombres: ['<b>x</b>', 'beto'], wins: [5, 2], winsRend: [3, 1], totRend: 4,
      segs: [50000, 10000], alc: [100, 90] });
    expect(v.html).not.toContain('<b>x</b>');
    expect(v.titulo).not.toContain('<b>x</b>');
  });
});

// Auditoría (vistas V1): la ✕ que pinta cabeceraModal (#cmpX) cierra el modal general sin que cada vista la enganche.
describe('abrirModal', () => {
  test('engancha la ✕ del modal a cerrarlo; sin ✕, igual abre', () => {
    const nodo = () => ({ classList: { add() {}, remove() {} }, onclick: null });
    const nodos = { cmpw: nodo(), cmpbox: nodo(), cmpX: nodo() };
    vi.stubGlobal('document', { getElementById: id => nodos[id] ?? null });
    abrirModal();
    expect(nodos.cmpX.onclick).toBe(cerrarDuelo);
    delete nodos.cmpX;
    expect(() => abrirModal()).not.toThrow();
    vi.unstubAllGlobals();
  });
});

// S107 · P14: el chip de comparar de cada plantilla se llamaba "comparar" (50 iguales en la lista de botones del lector)
// y pasaba a "elegido". Ahora su nombre es fijo, "Comparar @usuario", y el estado va en aria-pressed. En el dock, cada ✕
// dice a quién quita.
describe('los nombres del chip y del dock (P14)', () => {
  test('el chip se llama "Comparar @usuario" y el nombre no cambia al elegir; el estado va en aria-pressed', async () => {
    const { cmpChip, cmpToggle } = await import('./duelo.js');
    const p = { id: 'ana', u: 'ana_sintetica' };
    const nombre = html => /aria-label="([^"]*)"/.exec(html)?.[1];
    const antes = cmpChip(p);
    expect(nombre(antes)).toBe('Comparar @ana_sintetica');
    expect(antes).toMatch(/aria-pressed="false"/);

    // el chip ya pintado: cmpPintar le cambia el estado, no el nombre
    const attrs = { 'aria-label': 'Comparar @ana_sintetica' };
    const chip = { dataset: { cmp: 'ana' }, classList: { toggle: () => {} }, textContent: '',
      setAttribute: (k, v) => { attrs[k] = v; } };
    const el = () => ({ textContent: '', innerHTML: '', disabled: false, dataset: {}, classList: { toggle: () => {} } });
    const ids = { bCmpN: el(), bCmp: el(), cmpdock: el(), cmpsel: el(), cmpGo: el(), cmpHint: el() };
    vi.stubGlobal('document', { querySelectorAll: () => [chip], getElementById: id => ids[id] ?? null });
    try {
      cmpToggle('ana');
      expect(attrs['aria-label']).toBe('Comparar @ana_sintetica');
      expect(attrs['aria-pressed']).toBe('true');
      expect(nombre(cmpChip(p))).toBe('Comparar @ana_sintetica');
      expect(cmpChip(p)).toMatch(/aria-pressed="true"/);
      // el ✕ del dock dice a quién quita (sin la persona en memoria, su id)
      expect(ids.cmpsel.innerHTML).toContain('aria-label="Quitar @ana de la comparación"');
      cmpToggle('ana');
    } finally { vi.unstubAllGlobals(); }
  });
});

// Revisión v5.1: con el chip en "elegido", lo que se veía no estaba en su nombre ("Comparar @x"): no cumplía WCAG 2.5.3
// (Label in Name) y "clic elegido" por voz no hacía nada. El texto a la vista queda fijo, "comparar", y el estado se ve
// con el estilo .on y una ✓ (aria-pressed lo anuncia).
describe('el chip cumple Label in Name (revisión v5.1)', () => {
  const visible = html => /<button[^>]*>([\s\S]*)<\/button>/.exec(html)?.[1].replace(/<[^>]+>/g, '').replace('✓', '').trim();
  test('elegido o no, lo que se ve ("comparar") está en el nombre accesible', async () => {
    const { cmpChip, cmpToggle } = await import('./duelo.js');
    const p = { id: 'bea', u: 'bea_sintetica' };
    expect(visible(cmpChip(p))).toBe('comparar');
    const chip = { dataset: { cmp: 'bea' }, classList: { toggle: () => {} }, textContent: '', innerHTML: '', setAttribute: () => {} };
    const el = () => ({ textContent: '', innerHTML: '', disabled: false, dataset: {}, classList: { toggle: () => {} } });
    const ids = { bCmpN: el(), bCmp: el(), cmpdock: el(), cmpsel: el(), cmpGo: el(), cmpHint: el() };
    vi.stubGlobal('document', { querySelectorAll: () => [chip], getElementById: id => ids[id] ?? null });
    try {
      cmpToggle('bea');
      const html = cmpChip(p);
      expect(visible(html)).toBe('comparar');
      expect(html).toMatch(/<span aria-hidden="true">✓<\/span>/);
      expect(html).not.toMatch(/elegido/);
      // el chip ya pintado también
      expect(chip.innerHTML.replace(/<[^>]+>/g, '').replace('✓', '').trim()).toBe('comparar');
      expect(chip.innerHTML).toContain('✓');
      const nombre = /aria-label="([^"]*)"/.exec(html)?.[1] || '';
      expect(nombre.toLowerCase()).toContain(visible(html));
      cmpToggle('bea');
      expect(chip.innerHTML).toBe('comparar');
    } finally { vi.unstubAllGlobals(); }
  });
});
