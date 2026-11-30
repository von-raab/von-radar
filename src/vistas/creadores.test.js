// Creadores (vistas/creadores.js) sin navegador: el DOM es de mentira (nodos que guardan lo que se les escribe) y los
// datos, filas sintéticas que pasan por el adaptador de verdad.
import { describe, it, expect, vi, beforeAll } from 'vitest';

const nodos = new Map();
const nodo = id => {
  if (!nodos.has(id)) {
    nodos.set(id, new Proxy({ id, dataset: {}, innerHTML: '', textContent: '', value: '', options: [] }, {
      get: (t, k) => k in t ? t[k] : k === 'classList' ? { toggle() {}, add() {}, remove() {}, contains: () => false }
        : k === 'querySelectorAll' ? () => [] : k === 'getAttribute' ? () => null : () => {},
    }));
  }
  return nodos.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => nodo(id), ponerHTML: (el, h) => { el.innerHTML = h; }, olvidarHTML: () => {} }));

import { fijarDatos, fijarFilas } from '../datos/memoria.js';
import { adaptar } from '../datos/adaptador.js';

const BENCH = { emv_imp: 10, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5 };
const persona = (id, tramo, seg) => ({ id, usuario: 'ficticia_' + id, nombre: null, tramo, seg, er: 0.05, origen: 'import',
  personalidad: [], extra: {}, updated_at: '2026-11-01' });
const filas = {
  personas: [persona('p1', 'Micro', 25000), persona('p2', 'Nano', 3000), persona('p3', 'Macro', 300000)],
  cuentas: [{ id: 1, persona_id: 'p1', red: 'INSTA', usuario: 'ficticia_p1', seg: 25000, extra: {} },
    { id: 2, persona_id: 'p2', red: 'TIK_TOK', usuario: 'ficticia_p2', seg: 3000, extra: {} },
    { id: 3, persona_id: 'p3', red: 'INSTA', usuario: 'ficticia_p3', seg: 300000, extra: {} }],
  contactos: [], campana_creadores: [], piezas: [], despachos: [], ediciones: [], campanas: [], propuestas: [],
  config_equipo: [{ bench: BENCH, cfg: {}, formulas: {}, noticias: [], equipo: [], version: 1 }],
};

let C, E;
beforeAll(async () => {
  vi.stubGlobal('document', { getElementById: id => nodo(id), querySelectorAll: () => [], querySelector: () => null,
    addEventListener() {}, body: nodo('body') });
  Object.assign(nodo('orden'), { options: [{ text: 'Seguidores' }], selectedIndex: 0 });
  fijarDatos(adaptar(filas), { email: 'equipo@vonraab.com', rol: 'admin', nombre: null, id: 'u-yo' });
  fijarFilas(filas);
  E = await import('../app/estado.js');
  C = await import('./creadores.js');
});

describe('filtrar', () => {
  it('"Listos para despachar" (el que pone Kal.AI) deja solo a quien tiene ficha de envío', () => {
    E.PID.get('p2').ficha_envio = true;
    E.F.flag = new Set(['ficha']);
    expect(C.filtrar().map(p => p.id)).toEqual(['p2']);
    E.F.flag = new Set();
  });
  it('por red', () => {
    E.F.red.add('TIK_TOK');
    expect(C.filtrar().map(p => p.id)).toEqual(['p2']);
    E.F.red.clear();
  });
});

describe('las etiquetas de la barra', () => {
  it('son solo las redes que tiene alguien, sin tramos, flags ni separadores, y se pintan una vez', () => {
    C.render();
    const html = nodo('tags').innerHTML;
    expect([...html.matchAll(/data-t="(\w+)" data-v="(\w+)"/g)].map(m => m[1] + ':' + m[2])).toEqual(['red:INSTA', 'red:TIK_TOK']);
    expect(html).not.toContain('tsep');
    nodo('tags').innerHTML = 'sin tocar';
    C.render();
    expect(nodo('tags').innerHTML).toBe('sin tocar');
  });
});

// S107 · P14: el buscador de Creadores (#q) solo tenía el placeholder; ahora tiene su etiqueta, oculta a la vista.
describe('el buscador tiene nombre', () => {
  it('#q lleva <label class="cv-sr" for="q">Buscar creadores</label>', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const html = readFileSync(join(import.meta.dirname, '..', '..', 'index.html'), 'utf8');
    expect(html).toMatch(/<label class="cv-sr" for="q">Buscar creadores<\/label>/);
  });
});
