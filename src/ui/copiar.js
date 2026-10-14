// Los botones de "Copiar": copian al portapapeles y avisan en el mismo botón. Sin sonido, como
// fueron siempre.

/**
 * Copia `texto` y lo avisa en el botón: `ok` durante `ms` y después vuelve a `vuelta` (o al texto
 * que tenía). Si el navegador no deja copiar, o si armar el texto falla, el botón dice "No se
 * pudo copiar" y se queda así.
 * @param {{textContent: string|null}} btn
 * @param {string | (() => string)} texto el texto, o una función que lo arma recién al copiar
 * @param {{ok?: string, vuelta?: string, ms?: number}} [opciones]
 * @returns {Promise<void>}
 */
export const copiarBtn = async (btn, texto, {ok = '✓ Copiado', vuelta, ms = 1600} = {}) => {
  try {
    await navigator.clipboard.writeText(typeof texto === 'function' ? texto() : texto);
    const antes = vuelta ?? btn.textContent;
    btn.textContent = ok;
    setTimeout(() => { btn.textContent = antes; }, ms);
  } catch { btn.textContent = 'No se pudo copiar'; }
};
