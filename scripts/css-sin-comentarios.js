// S115 (CAR-1): el CSS de la app sale del build sin comentarios. El CSS no se minifica (vite.config.js, minify:false:
// lightningcss junta selectores en :is() y reescribe las media queries), pero los comentarios eran 109 KB de los
// ~600 KB que bloquean el primer pintado. Esto borra solo los comentarios: lo que va dentro de un string o de un url()
// queda tal cual, y entre dos nombres deja un comentario vacío para no juntarlos en uno. Test:
// scripts/css-sin-comentarios.test.js (y scripts/build-sin-espacios.test.js, con la config de verdad).

const NOMBRE = /[\w-]/;

/**
 * El CSS sin sus comentarios de bloque, y sin las líneas que quedan vacías.
 * @param {string} css
 * @returns {string}
 */
export const sinComentariosCss = css => {
  let out = '';
  let i = 0;
  const copiarString = comilla => {
    let j = i + 1;
    while (j < css.length && css[j] !== comilla) j += css[j] === '\\' ? 2 : 1;
    out += css.slice(i, j + 1); i = j + 1;
  };
  while (i < css.length) {
    const c = css[i];
    if (c === '"' || c === "'") { copiarString(c); continue; }
    if (/^url\(\s*[^\s"')]/i.test(css.slice(i, i + 6)) && (i === 0 || !NOMBRE.test(css[i - 1]))) {
      const fin = css.indexOf(')', i);
      const hasta = fin < 0 ? css.length : fin + 1;
      out += css.slice(i, hasta); i = hasta; continue;
    }
    if (c === '/' && css[i + 1] === '*') {
      const fin = css.indexOf('*/', i + 2);
      i = fin < 0 ? css.length : fin + 2;
      if (NOMBRE.test(out.at(-1) || '') && NOMBRE.test(css[i] || '')) out += '/**/';
      continue;
    }
    out += c; i++;
  }
  const fin = out.endsWith('\n') ? '\n' : '';
  return out.split('\n').filter(l => l.trim()).join('\n') + fin;
};

/** El plugin de Vite: pasa cada .css del bundle por sinComentariosCss. */
export const cssSinComentarios = () => ({
  name: 'css-sin-comentarios',
  enforce: /** @type {const} */ ('post'),
  /** @param {unknown} _ @param {Record<string, {type: string, fileName: string, source?: string | Uint8Array}>} bundle */
  generateBundle(_, bundle) {
    for (const archivo of Object.values(bundle)) {
      if (archivo.type === 'asset' && archivo.fileName.endsWith('.css')) {
        archivo.source = sinComentariosCss(String(archivo.source));
      }
    }
  },
});
