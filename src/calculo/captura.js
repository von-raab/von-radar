// @ts-check
// S99 · Captura automática en B: lo puro de "Actualizar cifras" en Publicaciones de una campaña (vistas/publicaciones.js)
// y del proveedor `apify` (datos/fuentes/apify.js). Los textos (costo, "muy seguido", de dónde es cada cifra, por qué
// no se pidió), cuándo terminó un pedido y qué vuelve atrás "Deshacer". La hora es la de Chile (Intl); la hora actual
// llega por parámetro.

const ZONA_CAPTURA = 'America/Santiago';
const MESES_CAPTURA = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_CAPTURA, year: 'numeric', month: '2-digit', day: '2-digit' });
const HORA = new Intl.DateTimeFormat('en-GB', { timeZone: ZONA_CAPTURA, hour: '2-digit', minute: '2-digit', hour12: false });
/** Los campos de una pieza que escribe la captura (sin `extra`). */
const CAMPOS_CAPTURA = ['impresiones', 'alcance', 'likes', 'comentarios', 'compartidos', 'er', 'emv', 'fecha'];
const CIFRAS_CAPTURA = ['impresiones', 'alcance', 'likes', 'comentarios', 'compartidos'];
const CORRIDAS_ABIERTAS = new Set(['pendiente', 'corriendo']);

/**
 * @typedef {{configurado: boolean, encendida?: boolean, tipos?: {posts?: boolean}, enfriar_horas?: number}} EstadoCaptura
 */

/** @param {unknown} v @returns {number | null} */
const numCaptura = v => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : Number.NaN;
  return Number.isFinite(n) ? n : null;
};
/** Un instante → 'YYYY-MM-DD' en Chile, o null. @param {unknown} iso */
const diaChile = iso => {
  if (typeof iso !== 'string' || !iso) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? null : DIA.format(d);
};
/** 'YYYY-MM-DD' − 1 día. @param {string} dia */
const ayerDe = dia => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/**
 * ¿Se muestra "Actualizar cifras"? Solo con la captura configurada (hay APIFY_TOKEN), encendida y con los posts
 * encendidos. Sin token, el botón no existe.
 * @param {EstadoCaptura | null | undefined} e
 */
export const capturaVisible = e => !!(e && e.configurado && e.encendida && e.tipos?.posts);

/**
 * Un costo en dólares, como lo lee el equipo: "US$0,04".
 * @param {unknown} usd
 * @returns {string} '' si no se sabe
 */
export const textoCosto = usd => {
  const n = numCaptura(usd);
  if (n == null || n < 0) return '';
  if (n > 0 && n < 0.005) return 'menos de US$0,01';
  return `US$${n.toFixed(2).replace('.', ',')}`;
};

/**
 * "Ya se pidieron hace menos de 6 h; vuelve a las 16:40" (hora de Chile; "mañana" si es otro día).
 * @param {string | null | undefined} vuelve ISO
 * @param {number} enfriarHoras
 * @param {Date} ahora
 */
export const textoMuySeguido = (vuelve, enfriarHoras, ahora) => {
  const base = `Ya se pidieron hace menos de ${enfriarHoras} h; vuelve`;
  const d = vuelve ? new Date(vuelve) : null;
  if (!d || Number.isNaN(d.getTime())) return `${base} más tarde`;
  const otroDia = DIA.format(d) !== DIA.format(ahora);
  return `${base} ${otroDia ? 'mañana ' : ''}a las ${HORA.format(d)}`;
};

/** "hoy", "ayer", "3 nov" o "24 dic 2025" (también lo usa calculo/seguidores.js, S101). @param {string} dia @param {string} hoy */
export const diaTxt = (dia, hoy) => {
  if (dia === hoy) return 'hoy';
  if (dia === ayerDe(hoy)) return 'ayer';
  const [a, m, d] = dia.split('-').map(Number);
  return `${d} ${MESES_CAPTURA[m - 1]}${String(a) === hoy.slice(0, 4) ? '' : ` ${a}`}`;
};

/**
 * De dónde y de cuándo es la cifra de una pieza: "Apify, hoy" (la trajo la captura: extra.captura.fecha), "a mano,
 * 3 nov" (registrada en el Radar: extra.origen 'radar', con la fecha de su último cambio) o "export, 12 nov" (la trajo
 * el importador). null si la pieza no tiene cifras.
 * @param {{impresiones?: unknown, alcance?: unknown, likes?: unknown, comentarios?: unknown, compartidos?: unknown,
 *   extra?: any, updated_at?: string | null}} pieza
 * @param {string} hoy 'YYYY-MM-DD' (Chile)
 * @returns {string | null}
 */
export const origenCifra = (pieza, hoy) => {
  const extra = pieza.extra && typeof pieza.extra === 'object' ? pieza.extra : {};
  const capturada = diaChile(extra.captura?.fecha);
  if (capturada) return `Apify, ${diaTxt(capturada, hoy)}`;
  if (!CIFRAS_CAPTURA.some(k => numCaptura(/** @type {any} */ (pieza)[k]) != null)) return null;
  const fuente = extra.origen === 'radar' ? 'a mano' : 'export';
  const cuando = diaChile(pieza.updated_at);
  return cuando ? `${fuente}, ${diaTxt(cuando, hoy)}` : fuente;
};

/**
 * Las corridas de un pedido → null mientras alguna siga abierta; si no, cómo terminó y cuánto costó en total.
 * @param {readonly {estado: string, costo_usd?: unknown}[]} filas
 * @returns {{resultado: 'terminada' | 'parcial' | 'fallida', costo: number} | null}
 */
export const finDeCorridas = filas => {
  if (!filas.length || filas.some(f => CORRIDAS_ABIERTAS.has(f.estado))) return null;
  const costo = Math.round(filas.reduce((a, f) => a + (numCaptura(f.costo_usd) ?? 0), 0) * 10000) / 10000;
  const buenas = filas.filter(f => f.estado === 'terminada').length;
  return { resultado: buenas === filas.length ? 'terminada' : buenas ? 'parcial' : 'fallida', costo };
};

/**
 * Por qué no se pidieron las cifras, dicho para el equipo.
 * @param {{motivo?: string, vuelve?: string | null}} r
 * @param {{enfriarHoras?: number, ahora?: Date}} [o]
 */
export const textoMotivo = (r, { enfriarHoras = 6, ahora = new Date() } = {}) => {
  switch (r?.motivo) {
    case 'muy_seguido': return textoMuySeguido(r.vuelve, enfriarHoras, ahora);
    case 'sin_piezas': return 'No hay publicaciones de Instagram o TikTok con link para actualizar';
    case 'sin_presupuesto': return 'Se acabó el presupuesto de captura del mes: pídele a un admin que revise los topes';
    case 'apagada': case 'no_configurado': return 'La captura automática está apagada';
    case 'apify_fallo': return 'Apify no respondió. Vuelve a intentar en unos minutos';
    case 'no_autorizado': return 'No tienes acceso a esta campaña';
    default: return 'No se pudieron pedir las cifras. Vuelve a intentar en un momento';
  }
};

/**
 * Lo que "Deshacer" de una captura vuelve atrás: por cada pieza que cambió, lo que trajo (`importado`, para no pisar lo
 * que alguien editó después: calculo/importar-cifras.js, restaurables) y lo de antes (con su `extra`, que pierde la
 * marca de la captura).
 * Solo las piezas que escribió una de estas corridas (extra.captura.captura_id): lo que otra persona cambió mientras se
 * esperaba no es de este pedido.
 * @param {readonly any[]} antes las piezas antes de pedir
 * @param {readonly any[]} despues las piezas releídas al terminar
 * @param {readonly number[]} capturas los ids de las corridas del pedido
 * @returns {{id: number, importado: Record<string, any>, antes: Record<string, any>}[]}
 */
export const cambiosDeCaptura = (antes, despues, capturas) => {
  const previas = new Map(antes.map(p => [p.id, p]));
  const nuestras = new Set(capturas.map(Number));
  return despues.flatMap(p => {
    const a = previas.get(p.id);
    if (!a || !nuestras.has(Number(p.extra?.captura?.captura_id))) return [];
    const campos = CAMPOS_CAPTURA.filter(k => (p[k] ?? null) !== (a[k] ?? null));
    if (!campos.length) return [];
    return [{
      id: p.id,
      importado: Object.fromEntries(campos.map(k => [k, p[k] ?? null])),
      antes: { ...Object.fromEntries(campos.map(k => [k, a[k] ?? null])), extra: a.extra ?? {} },
    }];
  });
};

// =====================================================================================================================
// S102 · Ajustes → Captura automática (vistas/captura-ajustes.js) y la línea de captura de una campaña
// (vistas/captura-campana.js): el estado, los topes, el gasto, cada corrida, "Probar conexión" y el costo estimado.
// =====================================================================================================================

/** Lo mínimo que se le da a una corrida (el MINIMO_USD de supabase/functions/captura/topes.js). */
const MINIMO_CORRIDA = 0.1;

/** Los rangos de captura_config (docs/captura-automatica.md §8; los mismos `check` de la base). */
export const RANGOS_CAPTURA = Object.freeze({
  tope_mes_usd: [0, 500], tope_campana_usd: [0, 100], tope_corrida_usd: [0, 50], cierre_dias: [0, 14], dias_imagen: [30, 730],
});
const MONTOS = new Set(['tope_mes_usd', 'tope_campana_usd', 'tope_corrida_usd']);

/**
 * El estado de la captura en una frase.
 * @param {{configurado?: boolean, encendida?: boolean, mes?: {gastado?: unknown, tope?: unknown}} | null | undefined} e
 */
export const estadoTexto = e => {
  if (!e?.configurado) return 'No configurada: falta el token de Apify';
  if (!e.encendida) return 'Apagada';
  const queda = (numCaptura(e.mes?.tope) ?? 0) - (numCaptura(e.mes?.gastado) ?? 0);
  return queda < MINIMO_CORRIDA ? 'Encendida, sin presupuesto este mes' : 'Encendida';
};

/**
 * Un monto en dólares: "US$20" si es entero, "US$12,40" si tiene centavos.
 * @param {unknown} usd
 * @returns {string} '' si no se sabe
 */
export const textoMonto = usd => {
  const n = numCaptura(usd);
  if (n == null) return '';
  if (n > 0 && n < 0.005) return 'menos de US$0,01';
  if (Math.abs(n - Math.round(n)) < 0.005) return `US$${Math.round(n)}`;
  return textoCosto(n);
};

/** @param {{gastado?: unknown, tope?: unknown}} g @returns {number | null} el porcentaje gastado, sin tope */
const pctDe = g => {
  const tope = numCaptura(g.tope) ?? 0;
  return tope > 0 ? Math.round(((numCaptura(g.gastado) ?? 0) / tope) * 100) : null;
};

/** "US$12,40 de US$20 · 62 %". @param {{gastado?: unknown, tope?: unknown}} g */
export const resumenGasto = g => {
  const base = `${textoMonto(numCaptura(g.gastado) ?? 0)} de ${textoMonto(numCaptura(g.tope) ?? 0)}`;
  const pct = pctDe(g);
  return pct == null ? base : `${base} · ${pct} %`;
};

/**
 * La barra del gasto: cuánto va (hasta 100) y el nivel (`alto` desde el 80 %, `lleno` sin presupuesto).
 * @param {{gastado?: unknown, tope?: unknown}} g
 * @returns {{pct: number, nivel: 'ok' | 'alto' | 'lleno'}}
 */
export const barraGasto = g => {
  const pct = pctDe(g);
  if (pct == null || pct >= 100) return { pct: 100, nivel: 'lleno' };
  return { pct, nivel: pct >= 80 ? 'alto' : 'ok' };
};

/**
 * Revisa los topes y los días de Ajustes (lo escrito ya leído como número; NaN si está vacío o no se entiende).
 * @param {Partial<Record<keyof typeof RANGOS_CAPTURA, number>>} valores
 * @returns {{ok: boolean, valores: Record<string, number>, errores: Record<string, string>}}
 */
export const validarTopes = valores => {
  /** @type {Record<string, number>} */
  const limpios = {};
  /** @type {Record<string, string>} */
  const errores = {};
  for (const [k, v] of Object.entries(valores)) {
    const rango = /** @type {Record<string, readonly number[]>} */ (RANGOS_CAPTURA)[k];
    if (!rango) continue;
    const [min, max] = rango;
    const monto = MONTOS.has(k);
    const bien = typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max && (monto || Number.isInteger(v));
    if (!bien) errores[k] = monto ? `Escribe un monto entre US$${min} y US$${max}.` : `Escribe un número entero entre ${min} y ${max}.`;
    else limpios[k] = monto ? Math.round(/** @type {number} */ (v) * 100) / 100 : /** @type {number} */ (v);
  }
  return { ok: !Object.keys(errores).length, valores: limpios, errores };
};

/**
 * El tope propio de una campaña (vacío = sin tope propio, vale el general).
 * @param {number} v lo escrito, ya leído (NaN si está vacío)
 * @returns {{ok: true, valor: number | null} | {ok: false, mensaje: string}}
 */
export const validarTopePropio = v => {
  if (Number.isNaN(v)) return { ok: true, valor: null };
  const [min, max] = RANGOS_CAPTURA.tope_campana_usd;
  if (!Number.isFinite(v) || v < min || v > max)
    return { ok: false, mensaje: `Escribe un monto entre US$${min} y US$${max}, o déjalo vacío para usar el general.` };
  return { ok: true, valor: Math.round(v * 100) / 100 };
};

const TIPO_LBL = /** @type {Record<string, string>} */ ({ posts: 'Posts y videos', historias: 'Historias', perfiles: 'Perfiles' });
const MOTIVO_LBL = /** @type {Record<string, string>} */ ({ semanal: 'Semanal', cierre: 'Al cierre', manual: 'Manual',
  diaria: 'Diaria', base: 'Rotación de la base', prueba: 'Prueba' });
const ESTADO_LBL = /** @type {Record<string, string>} */ ({ pendiente: 'Pendiente', corriendo: 'Corriendo', terminada: 'Terminada',
  fallida: 'Falló', sin_presupuesto: 'Sin presupuesto', apagada: 'Apagada', perdida: 'Perdida' });

/**
 * Una corrida de `capturas` como fila de "Últimas corridas". `aviso`: 'ambar' sin presupuesto, 'rojo' si falló o se
 * perdió.
 * @param {{tipo?: string, motivo?: string, campana_id?: string | null, estado?: string, items_pedidos?: unknown,
 *   items_recibidos?: unknown, costo_usd?: unknown, costo_final?: boolean, creada?: string}} c
 * @param {{campanas: Map<string, string>, ahora: Date}} o el nombre de cada campaña por id y la hora de ahora
 */
export const filaCorrida = (c, { campanas, ahora }) => {
  const pedidos = numCaptura(c.items_pedidos), recibidos = numCaptura(c.items_recibidos);
  const costo = textoCosto(c.costo_usd);
  const dia = diaChile(c.creada);
  const hoy = /** @type {string} */ (diaChile(ahora.toISOString()));
  const estado = String(c.estado || '');
  return {
    tipo: TIPO_LBL[String(c.tipo)] || String(c.tipo || '—'),
    motivo: MOTIVO_LBL[String(c.motivo)] || String(c.motivo || '—'),
    campana: !c.campana_id ? 'Varias' : campanas.get(c.campana_id) || 'Otra campaña',
    estado: ESTADO_LBL[estado] || estado || '—',
    items: pedidos == null ? '—' : recibidos == null ? String(pedidos) : `${recibidos} de ${pedidos}`,
    costo: !costo ? '—' : c.costo_final === false && estado === 'terminada' ? `${costo} · preliminar` : costo,
    cuando: dia && c.creada ? `${diaTxt(dia, hoy)}, ${HORA.format(new Date(c.creada))}` : '—',
    aviso: estado === 'sin_presupuesto' ? 'ambar' : estado === 'fallida' || estado === 'perdida' ? 'rojo' : null,
  };
};

/** "Starter" de "STARTER". @param {unknown} plan */
const nombrePlan = plan => {
  const p = String(plan ?? '').trim();
  return p ? p[0].toUpperCase() + p.slice(1).toLowerCase() : '';
};

/**
 * Lo que dice "Probar conexión".
 * @param {{ok?: boolean, plan?: unknown, motivo?: string} | null | undefined} r
 * @returns {{ok: boolean, texto: string}}
 */
export const textoProbar = r => {
  if (r?.ok) {
    const plan = nombrePlan(r.plan);
    return { ok: true, texto: plan ? `Conectado · plan ${plan}` : 'Conectado' };
  }
  switch (r?.motivo) {
    case 'apify_fallo': return { ok: false, texto: 'Apify no respondió: revisa el token o vuelve a intentar en unos minutos' };
    case 'no_configurado': return { ok: false, texto: 'Falta el token de Apify' };
    case 'no_autorizado': return { ok: false, texto: 'Para probar la conexión entra con tu código de verificación' };
    default: return { ok: false, texto: 'No se pudo probar la conexión. Vuelve a intentar en un momento' };
  }
};

/**
 * Lo que dice la cuenta de Apify del mes, si el token deja leerlo ("Apify dice: US$3,10 de US$25 este mes").
 * @param {{usadoMesUsd?: unknown, maxMensualUsd?: unknown} | null | undefined} l
 */
export const textoLimitesApify = l => {
  const usado = numCaptura(l?.usadoMesUsd);
  if (usado == null) return '';
  const max = numCaptura(l?.maxMensualUsd);
  return `Apify dice: ${textoMonto(usado)}${max == null ? '' : ` de ${textoMonto(max)}`} este mes`;
};

/**
 * Los precios de referencia por 1.000 (plan Free, docs/captura-automatica.md §2; los de supabase/functions/captura/
 * actores.js, que un test compara) y el cargo fijo por corrida del actor de historias.
 */
export const PRECIOS_CAPTURA = Object.freeze({ posts_instagram: 2.7, posts_tiktok: 3, historias: 2.8, historias_corrida: 0.099,
  historias_respaldo: 2.5, perfiles_instagram: 2.6, perfiles_tiktok: 5 });
/** Lecturas de cada pieza en un mes (2 semanales + el cierre + 1 manual: PRD §9). */
const LECTURAS_POR_PIEZA = 4;
const SEMANAS_MES = 4.33;
const DIAS_MES = 30;

/**
 * @typedef {{historias?: number, piezasIg?: number, piezasTt?: number, perfilesIg?: number, perfilesTt?: number,
 *   baseIg?: number, baseTt?: number}} VolumenCaptura
 */

/**
 * Cuánto costaría al mes cada tipo con este volumen (US$, sin redondear). La rotación de la base lee cada cuenta una
 * vez cada 90 días: un tercio por mes.
 * @param {VolumenCaptura} v
 * @param {{actorHistorias?: string}} [o]
 * @returns {{historias: number, posts: number, perfiles_activos: number, perfiles_base: number}}
 */
export const estimarCostos = (v, { actorHistorias = 'principal' } = {}) => {
  const x = (/** @type {number | undefined} */ k) => (typeof k === 'number' && Number.isFinite(k) && k > 0 ? k : 0);
  const P = PRECIOS_CAPTURA;
  const usuarios = x(v.historias);
  const historias = !usuarios ? 0 : actorHistorias === 'respaldo'
    ? usuarios * DIAS_MES * P.historias_respaldo / 1000
    : usuarios * DIAS_MES * P.historias / 1000 + DIAS_MES * P.historias_corrida;
  return {
    historias,
    posts: (x(v.piezasIg) * P.posts_instagram + x(v.piezasTt) * P.posts_tiktok) * LECTURAS_POR_PIEZA / 1000,
    perfiles_activos: (x(v.perfilesIg) * P.perfiles_instagram + x(v.perfilesTt) * P.perfiles_tiktok) / 1000 * SEMANAS_MES,
    perfiles_base: (x(v.baseIg) * P.perfiles_instagram + x(v.baseTt) * P.perfiles_tiktok) / 1000 / 3,
  };
};

/** "aprox. US$11 al mes". @param {number} usd */
export const textoEstimado = usd => {
  if (!(usd > 0)) return 'aprox. US$0 al mes';
  if (usd < 1) return 'aprox. menos de US$1 al mes';
  return `aprox. US$${Math.round(usd)} al mes`;
};

/**
 * A quién se le pediría con lo que hay hoy (para el costo estimado). `campanas`: las activas, cada una con sus
 * creadores (estado, piezas comprometidas y cuentas); `cuentas`: todas las de la base.
 *   * historias: los creadores en Aceptó o Publicó con Instagram, una vez cada uno;
 *   * piezas: las comprometidas (al menos 1) de quien no rechazó, en TikTok si tiene (la más cara), si no en Instagram;
 *   * perfiles: las cuentas de Instagram y TikTok de sus creadores, sin repetir; base: todas las de la base.
 * @param {{campanas: readonly {creadores: readonly {id: string, estado?: string, piezas?: unknown,
 *   cuentas: readonly {id: unknown, red?: string}[]}[]}[], cuentas: readonly {red?: string}[]}} o
 * @returns {Required<VolumenCaptura>}
 */
export const volumenCaptura = ({ campanas, cuentas }) => {
  const historias = new Set(), perfilesIg = new Set(), perfilesTt = new Set();
  let piezasIg = 0, piezasTt = 0;
  for (const c of campanas) for (const f of c.creadores) {
    const ig = f.cuentas.filter(k => k.red === 'INSTA'), tt = f.cuentas.filter(k => k.red === 'TIK_TOK');
    ig.forEach(k => perfilesIg.add(k.id));
    tt.forEach(k => perfilesTt.add(k.id));
    if ((f.estado === 'acepto' || f.estado === 'publico') && ig.length) historias.add(f.id);
    if (f.estado === 'rechazo' || (!ig.length && !tt.length)) continue;
    const n = Math.max(1, numCaptura(f.piezas) ?? 0);
    if (tt.length) piezasTt += n; else piezasIg += n;
  }
  return {
    historias: historias.size, piezasIg, piezasTt, perfilesIg: perfilesIg.size, perfilesTt: perfilesTt.size,
    baseIg: cuentas.filter(k => k.red === 'INSTA').length, baseTt: cuentas.filter(k => k.red === 'TIK_TOK').length,
  };
};

/**
 * La línea de una campaña: "Captura: US$1,20 de US$6 este mes" (y "(tope propio)" si un admin le dio uno).
 * @param {{gastado: unknown, tope: unknown, propio: boolean}} g
 */
export const textoGastoCampana = ({ gastado, tope, propio }) =>
  `Captura: ${textoMonto(numCaptura(gastado) ?? 0)} de ${textoMonto(numCaptura(tope) ?? 0)} este mes${propio ? ' (tope propio)' : ''}`;

/**
 * Lo que cambió entre la configuración leída y la nueva (con lo de antes, para Deshacer). Los números se comparan como
 * números ("20.00" de la base es 20).
 * @param {Record<string, unknown>} antes @param {Record<string, unknown>} despues
 * @returns {{cambios: Record<string, unknown>, antes: Record<string, unknown>}}
 */
export const cambiosDeConfig = (antes, despues) => {
  /** @type {Record<string, unknown>} */
  const cambios = {};
  /** @type {Record<string, unknown>} */
  const previo = {};
  for (const [k, v] of Object.entries(despues)) {
    const a = antes[k];
    const igual = typeof v === 'number' ? numCaptura(a) === v : a === v;
    if (!igual) { cambios[k] = v; previo[k] = a; }
  }
  return { cambios, antes: previo };
};

/**
 * @typedef {{encendida: boolean, historias: boolean, posts: boolean, perfiles_activos: boolean, perfiles_base: boolean,
 *   actor_historias: string, tope_mes_usd: number, tope_campana_usd: number, tope_corrida_usd: number,
 *   cierre_dias: number, guardar_imagen_historias: boolean, dias_imagen: number, gastado_mes: number, version: number,
 *   ultimo_aviso: string | null}} ConfigCaptura
 */

/**
 * Lo que devuelve estado_captura() (S98) con los nombres de las columnas de captura_config, los montos como números.
 * @param {any} e
 * @returns {ConfigCaptura | null}
 */
export const configPlana = e => {
  if (!e || typeof e !== 'object') return null;
  const t = e.tipos || {}, k = e.topes || {};
  return {
    encendida: !!e.encendida, historias: !!t.historias, posts: !!t.posts, perfiles_activos: !!t.perfiles_activos,
    perfiles_base: !!t.perfiles_base, actor_historias: e.actor_historias === 'respaldo' ? 'respaldo' : 'principal',
    tope_mes_usd: numCaptura(k.mes) ?? 0, tope_campana_usd: numCaptura(k.campana) ?? 0, tope_corrida_usd: numCaptura(k.corrida) ?? 0,
    cierre_dias: numCaptura(e.cierre_dias) ?? 0, guardar_imagen_historias: !!e.guardar_imagen_historias,
    dias_imagen: numCaptura(e.dias_imagen) ?? 0, gastado_mes: numCaptura(e.gastado_mes) ?? 0,
    version: numCaptura(e.version) ?? 0, ultimo_aviso: typeof e.ultimo_aviso === 'string' ? e.ultimo_aviso : null,
  };
};
