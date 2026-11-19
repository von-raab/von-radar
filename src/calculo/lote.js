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

/* ---------- S83: el lote en Creadores y Scouting ---------- */

/**
 * @typedef {{tipo: 'propuesta' | 'campana', id: string | number}} Destino
 */

/**
 * Los ids (de la base: una persona fundida tiene varios) que ya están en una propuesta o una campaña. La propuesta,
 * por su selección; la campaña, por sus filas de campana_creadores.
 * @param {Destino | null | undefined} destino
 * @param {{propuestas: readonly {id?: any, seleccion?: readonly string[] | null}[],
 *   filasCampana: readonly {campana_id: any, persona_id: string}[]}} datos
 * @returns {Set<string>}
 */
export const idsEnDestino = (destino, { propuestas, filasCampana }) => {
  if (!destino) return new Set();
  const id = String(destino.id);
  if (destino.tipo === 'propuesta') {
    const x = propuestas.find(y => String(y.id) === id);
    return new Set(Array.isArray(x?.seleccion) ? x.seleccion : []);
  }
  return new Set(filasCampana.filter(f => String(f.campana_id) === id).map(f => f.persona_id));
};

/**
 * "Ocultar los que ya están en «X»": las personas sin las que están en el destino por cualquiera de sus ids (como
 * agruparPersonas: una fundida está si está cualquiera de sus plantillas).
 * @template {{id: string, ids?: readonly string[]}} T
 * @param {readonly T[]} personas
 * @param {ReadonlySet<string>} idsDestino
 * @returns {T[]}
 */
export const sinLosQueYaEstan = (personas, idsDestino) => !idsDestino.size ? [...personas]
  : personas.filter(p => !(p.ids?.length ? p.ids : [p.id]).some(x => idsDestino.has(x)));

const miles = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const cita = t => `«${String(t ?? '').trim() || 'sin nombre'}»`;

/**
 * La frase del resultado de una acción en lote (la barra y el aviso con "Deshacer"): cuántos y dónde.
 * - agregar: "12 agregados a «X»; 3 ya estaban"
 * - poner-etiqueta / quitar-etiqueta: "«Gracioso» puesta a 18; 2 ya la tenían"
 * - quitar (de una propuesta): "5 quitados de «X»"
 * - excel: "Excel con 12 creadores descargado"
 * @param {{accion: 'agregar' | 'poner-etiqueta' | 'quitar-etiqueta' | 'quitar' | 'excel', n: number,
 *   destino?: string, yaEstaban?: number}} o
 */
export const textoLote = ({ accion, n, destino = '', yaEstaban = 0 }) => {
  const N = miles(n), Y = miles(yaEstaban), d = cita(destino);
  if (accion === 'agregar') {
    if (!n) return `Ninguno nuevo: ${yaEstaban === 1 ? 'ya estaba' : `los ${Y} ya estaban`} en ${d}`;
    return `${N} ${n === 1 ? 'agregado' : 'agregados'} a ${d}${yaEstaban ? `; ${Y} ${yaEstaban === 1 ? 'ya estaba' : 'ya estaban'}` : ''}`;
  }
  if (accion === 'poner-etiqueta') {
    if (!n) return yaEstaban === 1 ? `Ya tenía ${d}` : `Los ${Y} ya tenían ${d}`;
    return `${d} puesta a ${N}${yaEstaban ? `; ${Y} ya la ${yaEstaban === 1 ? 'tenía' : 'tenían'}` : ''}`;
  }
  if (accion === 'quitar-etiqueta') {
    if (!n) return `Ninguno tenía ${d}`;
    return `${d} quitada a ${N}${yaEstaban ? `; ${Y} no la ${yaEstaban === 1 ? 'tenía' : 'tenían'}` : ''}`;
  }
  if (accion === 'quitar') return `${N} ${n === 1 ? 'quitado' : 'quitados'} de ${d}`;
  return `Excel con ${N} ${n === 1 ? 'creador' : 'creadores'} descargado`;
};

/** Los motivos de quitar_agregados, en orden de importancia, con cómo se dicen. */
const QUEDAN = [['publicaciones', 'con publicaciones'], ['plan', 'con piezas comprometidas'], ['formulario', 'con formulario'],
  ['responsable', 'con responsable'], ['estado', 'con estado cambiado'], ['cambios', 'con otros cambios']];
/**
 * Pulido v5: Deshacer "Agregar a campaña…" quita solo a quienes siguen como se agregaron (RPC quitar_agregados). Esto
 * dice cuántos quedan en la campaña y por qué, con el conteo por motivo. '' si no queda ninguno (`no_esta`, ya fuera,
 * no cuenta).
 * - un motivo: "Quedan 3 en la campaña con responsable." / "Queda 1 en la campaña: no tienes permiso para quitarlo."
 * - varios: "Quedan 4 en la campaña: 2 con piezas comprometidas, 1 con estado cambiado y 1 con otros cambios."
 * @param {Partial<Record<string, number>>} porMotivo
 */
export const textoQuedanEnCampana = porMotivo => {
  const c = k => Math.max(0, Math.floor(Number(porMotivo?.[k]) || 0));
  const sinPermiso = c('sin_permiso');
  const partes = QUEDAN.filter(([k]) => c(k)).map(([k, t]) => [c(k), t]);
  const n = partes.reduce((a, [x]) => a + Number(x), 0) + sinPermiso;
  if (!n) return '';
  const inicio = `${n === 1 ? 'Queda' : 'Quedan'} ${miles(n)} en la campaña`;
  if (!partes.length) return `${inicio}: no tienes permiso para ${sinPermiso === 1 ? 'quitarlo' : 'quitarlos'}.`;
  if (partes.length === 1 && !sinPermiso) return `${inicio} ${partes[0][1]}.`;
  const lista = partes.map(([x, t]) => `${miles(Number(x))} ${t}`);
  if (sinPermiso) lista.push(`${miles(sinPermiso)} sin permiso para ${sinPermiso === 1 ? 'quitarlo' : 'quitarlos'}`);
  return `${inicio}: ${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}.`;
};

/** Los rótulos fijos de la barra de los elegidos (S83). */
export const TEXTOS_LOTE = {
  propuesta: 'Agregar a propuesta…',
  campana: 'Agregar a campaña…',
  etiqueta: 'Etiquetar…',
  excel: 'Exportar a Excel',
  limpiar: 'Quitar selección',
  mas: 'Más acciones',
  sacar: 'Quitar de la propuesta',
  sumar: 'Agregar a la propuesta',
};

/**
 * Deshacer "Quitar de la propuesta" en lote: vuelve a poner a los `sacados` donde estaban en `antes`, de adelante
 * hacia atrás (así cada posición es la de antes). Lo que otro sumó después se queda; uno que ya volvió no se repite.
 * No cambia la lista que recibe.
 * @param {readonly string[]} lista la de ahora
 * @param {readonly string[]} antes la de antes de quitar
 * @param {readonly string[]} sacados
 * @returns {string[]}
 */
export const reponerVarios = (lista, antes, sacados) => {
  let l = [...lista];
  for (const id of [...sacados].sort((a, b) => antes.indexOf(a) - antes.indexOf(b))) {
    if (l.includes(id)) continue;
    l.splice(Math.min(Math.max(0, antes.indexOf(id)), l.length), 0, id);
  }
  return l;
};
