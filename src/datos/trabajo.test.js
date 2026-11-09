// S62 (H-bug 2): cada guardado del trabajo del equipo deja al día también las filas crudas en memoria
// (filasActuales). Los cambios en vivo de otra persona rearman el estado desde ellas: sin esto, una edición, un alta,
// la personalidad o la audiencia recién guardadas volvían al valor viejo en pantalla. Sin red: supabase-js es de
// mentira y contesta lo que el test le pone en la cola. Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const red = vi.hoisted(() => {
  const r = { respuestas: [], llamadas: [] };
  // Una consulta de supabase-js: cada método se anota y devuelve la misma consulta; al esperarla, contesta la
  // siguiente respuesta de la cola.
  r.consulta = destino => {
    const q = { destino, pasos: [] };
    r.llamadas.push(q);
    const proxy = new Proxy(q, {
      get: (t, k) => (k === 'then'
        ? (ok, mal) => Promise.resolve(r.respuestas.shift() ?? { data: [], error: null }).then(ok, mal)
        : (...a) => { t.pasos.push([k, a]); return proxy; }),
    });
    return proxy;
  };
  return r;
});
vi.mock('./cliente.js', () => ({
  supabase: { from: t => red.consulta(t), rpc: n => red.consulta('rpc:' + n) },
}));

import { fijarFilas, filasActuales, avisoFilas } from './memoria.js';
import { adaptar } from './adaptador.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { guardarEdiciones, guardarPersonalidad, guardarAudiencia, guardarAltas, guardarEstadoCreador, crearCampanas,
  crearCampanaCreadores, guardarPropuesta, crearPropuestas, guardarCuentas, guardarFoto } from './trabajo.js';

const contesta = (...datos) => { red.respuestas.push(...datos.map(data => ({ data, error: null }))); };
const persona = (id, o = {}) => ({ id, usuario: `ficticia_${id}`, nombre: null, tramo: 'Nano', seg: 1000, er: 0.05,
  comuna: null, nicho: null, origen: 'import', personalidad: [], foto: null, extra: {}, updated_at: '2026-11-01', ...o });
const cuenta = (id, persona_id, o = {}) => ({ id, persona_id, red: 'INSTA', usuario: `ficticia_${persona_id}`, link: null,
  seg: 1000, er: null, tramo: null, audiencia: null, audiencia_manual: null, extra: {}, ...o });
const filasBase = () => ({
  personas: [persona('p1')], cuentas: [cuenta(1, 'p1')], contactos: [], campanas: [], campana_creadores: [],
  piezas: [], despachos: [], config_equipo: [], propuestas: [], ediciones: [],
});
// Lo que pidió cada consulta en su select, como texto.
const select = q => q.pasos.find(([k]) => k === 'select')?.[1]?.[0];

let avisos;
beforeEach(() => {
  red.respuestas = []; red.llamadas = [];
  fijarFilas(filasBase());
  avisos = 0;
  avisoFilas(() => { avisos++; });
});

describe('cada guardado deja al día filasActuales()', () => {
  it('ediciones: la fila nueva entra al historial y el rearmado ve el valor nuevo', async () => {
    contesta([{ id: 7, persona_id: 'p1', campo: 'telefono', valor: 'S62-tel', autor: 'u-yo', creado: '2026-11-09T10:00:00Z' }]);
    const filas = await guardarEdiciones([{ persona_id: 'p1', campo: 'telefono', valor: 'S62-tel' }]);
    expect(filas[0].autor).toBe('u-yo');
    expect(select(red.llamadas[0])).toBe(COLUMNAS_CARGA.ediciones);
    expect(filasActuales().ediciones).toHaveLength(1);
    expect(adaptar(filasActuales()).trabajo.ediciones.p1.telefono).toBe('S62-tel');
    expect(avisos).toBe(1);
  });

  it('personalidad y foto: la fila de la persona queda como en la base', async () => {
    contesta([persona('p1', { personalidad: ['risueña'] })]);
    await guardarPersonalidad('p1', ['risueña']);
    expect(select(red.llamadas[0])).toBe(COLUMNAS_CARGA.personas);
    expect(adaptar(filasActuales()).trabajo.pers.p1).toEqual(['risueña']);
    contesta([persona('p1', { personalidad: ['risueña'], foto: 'personas/p1.webp' })]);
    await guardarFoto('p1', 'personas/p1.webp');
    expect(filasActuales().personas[0].foto).toBe('personas/p1.webp');
    expect(filasActuales().personas).toHaveLength(1);
  });

  it('audiencia manual y redes: la cuenta queda como en la base', async () => {
    contesta([cuenta(1, 'p1', { audiencia_manual: { mujeres: 0.6 } })]);
    await guardarAudiencia('p1', 'INSTA', { mujeres: 0.6 });
    expect(select(red.llamadas[0])).toBe(COLUMNAS_CARGA.cuentas);
    expect(adaptar(filasActuales()).trabajo.aud['p1|INSTA']).toEqual({ mujeres: 0.6 });
    contesta([cuenta(2, 'p1', { red: 'TIK_TOK' })]);
    await guardarCuentas('p1', { nuevas: [{ red: 'TIK_TOK', usuario: 'ficticia_p1', link: null }] });
    expect(filasActuales().cuentas.map(c => c.id)).toEqual([1, 2]);
  });

  it('un alta: la persona, sus cuentas y su contacto entran a las filas (y el rearmado la tiene)', async () => {
    contesta([persona('m1', { origen: 'manual' })], [cuenta(9, 'm1')], [{ persona_id: 'm1', telefono: 'S62-tel', extra: {} }]);
    const n = await guardarAltas([{ persona: { id: 'm1' }, cuentas: [{ persona_id: 'm1' }], contacto: { persona_id: 'm1' } }]);
    expect(n).toBe(1);
    expect(red.llamadas.map(q => [q.destino, select(q)])).toEqual([
      ['personas', COLUMNAS_CARGA.personas], ['cuentas', COLUMNAS_CARGA.cuentas], ['contactos', COLUMNAS_CARGA.contactos]]);
    const datos = adaptar(filasActuales());
    expect(datos.personas.map(p => p.id)).toEqual(['p1', 'm1']);
    expect(datos.personas[1].manual).toBe(1);
    expect(datos.personas[1].contacto.telefono).toBe('S62-tel');
  });

  it('un alta que falla a mitad no deja nada en las filas', async () => {
    contesta([persona('m2', { origen: 'manual' })]);
    red.respuestas.push({ data: null, error: { code: '23505', message: 'duplicate' } });
    await expect(guardarAltas([{ persona: { id: 'm2' }, cuentas: [{ persona_id: 'm2' }], contacto: null }])).rejects.toThrow();
    expect(filasActuales().personas.map(p => p.id)).toEqual(['p1']);
    expect(avisos).toBe(0);
  });

  it('campañas e invitados: entran a las filas; lo que devuelven es lo de siempre', async () => {
    const fila = { id: 'c9', nombre: 'Campaña S62', tipo: 'campana', origen: 'radar', extra: {}, version: 1,
      updated_at: '2026-11-09', created_by: 'u-yo', updated_by: 'u-yo' };
    contesta([fila]);
    const r = await crearCampanas([{ id: 'c9', nombre: 'Campaña S62', tipo: 'campana' }]);
    expect(r).toEqual([{ id: 'c9', version: 1, updated_at: '2026-11-09', created_by: 'u-yo', updated_by: 'u-yo' }]);
    expect(filasActuales().campanas).toEqual([fila]);
    contesta([{ campana_id: 'c9', persona_id: 'p1', piezas: 1, activado: false, publico: false, extra: {} }]);
    const cc = await crearCampanaCreadores([{ campana_id: 'c9', persona_id: 'p1', piezas: 1, extra: {} }]);
    expect(cc).toEqual([{ campana_id: 'c9', persona_id: 'p1' }]);
    // El estado del creador (la RPC devuelve solo la clave y `extra`): se junta con la fila que ya estaba.
    contesta([{ campana_id: 'c9', persona_id: 'p1', extra: { estado: 'acepto' } }]);
    await guardarEstadoCreador('c9', ['p1'], 'acepto');
    expect(filasActuales().campana_creadores).toEqual([
      { campana_id: 'c9', persona_id: 'p1', piezas: 1, activado: false, publico: false, extra: { estado: 'acepto' } }]);
  });

  it('propuestas: la creada entra y la guardada se reemplaza, con su versión nueva', async () => {
    const x = { id: 4, owner: 'u-yo', nombre: 'P', estado: 'borrador', brief: {}, seleccion: [], version: 1,
      created_at: '2026-11-09', updated_at: '2026-11-09', updated_by: 'u-yo' };
    contesta([x]);
    await crearPropuestas([{ nombre: 'P', brief: {}, seleccion: [] }]);
    contesta([{ ...x, seleccion: ['p1'], version: 2 }]);
    await guardarPropuesta(4, 1, { seleccion: ['p1'] });
    expect(filasActuales().propuestas).toEqual([{ ...x, seleccion: ['p1'], version: 2 }]);
  });

  it('sin filas en memoria (todavía no hay carga) guarda igual', async () => {
    fijarFilas(null);
    contesta([{ id: 8, persona_id: 'p1', campo: 'nota', valor: 'x', autor: 'u-yo', creado: '2026-11-09' }]);
    expect(await guardarEdiciones([{ persona_id: 'p1', campo: 'nota', valor: 'x' }])).toHaveLength(1);
    expect(filasActuales()).toBeNull();
    expect(avisos).toBe(0);
  });
});

// S66 (U18): el error que no es de red, permiso ni repetido ya no dice "La base no aceptó el cambio." (no sirve para
// nada): dice qué hacer y lleva el código de la base, para que un admin lo encuentre.
describe('el error genérico de guardado', () => {
  const falla = error => { red.respuestas.push({ data: null, error }); };
  // en Node no hay navigator: sin esto todo se leería como "sin conexión"
  beforeEach(() => { vi.stubGlobal('navigator', { onLine: true }); return () => vi.unstubAllGlobals(); });
  it('dice qué hacer y lleva el código', async () => {
    falla({ code: '23514', message: 'new row violates check constraint' });
    const e = await guardarEdiciones([{ persona_id: 'p1', campo: 'nota', valor: 'x' }]).catch(x => x);
    expect(e.name).toBe('ErrorGuardado');
    expect(e.tipo).toBe('base');
    expect(e.generico).toBe(true);
    expect(e.message).toBe('Vuelve a intentar; si sigue pasando, avísale a un admin (código 23514).');
  });
  it('sin código no deja un paréntesis vacío', async () => {
    falla({ message: 'algo raro' });
    const e = await guardarEdiciones([{ persona_id: 'p1', campo: 'nota', valor: 'x' }]).catch(x => x);
    expect(e.message).toBe('Vuelve a intentar; si sigue pasando, avísale a un admin.');
  });
  it('un código con forma rara no se muestra (nunca texto de la base)', async () => {
    falla({ code: 'duplicate key <x@y>', message: 'z' });
    const e = await guardarEdiciones([{ persona_id: 'p1', campo: 'nota', valor: 'x' }]).catch(x => x);
    expect(e.message).toBe('Vuelve a intentar; si sigue pasando, avísale a un admin.');
  });
  it('los errores con causa conocida siguen con su mensaje', async () => {
    falla({ code: '42501', message: 'permission denied' });
    const e = await guardarEdiciones([{ persona_id: 'p1', campo: 'nota', valor: 'x' }]).catch(x => x);
    expect(e.tipo).toBe('permiso');
    expect(e.generico).toBeFalsy();
  });
});
