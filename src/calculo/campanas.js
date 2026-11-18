// Lo puro de las campañas armadas en el Radar (S31): en qué estado está cada una para quien la creó.
// No toca el DOM ni el estado: la fecha de hoy llega por parámetro.

/** @typedef {'borrador' | 'en_curso' | 'terminada' | 'cerrada'} EstadoPropio */

/** Cómo se muestra cada estado en "Tus campañas", la vista de la campaña y el calendario. */
export const ESTADO_PROPIO_LBL = Object.freeze({
  borrador: 'Borrador', en_curso: 'En curso', terminada: 'Terminada', cerrada: 'Cerrada',
});

/**
 * 2026-11-18: si el equipo la cerró a mano ("Cerrar campaña", solo en B y solo las armadas en el Radar): `extra.cerrada`
 * en true (el adaptador sube las llaves de `extra` a la campaña). "Reabrir" la deja en false. Las del export de Lefty se
 * cierran solas con sus resultados (`piezas`, ver `estaCerrada` de alertas.js), pero eso no las marca "Cerrada".
 * @param {any} c
 */
export const cerradaAMano = c => c?.cerrada === true;

/**
 * Si se puede cerrar o reabrir a mano: armada en el Radar (las que se editan) y no archivada. Quién puede lo decide la
 * misma RLS de editarla (S81: admin, quien la creó o un responsable); quien no puede editarla tampoco la ve.
 * @param {any} c
 */
export const sePuedeCerrar = c => !!c && c.origen === 'radar' && !estaArchivada(c);

/**
 * El estado de una campaña propia: `cerrada` si el equipo la cerró a mano (2026-11-18); si no, por sus fechas:
 * `terminada` si su fecha de término ya pasó, `borrador` si todavía no empieza (sin fecha de inicio o con una futura:
 * S36 la deja obligatoria) y `en_curso` en cualquier otro caso. Las fechas van en ISO (AAAA-MM-DD), que se compara
 * como texto.
 * @param {{desde?: string | null, hasta?: string | null, cerrada?: boolean}} c
 * @param {string} hoy AAAA-MM-DD
 * @returns {EstadoPropio}
 */
export const estadoPropio = (c, hoy) => {
  if (cerradaAMano(c)) return 'cerrada';
  if (c.hasta && c.hasta < hoy) return 'terminada';
  if (!c.desde || c.desde > hoy) return 'borrador';
  return 'en_curso';
};

/**
 * Las campañas de una persona, la más nueva primero (por updated_at): las que creó y, desde S81, las que tiene a
 * cargo (`aCargo`: los ids, como texto, donde figura como responsable). Sin `quien` no hay ninguna: una campaña
 * sin autor (las cargadas por el importador) no es de nadie. Desde S68, sin las archivadas.
 * @template {{id?: any, created_by?: string | null, updated_at?: string | null}} C
 * @param {C[]} campanas
 * @param {string | null | undefined} quien el id de auth.uid() de quien entró
 * @param {ReadonlySet<string>} [aCargo] ids de las campañas donde es responsable (idsACargo de responsables.js)
 * @returns {C[]}
 */
export const campanasDe = (campanas, quien, aCargo) => {
  if (!quien) return [];
  return campanas.filter(c => (c.created_by === quien || !!aCargo?.has(String(c.id))) && !estaArchivada(c))
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
};

/**
 * La última campaña que guardó una persona (por updated_at, firmada con su id en `updated_by`), para "Seguir
 * donde quedaste" del Home. Sin las archivadas: archivar también firma `updated_by` y sube `updated_at`, y una
 * archivada "deja de salir en el Home" (U4). Sin nada suyo, o sin `quien`, null.
 * @template {{updated_by?: string | null, updated_at?: string | null}} C
 * @param {readonly C[]} campanas
 * @param {string | null | undefined} quien el id de auth.uid() de quien entró
 * @returns {C | null}
 */
export const ultimaCampanaDe = (campanas, quien) => {
  if (!quien) return null;
  let mejor = null;
  for (const c of campanas) {
    if (c.updated_by !== quien || estaArchivada(c)) continue;
    if (!mejor || String(c.updated_at || '') > String(mejor.updated_at || '')) mejor = c;
  }
  return mejor;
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
 * 2026-11-17: cómo se nombra archivar o desarchivar en el historial de Deshacer ("Deshacer: archivar «Navidad»").
 * @param {unknown} nombre @param {boolean} archivar
 */
export const queArchivar = (nombre, archivar) => {
  const n = String(nombre ?? '').trim();
  return `${archivar ? 'archivar' : 'desarchivar'} ${n ? `«${n}»` : 'la campaña'}`;
};

/**
 * 2026-11-18: cómo se nombra cerrar o reabrir en el historial de Deshacer ("Deshacer: cerrar «Navidad»").
 * @param {unknown} nombre @param {boolean} cerrar
 */
export const queCerrar = (nombre, cerrar) => {
  const n = String(nombre ?? '').trim();
  return `${cerrar ? 'cerrar' : 'reabrir'} ${n ? `«${n}»` : 'la campaña'}`;
};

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
