// Mejoras (contactos a pedido): la carga trae de `contactos` solo la tarifa, y la fila completa de un creador llega al
// abrir su ficha o su editor. `ponerContactos` la pone en las personas de P que la usan (en una fundida, juntando las de
// sus plantillas como fundirPersonas) sin rearmar a nadie más, y lo que queda es lo mismo que dejaría la carga completa
// (`adaptar` + agrupar). Con lo editado por el equipo, lo de la base va a la copia de lo original (`_orig`): aplicarEdit
// (vistas/alta-editor.js) vuelve a poner lo editado encima. Sin red ni DOM; filas sintéticas.
import { describe, it, expect, vi, beforeAll } from 'vitest';

vi.mock('../datos/trabajo.js', () => ({ crearCampanas: async () => [] }));
vi.mock('../datos/config.js', () => ({ guardarConfig: async () => ({}) }));
vi.mock('../ui/guardado.js', () => ({
  guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })),
}));

import { fijarDatos, fijarFilas, anotarContactos } from '../datos/memoria.js';
import { adaptar } from '../datos/adaptador.js';
import { agruparPersonas } from '../calculo/personas.js';

const BENCH = { emv_imp: 10, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5, campana_base: 'Importada' };
const persona = (id, usuario, seg, o = {}) => ({ id, usuario, nombre: null, tramo: 'Nano', seg, er: 0.05, origen: 'import',
  personalidad: [], foto: null, extra: {}, updated_at: '2026-11-01T00:00:00Z', ...o });
const cuenta = (id, persona_id, red, usuario, seg) => ({ id, persona_id, red, usuario, seg, extra: {} });
const completa = (persona_id, o = {}) => ({ persona_id, rut: null, telefono: null, direccion: null, email: null, tarifa: null,
  extra: {}, ...o });

// p2a y p2b son la misma persona (el mismo usuario en dos redes): el Radar las funde en una, con p2a de base.
const CONTACTOS = [
  completa('p1', { telefono: 'tel-1', tarifa: 90000, extra: { origen: 'Planilla', comentario: 'c1' } }),
  completa('p2a', { email: 'mail-2a', extra: { origen: 'Planilla' } }),
  completa('p2b', { rut: '11.111.111-1', direccion: 'dir-2b', tarifa: 50000, extra: { origen: 'Otra', ciudad: 'Ciudad' } }),
  completa('p3', { telefono: 'tel-3' }),
];
const filas = contactos => ({
  personas: [persona('p1', 'ficticia_uno', 1000, { nicho: 'Humor' }), persona('p2a', 'ficticia_dos', 5000),
    persona('p2b', 'Ficticia_Dos', 3000, { nicho: 'Belleza' }), persona('p3', 'ficticia_tres', 2000)],
  cuentas: [cuenta(1, 'p1', 'INSTA', 'ficticia_uno', 1000), cuenta(2, 'p2a', 'INSTA', 'ficticia_dos', 5000),
    cuenta(3, 'p2b', 'TIK_TOK', 'ficticia_dos', 3000), cuenta(4, 'p3', 'INSTA', 'ficticia_tres', 2000)],
  contactos, piezas: [], despachos: [], ediciones: [], campanas: [], campana_creadores: [], propuestas: [], responsables: [],
  config_equipo: [{ bench: BENCH, cfg: {}, formulas: {}, noticias: [], equipo: [], version: 1 }],
});
// la carga de B: solo persona_id y tarifa de quien la tiene
const soloTarifas = CONTACTOS.filter(k => k.tarifa != null).map(k => ({ persona_id: k.persona_id, tarifa: k.tarifa }));
// lo que dejaría la carga completa
const conTodo = id => agruparPersonas(adaptar(filas(CONTACTOS)).personas).find(p => p.id === id).contacto;

let E;
beforeAll(async () => {
  const f = filas(soloTarifas);
  fijarDatos(adaptar(f), { email: 'equipo@ejemplo.cl', rol: 'equipo', nombre: null, id: 'u-yo' });
  fijarFilas(f);
  E = await import('./estado.js');
});

describe('ponerContactos', () => {
  it('antes de leerla, la persona trae solo la tarifa (y el nicho, que es de personas)', () => {
    expect(E.PID.get('p1').contacto).toEqual({ tarifa: 90000, nicho: 'Humor' });
    expect(E.PID.get('p3').contacto).toEqual({});
  });

  it('con su fila leída, la persona queda con el contacto que dejaría la carga completa; las demás no cambian', () => {
    const p3 = E.PID.get('p3'), antes = { ...p3.contacto };
    anotarContactos(['p1'], [CONTACTOS[0]]);
    const tocadas = E.ponerContactos(['p1']);
    expect(tocadas.map(p => p.id)).toEqual(['p1']);
    expect(E.PID.get('p1').contacto).toEqual(conTodo('p1'));
    expect(E.PID.get('p3')).toBe(p3);
    expect(p3.contacto).toEqual(antes);
  });

  it('una fundida junta las filas de sus plantillas, con la base primero (como fundirPersonas)', () => {
    const p2 = E.PID.get('p2a');
    expect(p2.fundida).toBe(2);
    anotarContactos(['p2a', 'p2b'], [CONTACTOS[1], CONTACTOS[2]]);
    const tocadas = E.ponerContactos(['p2a', 'p2b']);
    expect(tocadas).toEqual([p2]);
    expect(p2.contacto).toEqual(conTodo('p2a'));
    expect(p2.contacto.origen).toBe('Planilla');   // el de la base (p2a) manda
  });

  it('con lo editado (_orig), lo de la base va a la copia y la persona no se toca hasta aplicarEdit', () => {
    const p3 = E.PID.get('p3');
    p3._orig = { contacto: { ...p3.contacto } };
    p3.contacto = { telefono: 'editado' };
    anotarContactos(['p3'], [CONTACTOS[3]]);
    E.ponerContactos(['p3']);
    expect(p3._orig.contacto).toEqual(conTodo('p3'));
    expect(p3.contacto).toEqual({ telefono: 'editado' });
  });

  it('un id que no es de nadie no toca a nadie', () => {
    expect(E.ponerContactos(['p-no-esta'])).toEqual([]);
  });

  it('revisión 2026-12-03: con algo corregido, ficha_envio y tiene_email salen de contactos (a la copia si hay _orig); sin corrección no cambian', () => {
    const p3 = E.PID.get('p3');
    expect([p3._orig.ficha_envio, p3._orig.tiene_email]).toEqual([undefined, undefined]);
    anotarContactos(['p3'], [completa('p3', { rut: 'FICTICIO-3', direccion: 'dir-3', telefono: 'tel-3', extra: { corregido: ['direccion'] } })]);
    E.ponerContactos(['p3']);
    expect([p3._orig.ficha_envio, p3._orig.tiene_email]).toEqual([1, 0]);
    expect(p3.ficha_envio).toBeUndefined();   // hasta aplicarEdit, como el contacto
    const p1 = E.PID.get('p1');
    anotarContactos(['p1'], [CONTACTOS[0]]);
    E.ponerContactos(['p1']);
    expect([p1.ficha_envio, p1.tiene_email]).toEqual([undefined, undefined]);
  });
});
