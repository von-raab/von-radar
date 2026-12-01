// Campañas y Crear campaña (vistas/campanas.js) sin navegador: el DOM es de mentira (un objeto por id, con lo que la
// vista toca) y los vecinos (la vista de la campaña, el alta, las alertas), de mentira. Todo sintético.
// Es la red de resguardo para partir el archivo (orden-archivos, 2026-11-30): lo que pinta y lo que deja en memoria
// queda fijado acá con lo que hacía antes de partirlo.
import { describe, test, expect, vi, beforeAll, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ els: new Map(), P: [], PID: new Map(), campanas: [], sonidos: [], irA: [], avisos: [],
  editar: [], cambiadas: [], creadas: [], foco: null, vistas: [] }));
const el = id => {
  if (!h.els.has(id)) {
    const attrs = new Map();
    h.els.set(id, { id, innerHTML: '', value: '', textContent: '', hidden: false, checked: false, min: '', htmlFor: '',
      dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener() {}, focus() { h.foco = id; }, scrollIntoView() { h.vistas.push(id); },
      querySelector: () => null, querySelectorAll: () => [],
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: k => attrs.get(k) ?? null,
      removeAttribute: k => attrs.delete(k), toggleAttribute: (k, on) => { if (on) attrs.set(k, ''); else attrs.delete(k); },
      hasAttribute: k => attrs.has(k) });
  }
  return h.els.get(id);
};
vi.mock('../ui/dom.js', () => ({ $: id => el(id) }));
vi.mock('../ui/sonido.js', () => ({ SON: false, sfx: s => { h.sonidos.push(s); } }));
vi.mock('../ui/navegacion.js', () => ({ irA: async v => { h.irA.push(v); } }));
vi.mock('../ui/cargar.js', () => ({ cargar: async (_m, f) => f() }));
vi.mock('../ui/avisos.js', () => ({ avisar: t => { h.avisos.push(t); } }));
vi.mock('../ui/guardado.js', () => ({ guardando: p => p.then(valor => ({ ok: true, valor }), error => ({ ok: false, error })),
  conPausa: f => ({ programar: f }) }));
vi.mock('../ui/combobox.js', () => ({ combobox: () => ({ opciones() {}, input: { placeholder: '', setAttribute() {}, focus() {} } }) }));
vi.mock('../app/estado.js', () => ({
  get P() { return h.P; }, get PID() { return h.PID; }, M: { n_cuentas: 3 }, BENCH: { n_posts: 10, campana_base: 'base' },
  CFG: { emv_imp: 2, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5 },
  CFG_DEF: { emv_imp: 2, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5 },
  T: { pers: { a: ['divertida'], b: ['divertida', 'seria'] }, plan: [] },
  erRank: p => p.er || 0, cpsAgregar: async c => { h.creadas.push(c); return { ok: true }; }, cpsCambiar: c => { h.cambiadas.push(c); },
  estadoCamp: c => c.estado, todasCampanas: () => h.campanas,
}));
vi.mock('../datos/actividad.js', () => ({ registrar: () => {} }));
vi.mock('../ui/fechas.js', async orig => ({ ...(await orig()), hoyISO: () => '2026-11-15' }));
vi.mock('../datos/trabajo.js', () => ({ crearCampanaCreadores: async () => [], crearPasos: async () => [],
  editarCampana: async (id, cambios, version) => { h.editar.push({ id, cambios, version }); return { id, ...cambios, version: version + 1 }; } }));
vi.mock('./creadores.js', () => ({ ciudadesTop: ['Santiago', 'Valparaíso'] }));
vi.mock('./alta-editor.js', () => ({ abrirAlta: () => {}, abrirEditor: () => {}, persDe: id => h.P.find(p => p.id === id)?.pers || [] }));
vi.mock('./formulas.js', () => ({ formCalc: (k, v) => Object.values(v).reduce((a, x) => a * (Number(x) || 1), 1) }));
vi.mock('./alertas.js', () => ({ pintarCalendarioCamps: () => {}, sumarPasos: () => {} }));
vi.mock('./campana.js', () => ({ ponerEnMarcha: async (_q, f) => f(() => {}), abrirCampanaVista: async () => {} }));
vi.mock('./referencia.js', () => ({ referenciaDe: g => `Referencia de alcance: ${g.length}`, notaReferencia: g => `<p>ref ${g.length}</p>` }));

const persona = (id, u, o = {}) => ({ id, u, nom: `Nombre ${u}`, ini: u.slice(0, 2).toUpperCase(), tier: 'micro', tramo: 'micro',
  seg: 20000, er: 0.04, muj: 0.6, redes: ['INSTA'], cuentas: [{ red: 'INSTA', u, seg: 20000 }], ciudades: [['Santiago', 1]], ...o });
let V;
beforeAll(async () => {
  vi.stubGlobal('document', { body: { appendChild() {} }, createElement: () => ({ style: {}, setAttribute() {} }) });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('CSS', { escape: s => s });
  V = await import('./campanas.js');
});
beforeEach(() => {
  h.els.clear(); h.sonidos.length = 0; h.irA.length = 0; h.avisos.length = 0; h.editar.length = 0; h.cambiadas.length = 0;
  h.P.length = 0; h.PID.clear(); h.campanas.length = 0; h.creadas.length = 0; h.foco = null; h.vistas.length = 0;
  V.SEL.clear(); V.INV.clear();
  [persona('a', 'ana', { er: 0.05 }), persona('b', 'beto', { ficha_envio: true, activado: true }),
    persona('c', 'cata', { redes: ['TIK_TOK'], cuentas: [{ red: 'TIK_TOK', u: 'cata', seg: 5000 }], seg: 5000, er: 0.02 })]
    .forEach(p => { h.P.push(p); h.PID.set(p.id, p); });
  el('cPiezas').value = '2';
});

describe('la lista de Campañas', () => {
  test('pinta la cuenta, los filtros y una tarjeta por campaña', () => {
    h.campanas.push(
      { id: 'c1', nombre: 'Verano', cliente: 'Marca', tipo: 'campana', estado: 'activa', desde: '2026-11-01', hasta: '2026-11-30',
        redes: 'Instagram', origen: 'radar' },
      { id: 'p1', nombre: 'Pool', tipo: 'pool', estado: 'pool', influencers: 4, activos: null, piezas: 0, impresiones: 0, emv: 0 });
    h.P[0].hist = [{ cid: 'c1', c: 'Verano', pub: 2 }];
    V.pintarCamps();
    expect(el('cpsSub').textContent).toBe('1 sin terminar · 0 terminadas · 1 pool · 2 en total');
    expect(el('cpsFiltros').innerHTML).toContain('data-f=');
    const lista = el('cpsLista').innerHTML.replace(/\s+/g, ' ');
    expect(lista).toContain('data-camp="c1"');
    expect(lista).toContain('armada en el Radar');
    expect(lista).toContain('<b>1</b><span>invitado</span>');
    expect(lista).toContain('<b>4</b><span>creadores</span>');
    expect(el('pieCamps').innerHTML).toContain('Clic en una campaña abre su vista');
  });
  // UX-13 y UX-14 (S117): cada campaña con la palabra de su estado (la del Home: ESTADO_LBL de calculo/campanas.js) y
  // sus fechas con fechaTxt, como en su vista ("1 de noviembre al 30 de noviembre"), no "2026-11-01 al 2026-11-30".
  test('UX-13 y UX-14: el estado dice lo mismo que en el Home y las fechas van con fechaTxt', async () => {
    const { ESTADO_LBL, estadoEnLista } = await import('../calculo/campanas.js');
    const camps = [
      { id: 'e', nombre: 'En curso', tipo: 'campana', estado: 'activa', desde: '2026-11-01', hasta: '2026-11-30', origen: 'radar' },
      { id: 'b', nombre: 'Borrador', tipo: 'campana', estado: 'activa', desde: '2026-12-01', hasta: '2026-12-20', origen: 'radar' },
      { id: 't', nombre: 'Terminada', tipo: 'campana', estado: 'fin', desde: '2026-10-01', hasta: '2026-10-31', origen: 'base' },
      { id: 'x', nombre: 'Cerrada', tipo: 'campana', estado: 'fin', desde: '2026-11-01', hasta: '2026-11-30', cerrada: true, origen: 'radar' },
      { id: 'p', nombre: 'Pool', tipo: 'pool_scouting', estado: 'pool', influencers: 1 }];
    h.campanas.push(...camps);
    V.pintarCamps();
    const lista = el('cpsLista').innerHTML.replace(/\s+/g, ' ');
    const chips = [...lista.matchAll(/<span class="cpest ([a-z_]+)">([^<]+)<\/span>/g)].map(m => [m[1], m[2]])
      .filter(([, t]) => t !== 'armada en el Radar');
    expect(chips).toEqual([['en_curso', 'En curso'], ['borrador', 'Borrador'], ['terminada', 'Terminada'],
      ['cerrada', 'Cerrada'], ['pool', 'Pool de scouting']]);
    expect(chips.map(([, t]) => t)).toEqual(camps.map(c => ESTADO_LBL[estadoEnLista(c, '2026-11-15')]));
    expect(lista).toContain('1 de noviembre al 30 de noviembre');
    expect(lista).not.toMatch(/2026-\d\d-\d\d/);
    expect(el('pieCamps').innerHTML).not.toMatch(/activa|finalizada/i);
  });
});

describe('Crear campaña', () => {
  test('las sugerencias: quien calza con las plataformas del brief, ordenado por engagement', () => {
    el('fTramo').value = ''; el('fEr').value = ''; el('fEstado').value = ''; el('fBusca').value = '';
    V.pintarSug();
    expect(el('sugC').textContent).toBe('3 calzan · mostrando 3 ordenados por engagement');
    const sug = el('sug').innerHTML;
    expect([...sug.matchAll(/data-add="(\w)"/g)].map(m => m[1])).toEqual(['a', 'b', 'c']);
    expect(el('pieCamp').innerHTML).toContain('Referencia de alcance: 0');
  });

  test('agregar a alguien lo deja en SEL e INV, con sus piezas, y la tabla de invitados lo muestra', () => {
    expect(V.agregarInvitado('a', null, false)).toBe(true);
    expect(V.agregarInvitado('a', null, false)).toBe(false);
    expect(V.SEL.get('a')).toBe(2);
    expect(V.INV.get('a')).toMatchObject({ redes_seguir: ['INSTA'], canje: null });
    V.pintarSel();
    expect(el('selC').textContent).toBe('1 creadores');
    expect(el('selBody').innerHTML).toContain('data-del="a"');
    expect(el('selBody').innerHTML).toContain('data-pz="a"');
  });

  test('proyectar usa los elegidos y la configuración', () => {
    V.agregarInvitado('a', null, false);
    V.agregarInvitado('b', null, false);
    const r = V.proyectar();
    expect(r.n).toBe(2);
    expect(r.act).toBe(0.5);
  });
});

describe('Editar campaña y el brief copiable', () => {
  const camp = () => ({ id: 'c1', nombre: 'Verano', cliente: 'Marca', version: 3, desde: '2026-11-01', hasta: '2026-11-30',
    plataformas: ['INSTA'], formatos: ['Reel'], keywords: ['sol'], dos: ['Sonreír'], donts: [], cuentas_marca: ['marca'],
    variantes: [], aprobacion: true });

  test('editar pone lo de la campaña en el brief; terminar devuelve lo que había', async () => {
    el('cNom').value = 'Borrador';
    await V.editarBriefDeCampana(camp());
    expect(el('cNom').value).toBe('Verano');
    expect(el('cCli').value).toBe('Marca');
    expect(el('cAprob').checked).toBe(true);
    expect(el('cTit').textContent).toBe('Editar campaña');
    expect([...V.BRIEF.formatos]).toEqual(['Reel']);
    expect(V.BRIEF.keywords).toEqual(['sol']);
    expect(h.irA).toEqual(['camp']);
    V.terminarEdicion();
    expect(el('cNom').value).toBe('Borrador');
    expect(el('cTit').textContent).toBe('Crear campaña');
  });

  test('el texto de "Copiar el brief" sale de la campaña guardada', () => {
    h.P[0].hist = [{ cid: 'c1', c: 'Verano', pub: 2, redes_seguir: ['INSTA'], piezas_por_formato: { Reel: 2 }, canje: 30000 }];
    h.P[1].hist = [{ cid: 'c1', c: 'Verano', pub: 1, estado: 'rechazo' }];
    const t = V.briefDeCampana(camp());
    expect(t.split('\n').slice(0, 9)).toEqual([
      'CAMPAÑA: Verano', 'Cliente: Marca', 'Código: c1',
      expect.stringMatching(/^Periodo de tracking: .* \(2026-11-01 al 2026-11-30\)$/),
      'Plataformas: Instagram', 'Formatos: Reel', 'Keywords: sol', 'Piezas por creador: 2', '']);
    expect(t).toContain('INVITADOS (1)');
    expect(t).toMatch(/ {2}ana · .* · sigue Instagram · 2 Reel · canje /);
    expect(t).toContain('QUÉ SÍ\n  - Sonreír');
    expect(t).toContain('PROYECCIÓN\n  Referencia de alcance: 1');
    expect(t).toContain('FICHAS\n  0 con RUT y dirección · 1 por capturar');
  });
});

// COD-6 (S117): crear y editar validaban el brief cada uno a su manera y ya no decían lo mismo: al crear, un nombre
// vacío pasaba a "Campaña sin nombre"; al editar, se rechazaba. Un solo leerBrief() (campanas/brief.js) para los dos,
// y el nombre vacío no se acepta en ninguno. UX-16: "Crear campaña" sin creadores avisa (role="alert") y lleva al
// paso 2 ("A quién invitamos"), con el foco en "Pega una lista de cuentas".
describe('COD-6 y UX-16: un solo leerBrief, y Crear campaña sin creadores', () => {
  const llenar = (o = {}) => Object.entries({ cNom: 'Verano', cCli: 'Marca', cDesde: '2026-11-01', cHasta: '2026-11-30',
    cDos: '', cDonts: '', cMarca: '', cVar: '', ...o }).forEach(([k, v]) => { el(k).value = v; });

  test('leerBrief rechaza el nombre vacío (también solo espacios) y con todo bien lo devuelve', () => {
    llenar({ cNom: '   ' });
    expect(V.leerBrief()).toMatchObject({ ok: false, error: 'Escribe el nombre de la campaña.', campo: el('cNom') });
    llenar();
    expect(V.leerBrief()).toMatchObject({ ok: true, nombre: 'Verano', cliente: 'Marca', desde: '2026-11-01', hasta: '2026-11-30' });
    llenar({ cCli: '' });
    expect(V.leerBrief()).toMatchObject({ ok: true, cliente: 'Sin cliente' });
  });

  test('al crear, sin nombre no se crea nada: el aviso lo dice y el foco va al nombre', async () => {
    llenar({ cNom: '' });
    V.agregarInvitado('a', null, false);
    await V.crearCampana();
    expect(el('briefAviso').innerHTML).toBe('Escribe el nombre de la campaña.');
    expect(el('cNom').getAttribute('aria-invalid')).toBe('true');
    expect(el('cNom').getAttribute('aria-describedby')).toBe('briefAviso');
    expect(h.foco).toBe('cNom');
    expect(h.creadas).toEqual([]);
  });

  test('al editar, lo mismo: sin nombre no se guarda', async () => {
    await V.editarBriefDeCampana({ id: 'c1', nombre: 'Verano', cliente: 'Marca', version: 3, desde: '2026-11-01',
      hasta: '2026-11-30', plataformas: ['INSTA'] });
    el('cNom').value = '';
    await V.guardarEdicion();
    expect(el('briefAviso').innerHTML).toBe('Escribe el nombre de la campaña.');
    expect(h.foco).toBe('cNom');
    expect(h.editar).toEqual([]);
    V.terminarEdicion();
  });

  test('UX-16: sin creadores avisa con role="alert" y lleva al paso 2', async () => {
    llenar();
    await V.crearCampana();
    expect(el('invitarAviso').hidden).toBe(false);
    expect(el('invitarAviso').textContent).toMatch(/^Agrega al menos un creador/);
    expect(h.vistas).toContain('pasoInvitar');
    expect(h.foco).toBe('pegaIn');
    expect(h.creadas).toEqual([]);
    // con alguien en la lista, el aviso se va
    V.agregarInvitado('a', null, true);
    expect(el('invitarAviso').hidden).toBe(true);
  });
});
