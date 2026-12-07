// Los cambios en vivo (S47, vistas/vivo.js) sin navegador ni Supabase: la suscripción es de mentira (el test entrega
// los cambios con alCambio y avisa la reconexión con alVolver) y las filas pasan por memoria.js de verdad. Todo
// sintético: ids, nombres y campañas inventados.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  oyentes: null, aplicados: [], opciones: [], avisos: [], abierta: null, releer: async () => ({}), releidas: 0, doc: {},
}));
vi.mock('../datos/cliente.js', () => ({ supabase: null }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); }, quitarAvisos: () => {} }));
vi.mock('../ui/guardado.js', () => ({ guardadosPendientes: async () => {} }));
vi.mock('../app/estado.js', () => ({ YO: { id: 'u-yo' }, todasCampanas: () => [], quitarDelTrabajo: () => {} }));
vi.mock('../datos/cache.js', () => ({ guardarCopia: () => {} }));
vi.mock('../datos/vivo.js', () => ({
  escucharCambios: o => { h.oyentes = o; },
  dejarDeEscuchar: () => {},
  releerTablasVivo: async () => { h.releidas++; return h.releer(); },
  leerNombresEquipo: async () => [], estadoVivo: () => 'suscrito', leerPiezasDe: async () => [],
}));
vi.mock('./scouting.js', () => ({ scActual: () => h.abierta, scPropuestas: () => [], scAbrirPropuesta: () => {},
  scGuardarYa: async () => {} }));
vi.mock('./campana.js', () => ({ campanaVista: () => h.campanaVista ?? null }));
vi.mock('./alertas.js', () => ({ cargarPasos: () => {}, pasosLeidos: () => [] }));

import { fijarFilas, filasActuales, empezarCarga, terminarCarga, marcarCargaCompleta } from '../datos/memoria.js';

const campana = (version, o = {}) => ({ id: 'c1', nombre: 'Campaña sintética', tipo: 'campana', origen: 'radar', version,
  extra: {}, updated_by: 'u-yo', ...o });
const propuesta = (version, o = {}) => ({ id: 5, owner: 'u-yo', nombre: 'Propuesta sintética', estado: 'borrador', brief: {},
  seleccion: [], version, updated_by: 'u-yo', ...o });
const filasBase = () => ({ campanas: [campana(1)], campana_creadores: [], propuestas: [propuesta(1)], responsables: [],
  personas: [], cuentas: [], piezas: [], config_equipo: [] });
const update = (tabla, nueva) => ({ tabla, tipo: 'UPDATE', nueva, vieja: null });
// COD-2 (S116): con el reloj falso. Antes cada espera eran 400 ms de verdad (16 por corrida) y con el Mac cargado el
// archivo se pasaba de tiempo. Avanza más que lo que se juntan los cambios (300 ms) y deja correr las promesas.
const esperar = () => vi.advanceTimersByTimeAsync(400);

let V;
beforeAll(async () => {
  vi.stubGlobal('document', { activeElement: null, body: {}, addEventListener: (t, f) => { h.doc[t] = f; } });
  vi.stubGlobal('window', { addEventListener: () => {} });
  fijarFilas(filasBase());
  V = await import('./vivo.js');
  V.montarVivo(async (datos, o) => { h.aplicados.push(datos); h.opciones.push(o); });
});
beforeEach(() => {
  vi.useFakeTimers();
  fijarFilas(filasBase());
  h.aplicados.length = 0; h.opciones.length = 0; h.avisos.length = 0; h.abierta = null; h.releidas = 0;
  h.releer = async () => ({});
});
afterEach(async () => {
  await vi.runOnlyPendingTimersAsync();   // lo que quedó juntándose se aplica, como con el reloj de verdad
  vi.useRealTimers();
});

describe('lo propio hecho en otra pestaña u otro aparato (bug #8)', () => {
  it('una campaña con una versión más nueva se rearma, sin aviso', async () => {
    h.oyentes.alCambio(update('campanas', campana(2, { nombre: 'Nombre nuevo' })));
    await esperar();
    expect(filasActuales().campanas[0].version).toBe(2);
    expect(h.aplicados).toHaveLength(1);
    expect(h.aplicados[0].trabajo.campanas[0].nombre).toBe('Nombre nuevo');
    expect(h.avisos).toEqual([]);
  });
  it('el eco de un guardado de esta pestaña (la misma versión que ya está en memoria) no rearma', async () => {
    h.oyentes.alCambio(update('campanas', campana(1)));
    await esperar();
    expect(h.aplicados).toHaveLength(0);
    expect(h.avisos).toEqual([]);
  });
  it('si cambia la propuesta abierta, ofrece "Actualizar" (sin decir que fue otra persona)', async () => {
    h.abierta = { id: 5 };
    h.oyentes.alCambio(update('propuestas', propuesta(2, { seleccion: ['p1'] })));
    await esperar();
    expect(h.avisos).toHaveLength(1);
    expect(h.avisos[0].t).toBe(V.TXT_PISADA_PROPIA);
    expect(h.avisos[0].o.accion.texto).toBe('Actualizar');
    expect(V.vivoPendiente()).toBe(true);
    h.avisos[0].o.alCerrar();
  });
  it('el eco del autoguardado de esta pestaña que llega antes que su respuesta no pide "Actualizar"', async () => {
    h.abierta = { id: 5, version: 2 };          // la respuesta del guardado ya dejó la versión 2 en la propuesta abierta
    h.oyentes.alCambio(update('propuestas', propuesta(2, { seleccion: ['p1'] })));   // memoria todavía en la 1
    await esperar();
    expect(h.avisos).toEqual([]);
    expect(V.vivoPendiente()).toBe(false);
  });
  it('lo propio de otra pestaña en la campaña con un campo en foco no pide "Actualizar"', async () => {
    const campo = { closest: s => (s === '#vCampana' ? {} : null), matches: () => true };
    vi.stubGlobal('document', { activeElement: campo, body: {}, addEventListener: () => {} });
    h.campanaVista = 'c1';
    h.oyentes.alCambio(update('campanas', campana(2, { nombre: 'Desde el teléfono' })));
    await esperar();
    expect(h.avisos).toEqual([]);
    expect(V.vivoPendiente()).toBe(false);
    expect(h.aplicados.at(-1).trabajo.campanas[0].nombre).toBe('Desde el teléfono');
    vi.stubGlobal('document', { activeElement: null, body: {}, addEventListener: () => {} });
    h.campanaVista = null;
  });
  it('lo de otra persona en la propuesta abierta, con una versión que no tiene, pide "Actualizar"', async () => {
    h.abierta = { id: 5, version: 1 };
    h.oyentes.alCambio(update('propuestas', propuesta(2, { brief: { cli: 'Otro cliente' }, updated_by: 'u-otra' })));
    await esperar();
    expect(h.avisos.map(a => a.t)).toEqual([V.TXT_PISADA]);
    expect(V.vivoPendiente()).toBe(true);
    h.avisos[0].o.alCerrar();
  });
  it('lo de otra persona que la propuesta abierta ya tiene (su alta que llega tarde) no pide "Actualizar"', async () => {
    // E2E de S47: el admin crea la propuesta, asigna al equipo y el equipo la abre (con la versión 1, releída al
    // asignarlo). El INSERT llega por el canal después: no trae nada nuevo y no es una pisada; se avisa como siempre.
    h.abierta = { id: 5, version: 1 };
    h.oyentes.alCambio({ tabla: 'propuestas', tipo: 'INSERT', nueva: propuesta(1, { owner: 'u-otra', updated_by: 'u-otra' }),
      vieja: null });
    await esperar();
    expect(V.vivoPendiente()).toBe(false);
    expect(h.avisos.map(a => a.t)).not.toContain(V.TXT_PISADA);
    expect(h.avisos.every(a => !a.o?.accion)).toBe(true);
  });
  it('lo de otra persona sigue avisando con su nombre', async () => {
    h.oyentes.alCambio(update('campanas', campana(2, { updated_by: 'u-otra' })));
    await esperar();
    expect(h.aplicados).toHaveLength(1);
    expect(h.avisos.map(a => a.t)).toEqual(['Alguien del equipo cambió la campaña «Campaña sintética»']);
  });
});

describe('lo ajeno que cae durante la carga real o antes de la primera suscripción (bug #17)', () => {
  const cc = (estado, o = {}) => ({ campana_id: 'c1', persona_id: 'p1', piezas: 1, activado: false, publico: false,
    extra: { estado }, ...o });
  it('un cambio que llega mientras corre la carga real no se pierde cuando la carga termina', async () => {
    fijarFilas({ ...filasBase(), campana_creadores: [cc('invitado')] });
    const diario = empezarCarga();                             // refrescar (arranque.js) empieza
    h.oyentes.alCambio(update('campana_creadores', cc('publico', { updated_by: 'u-otra' })));
    await esperar();
    expect(filasActuales().campana_creadores[0].extra.estado).toBe('publico');
    // la carga había leído campana_creadores antes del cambio; así termina refrescar:
    fijarFilas(terminarCarga(diario, { ...filasBase(), campana_creadores: [cc('invitado')] }));
    expect(filasActuales().campana_creadores[0].extra.estado).toBe('publico');
  });
  it('al quedar suscrito la primera vez relee las tablas en vivo y, si traen algo nuevo, rearma sin aviso', async () => {
    h.releer = async () => ({ campanas: [campana(2, { nombre: 'Cambiada antes de suscribir', updated_by: 'u-otra' })],
      campana_creadores: [], propuestas: [propuesta(1)], responsables: [] });
    await h.oyentes.alVolver({ primera: true });
    expect(h.releidas).toBe(1);
    expect(filasActuales().campanas[0].nombre).toBe('Cambiada antes de suscribir');
    expect(h.aplicados).toHaveLength(1);
    expect(h.avisos).toEqual([]);
  });
  it('si lo releído es lo mismo que hay en memoria, no rearma', async () => {
    h.releer = async () => ({ campanas: [campana(1)], campana_creadores: [], propuestas: [propuesta(1)], responsables: [] });
    await h.oyentes.alVolver({ primera: true });
    expect(h.releidas).toBe(1);
    expect(h.aplicados).toHaveLength(0);
  });
  it('si la carga real termina mientras se relee, lo releído queda en las filas nuevas (no en las de antes)', async () => {
    const carga = empezarCarga();
    let leer;
    h.releer = () => new Promise(r => { leer = r; });
    const relectura = h.oyentes.alVolver({ primera: true });
    // termina refrescar con lo que leyó antes de la suscripción
    fijarFilas(terminarCarga(carga, filasBase()));
    leer({ campanas: [campana(2, { nombre: 'Nueva', updated_by: 'u-otra' })], campana_creadores: [], propuestas: [propuesta(1)],
      responsables: [] });
    await relectura;
    expect(filasActuales().campanas[0].nombre).toBe('Nueva');
    expect(h.aplicados.at(-1).trabajo.campanas[0].nombre).toBe('Nueva');
  });
  it('si la relectura termina antes que la carga real, la carga no la pisa', async () => {
    const carga = empezarCarga();
    h.releer = async () => ({ campanas: [campana(2, { nombre: 'Nueva', updated_by: 'u-otra' })], campana_creadores: [],
      propuestas: [propuesta(1)], responsables: [] });
    await h.oyentes.alVolver({ primera: true });
    fijarFilas(terminarCarga(carga, filasBase()));            // la carga había leído campanas antes
    expect(filasActuales().campanas[0].nombre).toBe('Nueva');
  });
});

// 2026-11-17: un cambio ajeno ya no rearma las 6.504 personas: se aplica solo lo que cambió (adaptarVivo) y main.js
// repinta la vista abierta solo si muestra esas tablas.
describe('lo que se rearma con un cambio en vivo', () => {
  const cc = (estado, o = {}) => ({ campana_id: 'c1', persona_id: 'p1', piezas: 1, activado: false, publico: false,
    extra: { estado }, ...o });
  it('el estado de un creador en una campaña trae solo el historial de esa persona, no todas las personas', async () => {
    fijarFilas({ ...filasBase(), campana_creadores: [cc('invitado')] });
    h.oyentes.alCambio(update('campana_creadores', cc('acepto', { updated_by: 'u-otra' })));
    await esperar();
    expect(h.aplicados).toHaveLength(1);
    const d = h.aplicados[0];
    expect(d.vivo).toBe(true);
    expect(d.personas).toBeUndefined();
    expect(d.tablas).toEqual(['campana_creadores']);
    expect([...d.hist.keys()]).toEqual(['p1']);
    expect(d.hist.get('p1')[0].estado).toBe('acepto');
    expect(h.opciones[0].repintar).toBe(true);
  });
  it('una propuesta no toca a ninguna persona ni a meta', async () => {
    h.oyentes.alCambio(update('propuestas', propuesta(2, { updated_by: 'u-otra', nombre: 'Otra' })));
    await esperar();
    const d = h.aplicados[0];
    expect(d.vivo).toBe(true);
    expect(d.hist.size).toBe(0);
    expect(d.meta).toBeNull();
    expect(d.trabajo.propuestas[0].nombre).toBe('Otra');
  });
  it('varios cambios seguidos van juntos, con todas sus tablas', async () => {
    fijarFilas({ ...filasBase(), campana_creadores: [cc('invitado')] });
    h.oyentes.alCambio(update('campanas', campana(2, { updated_by: 'u-otra', nombre: 'Renombrada' })));
    h.oyentes.alCambio(update('propuestas', propuesta(2, { updated_by: 'u-otra' })));
    await esperar();
    expect(h.aplicados).toHaveLength(1);
    expect(h.aplicados[0].tablas.sort()).toEqual(['campanas', 'propuestas']);
    expect([...h.aplicados[0].hist.keys()]).toEqual(['p1']);   // está en la campaña que cambió de nombre
    expect(h.aplicados[0].hist.get('p1')[0].c).toBe('Renombrada');
  });
  it('la relectura al quedar suscrito sigue rearmando todo (bug #17)', async () => {
    h.releer = async () => ({ campanas: [campana(2, { nombre: 'Releída', updated_by: 'u-otra' })], campana_creadores: [],
      propuestas: [propuesta(1)], responsables: [] });
    await h.oyentes.alVolver({ primera: true });
    expect(h.aplicados).toHaveLength(1);
    expect(h.aplicados[0].vivo).toBeUndefined();
    expect(Array.isArray(h.aplicados[0].personas)).toBe(true);
  });
  // Falla 42 de la CI de v5 (s97 97.1): tras "Crear enlace" el foco queda en el link (un input de solo lectura). Ahí no
  // se escribe nada: el cambio del cliente se repinta al tiro, sin pedir "Actualizar".
  it('con el foco en un campo de solo lectura de la campaña, se repinta y no pide "Actualizar"', async () => {
    h.doc.focusout();
    await esperar();
    h.aplicados.length = 0; h.opciones.length = 0; h.avisos.length = 0;
    const link = { closest: s => (s === '#vCampana' ? {} : null), matches: () => true, readOnly: true };
    vi.stubGlobal('document', { activeElement: link, body: {}, addEventListener: () => {} });
    h.campanaVista = 'c1';
    fijarFilas({ ...filasBase(), campana_creadores: [cc('invitado')] });
    h.oyentes.alCambio(update('campana_creadores', cc('acepto', { updated_by: 'u-otra' })));
    await esperar();
    expect(h.opciones.at(-1).repintar).toBe(true);
    expect(h.avisos.map(a => a.t)).not.toContain(V.TXT_PISADA);
    expect(V.vivoPendiente()).toBe(false);
    vi.stubGlobal('document', { activeElement: null, body: {}, addEventListener: () => {} });
    h.campanaVista = null;
  });
  it('con un campo en foco no se repinta; al salir, se aplica lo mismo y ahí sí se repinta', async () => {
    h.doc.focusout();   // lo que dejó pendiente otro test (un campo que nunca se soltó)
    await esperar();
    h.aplicados.length = 0; h.opciones.length = 0;
    const campo = { closest: () => null, matches: () => true };
    vi.stubGlobal('document', { activeElement: campo, body: {}, addEventListener: () => {} });
    fijarFilas({ ...filasBase(), campana_creadores: [cc('invitado')] });
    h.oyentes.alCambio(update('campana_creadores', cc('acepto', { updated_by: 'u-otra' })));
    await esperar();
    expect(h.opciones.at(-1).repintar).toBe(false);
    vi.stubGlobal('document', { activeElement: null, body: {}, addEventListener: () => {} });
    h.doc.focusout();
    await esperar();
    expect(h.aplicados).toHaveLength(2);
    expect(h.opciones.at(-1).repintar).toBe(true);
    expect(h.aplicados.at(-1).vivo).toBe(true);
    expect(h.aplicados.at(-1).tablas).toEqual(['campana_creadores']);
    expect([...h.aplicados.at(-1).hist.keys()]).toEqual(['p1']);
  });
  // E2E s88 88.2 en la CI de v5: se escribe en "¿Qué sigue?" mientras llega un cambio de otro test y se hace clic en
  // "Agregar". El mousedown saca el foco del campo y el repintado (de ese focusout) reemplazaba el botón antes del
  // mouseup: el clic no llegaba. Si se sale del campo con un clic, se repinta cuando el clic terminó.
  it('si se sale del campo con un clic, el repintado espera a que el clic termine', async () => {
    h.doc.focusout();   // lo que dejó pendiente otro test
    await esperar();
    h.aplicados.length = 0; h.opciones.length = 0;
    const campo = { closest: () => null, matches: () => true };
    vi.stubGlobal('document', { activeElement: campo, body: {}, addEventListener: () => {} });
    fijarFilas({ ...filasBase(), campana_creadores: [cc('invitado')] });
    h.oyentes.alCambio(update('campana_creadores', cc('acepto', { updated_by: 'u-otra' })));
    await esperar();
    expect(h.opciones.at(-1).repintar).toBe(false);
    vi.stubGlobal('document', { activeElement: null, body: {}, addEventListener: () => {} });
    h.doc.pointerdown();
    h.doc.focusout();
    await esperar();
    expect(h.aplicados).toHaveLength(1);          // todavía no: el clic sigue
    h.doc.pointerup();
    await esperar();
    expect(h.aplicados).toHaveLength(2);
    expect(h.opciones.at(-1).repintar).toBe(true);
  });
  it('mientras se arrastra (puntero apretado) un cambio ajeno no repinta; al soltar, sí (s93 93.1)', async () => {
    h.doc.pointerup();   // nada apretado de antes
    await esperar();
    h.aplicados.length = 0; h.opciones.length = 0;
    fijarFilas({ ...filasBase(), campana_creadores: [cc('invitado')] });
    h.doc.pointerdown();
    h.oyentes.alCambio(update('campana_creadores', cc('acepto', { updated_by: 'u-otra' })));
    await esperar();
    expect(h.opciones.at(-1).repintar).toBe(false);
    h.doc.pointerup();
    await esperar();
    expect(h.aplicados).toHaveLength(2);
    expect(h.opciones.at(-1).repintar).toBe(true);
  });
});

// S115 (CAR-6): la primera suscripción llega justo después de la carga completa; releer las siete tablas en ese
// momento trae lo mismo. Si la carga terminó hace menos de 2 s no se relee; si pasó más, o tras un corte, sí.
describe('CAR-6: sin relectura justo después de la carga', () => {
  // el reloj falso de todo el archivo (beforeEach) también maneja Date
  const conReloj = async (msDespues, o) => {
    vi.setSystemTime(new Date('2020-01-01T12:00:00Z'));
    marcarCargaCompleta();
    vi.setSystemTime(new Date(Date.parse('2020-01-01T12:00:00Z') + msDespues));
    await h.oyentes.alVolver(o);
  };
  it('con la carga terminada hace 1,5 s, la primera suscripción no relee', async () => {
    await conReloj(1500, { primera: true });
    expect(h.releidas).toBe(0);
  });
  it('con la carga terminada hace 2,5 s, sí relee', async () => {
    await conReloj(2500, { primera: true });
    expect(h.releidas).toBe(1);
  });
  it('tras un corte relee siempre, aunque la carga sea reciente', async () => {
    await conReloj(500, { primera: false });
    expect(h.releidas).toBe(1);
  });
});
