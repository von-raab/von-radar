// "Salir" y el aviso de sesión cerrada (SIGNED_OUT de supabase-js), juntos en un solo lugar. Como inactividad.js, lo
// usa arranque.js; lo que necesita (salir de Auth, soltar lo de la sesión, recargar) le llega por parámetro.
//
// - salirYRecargar: "Salir" desde esta pestaña (el botón, el cierre por inactividad de S76, la sesión vencida de S82).
//   Sale y recarga la página al terminar, pase lo que pase, para que no quede nada en memoria.
// - alCerrarse: lo que hace el aviso SIGNED_OUT (también cuando la sesión se cierra en otra pestaña u otro aparato):
//   suelta lo de la sesión y, con el Radar abierto, recarga.

/**
 * @param {{
 *   salir: () => Promise<unknown>,
 *   limpiar: () => Promise<unknown>,
 *   radarAbierto: () => boolean,
 *   recargar: () => void,
 * }} d
 */
export const crearSalida = ({ salir, limpiar, radarAbierto, recargar }) => ({
  salirYRecargar: async () => {
    try { await salir(); } finally { recargar(); }
  },
  alCerrarse: () => limpiar().finally(() => { if (radarAbierto()) recargar(); }),
});
