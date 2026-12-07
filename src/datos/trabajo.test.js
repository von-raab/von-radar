// S62 (H-bug 2): cada guardado del trabajo del equipo deja al día también las filas crudas en memoria
// (filasActuales). Los cambios en vivo de otra persona rearman el estado desde ellas: sin esto, una edición, un alta,
// la personalidad o la audiencia recién guardadas volvían al valor viejo en pantalla. Sin red: supabase-js es de
// mentira y contesta lo que el test le pone en la cola (datos/consulta-falsa.js). Todo sintético.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./cliente.js', () => import('./consulta-falsa.js').then(m => m.clienteFalso));
import { red, reiniciar } from './consulta-falsa.js';
import { fijarFilas, filasActuales, avisoFilas, contactoLeido } from './memoria.js';
import { adaptar } from './adaptador.js';
import { MSJ_SESION_SIN_RENOVAR } from '../calculo/red.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { guardarEdiciones, guardarPersonalidad, guardarAudiencia, guardarAltas, guardarEstadoCreador, crearCampanas,
  crearCampanaCreadores, guardarPropuesta, crearPropuestas, guardarCuentas, guardarFoto, editarCampana, quitarCreador,
  restaurarCreadores, leerEdiciones, desmarcarPaso, guardarEstadoCreadores, asignarCreadores, borrarPaso, leerEsperando,
  quitarAgregados, restaurarPiezasPlan, solo, guardarContacto, importarTrabajo } from './trabajo.js';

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

// 2026-11-30: trabajo.js se partió por tema (pedir.js, trabajo-creadores.js, trabajo-campanas.js) y sigue siendo la
// entrada: las vistas y los demás módulos de datos/ importan de acá y lo ven todo, sin cambios. S112 suma
// guardarContacto (vive en trabajo-creadores.js).
describe('trabajo.js, la entrada de los guardados', () => {
  it('exporta lo mismo de siempre', async () => {
    expect(Object.keys(await import('./trabajo.js')).sort()).toEqual([
      'ErrorGuardado', 'alMenosUna', 'asignarCreadores', 'borrarFoto', 'borrarPaso', 'cambiarPersonalidad',
      'cambiarPersonalidadLote', 'crearCampanaCreadores', 'crearCampanas', 'crearPasos', 'crearPropuestas',
      'desmarcarPaso', 'editarCampana', 'errorGenerico', 'filasAlta', 'filasCampanas', 'guardarAltas',
      'guardarAudiencia', 'guardarContacto', 'guardarCuentas', 'guardarEdiciones', 'guardarEstadoCreador', 'guardarEstadoCreadores',
      'guardarFoto', 'guardarPersonalidad', 'guardarPropuesta', 'importarTrabajo', 'leerCampanaCreadores',
      'leerEdiciones', 'leerEsperando', 'leerPasos', 'leerPropuesta', 'marcarPaso', 'migrarFotos', 'pedir',
      'quitarAgregados', 'quitarCreador', 'restaurarCreadores', 'restaurarPiezasPlan', 'solo', 'subirFoto',
    ]);
  });
});

let avisos;
beforeEach(() => {
  reiniciar();
  fijarFilas(filasBase());
  avisos = 0;
  avisoFilas(() => { avisos++; });
});

describe('cada guardado deja al día filasActuales()', () => {
  it('ediciones: la fila nueva entra al historial y el rearmado ve el valor nuevo', async () => {
    // SEG-1: un campo que no es de contacto (los de contacto van a contactos con guardarContacto)
    contesta([{ id: 7, persona_id: 'p1', campo: 'nicho', valor: 'S62-nicho', autor: 'u-yo', creado: '2026-11-09T10:00:00Z' }]);
    const filas = await guardarEdiciones([{ persona_id: 'p1', campo: 'nicho', valor: 'S62-nicho' }]);
    expect(filas[0].autor).toBe('u-yo');
    expect(select(red.llamadas[0])).toBe(COLUMNAS_CARGA.ediciones);
    expect(filasActuales().ediciones).toHaveLength(1);
    expect(adaptar(filasActuales()).trabajo.ediciones.p1.nicho).toBe('S62-nicho');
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

  // Revisión de código 2026-11-16, #3: en un creador fundido la cuenta que se corrige puede ser de otra fila de personas
  // que la base: el UPDATE va con la persona_id de esa cuenta (antes iba con la de la base, cambiaba 0 filas y
  // alMenosUna decía "La base no te dejó guardar").
  it('redes de un fundido: cada corrección va a la fila de su cuenta; las nuevas, a la persona', async () => {
    contesta([cuenta(5, 'm1', { usuario: 'ana_nueva' })], [cuenta(6, 'm2', { red: 'TIK_TOK' })], [cuenta(7, 'm2', { red: 'YOUTUBE' })]);
    const n = await guardarCuentas('m2', {
      cambios: [{ red: 'INSTA', normAntes: 'ana', usuario: 'ana_nueva', link: null, persona_id: 'm1' },
        { red: 'TIK_TOK', normAntes: 'ana', usuario: 'ana_tk', link: null }],
      nuevas: [{ red: 'YOUTUBE', usuario: 'ana_yt', link: null }] });
    expect(n).toBe(3);
    const eqPersona = q => q.pasos.find(([k, a]) => k === 'eq' && a[0] === 'persona_id')?.[1][1];
    expect(red.llamadas.slice(0, 2).map(eqPersona)).toEqual(['m1', 'm2']);
    expect(red.llamadas[2].pasos.find(([k]) => k === 'insert')[1][0]).toEqual([
      { persona_id: 'm2', red: 'YOUTUBE', usuario: 'ana_yt', link: null }]);
  });

  it('un alta: la persona, sus cuentas y su contacto entran a las filas (y el rearmado la tiene)', async () => {
    contesta([persona('m1', { origen: 'manual' })], [cuenta(9, 'm1')], null);
    const n = await guardarAltas([{ persona: { id: 'm1' }, cuentas: [{ persona_id: 'm1' }],
      contacto: { persona_id: 'm1', telefono: 'S62-tel', extra: {} } }]);
    expect(n).toBe(1);
    // S119: el contacto no se pide de vuelta (sin grant de esas columnas): lo escrito es la fila
    expect(red.llamadas.map(q => [q.destino, select(q)])).toEqual([
      ['personas', COLUMNAS_CARGA.personas], ['cuentas', COLUMNAS_CARGA.cuentas], ['contactos', undefined]]);
    const datos = adaptar(filasActuales());
    expect(datos.personas.map(p => p.id)).toEqual(['p1', 'm1']);
    expect(datos.personas[1].manual).toBe(1);
    expect(datos.personas[1].contacto.telefono).toBe('S62-tel');
    // contactos a pedido: lo recién dado de alta ya está leído (la ficha no lo vuelve a pedir) y una carga nueva, que
    // de contactos trae solo las tarifas, no lo pierde
    expect(contactoLeido('m1')).toBe(true);
    fijarFilas({ ...filasBase(), personas: [persona('p1'), persona('m1', { origen: 'manual' })] });
    expect(adaptar(filasActuales()).personas[1].contacto.telefono).toBe('S62-tel');
  });

  it('un alta sin contacto igual queda leída: no tiene nada que pedir', async () => {
    contesta([persona('m3', { origen: 'manual' })], [cuenta(3, 'm3')]);
    await guardarAltas([{ persona: { id: 'm3' }, cuentas: [{ persona_id: 'm3' }], contacto: null }]);
    expect(contactoLeido('m3')).toBe(true);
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

// S68 (U4): editar y archivar una campaña. Con la versión leída (como las propuestas): si alguien guardó antes, la
// base no cambia nada y es un conflicto. `extra` se junta con el de la base (no se pierden llaves que la pantalla no
// conoce, como `objetivo`). Lo guardado entra a filasActuales() como cualquier guardado (S62).
describe('editarCampana', () => {
  const camp = (o = {}) => ({ id: 'c68', nombre: 'Campaña S68', tipo: 'campana', cliente: 'Cliente S68', desde: '2026-11-01',
    hasta: '2026-11-30', redes: 'Instagram', origen: 'radar', extra: { plataformas: ['INSTA'], objetivo: 'Ventas' },
    version: 3, updated_at: '2026-11-09', created_by: 'u-yo', updated_by: 'u-yo', archivada_en: null, ...o });

  it('cambia las columnas y junta extra con el de la base; pide la versión leída y las columnas de la carga', async () => {
    fijarFilas({ ...filasBase(), campanas: [camp()] });
    contesta([{ extra: camp().extra, version: 3 }]);
    const nueva = camp({ nombre: 'Editada S68', version: 4, extra: { plataformas: ['TIK_TOK'], objetivo: 'Ventas', dos: ['Sí'] } });
    contesta([nueva]);
    const r = await editarCampana('c68', { nombre: 'Editada S68', extra: { plataformas: ['TIK_TOK'], dos: ['Sí'] } }, 3);
    expect(r).toEqual(nueva);
    const [leer, guardar] = red.llamadas;
    expect(leer.destino).toBe('campanas');
    expect(leer.pasos).toContainEqual(['eq', ['id', 'c68']]);
    const update = guardar.pasos.find(([k]) => k === 'update')[1][0];
    expect(update).toEqual({ nombre: 'Editada S68', extra: { plataformas: ['TIK_TOK'], objetivo: 'Ventas', dos: ['Sí'] } });
    expect(guardar.pasos).toContainEqual(['eq', ['version', 3]]);
    expect(select(guardar)).toBe(COLUMNAS_CARGA.campanas);
    expect(filasActuales().campanas).toEqual([nueva]);
    expect(avisos).toBe(1);
  });

  it('archivar: solo archivada_en (sin leer antes) y el rearmado la trae archivada', async () => {
    fijarFilas({ ...filasBase(), campanas: [camp()] });
    contesta([camp({ archivada_en: '2026-11-09T12:00:00Z', version: 4 })]);
    await editarCampana('c68', { archivada_en: 'ahora' }, 3);
    expect(red.llamadas).toHaveLength(1);
    expect(red.llamadas[0].pasos.find(([k]) => k === 'update')[1][0]).toEqual({ archivada_en: 'ahora' });
    const c = adaptar(filasActuales()).trabajo.campanas[0];
    expect(c).toMatchObject({ id: 'c68', archivada_en: '2026-11-09T12:00:00Z', version: 4 });
  });

  it('si alguien guardó antes (otra versión), no guarda y avisa el conflicto', async () => {
    contesta([{ extra: {}, version: 5 }]);
    await expect(editarCampana('c68', { extra: { dos: [] } }, 3)).rejects.toMatchObject({ tipo: 'conflicto' });
    expect(red.llamadas).toHaveLength(1);
    contesta([]);
    await expect(editarCampana('c68', { nombre: 'x' }, 3)).rejects.toMatchObject({ tipo: 'conflicto' });
    expect(avisos).toBe(0);
  });
});

// S106 (R2 y R8): qué guardados son falta de red. Safari rechaza fetch con "Load failed" (postgrest-js lo entrega como
// 'TypeError: Load failed', código vacío y status 0) y antes salía como el genérico 'base': la barra no pasaba a "Sin
// conexión". R8: el pedido que datos/cliente.js no deja salir como anónimo (sesión sin renovar) es 'red' con su texto.
describe('S106: guardados que no llegaron a la base', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
    return () => vi.unstubAllGlobals();
  });
  const falla = (error, status = 0) => { red.respuestas.push({ data: null, error, status }); };
  it('R2: "TypeError: Load failed" de Safari es falta de red', async () => {
    falla({ message: 'TypeError: Load failed', details: '', hint: '', code: '' });
    const e = await guardarEdiciones([{ persona_id: 'p1', campo: 'nom', valor: 'x' }]).catch(x => x);
    expect(e).toMatchObject({ name: 'ErrorGuardado', tipo: 'red' });
  });
  it('R2: status 0 sin código de Postgres es falta de red, aunque el texto no se reconozca', async () => {
    falla({ message: 'Error: algo raro', details: '', hint: '', code: '' }, 0);
    const e = await guardarEdiciones([{ persona_id: 'p1', campo: 'nom', valor: 'x' }]).catch(x => x);
    expect(e.tipo).toBe('red');
  });
  it('R8: el pedido que no salió por la sesión sin renovar es falta de red y lo dice', async () => {
    falla({ message: `SesionSinRenovar: ${MSJ_SESION_SIN_RENOVAR}`, details: '', hint: '', code: '' });
    const e = await guardarEdiciones([{ persona_id: 'p1', campo: 'nom', valor: 'x' }]).catch(x => x);
    expect(e).toMatchObject({ tipo: 'red', message: MSJ_SESION_SIN_RENOVAR });
  });
  it('S111 (BUG-4): Deshacer de una pieza cuyo creador salió de la campaña lo dice (VR015 sin_creador)', async () => {
    falla({ message: 'sin_creador', code: 'VR015' }, 400);
    const e = await restaurarPiezasPlan([901]).catch(x => x);
    expect(e).toMatchObject({ tipo: 'conflicto', motivo: 'sin_creador',
      message: 'Esa pieza no volvió: el creador ya no está en la campaña.' });
  });
  it('un permiso de la base sigue siendo permiso', async () => {
    falla({ message: 'new row violates row-level security policy', code: '42501' }, 403);
    const e = await guardarEdiciones([{ persona_id: 'p1', campo: 'nom', valor: 'x' }]).catch(x => x);
    expect(e.tipo).toBe('permiso');
  });
});

// 2026-11-17: "Quitar de la campaña" (RPC quitar_creador, que borra y devuelve las filas enteras) y su Deshacer
// (restaurarCreadores, que las vuelve a crear tal como estaban).
describe('quitarCreador y restaurarCreadores', () => {
  const entera = { campana_id: 'c9', persona_id: 'p1', piezas: 2, activado: false, publico: false, impresiones: null,
    emv: null, extra: { estado: 'invitado', piezas_por_formato: { Reel: 2 } }, created_at: '2026-11-10T10:00:00Z',
    updated_at: '2026-11-11T10:00:00Z', updated_by: 'u-otro' };
  const falla = error => { red.respuestas.push({ data: null, error }); };
  beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
    fijarFilas({ ...filasBase(), campana_creadores: [
      { campana_id: 'c9', persona_id: 'p1', piezas: 2, activado: false, publico: false, extra: entera.extra },
      { campana_id: 'c9', persona_id: 'p2', piezas: 1, activado: false, publico: false, extra: {} }] });
    return () => vi.unstubAllGlobals();
  });
  it('quitar pide la RPC con todos los ids de la persona, saca sus filas de memoria y devuelve las filas enteras', async () => {
    contesta({ filas: [entera], plan: [] });
    const q = await quitarCreador('c9', ['p1', 'p1b']);
    expect(red.llamadas[0].destino).toBe('rpc:quitar_de_campana');
    expect(red.llamadas[0].args).toEqual({ p_campana_id: 'c9', p_persona_ids: ['p1', 'p1b'] });
    expect(q.filas).toEqual([entera]);
    expect(filasActuales().campana_creadores.map(f => f.persona_id)).toEqual(['p2']);
  });
  it('pulido v5: quitar se lleva sus piezas comprometidas (también de la memoria) y las devuelve', async () => {
    fijarFilas({ ...filasActuales(), piezas_plan: [
      { id: 71, campana_id: 'c9', persona_id: 'p1', formato: 'Reel', estado: 'pendiente' },
      { id: 72, campana_id: 'c9', persona_id: 'p2', formato: 'Story', estado: 'pendiente' }] });
    const plan = [{ id: 71, campana_id: 'c9', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: '2026-12-01', orden: 0 }];
    contesta({ filas: [entera], plan, papelera: [901] });
    const q = await quitarCreador('c9', ['p1']);
    expect(q.plan).toEqual(plan);
    expect(q.papelera).toEqual([901]);   // S103: Deshacer las devuelve por la papelera
    expect(filasActuales().piezas_plan.map(f => f.id)).toEqual([72]);
  });
  it('si la base no borró nada (sin permiso o ya no estaba), es una falla de permiso y memoria no cambia', async () => {
    contesta({ filas: [], plan: [] });
    const e = await quitarCreador('c9', ['p1']).catch(x => x);
    expect(e.tipo).toBe('permiso');
    expect(filasActuales().campana_creadores).toHaveLength(2);
  });
  it('si tiene publicaciones o la campaña es del export, la base dice por qué (sin el texto de la base)', async () => {
    falla({ code: 'VR002', message: 'tiene_publicaciones' });
    const e = await quitarCreador('c9', ['p1']).catch(x => x);
    expect(e).toMatchObject({ name: 'ErrorGuardado', tipo: 'conflicto', motivo: 'publicaciones' });
    expect(e.message).toBe('Tiene publicaciones en esta campaña: no se puede quitar.');
    falla({ code: 'VR003', message: 'campana_importada' });
    const e2 = await quitarCreador('c9', ['p1']).catch(x => x);
    expect(e2).toMatchObject({ tipo: 'conflicto', motivo: 'importada' });
    expect(e2.message).toBe('La campaña viene del export de Lefty: se actualiza al importar.');
  });
  it('Deshacer vuelve a crear las filas con todo lo que tenían (menos quién la cambió: eso lo firma la base)', async () => {
    fijarFilas({ ...filasBase(), campana_creadores: [] });
    contesta([{ campana_id: 'c9', persona_id: 'p1', piezas: 2, activado: false, publico: false, impresiones: null, emv: null,
      extra: entera.extra }]);
    await restaurarCreadores({ filas: [entera], plan: [] });
    const insert = red.llamadas[0].pasos.find(([k]) => k === 'insert')[1][0];
    const { updated_by, ...sinFirma } = entera;
    void updated_by;
    expect(insert).toEqual([sinFirma]);
    expect(select(red.llamadas[0])).toBe(COLUMNAS_CARGA.campana_creadores);
    expect(filasActuales().campana_creadores.map(f => f.persona_id)).toEqual(['p1']);
  });
  it('S84: Deshacer vuelve a poner también el responsable del creador', async () => {
    fijarFilas({ ...filasBase(), campana_creadores: [] });
    contesta([{ ...entera, responsable: 'u-ana' }]);
    await restaurarCreadores({ filas: [{ ...entera, responsable: 'u-ana' }], plan: [] });
    const insert = red.llamadas[0].pasos.find(([k]) => k === 'insert')[1][0];
    expect(insert[0].responsable).toBe('u-ana');
  });
  it('si alguien ya lo volvió a agregar, Deshacer falla como repetido (y quien deshace devuelve false)', async () => {
    falla({ code: '23505', message: 'duplicate key' });
    const e = await restaurarCreadores({ filas: [entera], plan: [{ campana_id: 'c9', persona_id: 'p1', formato: 'Reel' }] }).catch(x => x);
    expect(e.tipo).toBe('repetido');
    expect(red.llamadas).toHaveLength(1);   // y sus piezas comprometidas no se vuelven a crear
  });
  it('S103 (C1): Deshacer devuelve sus piezas por la papelera (restaurar_piezas_plan), con su mismo id y estado', async () => {
    fijarFilas({ ...filasBase(), campana_creadores: [], piezas_plan: [] });
    const plan = [{ id: 71, campana_id: 'c9', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: '2026-12-01', orden: 0 }];
    contesta([{ ...entera }], [{ id: 71, campana_id: 'c9', persona_id: 'p1', red: 'INSTA', formato: 'Reel', fecha: '2026-12-01',
      estado: 'aprobada', borrador_link: 'https://example.com/b', pieza_id: null, orden: 0 }]);
    const r = await restaurarCreadores({ filas: [entera], plan, papelera: [901] });
    expect(red.llamadas[1].destino).toBe('rpc:restaurar_piezas_plan');
    expect(red.llamadas[1].args).toEqual({ p_papelera: [901] });
    expect(r.planFalto).toBe(false);
    expect(filasActuales().piezas_plan.map(f => [f.id, f.estado])).toEqual([[71, 'aprobada']]);
  });
  it('pulido v5: si el plan no se pudo devolver, el creador vuelve igual y lo dice (planFalto)', async () => {
    fijarFilas({ ...filasBase(), campana_creadores: [], piezas_plan: [] });
    contesta([{ ...entera }]);
    falla({ code: 'VR015', message: 'vencida' });
    const r = await restaurarCreadores({ filas: [entera], plan: [{ id: 71, campana_id: 'c9', persona_id: 'p1', formato: 'Reel' }],
      papelera: [901] });
    expect(r.planFalto).toBe(true);
    expect(filasActuales().campana_creadores.map(f => f.persona_id)).toEqual(['p1']);
  });
  it('S103: sin ids de papelera (lo quitó un Radar de antes), no inventa piezas vacías: lo dice (planFalto)', async () => {
    fijarFilas({ ...filasBase(), campana_creadores: [], piezas_plan: [] });
    contesta([{ ...entera }]);
    const r = await restaurarCreadores({ filas: [entera], plan: [{ id: 71, campana_id: 'c9', persona_id: 'p1', formato: 'Reel' }] });
    expect(red.llamadas).toHaveLength(1);
    expect(r.planFalto).toBe(true);
  });
  it('acepta todavía la lista de filas sola (lo que devolvía quitarCreador antes)', async () => {
    fijarFilas({ ...filasBase(), campana_creadores: [] });
    contesta([{ ...entera }]);
    const r = await restaurarCreadores([entera]);
    expect(red.llamadas).toHaveLength(1);
    expect(r.filas.map(f => f.persona_id)).toEqual(['p1']);
  });
});

// Pulido v5: Deshacer "Agregar a campaña…" (RPC quitar_agregados) quita solo a los que siguen sin tocar.
describe('quitarAgregados', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
    fijarFilas({ ...filasBase(), campana_creadores: [
      { campana_id: 'c9', persona_id: 'p1', piezas: 1, activado: false, publico: false, extra: {} },
      { campana_id: 'c9', persona_id: 'p2', piezas: 1, activado: false, publico: false, extra: { estado: 'acepto' } },
      { campana_id: 'c8', persona_id: 'p1', piezas: 1, activado: false, publico: false, extra: {} }] });
    return () => vi.unstubAllGlobals();
  });
  it('pide la RPC, saca de memoria las filas quitadas (o que ya no estaban) y devuelve cada motivo', async () => {
    contesta([{ persona_id: 'p1', motivo: null }, { persona_id: 'p2', motivo: 'estado' }, { persona_id: 'p3', motivo: 'no_esta' }]);
    const r = await quitarAgregados('c9', ['p1', 'p2', 'p3']);
    expect(red.llamadas[0].destino).toBe('rpc:quitar_agregados');
    expect(red.llamadas[0].args).toEqual({ p_campana: 'c9', p_persona_ids: ['p1', 'p2', 'p3'] });
    expect(r).toEqual([{ persona_id: 'p1', motivo: null }, { persona_id: 'p2', motivo: 'estado' }, { persona_id: 'p3', motivo: 'no_esta' }]);
    expect(filasActuales().campana_creadores.map(f => `${f.campana_id}|${f.persona_id}`)).toEqual(['c9|p2', 'c8|p1']);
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

describe('leerEdiciones (2026-11-17: antes de deshacer una edición se mira cómo está en la base)', () => {
  it('pide el historial de esa persona, en orden, y no toca lo que hay en memoria', async () => {
    contesta([{ id: 2, campo: 'nota', valor: 'b' }, { id: 1, campo: 'nota', valor: 'a' }]);
    const filas = await leerEdiciones('p1');
    expect(filas).toEqual([{ id: 2, campo: 'nota', valor: 'b' }, { id: 1, campo: 'nota', valor: 'a' }]);
    const q = red.llamadas[0];
    expect(q.destino).toBe('ediciones');
    expect(select(q)).toBe('id, campo, valor');
    expect(q.pasos).toContainEqual(['eq', ['persona_id', 'p1']]);
    expect(q.pasos).toContainEqual(['order', ['id', { ascending: true }]]);
    expect(filasActuales().ediciones).toEqual([]);
    expect(avisos).toBe(0);
  });
});

describe('desmarcarPaso (2026-11-17: Deshacer "Marcar como hecho")', () => {
  it('vuelve a pendiente solo el paso que sigue con esa misma marca de hecho', async () => {
    contesta([{ id: 9, campana_id: 'c1', paso: 'Despacho', hecho_at: null, hecho_por: null }]);
    const fila = await desmarcarPaso(9, '2026-11-17T10:00:00.123456+00:00');
    expect(fila).toMatchObject({ id: 9, hecho_at: null });
    const q = red.llamadas[0];
    expect(q.destino).toBe('campana_pasos');
    expect(q.pasos).toContainEqual(['update', [{ hecho_at: null }]]);
    expect(q.pasos).toContainEqual(['eq', ['id', 9]]);
    expect(q.pasos).toContainEqual(['eq', ['hecho_at', '2026-11-17T10:00:00.123456+00:00']]);
  });
  it('si otro lo desmarcó o lo volvió a marcar después (0 filas), devuelve null y no lanza', async () => {
    contesta([]);
    expect(await desmarcarPaso(9, '2026-11-17T10:00:00Z')).toBeNull();
  });
});

// S88: Deshacer "¿Qué sigue?" de Mi día borra el paso recién creado; y Mi día lee las propuestas que esperan al cliente.
describe('S88: borrarPaso y leerEsperando', () => {
  it('borrarPaso borra ese paso y, si la base no borra nada (sin permiso), lanza', async () => {
    contesta([{ id: 12 }]);
    await borrarPaso(12);
    const q = red.llamadas[0];
    expect(q.destino).toBe('campana_pasos');
    expect(q.pasos).toContainEqual(['delete', []]);
    expect(q.pasos).toContainEqual(['eq', ['id', 12]]);
    contesta([]);
    await expect(borrarPaso(12)).rejects.toMatchObject({ name: 'ErrorGuardado', tipo: 'permiso' });
  });
  it('leerEsperando llama a esperando_cliente y devuelve sus filas (vacío si no trae nada)', async () => {
    contesta([{ propuesta_id: 3, enviada_en: '2026-11-10T12:00:00Z', ultima_respuesta: null, confirmada: false }]);
    expect(await leerEsperando()).toEqual([{ propuesta_id: 3, enviada_en: '2026-11-10T12:00:00Z', ultima_respuesta: null, confirmada: false }]);
    expect(red.llamadas[0].destino).toBe('rpc:esperando_cliente');
    contesta(null);
    expect(await leerEsperando()).toEqual([]);
  });
});

// S84: el lote de la vista de la campaña. Las RPC devuelven lo justo para Deshacer; después se releen las filas de la
// campaña que cambiaron (de a 100) y quedan en memoria, así un cambio en vivo no las vuelve atrás.
describe('S84: guardarEstadoCreadores y asignarCreadores', () => {
  const falla = error => { red.respuestas.push({ data: null, error }); };
  const fila = (pid, o = {}) => ({ campana_id: 'c9', persona_id: pid, piezas: 1, activado: false, publico: false,
    impresiones: null, emv: null, extra: { estado: 'invitado' }, responsable: null, ...o });
  beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
    fijarFilas({ ...filasBase(), campana_creadores: [fila('p1'), fila('p1b'), fila('p2')] });
    return () => vi.unstubAllGlobals();
  });
  it('el estado: una RPC con los grupos, la relectura de esas filas y la memoria al día', async () => {
    contesta([{ ids: ['p1', 'p1b'], antes: 'invitado' }],
      [fila('p1', { extra: { estado: 'acepto' } }), fila('p1b', { extra: { estado: 'acepto' } })]);
    const r = await guardarEstadoCreadores('c9', [['p1', 'p1b'], ['p2']], 'acepto');
    expect(red.llamadas[0].destino).toBe('rpc:guardar_estado_creadores');
    expect(red.llamadas[0].pasos).toEqual([]);
    expect(r.cambios).toEqual([{ ids: ['p1', 'p1b'], antes: 'invitado' }]);
    const relee = red.llamadas[1];
    expect(relee.destino).toBe('campana_creadores');
    expect(select(relee)).toBe(COLUMNAS_CARGA.campana_creadores);
    expect(relee.pasos).toContainEqual(['eq', ['campana_id', 'c9']]);
    expect(relee.pasos).toContainEqual(['in', ['persona_id', ['p1', 'p1b']]]);
    expect(filasActuales().campana_creadores.map(f => [f.persona_id, f.extra.estado]))
      .toEqual([['p1', 'acepto'], ['p1b', 'acepto'], ['p2', 'invitado']]);
  });
  it('los parámetros que recibe la base', async () => {
    contesta([]);
    const grupos = [{ ids: ['p1'], estado: 'invitado', si: 'acepto' }];
    await guardarEstadoCreadores('c9', grupos, 'invitado');
    expect(red.llamadas[0].args).toEqual({ p_campana: 'c9', p_grupos: grupos, p_estado: 'invitado' });
  });
  it('sin cambios no relee', async () => {
    contesta([]);
    const r = await guardarEstadoCreadores('c9', [['p2']], 'invitado');
    expect(r).toEqual({ cambios: [], filas: [] });
    expect(red.llamadas).toHaveLength(1);
  });
  it('si un grupo ya no está en la campaña, la base no cambia ninguno y se dice', async () => {
    falla({ code: 'VR011', message: 'no está en la campaña' });
    const e = await guardarEstadoCreadores('c9', [['p1'], ['zz']], 'acepto').catch(x => x);
    expect(e).toMatchObject({ name: 'ErrorGuardado', tipo: 'conflicto', motivo: 'no-esta' });
    expect(e.message).toBe('Alguno ya no está en la campaña: actualiza la página y vuelve a intentarlo.');
  });
  it('si la relectura falla, el cambio ya está hecho: vuelve sin filas', async () => {
    contesta([{ ids: ['p1'], antes: 'invitado' }]);
    falla({ message: 'Failed to fetch' });
    const r = await guardarEstadoCreadores('c9', [['p1']], 'acepto');
    expect(r).toEqual({ cambios: [{ ids: ['p1'], antes: 'invitado' }], filas: [] });
  });
  it('asignar: la RPC con todos los ids y quién; Deshacer manda p_revisar y p_era', async () => {
    contesta([{ persona_id: 'p1', antes: null }], [fila('p1', { responsable: 'u-ana' })]);
    const r = await asignarCreadores('c9', ['p1', 'p1b', 'p2'], 'u-ana');
    expect(red.llamadas[0].destino).toBe('rpc:asignar_creadores');
    expect(r.cambios).toEqual([{ persona_id: 'p1', antes: null }]);
    expect(filasActuales().campana_creadores.find(f => f.persona_id === 'p1').responsable).toBe('u-ana');
    expect(red.llamadas[0].args).toEqual({ p_campana: 'c9', p_personas: ['p1', 'p1b', 'p2'], p_user: 'u-ana' });
    contesta([]);
    await asignarCreadores('c9', ['p1'], null, { era: 'u-ana' });
    expect(red.llamadas[2].args).toEqual({ p_campana: 'c9', p_personas: ['p1'], p_user: null, p_revisar: true, p_era: 'u-ana' });
    expect(red.llamadas).toHaveLength(3);   // nada cambió: no relee
  });
  it('asignar a alguien que no es del equipo: la base dice por qué', async () => {
    falla({ code: 'VR004', message: 'esa persona no es del equipo' });
    const e = await asignarCreadores('c9', ['p1'], 'u-x').catch(x => x);
    expect(e).toMatchObject({ tipo: 'conflicto', motivo: 'no-equipo' });
    expect(e.message).toBe('Esa persona ya no es del equipo: elige a otra.');
  });
});

describe('solo', () => {
  it('deja solo las columnas que el cliente escribe y que vienen (undefined pasa a null)', () => {
    expect(solo({ fecha: '2026-11-20', red: undefined, id: 9, estado: 'hecha' }, ['red', 'fecha', 'orden']))
      .toEqual({ red: null, fecha: '2026-11-20' });
  });
});

describe('SEG-1: guardarContacto, el editor corrige el contacto en contactos (nunca en ediciones)', () => {
  const fila = (o = {}) => ({ persona_id: 'p112', rut: null, telefono: 'S112-tel', direccion: null, email: null, tarifa: null,
    extra: { corregido: ['telefono'] }, ...o });

  it('llama a guardar_contacto y deja la fila completa en memoria, ya leída', async () => {
    contesta({ fila: fila(), antes: { telefono: null } });
    const r = await guardarContacto('p112', { telefono: 'S112-tel' });
    expect(red.llamadas.map(q => q.destino)).toEqual(['rpc:guardar_contacto']);
    expect(red.llamadas[0].args).toEqual({ p_persona_id: 'p112', p_campos: { telefono: 'S112-tel' }, p_esperado: null });
    expect(r).toEqual({ fila: fila(), antes: { telefono: null } });
    expect(contactoLeido('p112')).toBe(true);
    expect(filasActuales().contactos.filter(k => k.persona_id === 'p112')).toEqual([fila()]);
  });

  it('Deshacer manda lo esperado; si hay conflicto, no toca la memoria', async () => {
    contesta({ conflicto: ['telefono'] });
    const r = await guardarContacto('p113', { telefono: null }, { telefono: 'S112-tel' });
    expect(red.llamadas[0].args).toEqual({ p_persona_id: 'p113', p_campos: { telefono: null },
      p_esperado: { telefono: 'S112-tel' } });
    expect(r).toEqual({ conflicto: ['telefono'] });
    expect(contactoLeido('p113')).toBe(false);
    expect(filasActuales().contactos.some(k => k.persona_id === 'p113')).toBe(false);
  });

  it('solo RUT, teléfono, correo y dirección: otra cosa no se manda', async () => {
    await expect(guardarContacto('p1', { tarifa: 1 })).rejects.toThrow();
    await expect(guardarContacto('p1', {})).rejects.toThrow();
    expect(red.llamadas).toEqual([]);
  });
});

describe('SEG-1: "Importar mis datos" no manda datos de contacto a ediciones', () => {
  it('el teléfono y el RUT van a guardar_contacto; otro campo sensible se descarta; lo demás, a ediciones', async () => {
    contesta([{ id: 9, persona_id: 'p1', campo: 'nicho', valor: 'moda', autor: 'u-yo', creado: '2026-11-09T10:00:00Z' }]);
    contesta({ fila: { persona_id: 'p1', rut: 'r', telefono: 't', direccion: null, email: null, tarifa: null, extra: {} },
      antes: { rut: null, telefono: null } });
    const plan = { altas: [], campanas: [], propuestas: [], pers: [], aud: [], ediciones: [
      { persona_id: 'p1', campo: 'telefono', valor: 't' }, { persona_id: 'p1', campo: 'nicho', valor: 'moda' },
      { persona_id: 'p1', campo: 'rut', valor: 'r' }, { persona_id: 'p1', campo: 'agente', valor: 'x' }] };
    const r = await importarTrabajo(plan);
    expect(r.falla).toBeUndefined();
    expect(r.hecho).toContain('ediciones');
    const ed = red.llamadas.filter(q => q.destino === 'ediciones');
    expect(ed).toHaveLength(1);
    expect(ed[0].pasos.find(([k]) => k === 'insert')[1][0]).toEqual([{ persona_id: 'p1', campo: 'nicho', valor: 'moda' }]);
    const rpc = red.llamadas.filter(q => q.destino === 'rpc:guardar_contacto');
    expect(rpc.map(q => q.args)).toEqual([{ p_persona_id: 'p1', p_campos: { telefono: 't', rut: 'r' }, p_esperado: null }]);
  });
});
