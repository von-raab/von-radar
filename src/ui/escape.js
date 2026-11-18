// El único esc() de src/ (lo revisa ui/escape.test.js). Sin imports a propósito: lo usan también las páginas
// públicas (src/publico/), que no cargan la app, y así no arrastran ui/version.js ni nada más. En la app se sigue
// importando de ui/formato.js, que lo reexporta.

// Escapa también la comilla simple: hay atributos armados entre comillas simples (data-graf,
// data-pto), y un apóstrofe en el texto los cortaba y dejaba colar otros atributos.
/**
 * Escapa un texto para meterlo en HTML, también entre comillas de un atributo. Sin texto (null, undefined) da ''.
 * @param {unknown} s
 * @returns {string}
 */
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
