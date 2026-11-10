// S75 · El manual dentro del Radar. La agencia no tiene acceso al repo privado, así que el build convierte
// docs/manual-del-radar.md en manual.html (el plugin `manualDelRadar` de vite.config.js cambia MARCA_MANUAL de la
// raíz manual.html por el resultado). Un conversor mínimo, sin dependencias, de lo que usa el manual: títulos (#, ##,
// ###), párrafos, la línea separadora (---), listas numeradas y con viñetas (anidadas por sangría, con líneas de
// continuación), tablas, **negrita** y `código`. Todo el texto se escapa: el manual nunca mete HTML propio.
//
// manual.html es estático: lo puede abrir cualquiera que tenga el enlace, con o sin sesión. No pongas en el manual
// datos sensibles (claves, URLs internas, datos de personas).

/** El comentario de manual.html que el build cambia por el manual. */
export const MARCA_MANUAL = '<!-- manual-del-radar -->';
/** El que cambia por el índice de capítulos (opcional: la barra lateral en el computador). */
export const MARCA_INDICE = '<!-- indice-del-manual -->';

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** **negrita** y `código` sobre texto ya escapado; lo de adentro del código queda tal cual. */
const enLinea = texto => texto.split(/(`[^`]*`)/).map(trozo => trozo.startsWith('`') && trozo.endsWith('`') && trozo.length > 1
  ? `<code>${esc(trozo.slice(1, -1))}</code>`
  : esc(trozo).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')).join('');

/**
 * El id de un título: sin acentos, en minúsculas, lo que no es letra o número como un guion.
 * @param {string} titulo
 * @returns {string}
 */
export const idDeTitulo = titulo => titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const ITEM = /^( *)(\d+\.|[-*]) +(.*)$/;
const celdas = fila => fila.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());

/** Las líneas de una lista (ya sin las líneas en blanco del final) → <ol>/<ul> anidadas. */
const lista = lineas => {
  /** @typedef {{texto: string, hijas: Lista[]}} Item @typedef {{tag: string, sangria: number, items: Item[]}} Lista */
  /** @type {Lista[]} */ const raiz = [];
  /** @type {Lista[]} */ const pila = [];
  for (const linea of lineas) {
    const m = linea.match(ITEM);
    if (!m) {   // continuación del último ítem abierto
      const ultimo = pila.at(-1)?.items.at(-1);
      if (ultimo) ultimo.texto += ' ' + linea.trim();
      continue;
    }
    const sangria = m[1].length;
    const tag = /\d/.test(m[2]) ? 'ol' : 'ul';
    while (pila.length && pila.at(-1).sangria > sangria) pila.pop();
    if (pila.length && pila.at(-1).sangria === sangria && pila.at(-1).tag !== tag) pila.pop();
    if (!pila.length || pila.at(-1).sangria < sangria) {
      const nueva = { tag, sangria, items: [] };
      const padre = pila.at(-1)?.items.at(-1);
      (padre ? padre.hijas : raiz).push(nueva);
      pila.push(nueva);
    }
    pila.at(-1).items.push({ texto: m[3], hijas: [] });
  }
  const pintar = l => `<${l.tag}>${l.items.map(i => `<li>${enLinea(i.texto)}${i.hijas.map(pintar).join('')}</li>`).join('')}</${l.tag}>`;
  return raiz.map(pintar).join('\n');
};

const tabla = filas => {
  const [cab, , ...cuerpo] = filas.map(celdas);
  return `<table><thead><tr>${cab.map(c => `<th>${enLinea(c)}</th>`).join('')}</tr></thead>\n<tbody>${
    cuerpo.map(f => `<tr>${f.map(c => `<td>${enLinea(c)}</td>`).join('')}</tr>`).join('\n')}</tbody></table>`;
};

/**
 * El markdown del manual → HTML (solo el cuerpo).
 * @param {string} md
 * @returns {string}
 */
export const mdAHtml = md => {
  const lineas = md.replace(/\r\n?/g, '\n').split('\n');
  const bloques = [];
  for (let i = 0; i < lineas.length;) {
    const linea = lineas[i];
    if (!linea.trim()) { i++; continue; }
    const t = linea.match(/^(#{1,3}) +(.*)$/);
    if (t) {
      const n = t[1].length;
      bloques.push(`<h${n} id="${idDeTitulo(t[2])}">${enLinea(t[2].trim())}</h${n}>`);
      i++;
      continue;
    }
    if (/^-{3,}\s*$/.test(linea)) { bloques.push('<hr>'); i++; continue; }
    if (linea.trimStart().startsWith('|')) {
      const filas = [];
      while (i < lineas.length && lineas[i].trimStart().startsWith('|')) filas.push(lineas[i++]);
      bloques.push(tabla(filas));
      continue;
    }
    if (ITEM.test(linea)) {
      const items = [];
      // la lista sigue mientras haya ítems o líneas con sangría (continuaciones y listas anidadas)
      while (i < lineas.length && lineas[i].trim() && (ITEM.test(lineas[i]) || /^ +\S/.test(lineas[i]))) items.push(lineas[i++]);
      bloques.push(lista(items));
      continue;
    }
    const parrafo = [];
    while (i < lineas.length && lineas[i].trim() && !/^(#{1,3} |-{3,}\s*$|\s*\|)/.test(lineas[i]) && !ITEM.test(lineas[i])) {
      parrafo.push(lineas[i++].trim());
    }
    bloques.push(`<p>${enLinea(parrafo.join(' '))}</p>`);
  }
  return bloques.join('\n');
};

/**
 * El índice de capítulos: un enlace por título ## a su id.
 * @param {string} md
 * @returns {string}
 */
export const indiceHtml = md => {
  const caps = [...md.replace(/\r\n?/g, '\n').matchAll(/^## +(.*)$/gm)].map(m => m[1].trim());
  return `<ol>${caps.map(c => `<li><a href="#${idDeTitulo(c)}">${enLinea(c)}</a></li>`).join('')}</ol>`;
};

/**
 * La página del manual: cambia la marca de manual.html por el manual convertido (y la del índice, si está, por el
 * índice). Sin la marca del manual, falla.
 * @param {string} pagina el HTML de manual.html
 * @param {string} md el markdown del manual
 * @returns {string}
 */
export const conManual = (pagina, md) => {
  if (!pagina.includes(MARCA_MANUAL)) throw new Error(`manual.html no trae la marca ${MARCA_MANUAL}`);
  return pagina.replace(MARCA_INDICE, () => indiceHtml(md)).replace(MARCA_MANUAL, () => mdAHtml(md));
};
