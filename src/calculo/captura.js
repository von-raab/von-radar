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
