// La cabecera de los modales (.nfotop): título, bajada y la ✕ de cerrar. Quien abre el modal
// le engancha el cierre a la ✕ por su id.

/**
 * @param {string} titulo HTML: lo que venga de los datos ya tiene que llegar escapado
 * @param {string} bajada HTML, igual que el título
 * @param {{idCerrar?: string, ancho?: boolean}} [opciones] idCerrar: el id de la ✕ (por defecto
 *   cmpX, la del modal general); ancho: el título ocupa todo el ancho y la ✕ queda contra el
 *   borde, como en casi todos (con false queda pegada al título)
 * @returns {string}
 */
export const cabeceraModal = (titulo, bajada, {idCerrar = 'cmpX', ancho = true} = {}) =>
  `<div class="nfotop"><div${ancho ? ' style="flex:1"' : ''}><h3>${titulo}</h3>
      <div class="de">${bajada}</div></div>
      <button class="cerrar" id="${idCerrar}" aria-label="Cerrar">✕</button></div>`;
