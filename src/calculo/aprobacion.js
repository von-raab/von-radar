// La aprobación de contenido por pieza (S96, solo en B): lo puro. Una pieza comprometida (`piezas_plan`, S87) de una
// campaña que pide aprobación (`campanas.extra.aprobacion`, S95; la carga lo deja en `campana.aprobacion`) pasa por
// Pendiente → Por revisar → Cambios pedidos (con comentario) → Aprobada → Publicada. Publicada la pone la base al
// registrarse su publicación (el vínculo de S87); si no estaba aprobada, queda `extra.sin_aprobar`. Las transiciones
// son las de `private.transicion_pieza` (migración aprobacion_piezas; el test revisa que sean las mismas) y el cambio
// lo hace la RPC cambiar_estado_pieza. Los comentarios son internos (solo el equipo) o con el cliente (S97).

/** @typedef {'pendiente' | 'por_revisar' | 'cambios' | 'aprobada' | 'publicada'} EstadoPieza */
/**
 * @typedef {{id?: number, formato?: string | null, estado?: string | null, pieza_id?: number | null,
 *   borrador_link?: string | null, extra?: Record<string, any> | null}} PiezaAprobacion
 * @typedef {{id: number, pieza_plan_id?: number, autor?: string | null, origen?: string | null, interno?: boolean | null,
 *   texto?: string | null, accion?: string | null, creado?: string | null}} ComentarioPieza
 * @typedef {{a: EstadoPieza, rotulo: string, listo: boolean, motivo: string,
 *   comentario: 'no' | 'opcional' | 'obligatorio'}} AccionPieza
 */

/** Los estados, en el orden del flujo. */
export const ESTADOS_PIEZA = Object.freeze(/** @type {EstadoPieza[]} */ (['pendiente', 'por_revisar', 'cambios', 'aprobada', 'publicada']));
/** Cómo se dice cada estado. */
export const ROTULO_ESTADO = Object.freeze(/** @type {Record<EstadoPieza, string>} */ ({
  pendiente: 'Pendiente', por_revisar: 'Por revisar', cambios: 'Cambios pedidos', aprobada: 'Aprobada', publicada: 'Publicada',
}));
/** Las transiciones válidas (de, a): las mismas de private.transicion_pieza. */
export const TRANSICIONES = Object.freeze([
  ['pendiente', 'por_revisar'], ['por_revisar', 'cambios'], ['por_revisar', 'aprobada'], ['cambios', 'por_revisar'],
  ['aprobada', 'por_revisar'],
]);
/** El largo máximo del link del borrador y de un comentario (los checks de la base). */
export const BORRADOR_MAX = 500;
export const COMENTARIO_MAX = 2000;

/** ¿Se puede pasar de `de` a `a`? @param {unknown} de @param {unknown} a */
export const transicionValida = (de, a) => TRANSICIONES.some(([x, y]) => x === de && y === a);

/** ¿La campaña pide aprobación antes de publicar? @param {{aprobacion?: unknown} | null | undefined} campana */
export const requiereAprobacion = campana => campana?.aprobacion === true;

/** ¿Es un link de borrador que la base acepta (http o https, sin espacios, hasta 500)? @param {unknown} v */
export const borradorValido = v => typeof v === 'string' && v.length <= BORRADOR_MAX && /^https?:\/\/\S+$/i.test(v);

/** ¿Se publicó sin estar aprobada (en una campaña que pedía aprobación)? @param {PiezaAprobacion} f */
export const sinAprobar = f => f?.estado === 'publicada' && f?.extra?.sin_aprobar === true;

/** El estado dicho en palabras ("Publicada sin aprobación" si corresponde). @param {PiezaAprobacion} f */
export const textoEstado = f => {
  if (sinAprobar(f)) return 'Publicada sin aprobación';
  return ROTULO_ESTADO[/** @type {EstadoPieza} */ (f?.estado)] || ROTULO_ESTADO.pendiente;
};

/**
 * Lo que se puede hacer con una pieza en ese estado: el estado al que pasa, el rótulo del botón, si está lista (y si
 * no, por qué no avanza) y si pide comentario.
 * @param {unknown} estado @param {{tieneBorrador: boolean}} o
 * @returns {AccionPieza[]}
 */
export const accionesPosibles = (estado, { tieneBorrador }) => {
  const enviar = (rotulo) => /** @type {AccionPieza} */ ({ a: 'por_revisar', rotulo, listo: tieneBorrador,
    motivo: tieneBorrador ? '' : 'Pega el link del borrador para enviarla a revisión.', comentario: 'no' });
  switch (estado) {
    case 'pendiente': return [enviar('Enviar a revisión')];
    case 'cambios': return [enviar('Enviar el borrador nuevo')];
    case 'por_revisar': return [
      { a: 'cambios', rotulo: 'Pedir cambios', listo: true, motivo: '', comentario: 'obligatorio' },
      { a: 'aprobada', rotulo: 'Aprobar', listo: true, motivo: '', comentario: 'opcional' },
    ];
    case 'aprobada': return [{ a: 'por_revisar', rotulo: 'Reabrir', listo: true, motivo: '', comentario: 'obligatorio' }];
    default: return [];
  }
};

/** @param {ComentarioPieza} a @param {ComentarioPieza} b */
const porCreado = (a, b) => String(a.creado || '').localeCompare(String(b.creado || '')) || a.id - b.id;

/**
 * El último pedido de cambios (el comentario más nuevo con accion = cambios), o null.
 * @param {readonly ComentarioPieza[]} comentarios
 * @returns {ComentarioPieza | null}
 */
export const ultimoPedidoDeCambios = comentarios => [...comentarios].filter(c => c.accion === 'cambios').sort(porCreado).pop() ?? null;

/**
 * Los comentarios de una pestaña del panel, del más viejo al más nuevo: "cliente" (los que ve el cliente y los que
 * escribió él) o "internos" (solo el equipo).
 * @param {readonly ComentarioPieza[]} comentarios @param {'cliente' | 'internos'} pestana
 */
export const comentariosDe = (comentarios, pestana) =>
  comentarios.filter(c => (pestana === 'internos') === (c.interno === true)).sort(porCreado);

/** Dónde quedó un comentario, dicho para la persona. @param {ComentarioPieza} c */
export const dondeQuedo = c => (c.origen === 'cliente' ? 'Del cliente' : c.interno ? 'Interno' : 'Lo ve el cliente');

/**
 * El texto de "Copiar para el creador": lo que se pidió cambiar y el link del borrador. Sin un pedido de cambios, ''.
 * @param {PiezaAprobacion} f @param {readonly ComentarioPieza[]} comentarios
 */
export const paraElCreador = (f, comentarios) => {
  const pedido = ultimoPedidoDeCambios(comentarios);
  if (!pedido) return '';
  const base = `Cambios pedidos para tu ${f.formato || 'pieza'}:\n${String(pedido.texto || '').trim()}`;
  return f.borrador_link ? `${base}\n\nTu borrador: ${f.borrador_link}` : base;
};

/** @type {Record<string, string>} */
const MOTIVOS = {
  falta_borrador: 'Falta el link del borrador.',
  falta_comentario: 'Escribe qué hay que cambiar.',
  movida: 'Alguien la movió después: queda como esa persona la dejó.',
  transicion: 'La pieza cambió de estado mientras tanto: actualiza la página.',
  publicada: 'Ya está publicada: no cambia de estado.',
  no_existe: 'Esa pieza ya no está o no la ves.',
  largo: `El comentario es muy largo: hasta ${COMENTARIO_MAX.toLocaleString('es-CL')} caracteres.`,
};
/** Lo que la base dijo (el mensaje de un VR014), en palabras. @param {unknown} mensaje */
export const motivoAprobacion = mensaje => MOTIVOS[String(mensaje ?? '').trim()] || 'La base no dejó cambiar el estado de la pieza.';

/**
 * Cómo se nombra un cambio de estado en el historial de Deshacer: "Reel de @ana a Aprobada".
 * @param {unknown} usuario @param {string} formato @param {EstadoPieza} estado
 */
export const queEstadoPieza = (usuario, formato, estado) =>
  `${formato} de @${String(usuario ?? '').trim().replace(/^@+/, '')} a ${ROTULO_ESTADO[estado] || estado}`;

/**
 * S97: ¿la pieza abierta en el panel cambió en la base (otra persona o el cliente desde su enlace de revisión)? Entonces
 * hay que releer sus comentarios: la tabla de comentarios no llega en vivo, el cambio de la pieza sí.
 * @param {{estado?: string | null, revisado_en?: string | null, updated_at?: string | null} | null | undefined} antes
 * @param {{estado?: string | null, revisado_en?: string | null, updated_at?: string | null} | null | undefined} ahora
 */
export const hayQueReleer = (antes, ahora) => !!antes && !!ahora && (antes.estado !== ahora.estado
  || (antes.revisado_en ?? null) !== (ahora.revisado_en ?? null) || (antes.updated_at ?? null) !== (ahora.updated_at ?? null));
