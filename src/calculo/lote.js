// Las acciones en lote de la lista de Creadores (S43, solo en B): lo puro. Quiénes de los elegidos son nuevos
// en una campaña o una propuesta y quiénes ya estaban, el estado de la casilla "toda la página", cuándo
// cambiaron los filtros (la selección se limpia) y las filas del Excel. La vista (vistas/creadores.js) pinta,
// lee y guarda.
//
// El Excel lleva solo las columnas que se ven en la lista: nunca lee `p.contacto` (RUT, teléfono, dirección,
// correo). Sus filas son las que recibe write-excel-file.
import { erParaCliente } from './engagement.js';

/**
 * Separa los elegidos en los que hay que agregar y los que ya estaban, sin repetir y en el orden en que se
 * eligieron.
 * @param {Iterable<string>} elegidos
 * @param {Iterable<string>} yaEstan
 * @returns {{nuevos: string[], yaEstaban: string[]}}
 */
export const repartir = (elegidos, yaEstan) => {
  const estan = new Set(yaEstan), vistos = new Set();
  /** @type {string[]} */ const nuevos = [];
  /** @type {string[]} */ const yaEstaban = [];
  for (const id of elegidos) {
    if (vistos.has(id)) continue;
    vistos.add(id);
    (estan.has(id) ? yaEstaban : nuevos).push(id);
  }
  return { nuevos, yaEstaban };
};

/**
 * La selección de una propuesta con los elegidos sumados al final (los que faltaban). No cambia la que recibe.
 * @param {readonly string[] | null | undefined} seleccion
 * @param {Iterable<string>} elegidos
 */
export const sumarSeleccion = (seleccion, elegidos) => {
  const antes = Array.isArray(seleccion) ? seleccion : [];
  const { nuevos, yaEstaban } = repartir(elegidos, antes);
  return { seleccion: [...antes, ...nuevos], agregados: nuevos, yaEstaban };
};

/**
 * Lo contrario (2026-11-17, Deshacer "Agregar a propuesta…"): la selección sin los que se agregaron, en el mismo orden
 * y con lo que otro sumó después. `sacados`: los que de verdad estaban. No cambia la que recibe.
 * @param {readonly string[] | null | undefined} seleccion
 * @param {readonly string[]} agregados
 */
export const restarSeleccion = (seleccion, agregados) => {
  const antes = Array.isArray(seleccion) ? seleccion : [];
  const fuera = new Set(agregados);
  return { seleccion: antes.filter(x => !fuera.has(x)), sacados: antes.filter(x => fuera.has(x)) };
};

/**
 * "Agregados 3, ya estaban 0."
 * @param {{agregados: number, yaEstaban: number}} n
 */
export const textoResultado = ({ agregados, yaEstaban }) =>
  `${agregados === 1 ? 'Agregado' : 'Agregados'} ${agregados}, ${yaEstaban === 1 ? 'ya estaba' : 'ya estaban'} ${yaEstaban}.`;

/**
 * La casilla de la cabecera: si están elegidos todos los de la página, algunos o ninguno.
 * @param {readonly string[]} idsPagina
 * @param {Set<string>} elegidos
 * @returns {'todos' | 'algunos' | 'ninguno'}
 */
export const estadoPagina = (idsPagina, elegidos) => {
  const n = idsPagina.filter(id => elegidos.has(id)).length;
  return !n ? 'ninguno' : n === idsPagina.length ? 'todos' : 'algunos';
};

/**
 * Una clave de los filtros de Creadores: cuando cambia, cambió el conjunto de resultados y la selección se
 * limpia. El orden no cuenta (los mismos creadores, en otro orden).
 * @param {{q: string, red: Set<string>, tramo: Set<string>, flag: Set<string>, comunaSel: string,
 *   nichoSel: string, segDesde: number | null, segHasta: number | null}} F
 */
export const claveFiltros = F => JSON.stringify([String(F.q || '').trim(), [...F.red].sort(), [...F.tramo].sort(),
  [...F.flag].sort(), F.comunaSel || '', F.nichoSel || '', F.segDesde ?? null, F.segHasta ?? null]);

const num = (v, format) => v == null || !Number.isFinite(v) ? {} : { value: v, type: Number, ...(format ? { format } : {}) };
const txt = v => v == null || v === '' ? {} : { value: String(v) };

/**
 * Las columnas del Excel: las de la vista de lista, con la audiencia en dos columnas. Sin contacto.
 * @type {{titulo: string, celda: (p: any, nombres: {red: Record<string, string>, tramo: Record<string, string>}) => object}[]}
 */
export const COLUMNAS_EXCEL = [
  { titulo: 'Usuario', celda: p => txt(p.u) },
  { titulo: 'Nombre', celda: p => txt(p.nom) },
  { titulo: 'Redes', celda: (p, n) => txt((p.cuentas || []).map(c => n.red[c.red] || c.red).join(', ')) },
  { titulo: 'Seguidores', celda: p => num(p.seg, '#,##0') },
  { titulo: 'Categoría', celda: (p, n) => txt(n.tramo[p.tramo] || p.tramo) },
  // un engagement imposible (100 % o más) queda vacío, como sin dato y sin marca: el Excel puede ir al cliente
  { titulo: 'ER', celda: p => num(erParaCliente(p.er), '0.0%') },
  { titulo: 'Audiencia mujeres', celda: p => num(p.muj, '0%') },
  { titulo: 'Edad principal', celda: p => txt(p.edad_top) },
  { titulo: 'Dónde', celda: p => txt(p.ciudades?.[0]?.[0]) },
  { titulo: 'EMV', celda: p => num(p.emv_hist || null, '$#,##0') },
  { titulo: 'Etiquetas', celda: p => txt([p.activado && 'activada', p.ficha_envio && 'ficha'].filter(Boolean).join(', ')) },
];

/**
 * Las filas de la hoja: la cabecera en negrita y una fila por persona.
 * @param {readonly any[]} personas
 * @param {{red: Record<string, string>, tramo: Record<string, string>}} nombres
 * @returns {object[][]}
 */
export const filasExcel = (personas, nombres) => [
  COLUMNAS_EXCEL.map(c => ({ value: c.titulo, fontWeight: 'bold' })),
  ...personas.map(p => COLUMNAS_EXCEL.map(c => c.celda(p, nombres))),
];

/** @param {string} hoy fecha ISO (AAAA-MM-DD) */
export const nombreExcel = hoy => `Creadores elegidos ${hoy}.xlsx`;
