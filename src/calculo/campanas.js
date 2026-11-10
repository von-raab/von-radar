// Lo puro de las campañas armadas en el Radar (S31): en qué estado está cada una para quien la creó.
// No toca el DOM ni el estado: la fecha de hoy llega por parámetro.

/** @typedef {'borrador' | 'en_curso' | 'terminada'} EstadoPropio */

/** Cómo se muestra cada estado en "Tus campañas". */
export const ESTADO_PROPIO_LBL = Object.freeze({
  borrador: 'Borrador', en_curso: 'En curso', terminada: 'Terminada',
});

/**
 * El estado de una campaña propia, por sus fechas: `terminada` si su fecha de término ya pasó,
 * `borrador` si todavía no empieza (sin fecha de inicio o con una futura: S36 la deja obligatoria) y
 * `en_curso` en cualquier otro caso. Las fechas van en ISO (AAAA-MM-DD), que se compara como texto.
 * @param {{desde?: string | null, hasta?: string | null}} c
 * @param {string} hoy AAAA-MM-DD
 * @returns {EstadoPropio}
 */
export const estadoPropio = (c, hoy) => {
  if (c.hasta && c.hasta < hoy) return 'terminada';
  if (!c.desde || c.desde > hoy) return 'borrador';
  return 'en_curso';
};

/**
 * Las campañas que creó una persona, la más nueva primero (por updated_at). Sin `quien` no hay ninguna:
 * una campaña sin autor (las cargadas por el importador) no es de nadie. Desde S68, sin las archivadas.
 * @template {{created_by?: string | null, updated_at?: string | null}} C
 * @param {C[]} campanas
 * @param {string | null | undefined} quien el id de auth.uid() de quien entró
 * @returns {C[]}
 */
export const campanasDe = (campanas, quien) => {
  if (!quien) return [];
  return campanas.filter(c => c.created_by === quien && !estaArchivada(c))
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
};

/* ---------- archivadas (S68) ----------
   Una campaña archivada (campanas.archivada_en, la fecha la pone la base) no sale en el Home, las alertas, el
   calendario, Clientes ni el buscador; la lista de Campañas la muestra con el filtro "Archivadas". */

/** @param {any} c una campaña (con `archivada_en` si está archivada) @returns {boolean} */
export const estaArchivada = c => !!c?.archivada_en;

/**
 * Las campañas que no están archivadas, en el mismo orden (una lista nueva).
 * @template C
 * @param {readonly C[]} campanas
 * @returns {C[]}
 */
export const sinArchivadas = campanas => campanas.filter(c => !estaArchivada(c));

/**
 * Los KPI "Campañas activas" y "Campañas finalizadas" del Home (S75): sin las archivadas, como el resto.
 * @template C
 * @param {readonly C[]} campanas
 * @param {(c: C) => string} estadoDe el estado de la campaña ('activa', 'fin', 'pool'…)
 * @returns {{activas: number, finalizadas: number}}
 */
export const kpisCampanas = (campanas, estadoDe) => {
  const vivas = sinArchivadas(campanas);
  return {
    activas: vivas.filter(c => estadoDe(c) === 'activa').length,
    finalizadas: vivas.filter(c => estadoDe(c) === 'fin').length,
  };
};

/** Los filtros de la lista de Campañas en B: [valor, etiqueta]. '' es "Todas" (sin las archivadas). */
export const FILTROS_LISTA = Object.freeze([['', 'Todas'], ['activa', 'Activas'], ['fin', 'Finalizadas'],
  ['pool', 'Pools'], ['archivada', 'Archivadas']]);

/**
 * Las campañas que muestra la lista con un filtro: "Archivadas" trae solo esas (de cualquier estado); los demás
 * filtros, solo las que no están archivadas.
 * @template C
 * @param {readonly C[]} campanas
 * @param {string} filtro '' | 'activa' | 'fin' | 'pool' | 'archivada'
 * @param {(c: C) => string} estado el estado de cada una ('activa', 'fin' o 'pool': estadoCamp de estado.js)
 * @returns {C[]}
 */
export const filtrarLista = (campanas, filtro, estado) => filtro === 'archivada'
  ? campanas.filter(estaArchivada)
  : campanas.filter(c => !estaArchivada(c) && (!filtro || estado(c) === filtro));
