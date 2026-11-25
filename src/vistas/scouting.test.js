// Scouting sin navegador: el DOM es de mentira (todo nodo acepta lo que la vista le escribe) y la base, funciones de
// mentira con versión, como la de verdad. Creadores y propuestas sintéticos.
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ P: [], PID: new Map(), T: { propuestas: [] }, clic: null, avisos: [], guardados: [], base: new Map(), cortar: null, online: null, lecturas: 0, yaNoFalta: [],
  creadas: [], opciones: [], fijos: new Map(), b: true, barras: {}, limpiadas: 0, irA: [] }));
const nodo = () => new Proxy({ value: '', checked: false, dataset: {}, classList: { add() {}, remove() {}, toggle() {} } }, {
  get: (t, k) => (k in t ? t[k] : () => null),
});
// Los botones de Guardar y Limpiar y la nota quedan fijos (los demás nodos nacen de nuevo en cada $): así el test
// aprieta lo que montarScouting enganchó y lee lo que la vista escribió.
const FIJOS = ['scSalvar', 'scLimpiar', 'scNota', 'scSalida', 'scSug'];
vi.mock('../ui/dom.js', () => ({ $: id => {
  if (!FIJOS.includes(id)) return nodo();
  if (!h.fijos.has(id)) h.fijos.set(id, nodo());
  return h.fijos.get(id);
} }));
vi.mock('../ui/copiar.js', () => ({ copiarBtn: async () => {} }));
vi.mock('../ui/fotos.js', () => ({ imgFoto: () => '' }));
vi.mock('../ui/guardado.js', () => ({
  // anota con qué se le pidió seguir cada guardado: el registro (`id`) y cómo reintentarlo desde la barra (`reintentar`)
  guardando: (p, que, o) => { h.opciones.push({ que, ...o }); return p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })); },
  yaNoFaltaGuardar: (que, id) => { h.yaNoFalta.push([que, id]); },
  conPausa: (f, ms) => {
    let reloj = null, args = null;
    const correr = () => { reloj = null; const a = args; args = null; return f(...a); };
    return { programar: (...a) => { args = a; clearTimeout(reloj); reloj = setTimeout(correr, ms); },
      ya: () => { if (!reloj) return undefined; clearTimeout(reloj); return correr(); },
      cancelar: () => { clearTimeout(reloj); reloj = null; args = null; },
      programado: () => reloj !== null };
  },
}));
vi.mock('../ui/modal.js', () => ({ cabeceraModal: () => '' }));
vi.mock('../ui/sonido.js', () => ({ sfx: () => {} }));
vi.mock('../ui/avisos.js', () => ({ avisar: (t, o) => { h.avisos.push({ t, o }); } }));
vi.mock('../datos/trabajo.js', () => ({
  crearPropuestas: async filas => { h.creadas.push(filas); return []; },
  leerPropuesta: async id => { h.lecturas++; const x = h.base.get(id); return { ...x, seleccion: [...x.seleccion] }; },
  // Como la base: exige la versión leída y devuelve la fila con la versión siguiente. Con h.cortar, la red se corta
  // 'antes' de que el PATCH llegue o 'despues' de que la base lo guardó (la respuesta no vuelve), o la base contesta
  // un 5xx ('500': el error genérico, sin guardar nada).
  guardarPropuesta: async (id, version, cambios) => {
    h.guardados.push({ id, version, cambios });
    const sinRed = () => Object.assign(new Error('No hay conexión.'), { tipo: 'red' });
    if (h.cortar === 'antes') throw sinRed();
    if (h.cortar === '500') throw Object.assign(new Error('Vuelve a intentar.'), { tipo: 'base', generico: true });
    const x = h.base.get(id);
    if (x.version !== version) throw Object.assign(new Error('Alguien más editó esta propuesta.'), { tipo: 'conflicto' });
    Object.assign(x, cambios, { version: version + 1 });
    if (h.cortar === 'despues') throw sinRed();
    return { ...x };
  },
}));
vi.mock('../estado.js', () => ({ get P() { return h.P; }, get PID() { return h.PID; }, CFG: { emv_imp: 1 },
  get T() { return h.T; }, YO: { id: 'u-yo' }, alcEsp: () => 0, fundirPorId: () => {}, esAdmin: () => false }));
vi.mock('./duelo.js', () => ({ cerrarDuelo: () => {} }));
vi.mock('./alta-editor.js', () => ({ persDe: () => [] }));
vi.mock('./lista-cliente.js', () => ({ pintarListaCliente: () => {} }));
vi.mock('./responsables.js', () => ({ pintarResponsables: () => {} }));
// S83: la selección y la barra de los elegidos tienen su DOM; acá se guarda lo que la vista les pasa (las acciones)
vi.mock('../ui/seleccion.js', () => ({ casillaSel: () => '',
  montarSeleccion: () => ({ tiene: () => false, n: () => 0, sel: () => new Set(), todo() {}, limpiar() { h.limpiadas++; } }) }));
vi.mock('./lote.js', () => ({ montarBarraLote: (el, o) => { h.barras[o.pre] = o; return { pintar() {} }; } }));
vi.mock('./historial.js', () => ({ montarHistorial: () => {} }));
vi.mock('../ui/navegacion.js', () => ({ irA: async v => { h.irA.push(v); } }));

const persona = id => ({ id, u: `ficticia_${id}`, ini: 'FI', seg: 1000, tramo: 'Nano', tier: 'bronce', redes: ['INSTA'] });
const propuesta = (id, seleccion) => ({ id, version: 1, nombre: `Cliente ${id}`, brief: { cli: `Cliente ${id}` }, seleccion });
/** Abre una propuesta como lo haría la lista (una copia en memoria; la "base" guarda la suya). */
const abrir = x => { h.base.set(x.id, { ...x, seleccion: [...x.seleccion] }); V.scAbrirPropuesta(x); return x; };
/** El "−" de la fila de un creador en la propuesta abierta. */
const sacar = id => h.clic({ target: { closest: s => (s === '[data-scq]' ? { dataset: { scq: id } } : null) } });

let V;
beforeAll(async () => {
  vi.stubGlobal('document', {
    addEventListener() {}, querySelectorAll: () => [],
    body: { addEventListener: (tipo, f) => { if (tipo === 'click') h.clic = f; } },
  });
  vi.stubGlobal('window', { print() {}, addEventListener: (tipo, f) => { if (tipo === 'online') h.online = f; } });
  V = await import('./scouting.js');
  V.montarScouting();
});
beforeEach(async () => {
  await V.scGuardarYa();                       // lo que quedó programado del test anterior
  h.avisos.length = 0; h.guardados.length = 0; h.base.clear(); h.cortar = null; h.lecturas = 0; h.yaNoFalta.length = 0;
  h.creadas.length = 0; h.opciones.length = 0;
  h.P = ['p1', 'p2', 'p3'].map(persona); h.PID = new Map(h.P.map(p => [p.id, p]));
});

describe('"Deshacer" de sacar de la propuesta (bug #15)', () => {
  it('con la misma propuesta abierta, vuelve a ponerlo en su lugar', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    sacar('p1');
    expect(V.SC_SEL).toEqual(['p2']);
    expect(await h.avisos.at(-1).o.deshacer()).not.toBe(false);
    expect(V.SC_SEL).toEqual(['p1', 'p2']);
  });

  it('con otra propuesta abierta, vuelve a la de origen y no entra a la que está a la vista', async () => {
    const a = abrir(propuesta(1, ['p1', 'p2']));
    sacar('p1');
    abrir(propuesta(2, ['p3']));               // abrir otra guarda la primera ya (sin p1)
    await V.scGuardarYa();
    expect(h.base.get(1).seleccion).toEqual(['p2']);
    expect(await h.avisos.at(-1).o.deshacer()).toBe(true);
    await V.scGuardarYa();
    expect(V.SC_SEL).toEqual(['p3']);
    expect(h.base.get(2).seleccion).toEqual(['p3']);
    expect(h.base.get(1).seleccion).toEqual(['p1', 'p2']);
    expect(a.seleccion).toEqual(['p1', 'p2']);   // la de memoria queda con la versión nueva, sin chocar después
    expect(a.version).toBe(h.base.get(1).version);
  });
});

// Auditoría de fiabilidad (2026-11-18): un guardado que falló sin red quedaba solo en la pantalla.
describe('la propuesta abierta y la red', () => {
  it('al volver la red se vuelve a guardar lo que no se guardó', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    h.cortar = 'antes';
    sacar('p1');
    await V.scGuardarYa();
    expect(h.base.get(1).seleccion).toEqual(['p1', 'p2']);
    h.cortar = null;
    h.online();
    expect(V.scGuardadoProgramado()).toBe(true);
    await V.scGuardarYa();
    expect(h.base.get(1).seleccion).toEqual(['p2']);
  });

  it('si el PATCH cortado sí entró, relee la versión y el siguiente guardado no choca', async () => {
    const x = abrir(propuesta(1, ['p1', 'p2', 'p3']));
    h.cortar = 'despues';
    sacar('p1');
    await V.scGuardarYa();
    expect(h.base.get(1)).toMatchObject({ version: 2, seleccion: ['p2', 'p3'] });
    h.cortar = null;
    sacar('p2');
    await V.scGuardarYa();
    expect(x._conflicto).toBeFalsy();
    expect(h.lecturas).toBe(1);
    expect(h.base.get(1)).toMatchObject({ version: 3, seleccion: ['p3'] });
  });

  it('si el PATCH cortado sí entró y no hay nada más, toma lo releído como guardado sin otro PATCH', async () => {
    const x = abrir(propuesta(1, ['p1', 'p2']));
    h.cortar = 'despues';
    sacar('p1');
    await V.scGuardarYa();
    h.cortar = null;
    const n = h.guardados.length;
    h.online();
    await V.scGuardarYa();
    expect(h.guardados.length).toBe(n);
    expect(x).toMatchObject({ version: 2, seleccion: ['p2'] });
    expect(x._conflicto).toBeFalsy();
  });

  it('si después del corte otra persona la cambió, avisa el conflicto y no pisa lo suyo', async () => {
    const x = abrir(propuesta(1, ['p1', 'p2', 'p3']));
    h.cortar = 'antes';
    sacar('p1');
    await V.scGuardarYa();
    h.cortar = null;
    Object.assign(h.base.get(1), { version: 2, seleccion: ['p3'] });   // otra persona guardó entretanto
    h.online();
    await V.scGuardarYa();
    expect(x._conflicto).toBe(true);
    expect(h.base.get(1).seleccion).toEqual(['p3']);
  });

  it('dice si hay un guardado automático programado', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    await V.scGuardarYa();                     // lo que programa pintar la propuesta recién abierta
    expect(V.scGuardadoProgramado()).toBe(false);
    sacar('p1');
    expect(V.scGuardadoProgramado()).toBe(true);
    await V.scGuardarYa();
    expect(V.scGuardadoProgramado()).toBe(false);
  });

  it('un repintado sin cambios programa el guardado, pero no cuenta como pendiente (no hace preguntar al cerrar)', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    await V.scGuardarYa();
    V.scPintar();
    expect(V.scGuardadoProgramado()).toBe(false);
  });
});

// Mejoras (2026-11-18): un autoguardado que falla deja el cambio en la pantalla sin guardar y sin nada programado. El
// aviso al cerrar la pestaña (main.js, ui/guardado.js) pregunta con scSinGuardar() mientras siga así.
describe('la propuesta abierta con un cambio que no se pudo guardar (el aviso al cerrar)', () => {
  it('un 5xx deja el cambio sin guardar aunque no haya nada programado; el reintento que sale bien lo deja al día', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    await V.scGuardarYa();
    expect(V.scSinGuardar()).toBe(false);
    h.cortar = '500';
    sacar('p1');
    await V.scGuardarYa();
    expect(V.scGuardadoProgramado()).toBe(false);
    expect(V.scSinGuardar()).toBe(true);
    h.cortar = null;
    sacar('p2');                               // la persona sigue: el autoguardado vuelve a mandar todo
    await V.scGuardarYa();
    expect(h.base.get(1).seleccion).toEqual([]);
    expect(V.scSinGuardar()).toBe(false);
  });

  it('sin red también; al volver la red se guarda solo y deja de estar sin guardar', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    h.cortar = 'antes';
    sacar('p1');
    await V.scGuardarYa();
    expect(V.scSinGuardar()).toBe(true);
    h.cortar = null;
    h.online();
    await V.scGuardarYa();
    expect(V.scSinGuardar()).toBe(false);
  });

  it('si la persona lo deshace (vuelve a estar como en la base), deja de estar sin guardar sin otro PATCH', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    await V.scGuardarYa();                     // la base queda igual que la pantalla (el brief de mentira)
    h.cortar = '500';
    sacar('p1');
    await V.scGuardarYa();
    expect(V.scSinGuardar()).toBe(true);
    h.cortar = null;
    const n = h.guardados.length;
    expect(await h.avisos.at(-1).o.deshacer()).not.toBe(false);
    await V.scGuardarYa();
    expect(h.guardados.length).toBe(n);
    expect(V.scSinGuardar()).toBe(false);
    // la barra deja de decir "No se guardó la propuesta" de esta propuesta (las fallas de otras siguen)
    expect(h.yaNoFalta).toEqual([['la propuesta', 1]]);
  });

  it('una propuesta sin fallas que queda igual no le dice nada al indicador', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    await V.scGuardarYa();
    V.scPintar();
    await V.scGuardarYa();
    expect(h.yaNoFalta).toEqual([]);
  });

  it('un conflicto no cuenta: "Recargar la propuesta" es lo que lo resuelve', async () => {
    const x = abrir(propuesta(1, ['p1', 'p2']));
    h.base.get(1).version = 5;                 // otra persona guardó entretanto
    sacar('p1');
    await V.scGuardarYa();
    expect(x._conflicto).toBe(true);
    expect(V.scSinGuardar()).toBe(false);
  });
});

// Mejoras (2026-11-18): con un error de la base al guardar la propuesta abierta, la barra decía "Vuelve a intentar" sin
// decir cómo, y "Guardar propuesta" creaba otra propuesta con lo mismo. Ahora la barra la reintenta (`reintentar`) y,
// con una propuesta abierta, Guardar guarda esa.
const guardar = () => h.fijos.get('scSalvar').onclick();
const nota = () => String(h.fijos.get('scNota').innerHTML).replace(/\s+/g, ' ');
const reintentarDeLaBarra = () => h.opciones.filter(o => o.que === 'la propuesta' && o.reintentar).at(-1).reintentar;

describe('reintentar la propuesta desde la barra', () => {
  it('el guardado de la propuesta abierta lleva su id y cómo reintentarlo; el reintento guarda lo de la pantalla', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    h.cortar = '500';
    sacar('p1');
    await V.scGuardarYa();
    expect(h.opciones.at(-1)).toMatchObject({ que: 'la propuesta', id: 1 });
    expect(V.scSinGuardar()).toBe(true);
    h.cortar = null;
    const r = await reintentarDeLaBarra()();
    expect(r.ok).toBe(true);
    expect(h.base.get(1).seleccion).toEqual(['p2']);
    expect(V.scSinGuardar()).toBe(false);
    expect(h.creadas).toHaveLength(0);
  });

  it('si la propuesta ya no está abierta, el reintento guarda en esa lo que no se guardó, sin tocar la de la pantalla', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    h.cortar = '500';
    sacar('p1');
    await V.scGuardarYa();
    const reintentar = reintentarDeLaBarra();
    h.cortar = null;
    abrir(propuesta(2, ['p3']));
    await V.scGuardarYa();
    expect(h.base.get(1).seleccion).toEqual(['p1', 'p2']);   // lo que falló sigue sin guardar
    expect((await reintentar()).ok).toBe(true);
    expect(h.base.get(1).seleccion).toEqual(['p2']);
    expect(h.base.get(2).seleccion).toEqual(['p3']);
    expect(V.SC_SEL).toEqual(['p3']);
  });
});

describe('"Guardar propuesta" con una propuesta abierta', () => {
  it('con un cambio que no se pudo guardar, guarda esa (lo reintenta) y no crea otra', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    h.cortar = '500';
    sacar('p1');
    await V.scGuardarYa();
    h.cortar = null;
    await guardar();
    expect(h.creadas).toHaveLength(0);
    expect(h.base.get(1).seleccion).toEqual(['p2']);
    expect(V.scSinGuardar()).toBe(false);
    expect(nota()).toMatch(/^<b>Guardada\.<\/b>/);
    expect(nota()).toContain('<b>Limpiar</b>');
  });

  it('si vuelve a fallar, no crea otra y la nota dice que no quedó guardada', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    h.cortar = '500';
    sacar('p1');
    await V.scGuardarYa();
    await guardar();
    expect(h.creadas).toHaveLength(0);
    expect(V.scSinGuardar()).toBe(true);
    expect(nota()).toContain('La propuesta no quedó guardada.');
  });

  it('con un cambio esperando el segundo del autoguardado, lo guarda al tiro en la misma', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    sacar('p1');
    expect(V.scGuardadoProgramado()).toBe(true);
    await guardar();
    expect(h.creadas).toHaveLength(0);
    expect(h.base.get(1).seleccion).toEqual(['p2']);
    expect(V.scGuardadoProgramado()).toBe(false);
  });

  it('sin nada pendiente tampoco crea otra igual', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    await V.scGuardarYa();
    await guardar();
    expect(h.creadas).toHaveLength(0);
  });

  it('en conflicto (alguien más la editó) crea una propuesta nueva con lo tuyo, y la nota lo dice', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    h.base.get(1).version = 5;                 // otra persona guardó entretanto
    sacar('p1');
    await V.scGuardarYa();
    await guardar();
    expect(h.creadas).toHaveLength(1);
    expect(h.creadas[0][0].seleccion).toEqual(['p2']);
    expect(nota()).toContain('propuesta nueva');
  });

  it('sin propuesta abierta, crea una nueva, como siempre', async () => {
    abrir(propuesta(1, ['p1', 'p2']));
    await V.scGuardarYa();
    h.fijos.get('scLimpiar').onclick();
    h.P.forEach(p => { p.cuentas = []; });      // lo que lee "Proponer creadores"
    V.scProponer();
    expect(V.SC_SEL.length).toBeGreaterThan(0);
    await guardar();
    expect(h.creadas).toHaveLength(1);
    expect(nota()).toContain('<b>Guardada</b> a tu nombre.');
  });
});

describe('S83: el lote en Scouting', () => {
  const quitarLote = ids => h.barras.scLote.propias.sacar.hacer(ids);
  const sumarLote = ids => h.barras.scSugLote.propias.sumar.hacer(ids);
  it('la barra de la propuesta trae Quitar, Agregar a campaña, Etiquetar y Excel; la de sugerencias, Agregar', () => {
    expect(h.barras.scLote.acciones).toEqual(['sacar', 'campana', 'etiqueta', 'excel']);
    expect(h.barras.scLote.propias.sacar.texto).toBe('Quitar de la propuesta');
    expect(h.barras.scSugLote.acciones).toEqual(['sumar']);
    expect(h.barras.scSugLote.propias.sumar.texto).toBe('Agregar a la propuesta');
  });
  it('quitar varios de la propuesta dice cuántos, y Deshacer los vuelve a poner donde estaban', async () => {
    abrir(propuesta(1, ['p1', 'p2', 'p3']));
    const r = await quitarLote(['p1', 'p3']);
    expect(V.SC_SEL).toEqual(['p2']);
    expect(r).toMatchObject({ ok: true, n: 2, accion: 'quitar-de-propuesta', texto: '2 quitados de «Cliente 1»' });
    expect(await r.deshacer()).toBe(true);
    expect(V.SC_SEL).toEqual(['p1', 'p2', 'p3']);
  });
  it('Deshacer con otra propuesta abierta vuelve a la de origen, con su versión', async () => {
    abrir(propuesta(1, ['p1', 'p2', 'p3']));
    const r = await quitarLote(['p2']);
    abrir(propuesta(2, ['p3']));
    await V.scGuardarYa();
    expect(h.base.get(1).seleccion).toEqual(['p1', 'p3']);
    expect(await r.deshacer()).toBe(true);
    expect(h.base.get(1).seleccion).toEqual(['p1', 'p2', 'p3']);
    expect(V.SC_SEL).toEqual(['p3']);
  });
  it('agregar desde las sugerencias suma al final solo a los nuevos; Deshacer saca solo a esos', async () => {
    abrir(propuesta(1, ['p1']));
    const r = await sumarLote(['p1', 'p2', 'p3']);
    expect(V.SC_SEL).toEqual(['p1', 'p2', 'p3']);
    expect(r).toMatchObject({ ok: true, n: 2, texto: '2 agregados a «Cliente 1»; 1 ya estaba' });
    expect(await r.deshacer()).toBe(true);
    expect(V.SC_SEL).toEqual(['p1']);
  });
  it('abrir otra propuesta suelta lo elegido', () => {
    const antes = h.limpiadas;
    abrir(propuesta(3, ['p1']));
    expect(h.limpiadas).toBeGreaterThan(antes);
  });
});

// Auditoría (vistas D2): la paleta, favoritos, Equipo y Mi día abren una propuesta por su id con la misma función.
describe('abrirPropuestaPorId', () => {
  it('va a Scouting y abre la propuesta, venga el id en texto o en número', async () => {
    const x = propuesta(7, ['p1']);
    h.base.set(7, { ...x, seleccion: [...x.seleccion] });
    V.scPropuestas().push(x);
    h.irA.length = 0;
    await V.abrirPropuestaPorId('7');
    expect(h.irA).toEqual(['scout']);
    expect(V.scActual()).toBe(x);
    await V.abrirPropuestaPorId(7);
    expect(h.irA).toEqual(['scout', 'scout']);
    V.scPropuestas().splice(V.scPropuestas().indexOf(x), 1);
  });

  it('si la propuesta ya no está, igual va a Scouting y no abre otra', async () => {
    const antes = V.scActual();
    h.irA.length = 0;
    await V.abrirPropuestaPorId('no-existe');
    expect(h.irA).toEqual(['scout']);
    expect(V.scActual()).toBe(antes);
  });
});

// Auditoría (vistas D9): las listas de Comuna y Contenido, con su conteo, en Creadores y en Scouting.
describe('opcionesConConteo', () => {
  it('cuenta cada valor de la base, el que más tiene primero; los empates, como diga el desempate', () => {
    h.P = [['p1', 'Ñuñoa'], ['p2', 'Arica'], ['p3', 'Ñuñoa'], ['p4', 'Calama'], ['p5', null]].map(([id, comuna]) => ({ ...persona(id), comuna }));
    const op = (k, n) => `<option value="${k}">${k} (${n})</option>`;
    expect(V.opcionesConConteo(p => p.comuna, 'Cualquiera'))
      .toBe(`<option value="">Cualquiera</option>${op('Ñuñoa', 2)}${op('Arica', 1)}${op('Calama', 1)}`);
    expect(V.opcionesConConteo(p => p.comuna, 'Todas', (a, b) => b.localeCompare(a, 'es')))
      .toBe(`<option value="">Todas</option>${op('Ñuñoa', 2)}${op('Calama', 1)}${op('Arica', 1)}`);
  });
});

describe('las filas de un creador', () => {
  it('en la propuesta y en "Otros que calzan" llevan las mismas celdas (la propuesta suma el "−")', () => {
    h.P[0].nom = 'Nombre Ficticio'; h.P[2].ficha_envio = true;
    abrir(propuesta(1, ['p1', 'p2']));
    V.scPintar();
    const filas = html => [...String(html).matchAll(/<tr[^>]*data-sel-id="(\w+)"[^>]*>([\s\S]*?)<\/tr>/g)]
      .map(m => [m[1], m[2].replace(/\s+/g, ' ').trim()]);
    const propia = filas(h.fijos.get('scSalida').innerHTML), otros = filas(h.fijos.get('scSug').innerHTML);
    expect(propia.map(f => f[0])).toEqual(['p1', 'p2']);
    expect(otros.map(f => f[0])).toEqual(['p3']);
    expect(propia[0][1]).toContain('<span class="av">FI</span><button class="lnk" data-accion="ficha" data-id="p1">' +
      '<b>ficticia_p1</b></button> <br><span style="color:var(--ink3);font-size:11.5px">Nombre Ficticio</span></td>');
    expect(propia[1][1]).toContain('<td><span class="trchip bronce">Nano</span></td> <td class="r">1.000</td>');
    expect(propia[1][1]).toContain('<span class="e w">falta ficha</span></td> <td><button class="addb quitar" data-scq="p2"');
    expect(otros[0][1]).toContain('<td><span class="e g">listo</span></td><td></td>');
    // las mismas celdas, salvo la última (el "−" de la propuesta, vacía en las sugerencias)
    const celdas = (f, id) => f[1].replace(/<td>(<button class="addb[^]*?)?<\/td>$/, '').trim().replaceAll(id, 'X');
    expect(celdas(otros[0], 'p3')).toBe(celdas(propia[1], 'p2').replace('e w">falta ficha', 'e g">listo'));
  });
});
