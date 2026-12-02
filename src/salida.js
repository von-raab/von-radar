// "Salir" y el aviso de sesión cerrada (SIGNED_OUT de supabase-js), juntos en un solo lugar. Como inactividad.js, lo
// usa arranque.js; lo que necesita (salir de Auth, soltar lo de la sesión, recargar) le llega por parámetro.
//
// - salirYRecargar: "Salir" desde esta pestaña (el botón, el cierre por inactividad de S76, la sesión vencida de S82).
//   Sale y recarga la página al terminar, pase lo que pase, para que no quede nada en memoria.
// - alCerrarse: lo que hace el aviso SIGNED_OUT (también cuando la sesión se cierra en otra pestaña u otro aparato):
//   suelta lo de la sesión y, con el Radar abierto, recarga.
//
// Mientras esta pestaña está saliendo, el aviso no recarga: lo hace salirYRecargar al terminar. Desde supabase-js
// 2.119, signOut({scope: 'local'}) borra la sesión y avisa SIGNED_OUT ANTES de pedir `/logout` (el que revoca el
// refresh token en Auth); si el aviso recargara, la recarga cortaría ese pedido y la sesión quedaría viva en el
// servidor. Con 2.118 el aviso llegaba después de `/logout` y solo recargaba dos veces.

// Auditoría de fiabilidad (2026-11-18): el aviso al cerrar la pestaña (beforeunload, ui/guardado.js) pregunta mientras
// algo se está guardando. Cuando recarga el propio Radar (Salir, la sesión cerrada) no pregunta: lo pendiente ya tuvo
// su tiempo antes de salir, y sin sesión la base lo rechazaría igual.
let aProposito = false;
/** ¿La recarga que viene la pidió el Radar (salirYRecargar, alCerrarse)? */
export const recargaAProposito = () => aProposito;

/**
 * @param {{
 *   salir: () => Promise<unknown>,
 *   limpiar: () => Promise<unknown>,
 *   radarAbierto: () => boolean,
 *   recargar: () => void,
 * }} d
 */
export const crearSalida = ({ salir, limpiar, radarAbierto, recargar }) => {
  let saliendo = false;   // no vuelve a false: al terminar, la página se recarga
  const recargarAProposito = () => { aProposito = true; recargar(); };
  return {
    salirYRecargar: async () => {
      saliendo = true;
      try { await salir(); } finally { recargarAProposito(); }
    },
    alCerrarse: () => limpiar().finally(() => { if (radarAbierto() && !saliendo) recargarAProposito(); }),
  };
};
