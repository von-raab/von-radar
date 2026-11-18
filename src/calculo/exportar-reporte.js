// S39: el contenido de un reporte (título, bajada, cifras y secciones con tablas y párrafos) convertido en
// filas de una hoja de cálculo (.xlsx, Google Sheets) y en láminas (.pptx, Google Slides). Todo puro: quien lee
// el reporte pintado y arma los archivos es src/ui/exportar-google.js.
//
// Las cifras llegan como texto, tal como se muestran (1.850.001 · $7.772.001 · 35% · 3,5%): acá se vuelven
// número con su formato, así en Sheets se puede sumar y ordenar.

/**
 * @typedef {{valor: string, etiqueta: string}} Cifra
 * @typedef {{cols: string[], filas: string[][], der: boolean[], anchos?: number[], vinculos?: boolean[]}} Tabla
 *   der: columna numérica (alineada a la derecha). Opcionales, solo para las láminas (el reporte final los pasa):
 *   anchos, la fracción del ancho de la lámina de cada columna (sin ellos, la primera lleva el 30 %); vinculos, las
 *   columnas cuyas celdas son links: en la lámina van como un vínculo corto, en la planilla completas.
 * @typedef {{titulo: string, tabla?: Tabla, parrafos: string[]}} Seccion
 * @typedef {{titulo: string, sub: string, cifras: Cifra[], secciones: Seccion[], archivo?: string}} Doc
 *   archivo: el nombre del archivo que se descarga, si no es el título (el reporte final le suma la fecha)
 * @typedef {{value?: string | number, type?: NumberConstructor, format?: string, align?: 'right',
 *   fontWeight?: 'bold', fontSize?: number, wrap?: boolean}} Celda  una celda de write-excel-file
 * @typedef {{tipo: 'portada', titulo: string, sub: string}
 *   | {tipo: 'cifras', titulo: string, cifras: Cifra[]}
 *   | {tipo: 'tabla', titulo: string, cols: string[], filas: string[][], der: boolean[], anchos?: number[], vinculos?: boolean[]}
 *   | {tipo: 'texto', titulo: string, parrafos: string[]}} Lamina
 */

const SIN_DATO = /^[—–-]?$/;

/**
 * Lee un número escrito como lo muestra el Radar (es-CL). Mismo criterio que numCL de ui/formato.js,
 * copiado acá para que calculo/ no dependa de ui/.
 * @param {string} s
 * @returns {number} NaN si no es un número
 */
const numero = s => {
  s = String(s ?? '').trim().replace(/\s/g, '');
  if (!/^-?[\d.,]+$/.test(s)) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return parseFloat(s);
};

/**
 * El nombre del archivo que se descarga: el título del reporte sin lo que un sistema de archivos no acepta.
 * @param {string} titulo
 * @param {'pptx'|'xlsx'} ext
 */
export const nombreArchivo = (titulo, ext) => {
  const limpio = String(titulo ?? '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return `${limpio || 'Reporte'}.${ext}`;
};

/**
 * Una celda de write-excel-file a partir del texto de una celda del reporte. En una columna de cifras (`der`,
 * las que el reporte alinea a la derecha, y las cifras de arriba) los números, los pesos y los porcentajes
 * quedan como número con formato; en las demás todo queda como texto, para que un teléfono o un RUT con
 * puntos ("12.345.678") no se vuelva número. Una raya (sin dato) queda vacía.
 * @param {string} texto
 * @param {boolean} [der]  columna de cifras: se convierte a número y se alinea a la derecha
 * @returns {Celda}
 */
export const celda = (texto, der = false) => {
  const t = String(texto ?? '').trim();
  if (SIN_DATO.test(t)) return der ? { align: 'right' } : {};
  if (!der) return { value: t };
  const m = t.match(/^(\$)?\s*(-?[\d.,]+)\s*(%|x|×)?$/);
  if (m) {
    const n = numero(m[2]);
    if (Number.isFinite(n)) {
      const dec = (m[2].split(',')[1] || '').length;
      const decimales = dec ? '.' + '0'.repeat(dec) : '';
      if (m[3] === '%') return { value: n / 100, type: Number, format: `0${decimales}%`, align: 'right' };
      if (m[1]) return { value: n, type: Number, format: `$#,##0${decimales}`, align: 'right' };
      if (m[3]) return { value: n, type: Number, format: `#,##0${decimales}"${m[3]}"`, align: 'right' };
      return { value: n, type: Number, format: `#,##0${decimales}`, align: 'right' };
    }
  }
  return { value: t, align: 'right' };
};

/**
 * @param {string} texto
 * @param {Celda} [extra]
 * @returns {Celda}
 */
const negrita = (texto, extra = {}) => ({ value: texto, fontWeight: 'bold', ...extra });

/**
 * Las filas de la hoja de cálculo: título y bajada, las cifras (una por fila), y cada sección con su tabla
 * (cabecera en negrita) y sus párrafos. Es lo que recibe write-excel-file.
 * @param {Doc} doc
 * @returns {Celda[][]}
 */
export const filasSheet = doc => {
  /** @type {Celda[][]} */
  const filas = [[negrita(doc.titulo, { fontSize: 16 })]];
  if (doc.sub) filas.push([{ value: doc.sub }]);
  if (doc.cifras.length) {
    filas.push([], [negrita('En cifras')]);
    for (const c of doc.cifras) filas.push([{ value: c.etiqueta }, celda(c.valor, true)]);
  }
  for (const s of doc.secciones) {
    filas.push([]);
    if (s.titulo) filas.push([negrita(s.titulo)]);   // sin título: lo que va antes del primer h3 (un aviso)
    if (s.tabla) {
      const { der } = s.tabla;
      filas.push(s.tabla.cols.map((c, i) => negrita(c, der[i] ? { align: 'right' } : {})));
      for (const f of s.tabla.filas) filas.push(f.map((v, i) => celda(v, der[i])));
    }
    for (const p of s.parrafos) filas.push([{ value: p, wrap: true }]);
  }
  return filas;
};

/**
 * El ancho de las columnas (en caracteres): la primera, ancha para etiquetas y párrafos; las demás, de cifras.
 * @param {Doc} doc
 * @returns {{width: number}[]}
 */
export const columnasSheet = doc => {
  const n = Math.max(2, ...doc.secciones.map(s => s.tabla ? s.tabla.cols.length : 0));
  return Array.from({ length: n }, (_, i) => ({ width: i ? 16 : 34 }));
};

/** Cuántas filas de tabla caben en una lámina antes de pasar a la siguiente. */
export const FILAS_POR_LAMINA = 12;
/**
 * Lo mismo para una tabla de 8 columnas o más (la de "Por creador" del reporte final): sus textos van en columnas
 * angostas y alguna fila se parte en dos líneas. La lámina deja 3,7 in para la tabla (de 1,3 in al pie, en 5,625);
 * con filas de hasta 0,37 in son 10, la cabecera y 9.
 */
export const FILAS_POR_LAMINA_ANCHA = 9;
/** @param {Tabla} t */
const filasPorLamina = t => (t.cols.length >= 8 ? FILAS_POR_LAMINA_ANCHA : FILAS_POR_LAMINA);

/**
 * Las láminas: portada, "En cifras" (si hay), y cada sección en la suya; una tabla larga se parte en varias
 * láminas con la misma cabecera. Son datos: src/ui/exportar-google.js las dibuja con pptxgenjs.
 * @param {Doc} doc
 * @returns {Lamina[]}
 */
export const laminas = doc => {
  /** @type {Lamina[]} */
  const out = [{ tipo: 'portada', titulo: doc.titulo, sub: doc.sub }];
  if (doc.cifras.length) out.push({ tipo: 'cifras', titulo: 'En cifras', cifras: doc.cifras });
  for (const s of doc.secciones) {
    if (s.tabla && s.tabla.filas.length) {
      const por = filasPorLamina(s.tabla);
      const { anchos, vinculos } = s.tabla;
      const partes = Math.max(1, Math.ceil(s.tabla.filas.length / por));
      for (let i = 0; i < partes; i++) {
        out.push({ tipo: 'tabla', titulo: partes > 1 ? `${s.titulo} (${i + 1} de ${partes})` : s.titulo,
          cols: s.tabla.cols, der: s.tabla.der, ...(anchos ? { anchos } : {}), ...(vinculos ? { vinculos } : {}),
          filas: s.tabla.filas.slice(i * por, (i + 1) * por) });
      }
    }
    if (s.parrafos.length) out.push({ tipo: 'texto', titulo: s.titulo || doc.titulo, parrafos: s.parrafos });
  }
  return out;
};
