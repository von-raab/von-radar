// Un elemento de la página por su id.

/**
 * @param {string} id
 * @returns {any} el elemento, o null si no está
 */
export const $ = id => document.getElementById(id);

/**
 * El mensaje de estado de un formulario: `mensajeEn('cuMsg')(texto, tipo)` lo muestra con su tipo ('error' si no se
 * dice; 'ok' en verde) y con texto vacío lo esconde. Si el elemento no está, no hace nada.
 * @param {string} id @returns {(texto: string, tipo?: string) => void}
 */
export const mensajeEn = id => (texto, tipo = 'error') => {
  const m = $(id); if (!m) return;
  m.hidden = !texto; m.textContent = texto; m.dataset.tipo = tipo;
};

/** "Mostrar" / "Ocultar" de un campo de contraseña: el botón nombra su campo en aria-controls. @param {Element} btn */
export const verClave = btn => {
  const campo = $(/** @type {string} */ (btn.getAttribute('aria-controls')));
  const ver = campo.getAttribute('type') === 'password';
  campo.setAttribute('type', ver ? 'text' : 'password');
  btn.setAttribute('aria-pressed', String(ver));
  btn.textContent = ver ? 'Ocultar' : 'Mostrar';
};

/**
 * Adónde vuelve el foco al cerrar un diálogo: a quien lo abrió, si sigue en la página; si se abrió con un atajo desde
 * la página (el foco estaba en el body) o quien lo abrió ya no está, a `respaldo` (el botón que lo abre).
 * @template T @param {any} volver @param {T} respaldo @param {any} [body] @returns {any}
 */
export const focoAlCerrar = (volver, respaldo, body = document.body) =>
  volver && volver !== body && volver.isConnected ? volver : respaldo;

// 2026-11-17: el último HTML que ponerHTML puso en cada elemento.
const PUESTO = new WeakMap();
/**
 * Pone ese HTML en el elemento solo si cambió desde la última vez que se puso con ponerHTML. Repintar con lo mismo
 * (un cambio en vivo que no toca lo que se ve, los mismos resultados) no reemplaza los nodos: las fotos ya cargadas,
 * el foco y el hover se quedan, y el navegador no vuelve a calcular estilos ni posiciones. Quien cambie esos nodos por
 * su cuenta (marcar una casilla) llama a olvidarHTML, y el próximo se asigna igual.
 * @param {{innerHTML: string}} el @param {string} html
 * @returns {boolean} si lo puso
 */
export const ponerHTML = (el, html) => {
  if (PUESTO.get(el) === html) return false;
  el.innerHTML = html;
  PUESTO.set(el, html);
  return true;
};
/** Olvida lo que ponerHTML puso en el elemento. @param {object} el */
export const olvidarHTML = el => { PUESTO.delete(el); };
