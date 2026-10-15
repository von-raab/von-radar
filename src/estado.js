// El estado compartido del Radar: lo que leen y cambian varias vistas. Hasta S14 vivía suelto en
// main.js; desde S14 está acá, con exportaciones explícitas. Ver "Estructura" en CLAUDE.md.
//
// El patrón, para las vistas que se sigan sacando de main.js (S15):
// - Cada cosa se exporta con su nombre y se importa con ese mismo nombre, sin `as`: el puente de
//   pruebas la busca por su nombre, y lo que usan los E2E también lo importa main.js. Nada se
//   cuelga de `window`.
// - Los objetos (P, PID, CFG, F, USO) se cambian por dentro: P.push(…), F.q = …, USO.altas++,
//   CFG.er_tope = …. Un módulo no puede reasignar lo que importa, así que para reemplazar un
//   valor entero se llama a la función de acá que lo hace (cfgRestablecer, invalidarFitER), y
//   una persona nueva entra con agregarPersona, que la suma también al índice PID.
// - Lo guardado en el navegador se lee y se guarda con las funciones de acá (cfgGuardar y
//   usoGuardar), que pasan por `store`. Desde S19 el trabajo del equipo (campañas armadas acá,
//   propuestas, ediciones…) llega de la base en `T` y se guarda con datos/trabajo.js.
// - Al importarse, este módulo arma el estado con los datos y lo guardado; no toca la página.
//   Desde S18 los datos vienen de Supabase: arranque.js los carga después del login, los deja en
//   datos/memoria.js y recién ahí importa main.js (y con él este módulo). Por eso acá ya están.
//   Lo que pinta o engancha listeners va en el montar…() de cada vista, y main.js los llama en
//   el orden en que corría ese código cuando todo estaba en main.js.
import { datosCargados, miembroActual } from './datos/memoria.js';
import { crearCampanas } from './datos/trabajo.js';
import { guardando } from './ui/guardado.js';
import { store } from './ui/store.js';
import { hoyISO } from './ui/fechas.js';
import { agruparPersonas, TIER } from './calculo/personas.js';
import { erOkDe } from './calculo/engagement.js';
// fitER se importa con otro nombre: acá fitER() es la versión con caché sobre P y CFG.
import { fitER as fitERde } from './calculo/estadistica.js';
import { alcanceEsperado } from './calculo/proyeccion.js';

// D son los datos tal como los armó la capa de datos (datos/adaptador.js), con la forma del JSON de
// antes: {meta, personas}. Las personas ya llegan fusionadas (la base guarda una por creador).
export const D = datosCargados();
export const M = D.meta, B = M.bench;
// El trabajo del equipo tal como lo dejó la base al cargar (datos/adaptador.js, trabajoDe). Las vistas
// lo cambian por dentro al guardar, así que siempre muestra lo último de esta sesión.
export const T = D.trabajo || { ediciones: {}, firmas: {}, pers: {}, aud: {}, campanas: [], propuestas: [] };
// Quién usa el Radar (su id es el de auth.uid(): el mismo que la base pone como autor).
export const YO = miembroActual() || { email: '', rol: 'equipo', nombre: null };

/* ================= UNA PERSONA, UNA PLANTILLA =================
   Las plantillas de un mismo usuario se juntan al cargar (agruparPersonas, en
   calculo/personas.js) antes de que el resto del código las vea. */
export const P = (() => {
  const out = agruparPersonas(D.personas);
  M.n_personas = out.length;
  M.n_cuentas = out.reduce((a, p) => a + p.cuentas.length, 0);
  M.n_medidos = out.filter(p => !p.sc).length;
  M.n_scouting = out.filter(p => p.sc).length;
  return out;
})();
// Sin datos de audiencia devuelve null (la carta muestra "—"); 0 solo cuando hay países y Chile no está.
const pctPais = (p,iso) => { if (!(p.paises||[]).length) return null;
  const h = p.paises.find(x => x && x[0] === iso); return h ? (h[1]||0) : 0; };

/* ---------- configuración de valores (editable, se guarda en el navegador) ---------- */
export const CFG_DEF = {
  emv_imp:        B.emv_imp,
  imp_seg_INSTA:  B.imp_seg_INSTA,
  imp_seg_TIK_TOK:B.imp_seg_TIK_TOK,
  activacion:     B.activacion,
  costo_creador:  0,
  costo_producto: 0,
  er_tope:        0.25,
};
const cfgLeer = () => store.get('radar_cfg', {});
export const cfgGuardar = () => { store.set('radar_cfg', CFG); };
// Rangos plausibles por constante. Fuera de ellos el valor no se guarda, y si ya estaba guardado
// (hubo un parser que convertía 48,4867 en 484.867) vuelve al medido.
const CFG_RANGO = { emv_imp:[0.5, 5000], imp_seg_INSTA:[0.001, 5], imp_seg_TIK_TOK:[0.001, 5],
  activacion:[0.01, 1], costo_creador:[0, 1e8], costo_producto:[0, 1e8], er_tope:[0.01, 5] };
export const cfgEnRango = (k, v) => { const r = CFG_RANGO[k]; return isFinite(v) && (!r || (v >= r[0] && v <= r[1])); };
export let CFG = Object.assign({}, CFG_DEF, cfgLeer());
{ let saneado = false;
  for (const k of Object.keys(CFG_DEF)) if (!cfgEnRango(k, CFG[k])) { CFG[k] = CFG_DEF[k]; saneado = true; }
  if (saneado) store.set('radar_cfg', CFG); }
// "Volver a los valores medidos" (Configuración): CFG se reemplaza entero, y eso solo se
// puede hacer acá.
export const cfgRestablecer = () => { CFG = Object.assign({}, CFG_DEF); };
// La regla de "engagement confiable" (erOkDe) vive en calculo/engagement.js.
export const recalcER = () => P.forEach(p => { p.erOk = erOkDe(p, CFG); });
// Los perfiles de scouting vienen sin los campos vacíos para que el archivo no pese de más:
// acá se rellenan una sola vez, y el resto del código no se entera.
const VACIO = () => ({edades:[null,null,null,null,null,null], paises:[], ciudades:[], marcas:[],
  clientes:[], hist:[], top_posts:[]});
const VACIO_CUENTA = () => ({edades:[null,null,null,null,null,null], paises:[], ciudades:[]});
P.forEach(p => {
  const v = VACIO();
  for (const k in v) if (p[k] === undefined) p[k] = v[k];
  p.cuentas.forEach(c => { const w = VACIO_CUENTA();
    for (const k in w) if (c[k] === undefined) c[k] = w[k]; });
  p.tier = TIER[p.tramo] || 'bronce'; p.chl = pctPais(p,'CL');
});
recalcER();
export const erRank = p => (p.erOk && !p.er_decl) ? p.er : -1;

// Los filtros de la búsqueda (Creadores). Los cambian también el alta, el inventario y Kal.AI.
export const F = {q:'', red:new Set(), tramo:new Set(), flag:new Set(), orden:'seg',
           comunaSel:'', nichoSel:''};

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

// Los manuales entran a P después del barrido que completa los derivados de la base, así que
// hay que dejarlos en las mismas condiciones: campos vacíos, tier, el porcentaje de Chile y el
// engagement ya revisado. Lo usan la carga al arrancar y el botón de guardar del alta.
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

// Índice por id. Buscar con P.find recorre las 6.504 personas, y hay pantallas que lo hacen una
// vez por fila: la comparación, el brief de la campaña, las propuestas de scouting. Se mantiene
// al día cuando entra alguien nuevo — el alta manual es lo único que agrega personas en vivo.
export const PID = new Map(P.map(p => [p.id, p]));
// Cuántas veces cambiaron las personas desde que arrancó el Radar (una nueva, una edición): lo que
// se calcula sobre toda la base y se guarda (los universos de Estadística) lo compara para saber
// si quedó viejo.
let VERSION_P = 0;
export const versionP = () => VERSION_P;
export const personasCambiaron = () => { VERSION_P++; };
export const agregarPersona = p => { P.push(p); PID.set(p.id, p); personasCambiaron(); return p; };
// La vuelta atrás de un alta que la base no aceptó (S19): sale de P y del índice.
export const quitarPersona = p => {
  const i = P.indexOf(p); if (i >= 0) P.splice(i, 1);
  if (PID.get(p.id) === p) PID.delete(p.id);
  personasCambiaron();
};

// Registro de uso local: sin login no hay forma de saber quién es quién, así que se mide el
// uso de ESTE navegador. Cuando haya cuentas, este mismo objeto pasa a guardarse por persona.
const usoLeer = () => store.get('radar_uso', null);
export const USO = usoLeer() || {desde: hoyISO(), sesiones: 0,
  vistas: {}, fichas: 0, busquedas: 0, duelos: 0, campanas: 0, altas: 0, seg: 0};
export const usoGuardar = () => { store.set('radar_uso', USO); };

// Las campañas: las que cargó el importador y las que se arman en el Radar (desde S19 en la base, con su
// autor). Las cuentan el Home y Campañas, y las usan Crear campaña y Reportes. La más nueva va primero.
const CPS = [...T.campanas].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
export const cpsLeer = () => CPS;
/**
 * Registra una campaña armada en el Radar: entra al tiro a la lista y se guarda en la base. Si la base no
 * la acepta, sale de la lista y el indicador de guardado dice por qué.
 * @returns {Promise<import('./ui/guardado.js').Resultado>}
 */
export const cpsAgregar = async c => {
  CPS.unshift(c);
  const r = await guardando(crearCampanas([c]), 'la campaña');
  if (r.ok) Object.assign(c, r.valor[0]);
  else { const i = CPS.indexOf(c); if (i >= 0) CPS.splice(i, 1); }
  return r;
};
// La fecha de hoy real: las campañas que se arman en el Radar nacen hoy y pasan a finalizadas
// cuando corresponde. M.generado queda solo para el texto "última carga".
export const HOY = hoyISO();
export const estadoCamp = c => c.tipo === 'pool_scouting' ? 'pool'
  : (c.hasta && c.hasta < HOY) ? 'fin' : 'activa';
export const todasCampanas = () => [
  ...M.campanas.map(c => ({...c, origen:'base'})),
  ...cpsLeer().map(c => ({...c, origen:'radar'})),
];
