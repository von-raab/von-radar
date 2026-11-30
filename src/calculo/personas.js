// Personas: los tramos por seguidores y la fusión de las plantillas de una misma persona.
import { erImposible } from './engagement.js';

/**
 * Una cuenta en una red. Trae más campos (likes, audiencia…); acá se nombran los que se usan.
 * @typedef {{[campo: string]: any, red: string, u?: string, seg?: number|null, er?: number|null}} Cuenta
 */
/**
 * Una plantilla de la base, o una persona ya fundida. Trae muchos más campos; acá se nombran
 * los que usa el cálculo.
 * @typedef {{[campo: string]: any, id: string, u?: string, sc?: number, seg?: number|null,
 *   er?: number|null, er_dudoso?: number, ficha_envio?: number, cuentas: Cuenta[],
 *   contacto?: {[campo: string]: any}}} Persona
 */
/** @typedef {'Nano'|'Micro'|'Macro'|'Celebrity'} Tramo */

/**
 * El usuario como clave: sin espacios, en minúsculas, sin @ adelante ni / al final.
 * @param {unknown} s
 * @returns {string}
 */
export const normU0 = s => String(s ?? '').trim().toLowerCase().replace(/^@+/, '').replace(/\/+$/, '');

/** Los seis rangos de edad de la audiencia, de menor a mayor. */
export const EDADES = ['13-17','18-24','25-34','35-44','45-64','65+'];

/**
 * Los tramos, de menor a mayor. Es el único orden: donde se listan de mayor a menor se da vuelta.
 * @type {Tramo[]}
 */
export const TRAMO_ORDEN = ['Nano','Micro','Macro','Celebrity'];
// El vocabulario es el de la agencia: cuatro categorías, los mismos cortes que usa la planilla.
/** @type {Record<Tramo, string>} */
export const TRAMO_LBL = {Nano:'Nano-influencer', Micro:'Micro-influencer',
                          Macro:'Macro-influencer', Celebrity:'Celebrity'};
/** El color de la carta de cada tramo. @type {Record<Tramo, string>} */
export const TIER = {Celebrity:'elite', Macro:'oro', Micro:'plata', Nano:'bronce'};

/**
 * @param {number} s
 * @returns {Tramo}
 */
const corteTramo = s => s >= 1e6 ? 'Celebrity' : s >= 1e5 ? 'Macro' : s >= 1e4 ? 'Micro' : 'Nano';
/**
 * El tramo de una cantidad de seguidores; sin seguidores es Nano.
 * @param {number|null|undefined} f
 * @returns {Tramo}
 */
export const tramoDe = f => corteTramo(f || 0);
/**
 * El rango de seguidores de un tramo, con los mismos cortes de tramoDe: `desde` y `hasta` incluidos,
 * y `hasta` null en Celebrity (sin techo). Lo usa el filtro de seguidores de Creadores (S34).
 * @param {Tramo} t
 * @returns {{desde: number, hasta: number|null}}
 */
export const rangoTramo = t => t === 'Celebrity' ? {desde: 1e6, hasta: null}
  : t === 'Macro' ? {desde: 1e5, hasta: 1e6 - 1}
  : t === 'Micro' ? {desde: 1e4, hasta: 1e5 - 1}
  : {desde: 0, hasta: 1e4 - 1};
/**
 * El rango de seguidores que cubre unos tramos, del menor al mayor (con salteados, también los del medio), o null si
 * no viene ninguno conocido. En B la categoría de Creadores es solo el rango (2026-11-17): un tramo que llega de otro
 * lado (un filtro guardado de antes, el inventario de Estadística) se vuelve esto.
 * @param {Iterable<string>} tramos
 * @returns {{desde: number, hasta: number|null} | null}
 */
export const rangoDeTramos = tramos => {
  const hay = new Set(tramos);
  const t = TRAMO_ORDEN.filter(k => hay.has(k));
  return t.length ? {desde: rangoTramo(t[0]).desde, hasta: rangoTramo(t[t.length - 1]).hasta} : null;
};

/* Una persona, una plantilla.
   Lefty entrega un MetaId distinto por red, así que alguien con Instagram y TikTok
   llegaba como dos plantillas separadas: media biografía en cada una. Acá se juntan
   por usuario antes de que el resto del código las vea. Los seguidores se suman —la
   misma regla que ya usaba la plantilla— y engagement, likes, comentarios y audiencia
   se ponderan por seguidores (el engagement, sin los imposibles: 100 % o más). Si una de las dos está medida y la otra es solo ficha,
   manda la medida: la ficha aporta contacto y seguidores, no métricas declaradas. */
/** El tope de engagement confiable de siempre (`CFG.er_tope` antes de que un admin lo cambie). */
const ER_TOPE_DEF = 0.25;

/**
 * Si la persona fundida queda "a revisar": alguna de sus plantillas (las medidas, si hay; si no, todas) trae un
 * engagement sobre el tope de confiabilidad (una pieza viral) o uno imposible (100 % o más, aunque el tope sea más
 * alto). El promedio no la vuelve confiable.
 * @param {Persona[]} g las plantillas de la persona
 * @param {number} [erTope] el tope (`CFG.er_tope`)
 * @returns {0 | 1}
 */
export const erDudosoDe = (g, erTope = ER_TOPE_DEF) => {
  const med = g.filter(x => !x.sc);
  return (med.length ? med : g).some(x => x.er != null && (x.er > erTope || erImposible(x.er))) ? 1 : 0;
};

/**
 * El historial de campañas de una persona fundida y en cuántas se activó (`n_camp`), juntando el de sus plantillas en
 * ese orden (el de `p.ids`: la base primero). Lo usa fundirPersonas y, desde el 2026-11-17, un cambio en vivo de
 * campañas o participaciones, que rehace solo el historial de las personas tocadas (estado.js, actualizarVivo).
 * No modifica las que recibe.
 * @param {Persona[]} or las plantillas, la base primero
 * @returns {{hist: any[], n_camp: number}}
 */
export const fundirHist = or => {
  const hh = new Map();
  // por el id de la campaña (`cid`, desde el adaptador) o, en datos viejos sin id, por su nombre
  or.forEach(x => (x.hist || []).forEach(h => {
    const k = h.cid ?? h.c;
    const e = hh.get(k);
    if (!e) { hh.set(k, Object.assign({}, h, {redes: [...(h.redes || [])]})); return; }
    e.act = Math.max(e.act || 0, h.act || 0);
    e.pub = (e.pub || 0) + (h.pub || 0);
    e.imp = (e.imp || 0) + (h.imp || 0);
    e.emv = (e.emv || 0) + (h.emv || 0);
    (h.redes || []).forEach(r => { if (!e.redes.includes(r)) e.redes.push(r); });
  }));
  const hist = [...hh.values()];
  return { hist, n_camp: hist.filter(h => h.act).length };
};

/**
 * La plantilla cuyo id es el de la persona fundida (C3, S108): la de un alta manual si hay, si no la de menor id. No
 * mira seguidores, así que el id no cambia entre imports. Lo que se guardó con otro id de la persona se encuentra igual
 * (`PID` tiene cada id de `p.ids`; la línea de tiempo lee la familia).
 * @param {Persona[]} g las plantillas de un mismo usuario (una o más)
 * @returns {Persona}
 */
export const baseEstable = g => {
  const id = x => String(x.id);
  const candidatas = g.some(x => x.manual) ? g.filter(x => x.manual) : g;
  return candidatas.reduce((a, x) => (id(x) < id(a) ? x : a));
};

/**
 * Junta en una persona las plantillas de un mismo usuario. No modifica las que recibe.
 * @param {Persona[]} g dos o más plantillas del mismo usuario
 * @param {number} [erTope] el tope de engagement confiable (`CFG.er_tope`, S63)
 * @returns {Persona}
 */
export function fundirPersonas(g, erTope = ER_TOPE_DEF) {
  // La foto y lo demás que no se calcula salen de la medida con más seguidores (`mayor`). El id NO (C3, S108): con
  // seguidores, un import que da vuelta las cifras le cambiaba el id a la persona y lo guardado con el de antes
  // (notas, favorito, recordatorios, etiquetas) quedaba colgando. La base es estable: la de un alta manual si hay, si
  // no la de menor id. `or` (y `p.ids`) es la base primero y después las demás, de más a menos seguidores.
  const porSeg = [...g].sort((a, b) => ((a.sc ? 1 : 0) - (b.sc ? 1 : 0)) || ((b.seg || 0) - (a.seg || 0)));
  const mayor = porSeg[0];
  const base = baseEstable(g);
  const or = [base, ...porSeg.filter(x => x !== base)];
  const p = Object.assign({}, mayor);
  p.id = base.id;
  p.fundida = or.length;
  p.ids = or.map(x => x.id);

  const vistas = new Set(); p.cuentas = [];
  or.forEach(x => (x.cuentas || []).forEach(c => {
    const k = c.red + '|' + normU0(c.u);
    if (vistas.has(k)) return; vistas.add(k); p.cuentas.push(c);
  }));
  p.redes = [...new Set(p.cuentas.map(c => c.red))];
  p.seg = p.cuentas.reduce((a, c) => a + (c.seg || 0), 0) || null;
  p.tramo = corteTramo(p.seg || 0);
  p.tramo_lbl = (TRAMO_LBL[p.tramo] || '').toUpperCase();

  // Si hay medición en alguna red, las métricas salen solo de esas plantillas.
  const med = or.filter(x => !x.sc);
  const fu = med.length ? med : or;
  p.sc = med.length ? 0 : 1;
  p.er_decl = fu.every(x => x.er_decl) ? 1 : 0;

  // un engagement imposible (100 % o más) no entra en el promedio: la persona queda a revisar igual (erDudosoDe)
  const pond = campo => { let a = 0, w = 0;
    fu.forEach(x => { const v = x[campo], ww = x.seg || 0;
      if (v == null || !ww || (campo === 'er' && erImposible(v))) return; a += v * ww; w += ww; });
    return w ? a / w : null; };
  ['er','likes','coms','score','muj'].forEach(c => { const v = pond(c); p[c] = v; });
  // Los seguidores de las cuentas de donde salen likes y comentarios (sin las fichas de scouting):
  // la base de Eng/100 cuando no hay engagement (calculo/plantilla.js). `seg` suma todas.
  p.seg_med = fu.filter(x => x.likes != null || x.coms != null).reduce((a, x) => a + (x.seg || 0), 0) || null;
  p.er_dudoso = erDudosoDe(or, erTope);

  const ed = [0,0,0,0,0,0]; let we = 0;
  fu.forEach(x => { const a = x.edades, ww = x.seg || 0;
    if (!Array.isArray(a) || !ww || a.every(v => v == null)) return;
    we += ww; a.forEach((v, i) => ed[i] += (v || 0) * ww); });
  if (we) { p.edades = ed.map(v => v / we);
    p.edad_top = EDADES[p.edades.indexOf(Math.max(...p.edades))]; }

  const mezcla = campo => { const m = new Map(); let w = 0;
    fu.forEach(x => { const arr = x[campo], ww = x.seg || 0;
      if (!Array.isArray(arr) || !arr.length || !ww) return; w += ww;
      arr.forEach(t => { if (!t) return; m.set(t[0], (m.get(t[0]) || 0) + (t[1] || 0) * ww); }); });
    return w ? [...m.entries()].map(([k, v]) => [k, v / w]).sort((a, b) => b[1] - a[1]).slice(0, 6) : []; };
  p.paises = mezcla('paises'); p.ciudades = mezcla('ciudades');

  p.posts_tot = or.reduce((a, x) => a + (x.posts_tot || 0), 0) || null;
  p.emv_hist  = or.reduce((a, x) => a + (x.emv_hist || 0), 0) || null;
  ['activado','invitada','tiene_email','ficha_envio','tiene_agente'].forEach(k =>
    p[k] = or.reduce((a, x) => Math.max(a, x[k] || 0), 0));

  Object.assign(p, fundirHist(or));

  const mm = new Map();
  or.forEach(x => (x.marcas || []).forEach(b => {
    const e = mm.get(b.marca) || {marca: b.marca, piezas: 0, emv: 0, ultima: null};
    e.piezas += b.piezas || 0; e.emv += b.emv || 0;
    if (!e.ultima || (b.ultima || '') > e.ultima) e.ultima = b.ultima;
    mm.set(b.marca, e); }));
  p.marcas = [...mm.values()].sort((a, b) => (b.emv || 0) - (a.emv || 0));
  p.clientes = [...new Set(or.flatMap(x => x.clientes || []))];
  // Todas las piezas, sin cortar (S63): las registradas en el Radar (`origen: 'radar'`) llegan sin impresiones y un
  // corte acá las botaba, y la campaña, Clientes y el reporte final contaban menos. Quien muestra, corta.
  p.top_posts = or.flatMap(x => x.top_posts || [])
    .sort((a, b) => (b.impresiones || 0) - (a.impresiones || 0));

  p.contacto = Object.assign({}, ...[...or].reverse().map(x => x.contacto || {}));
  ['nom','ini','comuna','fee','labels','d_seg','d_er'].forEach(k => {
    if (p[k] == null) { const h = or.find(x => x[k] != null); if (h) p[k] = h[k]; } });
  return p;
}

/**
 * De qué fila de `personas` es una cuenta de la persona (revisión 2026-11-16, #3). En un creador fundido las cuentas
 * vienen de varias plantillas y el id de la persona es el de la base: lo que se guarda de una cuenta (la audiencia
 * manual, la corrección del usuario) va a la fila de esa cuenta (`persona_id`, que deja el adaptador). Sin él (una red
 * recién agregada en memoria, un alta), es la persona misma.
 * @param {{id: string}} p
 * @param {{persona_id?: string | null} | null | undefined} c
 * @returns {string}
 */
export const personaDeCuenta = (p, c) => (c && c.persona_id) || p.id;

/**
 * Agrupa las plantillas del JSON por persona: junta con fundirPersonas las de un mismo usuario
 * (por normU0 del usuario, o por '#'+id si no tiene), en el orden de la primera aparición. Es la
 * única versión: la usan estado.js para armar `P` y el importador para repartir las filas.
 * @param {Persona[]} plantillas `personas` del JSON
 * @param {number} [erTope] el tope de engagement confiable (`CFG.er_tope`), para `er_dudoso` de las fundidas
 * @returns {Persona[]} una por usuario
 */
export const agruparPersonas = (plantillas, erTope = ER_TOPE_DEF) => {
  const grupos = new Map();
  for (const p of plantillas) {
    const clave = normU0(p.u) || ('#' + p.id);
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(p);
  }
  return [...grupos.values()].map(g => (g.length === 1 ? g[0] : fundirPersonas(g, erTope)));
};
