// S97 · La revisión del cliente (/p/revision/<token>): lo puro. La página está en src/publico/revision.js y la base en
// la migración revision_publica (revision_publica y revisar_pieza; S111 le suma el borrador que vio el cliente). El
// cliente ve las piezas de una campaña en Por revisar, Cambios pedidos o Aprobada, con los comentarios que no son
// internos; aprueba o pide cambios (con comentario, hasta 1.000). El equipo firma como "Von Raab": la base nunca manda
// un nombre ni un correo.

/** @typedef {'por_revisar' | 'cambios' | 'aprobada'} EstadoRevision */
/**
 * @typedef {{id: number, estado: string, formato?: string | null, fecha?: string | null, borrador_link?: string | null,
 *   creador?: {usuario?: string | null, red?: string | null} | null,
 *   comentarios?: {texto: string, origen: string, creado: string}[]}} PiezaRevision
 */

/** Los estados que ve el cliente, en el orden en que se muestran. */
export const ESTADOS_REVISION = Object.freeze(/** @type {EstadoRevision[]} */ (['por_revisar', 'cambios', 'aprobada']));
/** Cómo se dice cada estado (los mismos rótulos del Radar, calculo/aprobacion.js). */
export const ROTULO_REVISION = Object.freeze(/** @type {Record<EstadoRevision, string>} */ ({
  por_revisar: 'Por revisar', cambios: 'Cambios pedidos', aprobada: 'Aprobada',
}));
/** El largo máximo del comentario del cliente (revisar_pieza). */
export const COMENTARIO_MAX_CLIENTE = 1000;

const RED = /** @type {Record<string, string>} */ ({ INSTA: 'Instagram', TIK_TOK: 'TikTok', YOUTUBE: 'YouTube', TWEET: 'X' });

/**
 * Cuántas piezas hay en cada estado (lo que no es de la revisión no cuenta).
 * @param {readonly PiezaRevision[]} piezas
 * @returns {{por_revisar: number, cambios: number, aprobada: number, total: number}}
 */
export const resumenRevision = piezas => {
  const r = { por_revisar: 0, cambios: 0, aprobada: 0, total: 0 };
  for (const x of piezas || []) {
    const e = /** @type {EstadoRevision} */ (x?.estado);
    if (!ESTADOS_REVISION.includes(e)) continue;
    r[e] += 1; r.total += 1;
  }
  return r;
};

/**
 * "3 por revisar · 1 con cambios pedidos · 2 aprobadas": solo lo que hay. Sin piezas, vacío.
 * @param {{por_revisar: number, cambios: number, aprobada: number}} r
 */
export const textoResumenRevision = r => [
  r.por_revisar ? `${r.por_revisar} por revisar` : '',
  r.cambios ? `${r.cambios} con cambios pedidos` : '',
  r.aprobada ? `${r.aprobada} ${r.aprobada === 1 ? 'aprobada' : 'aprobadas'}` : '',
].filter(Boolean).join(' · ');

/**
 * Las piezas en el orden en que se revisan: primero las por revisar, después las con cambios pedidos y al final las
 * aprobadas. Dentro de cada grupo, el orden en que llegaron (por fecha, de la base).
 * @template {PiezaRevision} P
 * @param {readonly P[]} piezas @returns {P[]}
 */
export const ordenarParaRevisar = piezas => ESTADOS_REVISION.flatMap(e => (piezas || []).filter(x => x.estado === e));

/** Quién escribió un comentario, dicho para el cliente: el equipo es "Von Raab"; el cliente, "Tú". @param {unknown} origen */
export const quienDijo = origen => (origen === 'cliente' ? 'Tú' : 'Von Raab');

/**
 * El link del borrador si es http o https (lo único que se abre); si no, null.
 * @param {unknown} url @returns {string | null}
 */
export const linkBorrador = url => {
  const s = typeof url === 'string' ? url.trim() : '';
  return /^https?:\/\/\S+$/i.test(s) ? s : null;
};

/**
 * Por qué no se puede mandar una decisión, o '' si se puede.
 * @param {'aprobada' | 'cambios'} decision @param {unknown} texto
 */
export const motivoDecision = (decision, texto) => {
  const t = String(texto ?? '').trim();
  if (decision === 'cambios' && !t) return 'Escribe qué hay que cambiar para pedir cambios.';
  if (t.length > COMENTARIO_MAX_CLIENTE) return 'El comentario puede tener hasta 1.000 caracteres.';
  return '';
};

const ERRORES = /** @type {Record<string, string>} */ ({
  demasiadas_respuestas: 'Vas muy rápido: espera un momento',
  pieza_no_por_revisar: 'Esta pieza cambió mientras la mirabas: ya está al día',
  pieza_ajena: 'Esta pieza ya no está en la revisión',
  // S111 (BUG-2): el equipo cambió el link con la página abierta; la página trae el nuevo
  borrador_cambio: 'El borrador cambió mientras lo mirabas. Revisa el nuevo antes de decidir.',
  falta_comentario: 'Escribe qué hay que cambiar para pedir cambios.',
  comentario_largo: 'El comentario puede tener hasta 1.000 caracteres.',
});
/** Lo que dice la tarjeta si la base no guardó la decisión. @param {string | null | undefined} codigo */
export const textoErrorRevision = codigo => (codigo && Object.hasOwn(ERRORES, codigo) ? ERRORES[codigo] : 'No se guardó');

// una fecha sola ('2027-05-10') se lee a mediodía: a medianoche UTC, en Chile caería el día anterior
const DIA = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
/**
 * "Reel · Instagram · 10 de mayo": formato, red y fecha (lo que haya).
 * @param {PiezaRevision} x
 */
export const lineaPieza = x => {
  const red = x.creador?.red ? (RED[x.creador.red] || x.creador.red) : '';
  const f = typeof x.fecha === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.fecha) ? DIA.format(new Date(`${x.fecha}T12:00:00Z`)) : '';
  return [x.formato || 'Pieza', red, f].filter(Boolean).join(' · ');
};
