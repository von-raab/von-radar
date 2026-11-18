// @ts-check
// S57 · El reporte final de una campaña (docs/PRD-v3-tipo-lefty.md §2 fila 3): lo que se le entrega al cliente.
// Lógica pura, la misma para el Radar (vistas/reporte-final.js, en B) y para la página pública de solo lectura
// (publico/reporte.js, /p/reporte/<token>): las dos arman sus creadores y piezas y llaman a reporteFinal, así las
// cifras salen iguales por construcción.
//
//   * KPIs: EMV, impresiones, alcance, ER, piezas publicadas de comprometidas y creadores activos de invitados. EMV,
//     impresiones, piezas y creadores son exactamente los de la vista de la campaña, la lista de Campañas y el panel
//     de Clientes (cifrasCampana + cifrasConPiezas: la fuente común de calculo/seguimiento.js, con las piezas
//     registradas en el Radar sumadas). Ojo: lo que la vista de la campaña llama "Alcance" es la suma de
//     impresiones (cifrasCampana.alcance); acá se llama "Impresiones", y "Alcance" es el alcance medido de las
//     piezas de la campaña. El ER es el promedio de las piezas con ER, como en el panel de Clientes.
//   * Los 6 mejores contenidos: las piezas de la campaña por EMV y, a igual EMV, por ER.
//   * Una fila por creador (sus cifras suman las de la campaña) y el brief (objetivo, fechas, cliente…). Desde el
//     2026-11-17, sin quienes no aceptaron (estado `rechazo`) y no tienen nada medido; tampoco cuentan como invitados.
//   * Formatos de texto propios (sin ui/), para que el Radar y la página pública escriban lo mismo, y el Doc de
//     calculo/exportar-reporte.js para Excel, Google Sheets y Google Slides.
import { cifrasCampana, estadoDe, ESTADO_LBL, medidosDe, comprometidasPorPlan } from './seguimiento.js';
import { cifrasConPiezas } from './piezas.js';
import { normU0 } from './personas.js';

/**
 * Una pieza de la campaña, igual venga de la memoria del Radar (p.top_posts) o de la RPC pública.
 * @typedef {{persona_id: string, u?: string | null, red?: string | null, tipo?: string | null, fecha?: string | null,
 *   link?: string | null, impresiones?: number | null, alcance?: number | null, er?: number | null, emv?: number | null,
 *   origen?: string | null}} PiezaReporte
 */
/**
 * Un creador de la campaña: la persona (`p`) y su fila de campana_creadores tal como la deja el adaptador (`h`).
 * @typedef {{p: {id: unknown, u?: unknown, seg?: unknown, redes?: unknown}, h: any}} CreadorReporte
 */
/**
 * Los datos del brief.
 * @typedef {{id?: string, nombre?: string | null, cliente?: string | null, desde?: string | null, hasta?: string | null,
 *   objetivo?: string | null, plataformas?: unknown, formatos?: unknown, keywords?: unknown, redes?: string | null}} CampanaReporte
 */

/** Cuántos mejores contenidos muestra el reporte. */
export const MAX_MEJORES = 6;

/** El nombre de cada red, como lo muestra el Radar (ui/redes.js: RED; copiado: calculo/ no importa ui/). */
export const RED_LBL = Object.freeze({ INSTA: 'Instagram', TIK_TOK: 'TikTok', YOUTUBE: 'YouTube', TWEET: 'X' });
/** El nombre de cada tipo de pieza (el de "Publicaciones", S56). */
export const TIPO_LBL = Object.freeze({ post: 'Publicación', reel: 'Reel', igtv: 'IGTV', story: 'Historia', video: 'Video',
  foto: 'Fotos', short: 'Short', link: 'Link' });

/** @param {unknown} v @returns {number | null} */
const num = v => {
  if (v == null || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
/** @param {readonly unknown[]} l @returns {number | null} */
const suma = l => {
  const v = l.map(num).filter(x => x != null);
  return v.length ? v.reduce((a, b) => a + /** @type {number} */ (b), 0) : null;
};
/** @param {readonly unknown[]} l @returns {number | null} */
const media = l => {
  const v = /** @type {number[]} */ (l.map(num).filter(x => x != null));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
/** @param {unknown} v @returns {string[]} */
const lista = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()) : []);

/**
 * Las piezas de una campaña que están en la memoria del Radar: las de `p.top_posts` con esa campaña (`cid`),
 * registradas en el Radar o no. Las registradas (`origen: 'radar'`) son las que suma piezasRegistradas.
 * @param {readonly {id?: unknown, u?: unknown, top_posts?: any[]}[]} personas
 * @param {string} campId
 * @returns {PiezaReporte[]}
 */
export const piezasDeCampanaEnMemoria = (personas, campId) => personas.flatMap(p => (p.top_posts || [])
  .filter(t => t?.cid === campId)
  .map(t => ({
    persona_id: String(p.id), u: p.u == null ? null : String(p.u), red: t.network ?? null, tipo: t.tipo ?? null,
    fecha: t.fecha ?? null, link: t.link ?? null, impresiones: num(t.impresiones), alcance: num(t.reach),
    er: num(t.er), emv: num(t.emv_clp), origen: t.origen ?? null,
  })));

/** Las piezas registradas en el Radar, con la forma de piezasRegistradas (calculo/seguimiento.js). @param {readonly PiezaReporte[]} piezas */
const registradas = piezas => piezas.filter(x => x.origen === 'radar')
  .map(x => ({ persona_id: x.persona_id, link: x.link ?? null, impresiones: num(x.impresiones), emv: num(x.emv) }));

/** null al final; si no, de mayor a menor. @param {number | null} a @param {number | null} b */
const desc = (a, b) => (b ?? -Infinity) - (a ?? -Infinity);

/**
 * El reporte final de una campaña. `plan` (S87): las piezas comprometidas en memoria; quien las tiene compromete esas
 * (como en la vista de la campaña).
 * @param {{campana: CampanaReporte, creadores: readonly CreadorReporte[], piezas: readonly PiezaReporte[],
 *   plan?: readonly {campana_id: string, persona_id: string}[]}} o
 */
export const reporteFinal = ({ campana, creadores, piezas, plan = [] }) => {
  const medidos = medidosDe(creadores);   // S61: lo que el export ya midió no se suma dos veces
  const delPlan = comprometidasPorPlan(creadores, plan, String(campana.id ?? ''));
  const k = cifrasConPiezas(cifrasCampana(creadores.map(f => f.h), delPlan), registradas(piezas), medidos);
  const usuario = new Map(creadores.map(({ p }) => [String(p.id), p.u == null ? '' : String(p.u)]));
  const conDato = piezas.filter(x => num(x.emv) != null || num(x.er) != null);

  const kpis = {
    emv: k.emv,
    impresiones: k.alcance,            // cifrasCampana llama "alcance" a la suma de impresiones
    alcance: suma(piezas.map(x => x.alcance)),
    er: media(piezas.map(x => x.er)),
    piezas: k.piezas,
    comprometidas: k.comprometidas,
    activos: k.publicaron,
    aceptaron: k.aceptaron,
    invitados: k.invitados,
  };

  const mejores = [...conDato]
    .sort((a, b) => desc(num(a.emv), num(b.emv)) || desc(num(a.er), num(b.er))
      || String(a.link ?? '').localeCompare(String(b.link ?? '')))
    .slice(0, MAX_MEJORES)
    .map(x => ({
      persona_id: x.persona_id, u: usuario.get(x.persona_id) || x.u || '', red: x.red ?? null, tipo: x.tipo ?? null,
      fecha: x.fecha ?? null, link: x.link ?? null, impresiones: num(x.impresiones), er: num(x.er), emv: num(x.emv),
    }));

  const porCreador = creadores.map(({ p, h }, i) => {
    const id = String(p.id);
    const mias = piezas.filter(x => x.persona_id === id);
    const kc = cifrasConPiezas(cifrasCampana([h], [delPlan[i]]), registradas(mias), medidos);
    return {
      id, u: p.u == null ? '' : String(p.u), redes: [...new Set(lista(p.redes))].sort(), seg: num(p.seg), estado: estadoDe(h),
      piezas: kc.piezas, comprometidas: kc.comprometidas, impresiones: kc.alcance, emv: kc.emv,
      er: media(mias.map(x => x.er)),
    };
  })
    // 2026-11-17: quien no aceptó y no tiene nada medido no es parte del reporte (la RPC pública ni lo manda); con algo
    // medido sigue, porque eso suma en las cifras de arriba
    .filter(c => !(c.estado === 'rechazo' && !c.piezas && !c.impresiones && !c.emv))
    .sort((a, b) => desc(a.emv, b.emv) || desc(a.impresiones, b.impresiones) || a.u.localeCompare(b.u, 'es'));

  const brief = {
    nombre: String(campana.nombre ?? ''), cliente: campana.cliente || null, desde: campana.desde || null,
    hasta: campana.hasta || null, objetivo: (typeof campana.objetivo === 'string' && campana.objetivo.trim()) || null,
    plataformas: lista(campana.plataformas), formatos: lista(campana.formatos), keywords: lista(campana.keywords),
  };
  return { brief, kpis, mejores, creadores: porCreador };
};

/** @typedef {ReturnType<typeof reporteFinal>} ReporteFinal */

/* ---------- cómo se escribe (igual en el Radar y en la página pública) ---------- */

/** 1.234.568, o "—" sin dato. @param {number | null | undefined} n */
export const fmtNum = n => (n == null ? '—' : Math.round(n).toLocaleString('es-CL'));
/** $1.234.568, o "—" sin dato. @param {number | null | undefined} n */
export const fmtPesos = n => (n == null ? '—' : '$' + Math.round(n).toLocaleString('es-CL'));
/** Una fracción como porcentaje con un decimal: 0,035 → 3,5%; "—" sin dato. @param {number | null | undefined} n */
export const fmtPct = n => (n == null ? '—'
  : (n * 100).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
/** 2026-11-05 → "5 de noviembre de 2026". @param {string | null | undefined} iso */
export const fmtFecha = iso => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  return new Date(iso.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};
/** "1 al 30 de noviembre de 2026"-ish: las dos fechas, o la que haya, o "sin período declarado". @param {{desde: string|null, hasta: string|null}} b */
export const periodoTxt = b => {
  if (b.desde && b.hasta) return `${fmtFecha(b.desde)} al ${fmtFecha(b.hasta)}`;
  if (b.desde) return `desde el ${fmtFecha(b.desde)}`;
  if (b.hasta) return `hasta el ${fmtFecha(b.hasta)}`;
  return 'sin período declarado';
};
/** Los nombres de las redes. @param {readonly string[]} redes */
export const redesTxt = redes => redes.map(r => RED_LBL[/** @type {keyof typeof RED_LBL} */ (r)] || r).join(', ');

/**
 * Las cifras de arriba del reporte, ya escritas: etiqueta, valor y una nota corta (lo que se compara).
 * @param {ReporteFinal['kpis']} k
 * @returns {{clave: string, etiqueta: string, valor: string, nota: string}[]}
 */
export const kpisTexto = k => [
  { clave: 'emv', etiqueta: 'EMV', valor: fmtPesos(k.emv), nota: 'valor de medios equivalente' },
  { clave: 'impresiones', etiqueta: 'Impresiones', valor: fmtNum(k.impresiones), nota: 'vistas de las piezas' },
  { clave: 'alcance', etiqueta: 'Alcance', valor: fmtNum(k.alcance), nota: 'suma del alcance de cada pieza (no son personas únicas)' },
  { clave: 'er', etiqueta: 'ER', valor: fmtPct(k.er), nota: 'promedio de las piezas medidas' },
  { clave: 'piezas', etiqueta: 'Piezas publicadas', valor: fmtNum(k.piezas),
    nota: k.comprometidas ? `de ${fmtNum(k.comprometidas)} comprometidas` : 'sin piezas comprometidas' },
  { clave: 'creadores', etiqueta: 'Creadores activos', valor: fmtNum(k.activos),
    nota: `de ${fmtNum(k.invitados)} ${k.invitados === 1 ? 'invitado' : 'invitados'}` },
];

/**
 * Qué parte de la meta se cumplió (0..1, tope 1), o null si no hay meta. Para las barras de avance.
 * @param {number | null} hecho @param {number | null} meta
 */
export const avance = (hecho, meta) => (meta && meta > 0 ? Math.min(1, Math.max(0, (hecho || 0) / meta)) : null);

/**
 * El reporte como Doc de calculo/exportar-reporte.js: lo que exportan Excel (y Google Sheets) y Google Slides.
 * @param {ReporteFinal} r
 * @returns {import('./exportar-reporte.js').Doc}
 */
export const docReporte = r => {
  const b = r.brief;
  const sub = [b.cliente, periodoTxt(b)].filter(Boolean).join(' · ');
  const cifras = [
    ...kpisTexto(r.kpis).map(c => ({ etiqueta: c.etiqueta, valor: c.valor })),
    { etiqueta: 'Piezas comprometidas', valor: fmtNum(r.kpis.comprometidas || null) },
    { etiqueta: 'Creadores invitados', valor: fmtNum(r.kpis.invitados) },
  ];
  const parrafos = [
    `Objetivo: ${b.objetivo || 'sin objetivo declarado'}`,
    `Fechas: ${periodoTxt(b)}`,
    ...(b.cliente ? [`Cliente: ${b.cliente}`] : []),
    ...(b.plataformas.length ? [`Plataformas: ${redesTxt(b.plataformas)}`] : []),
    ...(b.formatos.length ? [`Formatos: ${b.formatos.join(', ')}`] : []),
    ...(b.keywords.length ? [`Keywords: ${b.keywords.join(', ')}`] : []),
  ];
  return {
    titulo: `Reporte final · ${b.nombre}`, sub, cifras,
    secciones: [
      { titulo: 'Brief', parrafos },
      { titulo: 'Mejores contenidos', parrafos: r.mejores.length ? [] : ['Todavía no hay piezas medidas.'],
        tabla: { cols: ['#', 'Creador', 'Red', 'Tipo', 'Impresiones', 'ER', 'EMV', 'Link'],
          der: [false, false, false, false, true, true, true, false],
          // en la lámina: '#' angosta, el creador ancho y el link como vínculo corto (en la planilla va completo)
          anchos: [0.05, 0.22, 0.12, 0.12, 0.13, 0.08, 0.13, 0.15], vinculos: [false, false, false, false, false, false, false, true],
          filas: r.mejores.map((m, i) => [String(i + 1), '@' + m.u, redesTxt(m.red ? [m.red] : []) || '—',
            TIPO_LBL[/** @type {keyof typeof TIPO_LBL} */ (m.tipo)] || m.tipo || '—', fmtNum(m.impresiones), fmtPct(m.er),
            fmtPesos(m.emv), m.link || '—']) } },
      { titulo: 'Por creador', parrafos: [],
        tabla: { cols: ['Creador', 'Redes', 'Estado', 'Piezas', 'Comprometidas', 'Impresiones', 'ER', 'EMV'],
          der: [false, false, false, true, true, true, true, true],
          anchos: [0.245, 0.16, 0.10, 0.07, 0.145, 0.11, 0.06, 0.11],
          filas: r.creadores.map(c => ['@' + c.u, redesTxt(c.redes) || '—', ESTADO_LBL[c.estado], fmtNum(c.piezas),
            fmtNum(c.comprometidas || null), fmtNum(c.impresiones), fmtPct(c.er), fmtPesos(c.emv)]) } },
    ],
  };
};

/**
 * El nombre del archivo que se descarga: "Reporte final <campaña> <AAAA-MM-DD>".
 * @param {string} nombre @param {string} hoy AAAA-MM-DD
 */
export const tituloArchivo = (nombre, hoy) => `Reporte final ${String(nombre || 'campaña').trim()} ${hoy}`;

/**
 * S63 (H-bug 6): los creadores de la RPC con el mismo usuario (normU0, el criterio de fundirPersonas) son una sola
 * persona para el Radar, que la funde al cargar. Desde S63 la RPC ya los manda juntos; esto es por si llega una
 * respuesta de antes. La base es la de más seguidores (su usuario, su estado, sus piezas por formato); activado si
 * alguna, piezas, impresiones, EMV y seguidores se suman y las redes se juntan, como en fundirPersonas.
 * @param {CreadorReporte[]} filas
 * @returns {{creadores: CreadorReporte[], idDe: Map<string, string>}} idDe: el id de cada fila → el de su creador
 */
const fundirCreadores = filas => {
  const grupos = new Map();
  for (const f of filas) {
    const clave = normU0(f.p.u) || '#' + f.p.id;
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(f);
  }
  /** @type {Map<string, string>} */
  const idDe = new Map();
  const creadores = [...grupos.values()].map(g => {
    if (g.length === 1) return g[0];
    const or = [...g].sort((a, b) => (num(b.p.seg) ?? 0) - (num(a.p.seg) ?? 0));
    const base = or[0];
    or.forEach(f => idDe.set(String(f.p.id), String(base.p.id)));
    const h = { ...base.h, act: Math.max(...or.map(f => f.h.act || 0)) };
    for (const k of ['pub', 'imp', 'emv']) h[k] = or.reduce((a, f) => a + (f.h[k] || 0), 0);
    return { p: { ...base.p, seg: suma(or.map(f => f.p.seg)), redes: [...new Set(or.flatMap(f => lista(f.p.redes)))] }, h };
  }).sort((a, b) => String(a.p.u).localeCompare(String(b.p.u), 'es'));
  return { creadores, idDe };
};

/**
 * Lo que devuelve la RPC pública reporte_publico → la entrada de reporteFinal. La RPC no manda ids de la base:
 * cada creador lleva un número (`n`) y cada pieza el número de su creador (o null si no es de la campaña).
 * @param {any} d
 * @returns {{campana: CampanaReporte, creadores: CreadorReporte[], piezas: PiezaReporte[]}}
 */
export const entradaPublica = d => {
  const c = d?.campana || {};
  const filas = (Array.isArray(d?.creadores) ? d.creadores : []).map(x => {
    const extra = {
      ...(x.estado != null ? { estado: x.estado } : {}),
      ...(x.piezas_por_formato && typeof x.piezas_por_formato === 'object' ? { piezas_por_formato: x.piezas_por_formato } : {}),
    };
    // igual que histDe del adaptador (datos/adaptador.js)
    const h = { ...extra, act: x.activado ? 1 : 0, pub: num(x.piezas) ?? 0, imp: num(x.impresiones) ?? 0, emv: num(x.emv) ?? 0 };
    return { p: { id: 'c' + x.n, u: x.usuario ?? '', seg: num(x.seg), redes: lista(x.redes) }, h };
  });
  const { creadores, idDe } = fundirCreadores(filas);
  const piezas = (Array.isArray(d?.piezas) ? d.piezas : []).map((x, i) => ({
    persona_id: x.n != null ? idDe.get('c' + x.n) ?? 'c' + x.n : 'x' + i, u: x.usuario ?? null, red: x.red ?? null, tipo: x.tipo ?? null,
    fecha: x.fecha ?? null, link: x.link ?? null, impresiones: num(x.impresiones), alcance: num(x.alcance), er: num(x.er),
    emv: num(x.emv), origen: x.origen ?? null,
  }));
  return {
    campana: { nombre: c.nombre ?? '', cliente: c.cliente ?? null, desde: c.desde ?? null, hasta: c.hasta ?? null,
      objetivo: c.objetivo ?? null, plataformas: c.plataformas, formatos: c.formatos, keywords: c.keywords },
    creadores, piezas,
  };
};
