// @ts-check
// S100 · Las historias de Instagram capturadas automáticamente (supabase/functions/captura), en la vista de una campaña
// (solo B, vistas/historias-capturadas.js). Lo puro: cuándo se muestra la sección, qué coincidió dicho en palabras, la
// fecha y hora de Chile (Intl) y cómo dice el plan que una pieza Story la cumplió una historia capturada. Es una ayuda,
// no la prueba oficial: la nota de arriba dice que pueden faltar.

/** La nota de la sección (docs/captura-automatica.md §3: frágil, sin cuentas privadas). */
export const NOTA_HISTORIAS = 'Capturadas automáticamente: pueden faltar historias (cuentas privadas, días en que el servicio falló).';

const ZONA = 'America/Santiago';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const PARTES = new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, year: 'numeric', month: 'numeric', day: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * ¿Se muestra "Historias capturadas"? Solo con la captura configurada (APIFY_TOKEN) y encendida, y con alguna. Sin
 * token o apagada, la sección no existe.
 * @param {{configurado?: boolean, encendida?: boolean} | null | undefined} estado @param {number} n
 */
export const seccionHistoriasVisible = (estado, n) => !!(estado?.configurado && estado.encendida && n > 0);

/** @param {unknown} v @returns {string[]} */
const lista = v => (Array.isArray(v) ? v.map(x => String(x ?? '').trim()).filter(Boolean) : []);

/**
 * Qué coincidió, en palabras: "Menciona @marca", "#hashtag", "Enlace", "Colaboración pagada". La base guarda solo si
 * coincidió (no con qué cuenta ni con qué hashtag): si la campaña tiene una sola cuenta de la marca o una sola keyword,
 * se nombra; si no, se dice en general.
 * @param {{menciona_marca?: boolean, hashtag_campana?: boolean, enlace_campana?: boolean, pagada?: boolean}} h
 * @param {Record<string, any> | null | undefined} campana la fila (con `extra`) o la campaña en memoria (el brief arriba)
 * @returns {string[]}
 */
export const coincidenciasTxt = (h, campana) => {
  const extra = { ...(campana || {}), ...(campana?.extra && typeof campana.extra === 'object' ? campana.extra : {}) };
  const cuentas = lista(extra.cuentas_marca).map(c => c.replace(/^@+/, ''));
  const keywords = lista(extra.keywords).map(k => k.replace(/^#+/, '').replace(/\s+/g, '').toLowerCase());
  /** @type {string[]} */
  const out = [];
  if (h.menciona_marca) out.push(cuentas.length === 1 ? `Menciona @${cuentas[0]}` : 'Menciona a la marca');
  if (h.hashtag_campana) out.push(keywords.length === 1 ? `#${keywords[0]}` : 'Hashtag de la campaña');
  if (h.enlace_campana) out.push('Enlace');
  if (h.pagada) out.push('Colaboración pagada');
  return out;
};

/**
 * "17 nov, 17:06" en la hora de Chile, o "" si no hay fecha.
 * @param {unknown} iso
 */
export const fechaHoraHistoria = iso => {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = Object.fromEntries(PARTES.formatToParts(d).map(x => [x.type, x.value]));
  return `${Number(p.day)} ${MESES[Number(p.month) - 1]}, ${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
};

/**
 * La más nueva primero (por cuándo se publicó; sin eso, por cuándo se capturó). Una lista nueva.
 * @template {{publicada_en?: string | null, creada?: string | null}} H
 * @param {readonly H[]} historias
 * @returns {H[]}
 */
export const ordenarHistorias = historias => [...historias].sort((a, b) =>
  String(b.publicada_en || b.creada || '').localeCompare(String(a.publicada_en || a.creada || '')));

/**
 * ¿La pieza la registró la captura de historias? (extra.captura.historia, lo que escribe la función).
 * @param {{extra?: any} | null | undefined} pieza
 */
export const esDeHistoriaCapturada = pieza => pieza?.extra?.captura?.historia === true;

/**
 * Cómo dice el plan (S87) que una pieza comprometida quedó publicada.
 * @param {{extra?: any} | null | undefined} pieza la publicación que la cumplió
 */
export const textoPublicadaPlan = pieza => (esDeHistoriaCapturada(pieza) ? 'Publicada · capturada automáticamente' : 'Publicada');
