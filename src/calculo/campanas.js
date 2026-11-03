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
 * una campaña sin autor (las cargadas por el importador) no es de nadie.
 * @template {{created_by?: string | null, updated_at?: string | null}} C
 * @param {C[]} campanas
 * @param {string | null | undefined} quien el id de auth.uid() de quien entró
 * @returns {C[]}
 */
export const campanasDe = (campanas, quien) => {
  if (!quien) return [];
  return campanas.filter(c => c.created_by === quien)
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
};
