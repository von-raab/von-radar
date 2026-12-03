// El estado compartido del Radar: lo que leen y cambian varias vistas. Hasta S14 vivía suelto en
// main.js; desde S14 está acá, con exportaciones explícitas. Ver "Estructura" en CLAUDE.md.
//
// El patrón, para las vistas que se sigan sacando de main.js (S15):
// - Cada cosa se exporta con su nombre y se importa con ese mismo nombre, sin `as`: el puente de
//   pruebas la busca por su nombre, y lo que usan los E2E también lo importa main.js. Nada se
//   cuelga de `window`.
// - Los objetos (P, PID, CFG, F) se cambian por dentro: P.push(…), F.q = …, CFG.er_tope = …. Un módulo no puede reasignar lo que importa, así que para reemplazar un
//   valor entero se llama a la función de acá que lo hace (cfgRestablecer, invalidarFitER), y
//   una persona nueva entra con agregarPersona, que la suma también al índice PID.
// - Desde S19 el trabajo del equipo (campañas armadas acá, propuestas, ediciones…) llega de la base
//   en `T` y se guarda con datos/trabajo.js. Desde S20 la configuración del equipo (CFG, fórmulas,
//   noticias, la lista del equipo) llega en `CONF` y se guarda con configGuardar (solo un admin).
// - Al importarse, este módulo arma el estado con los datos y lo guardado; no toca la página.
//   Desde S18 los datos vienen de Supabase: arranque.js los carga después del login, los deja en
//   datos/memoria.js y recién ahí importa main.js (y con él este módulo). Por eso acá ya están.
//   Lo que pinta o engancha listeners va en el montar…() de cada vista, y main.js los llama en
//   el orden en que corría ese código cuando todo estaba en main.js.
import { datosCargados, miembroActual, filasActuales, anotarFilas } from '../datos/memoria.js';
import { crearCampanas } from '../datos/trabajo.js';
import { campanaDeFila, contactoDe, banderasDe } from '../datos/adaptador.js';
import { guardarConfig } from '../datos/config.js';
import { guardando } from '../ui/guardado.js';
import { hoyISO } from '../ui/fechas.js';
import { agruparPersonas, erDudosoDe, fundirHist, TIER } from '../calculo/personas.js';
import { erOkDe } from '../calculo/engagement.js';
// fitER se importa con otro nombre: acá fitER() es la versión con caché sobre P y CFG.
import { fitER as fitERde } from '../calculo/estadistica.js';
import { alcanceEsperado } from '../calculo/proyeccion.js';
import { refTramoDe } from '../calculo/referencia.js';
import { DIAS_MIDIA_DEF, DIAS_MIDIA_RANGO } from '../calculo/midia.js';
import { DIAS_GRACIA_DEF, DIAS_GRACIA_RANGO, DIVULGACION_DEF, divulgacionDe } from '../calculo/cruce.js';

// D son los datos tal como los armó la capa de datos (datos/adaptador.js), con la forma del JSON de
// antes: {meta, personas}. Las personas ya llegan fusionadas (la base guarda una por creador).
export const D = datosCargados();
export const M = D.meta, BENCH = M.bench;
// El trabajo del equipo tal como lo dejó la base al cargar (datos/adaptador.js, trabajoDe). Las vistas
// lo cambian por dentro al guardar, así que siempre muestra lo último de esta sesión.
export const T = D.trabajo || { ediciones: {}, firmas: {}, pers: {}, aud: {}, campanas: [], propuestas: [], responsables: [], plan: [],
  recordatorios: [], favoritos: [], avisos: [] };
// S81 responsables, S87 piezas comprometidas, S89 recordatorios, S91 favoritos y S92 avisos sin leer: una copia vieja,
// un test o una base sin la tabla pueden no traerlos.
for (const k of ['responsables', 'plan', 'recordatorios', 'favoritos', 'avisos']) if (!Array.isArray(T[k])) T[k] = [];
// Quién usa el Radar (su id es el de auth.uid(): el mismo que la base pone como autor).
export const YO = miembroActual() || { email: '', rol: 'equipo', nombre: null };
// Solo un admin guarda la configuración del equipo. La UI lo usa para no ofrecer lo que la RLS rechazaría.
export const esAdmin = () => YO.rol === 'admin';

// La configuración del equipo tal como llegó de config_equipo (S20): uno para todos. `version` es la leída: guardar
// la exige, y cada guardado la deja al día. CFG, las fórmulas (vistas/mas.js) y las noticias (vistas/home.js) salen
// de acá.
export const CONF = Object.assign({ cfg: {}, formulas: {}, noticias: [], equipo: [], version: null }, D.config || {});
// Los guardados van en fila: así cada uno usa la versión que dejó el anterior y dos seguidos no chocan.
/** @type {Promise<unknown>} */
let confCola = Promise.resolve();
/**
 * Guarda columnas de config_equipo (solo un admin) y lo muestra en el indicador de guardado.
 * @param {{cfg?: any, formulas?: any, noticias?: any[], equipo?: any[]}} cambios
 * @param {string} [que] qué se guarda, dicho para la persona
 * @returns {Promise<import('../ui/guardado.js').Resultado>}
 */
export const configGuardar = (cambios, que = 'la configuración') => {
  const p = confCola.then(() => guardarConfig(cambios, CONF.version))
    .then(f => {
      CONF.version = f.version; Object.assign(CONF, cambios);
      // S62: la fila cruda también (config_equipo no se escucha en vivo): si un cambio ajeno rearma el estado desde
      // las filas, sigue lo guardado con su versión y el próximo guardado no choca consigo mismo.
      if (filasActuales()?.config_equipo?.length) anotarFilas('config_equipo', [{ ...cambios, version: f.version }], []);
      return f;
    });
  confCola = p.catch(() => {});
  return guardando(p, que);
};

/* ================= UNA PERSONA, UNA PLANTILLA =================
   Las plantillas de un mismo usuario se juntan al cargar (agruparPersonas, en
   calculo/personas.js) antes de que el resto del código las vea. */
const agrupar = personas => {
  // Con el tope de engagement del equipo (S63): una fundida con una pieza viral queda "a revisar" con el de CFG.
  const out = agruparPersonas(personas, CFG.er_tope);
  M.n_personas = out.length;
  M.n_cuentas = out.reduce((a, p) => a + p.cuentas.length, 0);
  M.n_medidos = out.filter(p => !p.sc).length;
  M.n_scouting = out.filter(p => p.sc).length;
  return out;
};
// Sin datos de audiencia devuelve null (la carta muestra "—"); 0 solo cuando hay países y Chile no está.
const pctPais = (p,iso) => { if (!(p.paises||[]).length) return null;
  const h = p.paises.find(x => x && x[0] === iso); return h ? (h[1]||0) : 0; };

/* ---------- configuración de valores (la del equipo: config_equipo, la cambia un admin) ---------- */
// Los valores medidos salen del benchmark de la carga: cuando llega una carga nueva (S45, S47) se rearman por dentro.
const cfgMedida = () => ({
  emv_imp:        BENCH.emv_imp,
  imp_seg_INSTA:  BENCH.imp_seg_INSTA,
  imp_seg_TIK_TOK:BENCH.imp_seg_TIK_TOK,
  activacion:     BENCH.activacion,
  costo_creador:  0,
  costo_producto: 0,
  er_tope:        0.25,
  // S88: los días de "Mi día" (calculo/midia.js): sin respuesta del cliente, entrega estimada y espera de publicación
  ...DIAS_MIDIA_DEF,
  // S94: los días de gracia para publicar (el cruce con el export: "vencida sin post")
  dias_gracia_post: DIAS_GRACIA_DEF,
});
export const CFG_DEF = cfgMedida();
// Se guarda solo lo que difiere del valor medido: si una carga nueva cambia el medido, lo que nadie tocó lo sigue.
// 2026-11-18: más los ajustes de la referencia por tamaño (ref_tramo, calculo/referencia.js), si hay alguno: guardar
// los valores generales no los borra.
const cfgCambios = () => {
  /** @type {Record<string, any>} */
  const c = Object.fromEntries(Object.keys(CFG_DEF)
    .filter(k => Math.abs((CFG[k] ?? 0) - (CFG_DEF[k] ?? 0)) > 1e-12).map(k => [k, CFG[k]]));
  const ref = refTramoDe(CFG.ref_tramo);
  if (Object.keys(ref).length) c.ref_tramo = ref;
  // S94: las palabras que declaran la publicidad, solo si no son las de siempre
  const div = divulgacionDe(CFG);
  if (div.join('\u001f') !== DIVULGACION_DEF.join('\u001f')) c.divulgacion = div;
  return c;
};
/** Guarda CFG en la base (solo un admin). @returns {Promise<import('../ui/guardado.js').Resultado>} */
export const cfgGuardar = () => configGuardar({ cfg: cfgCambios() }, 'la configuración');
// Rangos plausibles por constante. Fuera de ellos el valor no se guarda, y si ya estaba guardado
// (hubo un parser que convertía 48,4867 en 484.867) vuelve al medido.
const CFG_RANGO = { emv_imp:[0.5, 5000], imp_seg_INSTA:[0.001, 5], imp_seg_TIK_TOK:[0.001, 5],
  activacion:[0.01, 1], costo_creador:[0, 1e8], costo_producto:[0, 1e8], er_tope:[0.01, 5],
  ...Object.fromEntries(Object.keys(DIAS_MIDIA_DEF).map(k => [k, DIAS_MIDIA_RANGO])), dias_gracia_post: DIAS_GRACIA_RANGO };
// S88: los días de Mi día son enteros
const CFG_ENTEROS = new Set([...Object.keys(DIAS_MIDIA_DEF), 'dias_gracia_post']);
export const cfgEnRango = (k, v) => { const r = CFG_RANGO[k];
  return isFinite(v) && (!CFG_ENTEROS.has(k) || Number.isInteger(v)) && (!r || (v >= r[0] && v <= r[1])); };
// Lo guardado sobre los valores medidos. El saneo es en memoria: lo fuera de rango vuelve al medido.
const cfgDe = guardado => {
  /** @type {typeof CFG_DEF & {ref_tramo?: any, divulgacion?: any}} */
  const c = Object.assign({}, CFG_DEF);
  for (const k of Object.keys(CFG_DEF)) if (guardado?.[k] !== undefined && cfgEnRango(k, guardado[k])) c[k] = guardado[k];
  c.ref_tramo = refTramoDe(guardado?.ref_tramo);   // la referencia por tamaño (2026-11-18), solo lo ajustado y en rango
  c.divulgacion = divulgacionDe(guardado);          // S94: cómo se declara la publicidad (o las palabras de siempre)
  return c;
};
export let CFG = cfgDe(CONF.cfg);
// Las personas se arman después de CFG: la fusión usa su er_tope (S63).
export const P = agrupar(D.personas);
// Solo un admin persiste la corrección; un miembro `equipo` no puede escribir config_equipo y el intento solo
// ensuciaría la consola.
if (esAdmin() && Object.keys(CFG_DEF).some(k => CONF.cfg?.[k] !== undefined && !cfgEnRango(k, CONF.cfg[k])))
  setTimeout(cfgGuardar, 0);
// "Volver a los valores medidos" (Configuración) y la vuelta atrás de un guardado que la base no aceptó: CFG se
// reemplaza entero, y eso solo se puede hacer acá.
// "Volver a los valores medidos" también saca los ajustes por tamaño (2026-11-18).
export const cfgRestablecer = () => { CFG = Object.assign({}, CFG_DEF, { ref_tramo: {}, divulgacion: [...DIVULGACION_DEF] }); };
export const cfgVolverAGuardada = () => { CFG = cfgDe(CONF.cfg); };
// La regla de "engagement confiable" (erOkDe) vive en calculo/engagement.js.
// S63: si un admin cambia el tope, las fundidas vuelven a decidir si quedan "a revisar" con sus plantillas (D.personas).
export const recalcER = () => {
  const crudas = new Map((D.personas || []).map(x => [x.id, x]));
  P.forEach(p => {
    if (p.fundida > 1 && Array.isArray(p.ids)) {
      const g = p.ids.map(id => crudas.get(id));
      if (g.every(Boolean)) p.er_dudoso = erDudosoDe(g, CFG.er_tope);
    }
    p.erOk = erOkDe(p, CFG);
  });
};
// Los perfiles de scouting vienen sin los campos vacíos para que el archivo no pese de más:
// acá se rellenan una sola vez, y el resto del código no se entera.
const VACIO = () => ({edades:[null,null,null,null,null,null], paises:[], ciudades:[], marcas:[],
  clientes:[], hist:[], top_posts:[]});
const VACIO_CUENTA = () => ({edades:[null,null,null,null,null,null], paises:[], ciudades:[]});
// Los manuales entran a P después del barrido que completa los derivados de la base, así que
// hay que dejarlos en las mismas condiciones: campos vacíos, tier, el porcentaje de Chile y el
// engagement ya revisado. Lo usan la carga al arrancar y el botón de guardar del alta, y `completar`, con la base
// entera (el engagement lo vuelve a revisar recalcER, que corre justo después).
export const prepararPersona = p => {
  const v = VACIO();
  for (const k in v) if (p[k] === undefined) p[k] = v[k];
  p.cuentas.forEach(c => { const w = VACIO_CUENTA();
    for (const k in w) if (c[k] === undefined) c[k] = w[k]; });
  p.tier = TIER[p.tramo] || 'bronce';
  p.chl = pctPais(p, 'CL');
  p.erOk = erOkDe(p, CFG);
  return p;
};
const completar = lista => lista.forEach(prepararPersona);
completar(P);
recalcER();
export const erRank = p => (p.erOk && !p.er_decl) ? p.er : -1;

// Los filtros de la búsqueda (Creadores). Los cambian también el alta, el inventario y Kal.AI.
export const F = {q:'', red:new Set(), tramo:new Set(), flag:new Set(), orden:'seg',
           comunaSel:'', nichoSel:'',
           segDesde:null, segHasta:null,    // el rango de seguidores (S34; null = sin tope)
           // S83: "Ocultar los que ya están en «X»", filtro de la sesión: {tipo, id, nombre} o null. No se guarda.
           /** @type {{tipo: 'propuesta' | 'campana', id: string, nombre: string} | null} */ ocultarEn: null};

// ajuste tamaño→engagement de toda la base: se calcula a pedido y depende de CFG.er_tope, así
// que invalidarCachesER lo bota al guardar o restablecer la configuración
let FIT_ER;
export const fitER = () => {
  if (FIT_ER !== undefined) return FIT_ER;
  FIT_ER = fitERde(P, CFG);
  return FIT_ER;
};
// el que bota el ajuste es invalidarCachesER (vistas/audiencia.js): FIT_ER no se puede reasignar desde afuera
export const invalidarFitER = () => { FIT_ER = undefined; };
export const erEsperado = p => { const f = fitER();
  return (f && p.seg) ? Math.exp(f.a + f.b*Math.log(p.seg)) : null; };
// alcance esperado por pieza, con el benchmark de CADA red que la persona tiene (con los
// seguidores editados repartidos entre sus cuentas: segFactor, en calculo/proyeccion.js)
export const alcEsp = p => alcanceEsperado(p, CFG);

// Índice por id. Buscar con P.find recorre las 6.504 personas, y hay pantallas que lo hacen una
// vez por fila: la comparación, el brief de la campaña, las propuestas de scouting. Se mantiene
// al día cuando entra alguien nuevo — el alta manual es lo único que agrega personas en vivo.
// C3 (S108): un creador fundido entra con cada id de `p.ids`, no solo con `p.id`. Lo guardado con el id de la otra
// fila (un favorito, un recordatorio, una pieza, las etiquetas) lleva a la misma persona.
/** @param {any} p */
const idsDePersona = p => (Array.isArray(p.ids) && p.ids.length ? p.ids : [p.id]);
/** @param {Map<any, any>} indice @param {any} p */
const indexar = (indice, p) => {
  indice.set(p.id, p);
  idsDePersona(p).forEach(id => { if (!indice.has(id)) indice.set(id, p); });
};
export const PID = new Map();
// primero los ids propios: si una persona suelta tiene el id de una fila de otra fundida (no debería), manda la suya
const rearmarPID = () => { PID.clear(); P.forEach(p => PID.set(p.id, p)); P.forEach(p => indexar(PID, p)); };
rearmarPID();
// Cuántas veces cambiaron las personas desde que arrancó el Radar (una nueva, una edición): lo que
// se calcula sobre toda la base y se guarda (los universos de Estadística) lo compara para saber
// si quedó viejo.
let VERSION_P = 0;
export const versionP = () => VERSION_P;
export const personasCambiaron = () => { VERSION_P++; };
export const agregarPersona = p => { P.push(p); indexar(PID, p); personasCambiaron(); return p; };
// La vuelta atrás de un alta que la base no aceptó (S19): sale de P y del índice.
export const quitarPersona = p => {
  const i = P.indexOf(p); if (i >= 0) P.splice(i, 1);
  [p.id, ...idsDePersona(p)].forEach(id => { if (PID.get(id) === p) PID.delete(id); });
  personasCambiaron();
};
/**
 * S47: una campaña o propuesta que otra persona borró sale de las listas del trabajo al tiro, sin esperar la próxima
 * carga completa (fundirPorId). No toca las listas propias de cada vista: la de Scouting la limpia quien llama.
 * @param {'campanas' | 'propuestas'} tabla @param {any} id
 */
export const quitarDelTrabajo = (tabla, id) => {
  const listas = tabla === 'campanas' ? [T.campanas, CPS] : tabla === 'propuestas' ? [T.propuestas] : [];
  listas.forEach(l => { const i = l.findIndex(x => String(x?.id) === String(id)); if (i >= 0) l.splice(i, 1); });
};

// El registro de uso dejó de vivir acá (S20): cada evento va a la tabla `actividad` con datos/actividad.js,
// a nombre de quien entró, y Auditoría lo lee por persona.

// Las campañas: las que cargó el importador y las que se arman en el Radar (desde S19 en la base, con su
// autor). Las cuentan el Home y Campañas, y las usan Crear campaña y Reportes. La más nueva va primero.
const CPS = [...T.campanas].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
export const cpsLeer = () => CPS;
/**
 * Registra una campaña armada en el Radar: entra al tiro a la lista y se guarda en la base. Si la base no
 * la acepta, sale de la lista y el indicador de guardado dice por qué.
 * @returns {Promise<import('../ui/guardado.js').Resultado>}
 */
// Las que se están guardando recién (S62): una carga completa que llegue mientras tanto no las trae, y no se sacan.
const CPS_GUARDANDO = new Set();
export const cpsAgregar = async c => {
  CPS.unshift(c);
  CPS_GUARDANDO.add(c);
  const r = await guardando(crearCampanas([c]), 'la campaña');
  CPS_GUARDANDO.delete(c);
  if (r.ok) Object.assign(c, r.valor[0]);
  else { const i = CPS.indexOf(c); if (i >= 0) CPS.splice(i, 1); }
  return r;
};
/**
 * S68: deja en memoria una campaña recién editada o archivada (la fila que devolvió editarCampana): la misma campaña
 * (el mismo objeto, armada en el Radar o cargada) con lo de la base, y el nombre nuevo en el historial de sus
 * creadores. Devuelve la campaña, o null si no está.
 * @param {any} fila
 */
export const cpsCambiar = fila => {
  const c = CPS.find(x => x.id === fila.id) || M.campanas.find(x => x.id === fila.id);
  if (!c) return null;
  const nueva = campanaDeFila(fila);
  Object.keys(c).forEach(k => delete c[k]);
  Object.assign(c, nueva);
  P.forEach(p => (p.hist || []).forEach(h => { if (h.cid === fila.id) { h.c = nueva.nombre; h.cli = nueva.cliente; } }));
  return c;
};
// La fecha de hoy real, la de cada llamada (S62: con el Radar abierto pasada la medianoche, la que terminó ayer ya
// es finalizada). M.generado queda solo para el texto "última carga". 2026-11-18: una cerrada a mano (extra.cerrada)
// es finalizada aunque su término no haya llegado.
export const estadoCamp = c => c.tipo === 'pool_scouting' ? 'pool'
  : (c.cerrada === true || (c.hasta && c.hasta < hoyISO())) ? 'fin' : 'activa';
export const todasCampanas = () => [
  ...M.campanas.map(c => ({...c, origen:'base'})),
  ...cpsLeer().map(c => ({...c, origen:'radar'})),
];

/* ---------- S45: los datos frescos reemplazan a los de la copia local ---------- */
// El Radar pudo abrir con la copia de la última carga (sin datos de contacto). Cuando llega la carga real, todo
// lo de arriba se reemplaza por dentro: los imports de las vistas siguen apuntando a los mismos objetos (D, M, BENCH,
// T, CONF, P, PID), así que nadie tiene que volver a importarlos. Las ediciones las aplica después quien llama
// (main.js, con aplicarEdit), igual que al arrancar.
// `nuevo` puede ser el mismo objeto que `o`: el rearmado desde las filas en memoria (adaptar(filasActuales())) trae
// el mismo bench que BENCH. Se copia antes de vaciar, o se borraba entero (fallas 3 y 17 de la CI de v5).
const vaciarEn = (o, nuevo) => { const copia = { ...(nuevo || {}) }; Object.keys(o).forEach(k => delete o[k]); Object.assign(o, copia); };
// Las campañas armadas acá y las propuestas, con una carga completa: lo de la base pisa lo que había con el mismo
// id, entra lo nuevo y sale lo que la base ya no trae (S62: otra persona lo borró). Se conserva lo que todavía no
// tiene id (se está creando en esta sesión) y lo de `conservar`, que además no se pisa: la propuesta abierta, que
// puede tener cambios sin guardar (si quedó vieja, al guardar sale el aviso de "Alguien más editó esta propuesta"
// de siempre), y lo que se está guardando recién.
/** @param {any[]} lista @param {any[]} frescas @param {Set<any>} [conservar] */
export const fundirPorId = (lista, frescas, conservar = new Set()) => {
  const por = new Map(lista.filter(x => x?.id != null).map(x => [x.id, x]));
  const vienen = new Set((frescas || []).map(f => f.id));
  const nuevas = [];
  (frescas || []).forEach(f => { const x = por.get(f.id); if (!x) nuevas.push(f); else if (!conservar.has(x)) Object.assign(x, f); });
  const quedan = lista.filter(x => x?.id == null || vienen.has(x.id) || conservar.has(x));
  lista.splice(0, lista.length, ...quedan, ...nuevas);
  return lista;
};
// Lo que llega del trabajo del equipo (la carga o un cambio en vivo) se funde con lo que hay, sin pisar `conservar`
// (la propuesta abierta) ni las campañas que se están guardando, y las campañas quedan con la más reciente primero.
const fundirTrabajo = (t, conservar) => {
  fundirPorId(T.campanas, t.campanas);
  fundirPorId(T.propuestas, t.propuestas, conservar);
  fundirPorId(T.responsables, t.responsables);
  fundirPorId(T.plan, t.plan);
  fundirPorId(T.recordatorios, t.recordatorios || []);
  fundirPorId(CPS, t.campanas, CPS_GUARDANDO);
  CPS.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
};
/** @param {{meta: any, personas: any[], trabajo?: any, config?: any}} nuevos @param {Set<any>} [conservar] */
export const reemplazarDatos = (nuevos, conservar = new Set()) => {
  const meta = nuevos.meta || {};
  vaciarEn(BENCH, meta.bench);
  vaciarEn(M, { ...meta, bench: BENCH });
  const t = nuevos.trabajo || {};
  ['ediciones', 'firmas', 'pers', 'aud'].forEach(k => vaciarEn(T[k], t[k]));
  fundirTrabajo(t, conservar);
  // S91: los favoritos no tienen id (su clave es tipo y ref) y no cambian en vivo: la carga los deja tal cual
  T.favoritos.splice(0, T.favoritos.length, ...(t.favoritos || []));
  // S92: los avisos sin leer, tal cual los trae la carga (lo que llega en vivo lo pone al día vistas/bandeja.js)
  T.avisos.splice(0, T.avisos.length, ...(t.avisos || []));
  Object.assign(CONF, nuevos.config || {});
  D.personas = nuevos.personas; D.meta = M; D.trabajo = T; D.config = CONF;
  Object.assign(CFG_DEF, cfgMedida());
  CFG = cfgDe(CONF.cfg);
  const nuevasP = agrupar(D.personas);
  completar(nuevasP);
  P.splice(0, P.length, ...nuevasP);
  rearmarPID();
  invalidarFitER();
  recalcER();
  personasCambiaron();
};

/**
 * Mejoras después de la v4 (contactos a pedido): la fila completa de `contactos` de unos ids llegó (la ficha o el
 * editor la pidieron; ya está en las filas en memoria, anotarContactos de datos/memoria.js). Se pone en las personas de
 * P que la usan, sin rearmar a nadie más: el contacto de cada una sale como en la carga (contactoDe de
 * datos/adaptador.js) y, en una fundida, juntando el de sus plantillas con la base primero (como fundirPersonas). Si
 * la persona tiene algo editado, lo de la base va a la copia de lo original (`_orig`) y quien llama corre aplicarEdit
 * (vistas/alta-editor.js), que vuelve a poner lo editado encima. Revisión 2026-12-03: también `ficha_envio` y
 * `tiene_email` (banderasDe de datos/adaptador.js: con algo corregido mandan los datos de `contactos`; sin corrección,
 * la planilla; en una fundida, la mayor, como fundirPersonas). Devuelve las personas tocadas.
 * @param {string[]} ids
 * @returns {any[]}
 */
export const ponerContactos = ids => {
  const filas = filasActuales();
  if (!filas) return [];
  const idsDe = p => (p.fundida > 1 && Array.isArray(p.ids) ? p.ids : [p.id]).map(String);
  const quiere = new Set((ids || []).map(String));
  const tocadas = P.filter(p => idsDe(p).some(id => quiere.has(id)));
  if (!tocadas.length) return [];
  const necesito = new Set(tocadas.flatMap(idsDe));
  const personaPor = new Map((filas.personas || []).filter(f => necesito.has(String(f.id))).map(f => [String(f.id), f]));
  const contactoPor = new Map((filas.contactos || []).filter(k => necesito.has(String(k.persona_id)))
    .map(k => [String(k.persona_id), k]));
  tocadas.forEach(p => {
    const ids = idsDe(p);
    const dest = p._orig || p;
    dest.contacto = Object.assign({}, ...[...ids].reverse().map(id => contactoDe(contactoPor.get(id), personaPor.get(id))));
    const banderas = ids.map(id => banderasDe(contactoPor.get(id)));
    if (banderas.some(Boolean)) {
      for (const k of ['ficha_envio', 'tiene_email'])
        dest[k] = Math.max(...banderas.map((b, i) => (b ? b[k] : (personaPor.get(ids[i])?.extra?.[k] ? 1 : 0))));
    }
  });
  personasCambiaron();
  return tocadas;
};

/**
 * 2026-11-17: un cambio en vivo de otra persona (S47) trae solo lo que cambió (`adaptarVivo` de datos/adaptador.js) y
 * se aplica sobre los mismos objetos, sin rearmar las personas: el historial de las tocadas (en una fundida, juntado
 * otra vez con fundirHist), lo de `meta` que sale de las campañas y el trabajo del equipo, igual que reemplazarDatos
 * (con `conservar`: la propuesta abierta). Queda lo mismo que con la carga completa, y lo guardado en cada persona
 * (el texto de búsqueda, los cachés de la paleta) sigue sirviendo. Devuelve los ids de `P` a los que les cambió el
 * historial (main.js repinta la ficha abierta si es una de ellas).
 * @param {ReturnType<typeof import('../datos/adaptador.js').adaptarVivo>} datos @param {Set<any>} [conservar]
 * @returns {Set<string>}
 */
export const actualizarVivo = (datos, conservar = new Set()) => {
  const t = datos.trabajo;
  fundirTrabajo(t, conservar);
  if (datos.meta) Object.assign(M, datos.meta);
  const tocadas = new Set();
  if (!datos.hist.size) return tocadas;
  const crudas = new Map((D.personas || []).map(x => [String(x.id), x]));
  // la persona de P de cada plantilla: ella misma o la fundida que la contiene
  const enP = new Map();
  P.forEach(p => { if (p.fundida > 1 && Array.isArray(p.ids)) p.ids.forEach(id => enP.set(String(id), p)); });
  datos.hist.forEach((hist, id) => {
    const x = crudas.get(id);
    if (!x) return;
    if (hist.length) x.hist = hist; else delete x.hist;
    const p = enP.get(id) || PID.get(x.id);
    if (!p) return;
    if (p === x) x.hist ||= [];   // como completar: toda persona de P trae `hist`
    else Object.assign(p, fundirHist(p.ids.map(i => crudas.get(String(i))).filter(Boolean)));
    tocadas.add(p.id);
  });
  if (tocadas.size) personasCambiaron();
  return tocadas;
};
