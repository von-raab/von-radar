// C3 (v5.1, S108): el favorito de un creador fundido guardado con el id de la otra fila (o con el id que tenía antes de
// que un import diera vuelta los seguidores) se encuentra igual: la barra lo nombra, la estrella sale pulsada y
// quitarlo borra la fila que está en la base. Sin navegador: el estado es el de verdad (filas sintéticas que pasan por
// el adaptador) y la base, funciones de mentira.
import { describe, it, expect, vi, beforeAll } from 'vitest';

const h = vi.hoisted(() => ({ quitados: [], marcados: [] }));
vi.mock('../datos/trabajo.js', () => ({}));
vi.mock('../datos/config.js', () => ({}));
vi.mock('../datos/favoritos.js', () => ({
  marcarFavorito: async f => { h.marcados.push(f); return { owner: 'u-yo', ...f }; },
  quitarFavorito: async f => { h.quitados.push(f); return [f]; },
}));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })) }));
vi.mock('../ui/avisos.js', () => ({ avisar: () => {} }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/acciones.js', () => ({ acciones: () => {} }));
vi.mock('../ui/atajos.js', () => ({ attrsAtajo: () => '', rotuloAtajo: () => ({ title: '' }), registrarAtajos: () => {} }));

import { fijarDatos, fijarFilas } from '../datos/memoria.js';
import { adaptar } from '../datos/adaptador.js';

const IG = 'ig:fundida_sintetica', TT = 'tt:fundida_sintetica';
const fila = id => ({ id, usuario: 'fundida_sintetica', nombre: null, tramo: 'Nano', seg: id === TT ? 52000 : 50000,
  er: 0.05, origen: 'import', personalidad: [], extra: {}, updated_at: '2026-11-01' });
const cuenta = (n, id, red) => ({ id: n, persona_id: id, red, usuario: 'fundida_sintetica', seg: 50000, extra: {} });
const filas = {
  personas: [fila(IG), fila(TT)],
  cuentas: [cuenta(1, IG, 'INSTA'), cuenta(2, TT, 'TIK_TOK')],
  contactos: [], campana_creadores: [], piezas: [], despachos: [], ediciones: [], campanas: [], propuestas: [],
  // guardado cuando la base de la fusión era la de TikTok (la de más seguidores, la regla de antes)
  favoritos: [{ owner: 'u-yo', tipo: 'persona', ref: TT, orden: 0 }],
  config_equipo: [{ bench: { emv_imp: 10 }, cfg: {}, formulas: {}, noticias: [], equipo: [], version: 1 }],
};

let F, E;
beforeAll(async () => {
  // lo único de la página que toca: el evento `radar:favoritos` y las estrellas a la vista (ninguna)
  vi.stubGlobal('document', { dispatchEvent: () => true, querySelectorAll: () => [], getElementById: () => null });
  fijarDatos(adaptar(filas), { email: 'equipo@vonraab.com', rol: 'admin', nombre: null, id: 'u-yo' });
  fijarFilas(filas);
  E = await import('../app/estado.js');
  F = await import('./favoritos.js');
});

describe('C3: el favorito de un creador fundido', () => {
  it('guardado con el id de la otra fila, la barra lo nombra (no sale como que ya no está)', () => {
    expect(E.PID.get(TT).id).toBe(IG);
    expect(F.tituloFicha('persona', TT)).toBe('@fundida_sintetica');
  });
  it('la estrella de la ficha (con el id de la persona) sale pulsada', () => {
    expect(F.botonFavorito({ tipo: 'persona', id: IG })).toContain('aria-pressed="true"');
  });
  it('quitarlo desde la ficha borra la fila que está en la base, con su ref', async () => {
    await F.alternarFavorito({ tipo: 'persona', id: IG });
    expect(h.quitados).toEqual([{ tipo: 'persona', ref: TT }]);
    expect(h.marcados).toEqual([]);
    expect(E.T.favoritos).toEqual([]);
  });
});
