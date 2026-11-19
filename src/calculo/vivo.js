// S47, cambios en vivo (solo en B): lo puro de los cambios que llegan por Supabase Realtime. La suscripción está
// en datos/vivo.js y quien decide qué repintar, en vistas/vivo.js. Acá: si un cambio es de otra persona, cómo
// queda la lista de filas después de aplicarlo y qué dice el aviso.
//
// - Lo propio ya se ve (se pintó al guardar): no repinta ni avisa. Igual se aplica a las filas en memoria, para
//   que la copia y la próxima vuelta estén al día.
// - Un DELETE solo trae la clave primaria (la tabla no tiene `replica identity full`, a propósito: Realtime no
//   aplica la RLS a los DELETE), así que no se sabe quién borró: es ajeno si la fila sigue en memoria.
// - El aviso nombra a la persona (de `miembros`) y la campaña o propuesta, nunca datos de creadores.

/** Las tablas que se escuchan. `responsables` desde S81 (quién está a cargo: "Te asignaron a «X»"); `piezas_plan`
 * desde S87 (las piezas comprometidas, que la base deja publicadas al registrar su publicación). */
export const TABLAS_VIVO = ['campanas', 'campana_creadores', 'campana_pasos', 'propuestas', 'responsables', 'piezas_plan'];
/** La clave primaria de cada una. @type {Record<string, string[]>} */
export const CLAVES_VIVO = {
  campanas: ['id'],
  campana_creadores: ['campana_id', 'persona_id'],
  campana_pasos: ['id'],
  propuestas: ['id'],
  responsables: ['id'],
  piezas_plan: ['id'],
};
const TIPOS = ['INSERT', 'UPDATE', 'DELETE'];
/** Cuando no se puede leer el nombre (la RLS de `miembros` solo deja ver la propia fila a quien no es admin). */
export const ALGUIEN = 'Alguien del equipo';

/**
 * @typedef {{tabla: string, tipo: 'INSERT' | 'UPDATE' | 'DELETE', nueva: Record<string, any> | null,
 *   vieja: Record<string, any> | null}} Cambio
 */

const vacia = f => !f || typeof f !== 'object' || Object.keys(f).length === 0;

/**
 * El payload de Realtime (postgres_changes) como un Cambio, o null si no es de una tabla escuchada o viene mal.
 * @param {any} payload
 * @returns {Cambio | null}
 */
export const normalizarCambio = payload => {
  if (!payload || !TABLAS_VIVO.includes(payload.table) || !TIPOS.includes(payload.eventType)) return null;
  const tipo = payload.eventType;
  const nueva = tipo === 'DELETE' || vacia(payload.new) ? null : payload.new;
  const vieja = vacia(payload.old) ? null : payload.old;
  if (tipo !== 'DELETE' && !nueva) return null;
  if (tipo === 'DELETE' && !vieja) return null;
  return { tabla: payload.table, tipo, nueva, vieja };
};

/**
 * Quién hizo el cambio: `updated_by`, si no `created_by`, si no `owner`. En un UPDATE solo `updated_by` (S62): si
 * viene null lo cambió alguien sin sesión (el cliente con `confirmar_lista`, el importador), no el dueño.
 * @param {any} fila @param {'INSERT' | 'UPDATE' | 'DELETE'} [tipo]
 * @returns {string | null}
 */
export const autorDe = (fila, tipo) => (fila && (tipo === 'UPDATE' ? fila.updated_by
  : (fila.updated_by || fila.created_by || fila.owner))) || null;

/** La clave de una fila de esa tabla, como texto. @param {string} tabla @param {any} fila */
export const claveDe = (tabla, fila) => (CLAVES_VIVO[tabla] || ['id']).map(c => String(fila?.[c] ?? '')).join('|');

/** La fila con que se identifica el cambio (la nueva, o la vieja en un DELETE). @param {Cambio} c */
const filaDe = c => c.nueva || c.vieja || {};

/**
 * Si el cambio es de otra persona. Sin saber quién está conectado, todo lo es.
 * @param {Cambio} cambio @param {string | null | undefined} yo el auth.uid() de quien está conectado
 * @param {any[] | undefined} filas las de esa tabla que hay en memoria (para los DELETE)
 * @returns {boolean}
 */
export const esAjeno = (cambio, yo, filas) => {
  if (!yo) return true;
  if (cambio.tipo === 'DELETE') {
    const k = claveDe(cambio.tabla, cambio.vieja);
    return (filas || []).some(f => claveDe(cambio.tabla, f) === k);
  }
  return autorDe(cambio.nueva, cambio.tipo) !== yo;
};

/** La fila con solo esas columnas (las que lee la carga), o una copia entera sin columnas. */
const soloColumnas = (fila, columnas) => (columnas
  ? Object.fromEntries(columnas.filter(c => c in fila).map(c => [c, fila[c]])) : { ...fila });
/** Un valor como texto, con las llaves de los objetos ordenadas (un jsonb puede llegar con otro orden). */
const textoEstable = v => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x));

/**
 * Bug #8: si un INSERT o UPDATE trae algo que memoria no tiene: la fila no está, trae una `version` más nueva o, en
 * una tabla sin versión (`campana_creadores`), otro contenido en las columnas de la carga. Así lo propio hecho en otra
 * pestaña u otro aparato se rearma, y el eco de un guardado de esta misma pestaña (que ya dejó su fila en memoria con
 * anotarFilas, con la misma versión) no.
 * @param {Cambio} cambio @param {any[] | undefined} filas las de esa tabla en memoria, antes de aplicar el cambio
 * @param {string[]} [columnas] las que lee la carga
 * @returns {boolean}
 */
export const traeAlgoNuevo = (cambio, filas, columnas) => {
  if (cambio.tipo === 'DELETE' || !cambio.nueva) return false;
  const k = claveDe(cambio.tabla, cambio.nueva);
  const actual = (filas || []).find(f => claveDe(cambio.tabla, f) === k);
  if (!actual) return true;
  if (cambio.nueva.version != null && actual.version != null) return Number(cambio.nueva.version) > Number(actual.version);
  const fila = soloColumnas(cambio.nueva, columnas);
  return Object.keys(fila).some(c => textoEstable(fila[c]) !== textoEstable(actual[c]));
};

/**
 * La lista de filas con el cambio aplicado (una lista nueva; la que recibe no cambia). INSERT y UPDATE reemplazan
 * la fila con la misma clave o la agregan al final; DELETE la saca. Con `columnas`, deja solo esas (las que lee la
 * carga), para que la fila tenga la misma forma que las demás. Con `noRetroceder` (bug #17: el cambio vuelve a
 * aplicarse sobre una carga que pudo leer la fila después), no reemplaza una fila con una `version` más nueva.
 * @param {any[] | undefined} lista @param {Cambio} cambio @param {string[]} [columnas]
 * @param {{noRetroceder?: boolean}} [opciones]
 * @returns {any[]}
 */
export const aplicarCambio = (lista, cambio, columnas, { noRetroceder = false } = {}) => {
  const base = Array.isArray(lista) ? lista : [];
  const k = claveDe(cambio.tabla, filaDe(cambio));
  if (cambio.tipo === 'DELETE') return base.filter(f => claveDe(cambio.tabla, f) !== k);
  const fila = soloColumnas(cambio.nueva, columnas);
  const i = base.findIndex(f => claveDe(cambio.tabla, f) === k);
  if (i < 0) return [...base, fila];
  if (noRetroceder && fila.version != null && base[i].version != null && Number(base[i].version) > Number(fila.version))
    return [...base];
  const out = [...base];
  out[i] = fila;
  return out;
};

/**
 * S62: las filas que devolvió un guardado propio, juntas con las que hay en memoria (una lista nueva; la que recibe
 * no cambia). Cada una se junta con la de la misma clave (lo que no trae, como en una RPC que devuelve solo algunas
 * columnas, se queda como estaba) o se agrega al final. Con `noRetroceder`, una fila con `version` no reemplaza a
 * la que ya tiene una más nueva (otra persona guardó después).
 * @param {any[] | undefined} lista @param {any[]} nuevas @param {string[]} [claves] las columnas de la clave
 * @param {{noRetroceder?: boolean}} [opciones]
 * @returns {any[]}
 */
export const fundirFilas = (lista, nuevas, claves = ['id'], { noRetroceder = false } = {}) => {
  const clave = f => claves.map(c => String(f?.[c] ?? '')).join('|');
  const out = Array.isArray(lista) ? [...lista] : [];
  const pos = new Map(out.map((f, i) => [clave(f), i]));
  for (const f of nuevas || []) {
    const i = pos.get(clave(f));
    if (i === undefined) { pos.set(clave(f), out.length); out.push({ ...f }); continue; }
    if (noRetroceder && f.version != null && out[i].version != null && Number(out[i].version) > Number(f.version)) continue;
    out[i] = { ...out[i], ...f };
  }
  return out;
};

/**
 * Si dos listas de filas tienen lo mismo (en el mismo orden; las llaves de un objeto, en cualquiera). Bug #17: la
 * relectura al quedar suscrito solo rearma si trae algo distinto de lo que hay en memoria.
 * @param {any[] | undefined} a @param {any[] | undefined} b
 * @returns {boolean}
 */
export const mismasFilas = (a, b) => Array.isArray(a) && Array.isArray(b) && textoEstable(a) === textoEstable(b);

/** El id de la campaña a la que toca el cambio, o null. @param {Cambio} c @returns {string | null} */
export const campanaDe = c => {
  const f = filaDe(c);
  if (c.tabla === 'campanas') return f.id ?? null;
  if (c.tabla === 'campana_creadores' || c.tabla === 'campana_pasos' || c.tabla === 'piezas_plan') return f.campana_id ?? null;
  return null;
};

/** El id de la propuesta a la que toca el cambio, o null. @param {Cambio} c @returns {any} */
export const propuestaDe = c => (c.tabla === 'propuestas' ? filaDe(c).id ?? null : null);

/**
 * Si el cambio toca lo que la persona está editando (la propuesta abierta en Scouting o la campaña con un campo
 * en foco): entonces no se pisa y se le ofrece "Actualizar".
 * @param {Cambio} c @param {{propuesta: any, campana: any}} edicion
 * @returns {boolean}
 */
export const pisaEdicion = (c, edicion) => {
  const p = propuestaDe(c), k = campanaDe(c);
  return (p != null && edicion.propuesta != null && String(p) === String(edicion.propuesta))
    || (k != null && edicion.campana != null && String(k) === String(edicion.campana));
};

/**
 * El nombre de una persona del equipo, de las filas de `miembros` que se pudieron leer.
 * @param {{user_id: string, nombre?: string | null}[]} miembros @param {string | null} id
 * @returns {string}
 */
export const nombreDeMiembro = (miembros, id) => {
  const m = id ? (miembros || []).find(x => x.user_id === id) : null;
  return (m?.nombre || '').trim() || ALGUIEN;
};

/**
 * S97: una pieza comprometida que quedó aprobada o con cambios pedidos sin nadie del equipo (ni quien la cambió ni quien
 * la revisó) la decidió el cliente desde su enlace de revisión (revisar_pieza).
 * @param {Cambio} c
 */
const delCliente = c => c.tabla === 'piezas_plan' && c.tipo === 'UPDATE' && !c.nueva?.updated_by && !c.nueva?.revisado_por
  && (c.nueva?.estado === 'aprobada' || c.nueva?.estado === 'cambios');

/**
 * Cómo se nombra en el aviso a quien hizo el cambio. Un UPDATE sin `updated_by` no lo hizo nadie del equipo con
 * sesión: en una propuesta es el cliente (confirmó su lista), en lo demás "Alguien".
 * @param {Cambio} c @param {{user_id: string, nombre?: string | null}[]} miembros
 * @returns {string}
 */
export const quienCambio = (c, miembros) => {
  const autor = autorDe(c.nueva, c.tipo);
  if (!autor && c.tipo === 'UPDATE') return c.tabla === 'propuestas' || delCliente(c) ? 'El cliente' : 'Alguien';
  return nombreDeMiembro(miembros, autor);
};

/**
 * El aviso discreto de un cambio ajeno. `nombres` busca el nombre de una campaña o propuesta en memoria (antes de
 * aplicar el cambio, para que un DELETE todavía lo encuentre).
 * @param {Cambio} c @param {string} quien
 * @param {{campana: (id: any) => string | null, propuesta: (id: any) => string | null}} nombres
 * @returns {string}
 */
export const textoAviso = (c, quien, nombres) => {
  const borro = c.tipo === 'DELETE';
  if (c.tabla === 'propuestas') {
    const n = c.nueva?.nombre || nombres.propuesta(propuestaDe(c));
    const la = n ? `la propuesta «${n}»` : 'una propuesta';
    return borro ? `Se borró ${la}` : `${quien} ${c.tipo === 'INSERT' ? 'creó' : 'cambió'} ${la}`;
  }
  const id = campanaDe(c);
  const n = (c.tabla === 'campanas' && c.nueva?.nombre) || (id != null && nombres.campana(id)) || null;
  const la = n ? `la campaña «${n}»` : 'una campaña';
  if (c.tabla === 'campanas') return borro ? `Se borró ${la}` : `${quien} ${c.tipo === 'INSERT' ? 'creó' : 'cambió'} ${la}`;
  if (c.tabla === 'campana_creadores') return borro ? `Se quitaron creadores de ${la}` : `${quien} cambió los creadores de ${la}`;
  if (c.tabla === 'piezas_plan' && quien === 'El cliente' && delCliente(c)) {
    return c.nueva?.estado === 'cambios' ? `El cliente pidió cambios en una pieza de ${la}` : `El cliente aprobó una pieza de ${la}`;
  }
  if (c.tabla === 'piezas_plan') return borro ? `Se quitaron piezas comprometidas de ${la}` : `${quien} cambió las piezas comprometidas de ${la}`;
  return borro ? `Se borraron tareas de ${la}` : `${quien} cambió las tareas de ${la}`;
};

/** Varios avisos seguidos en uno: "A y 2 cambios más". @param {string[]} textos @returns {string} */
export const resumirAvisos = textos => {
  const distintos = [...new Set(textos)];
  if (!distintos.length) return '';
  const resto = distintos.length - 1;
  return resto ? `${distintos[0]} y ${resto} ${resto === 1 ? 'cambio más' : 'cambios más'}` : distintos[0];
};

/** Las columnas de un select de PostgREST simple ("id, nombre, …"). @param {string} select @returns {string[]} */
export const columnasDeSelect = select => select.split(',').map(s => s.trim()).filter(Boolean);

/**
 * 2026-11-17: qué tablas de las que llegan en vivo muestra cada vista. Un cambio ajeno solo repinta la vista abierta
 * si le toca: así Creadores (que no muestra participaciones ni propuestas) no rearma su grilla cada vez que alguien
 * cambia el estado de un creador en una campaña. Lo que no se repinta queda al día igual: cada vista se pinta entera
 * al abrirla. `campana_pasos` no está: sus tareas las vuelve a leer y pintar `cargarPasos` (vistas/alertas.js).
 * Una vista nueva que muestre algo de estas tablas se suma acá; la que no está se repinta siempre.
 * @type {Record<string, string[]>}
 */
export const TABLAS_DE_VISTA = {
  home: ['campanas', 'propuestas', 'responsables'],   // KPIs, "Tus campañas", alertas y "Seguir donde quedaste"
  busca: ['campanas'],                                 // la barra de "Agregar creadores" a una campaña (S68)
  camps: ['campanas', 'campana_creadores', 'piezas_plan'], // la lista (cifras de sus creadores) y el calendario (S87: piezas)
  camp: ['campanas', 'campana_creadores'],             // Crear campaña: keywords usadas y a quién invitar
  campana: ['campanas', 'campana_creadores', 'responsables', 'piezas_plan'],
  clientes: ['campanas', 'campana_creadores'],
  repfinal: ['campanas', 'campana_creadores', 'piezas_plan'],
  rep: ['campanas', 'campana_creadores'],
  est: ['campanas', 'campana_creadores'],              // Rendimiento sale de la campaña base
  cfg: ['campanas'],                                   // las fuentes cargadas
  scout: ['propuestas', 'responsables'],
  equipo: ['campanas', 'propuestas', 'responsables'],
  midia: ['campanas', 'campana_creadores', 'propuestas', 'responsables', 'piezas_plan'],   // S88: Mi día
  aud: [], desp: [], audit: [], efic: [],
};

/**
 * Si la vista muestra algo de esas tablas (una vista que no está en TABLAS_DE_VISTA, siempre).
 * @param {string} vista @param {Iterable<string>} tablas
 * @returns {boolean}
 */
export const vistaAfectada = (vista, tablas) => {
  const suyas = TABLAS_DE_VISTA[vista];
  if (!suyas) return true;
  return [...tablas].some(t => suyas.includes(t));
};

/**
 * Las personas (`persona_id`, como texto) a las que un lote de cambios les cambia el historial de campañas (`hist`):
 * las de cada participación y, por una campaña, todas las que están en ella (su nombre, cliente y tipo van en el
 * historial de cada una). Propuestas y responsables no tocan a nadie.
 * @param {Cambio[]} cambios
 * @param {{campana_id: any, persona_id: any}[]} [campanaCreadores] las filas en memoria, ya con los cambios
 * @returns {Set<string>}
 */
export const personasDeCambios = (cambios, campanaCreadores = []) => {
  const ids = new Set(), campanas = new Set();
  cambios.forEach(c => {
    const f = filaDe(c);
    if (c.tabla === 'campana_creadores' && f.persona_id != null) ids.add(String(f.persona_id));
    if (c.tabla === 'campanas' && f.id != null) campanas.add(String(f.id));
  });
  if (campanas.size) (campanaCreadores || []).forEach(f => { if (campanas.has(String(f.campana_id))) ids.add(String(f.persona_id)); });
  return ids;
};
