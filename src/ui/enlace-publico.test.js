// "Copiar enlace" (S53): el link recién creado se muestra una sola vez (la base guarda solo el hash). Si la vista que
// lo tiene se vuelve a pintar —en el reporte final, un cambio en vivo de un compañero repinta la vista y vuelve a
// montar el componente sobre un contenedor nuevo—, el link no se puede perder antes de que alguien lo copie.
//
// Vitest corre sin DOM: el contenedor es de mentira (lo que se pinta queda en innerHTML) y la base es una lista en
// memoria detrás de datos/enlaces.js.
import { describe, test, expect, vi, beforeEach } from 'vitest';

const ACCIONES = {};
vi.mock('./acciones.js', () => ({ acciones: m => Object.assign(ACCIONES, m) }));
vi.mock('./version.js', () => ({ esB: () => true }));
vi.mock('./avisos.js', () => ({ avisar: () => {} }));
vi.mock('./copiar.js', () => ({ copiarBtn: () => {} }));
vi.mock('./guardado.js', () => ({
  guardando: p => Promise.resolve(p).then(valor => ({ ok: true, valor }), error => ({ ok: false, error })),
}));
const BASE = { enlaces: [], siguiente: 1 };
vi.mock('../datos/enlaces.js', () => ({
  crearEnlace: async ({ tipo, campanaId, expiraEn }) => {
    const id = BASE.siguiente++;
    const fila = { id, tipo, campana_id: campanaId, expira_en: expiraEn, revocado_en: null, usos: 0, max_usos: 200,
      created_at: new Date().toISOString() };
    BASE.enlaces.unshift(fila);
    return { id, token: String(id).padStart(43, 'T'), expira_en: expiraEn };
  },
  listarEnlaces: async ({ campanaId }) => BASE.enlaces.filter(e => e.campana_id === campanaId).map(e => ({ ...e })),
  revocarEnlace: async id => { const e = BASE.enlaces.find(x => x.id === id); e.revocado_en = new Date().toISOString(); return { ...e }; },
  renovarEnlace: async () => ({}),
}));

const { montarEnlacePublico } = await import('./enlace-publico.js');

const ORIGEN = 'https://radar.example';
const REPORTE = { tipo: 'reporte', campanaId: 'c1' };
const contenedor = () => ({ innerHTML: '', dataset: {}, classList: { add() {} }, addEventListener() {},
  removeAttribute() {}, querySelector: () => null });
const montar = async (recurso = REPORTE) => { const el = contenedor(); await montarEnlacePublico(el, recurso, { origen: ORIGEN }); return el; };
const boton = (el, dataset = {}) => ({ dataset, disabled: false, closest: () => el });
const linkDe = id => `${ORIGEN}/p/reporte/${String(id).padStart(43, 'T')}`;
const crear = async el => { await ACCIONES['enlace-crear'](boton(el)); return BASE.siguiente - 1; };

beforeEach(() => { BASE.enlaces.length = 0; });

describe('el link recién creado sobrevive a que la vista se vuelva a pintar', () => {
  test('montado de nuevo sobre otro contenedor (el reporte final repintado), el link sigue a la vista', async () => {
    const id = await crear(await montar());
    const despues = await montar();
    expect(despues.innerHTML).toContain(linkDe(id));
    expect(despues.innerHTML).toContain('data-enlace-nuevo');
    expect(despues.innerHTML).toContain('Crear otro');
  });

  test('solo en el mismo recurso: otra campaña no lo muestra', async () => {
    const id = await crear(await montar());
    const otra = await montar({ tipo: 'reporte', campanaId: 'c2' });
    expect(otra.innerHTML).not.toContain(linkDe(id));
    expect(otra.innerHTML).not.toContain('data-enlace-nuevo');
  });

  test('"Crear otro" deja a la vista el nuevo, no el anterior', async () => {
    const el = await montar();
    const primero = await crear(el);
    const segundo = await crear(el);
    const despues = await montar();
    expect(despues.innerHTML).toContain(linkDe(segundo));
    expect(despues.innerHTML).not.toContain(linkDe(primero));
  });

  test('revocado (aquí o por otra persona), ya no se vuelve a mostrar', async () => {
    const el = await montar();
    const id = await crear(el);
    await ACCIONES['enlace-revocar'](boton(el, { id: String(id) }));      // primer toque: pide confirmar
    await ACCIONES['enlace-revocar'](boton(el, { id: String(id) }));      // segundo: revoca
    expect((await montar()).innerHTML).not.toContain('data-enlace-nuevo');

    const otro = await crear(await montar());
    BASE.enlaces.find(e => e.id === otro).revocado_en = new Date().toISOString();   // lo revocó un admin
    expect((await montar()).innerHTML).not.toContain('data-enlace-nuevo');
  });
});
