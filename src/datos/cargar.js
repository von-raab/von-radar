// La carga de datos de S18: trae de Supabase lo que el Radar necesita y lo deja con la forma de antes
// (adaptador.js). Se llama solo con sesión y con membresía confirmada; sin eso no se pide nada.
//
// - Lee tabla por tabla, paginado: PostgREST entrega como mucho 1.000 filas por pedido (max_rows).
// - Las tablas se piden en paralelo; el progreso es real: filas recibidas sobre el total que informa la
//   base (count=exact en la primera página de cada tabla).
// - Todo o nada: si algo falla (la red, la base, el tiempo) se cancela lo que queda y se lanza un error.
//   Nada queda a medias en memoria: quien llama recién usa los datos cuando todo llegó.
// - Tope de 15 s para la carga entera.
import { supabase } from './cliente.js';
import { adaptar } from './adaptador.js';
import { errorDeCarga, faltaLaTabla } from '../calculo/carga.js';

export const CARGA_TIMEOUT_MS = 15000;
const POR_PAGINA = 1000;

// Qué se pide de cada tabla y en qué orden (el orden fija el de las listas en memoria). `contactos` y
// `despachos` (datos personales) se cargan para cualquier miembro: la RLS ya deja fuera a quien no lo es.
const TABLAS = [
  ['personas', 'id, usuario, nombre, tramo, seg, er, comuna, nicho, origen, personalidad, foto, extra, updated_at', 'id'],
  ['cuentas', 'id, persona_id, red, usuario, link, seg, er, tramo, audiencia, audiencia_manual, extra', 'id'],
  ['contactos', 'persona_id, rut, telefono, direccion, email, tarifa, extra', 'persona_id'],
  ['campanas', 'id, nombre, tipo, cliente, desde, hasta, redes, origen, influencers, perfiles, activos, piezas, impresiones, emv, archivo, carga, extra, version, updated_at, created_by, updated_by, archivada_en', 'id'],
  ['campana_creadores', 'campana_id, persona_id, piezas, activado, publico, impresiones, emv, extra', 'campana_id,persona_id'],
  ['piezas', 'id, persona_id, campana_id, red, tipo, fecha, link, impresiones, alcance, likes, comentarios, compartidos, er, emv, extra', 'id'],
  ['despachos', 'id, persona_id, archivo, hoja, lote, nombre, rut, telefono, comuna, producto, bultos, extra', 'id'],
  // S20: la configuración del equipo (valores, fórmulas, noticias, la lista del equipo) con su versión.
  ['config_equipo', 'bench, cfg, formulas, noticias, equipo, version', 'id'],
  // S19: el trabajo del equipo. Las ediciones son el historial entero (la vigente de cada campo es la última).
  ['propuestas', 'id, owner, nombre, estado, brief, seleccion, version, created_at, updated_at, updated_by', 'id'],
  ['ediciones', 'id, persona_id, campo, valor, autor, creado', 'id'],
  // S81: quién está a cargo de cada campaña y propuesta (las filas que la RLS deja ver: las propias y las de lo
  // que uno ve; un admin, todas). Lo que se ve de campanas, propuestas y lo que cuelga ya viene filtrado por la base.
  ['responsables', 'id, campana_id, propuesta_id, user_id, agregado_por, created_at', 'id'],
];
// S81: una tabla que puede no existir todavía (el Radar desplegado antes que su migración): se carga vacía.
const OPCIONALES = new Set(['responsables']);
const sinTabla = (tabla, error) => OPCIONALES.has(tabla) && faltaLaTabla(error);

/** Las columnas que lee la carga de cada tabla (S47: los cambios en vivo dejan cada fila con esta misma forma). */
export const COLUMNAS_CARGA = Object.fromEntries(TABLAS.map(([t, columnas]) => [t, columnas]));

/** Un error de carga con un mensaje para la persona (nunca datos de filas). */
export class ErrorCarga extends Error {
  /** @param {string} mensaje @param {'red' | 'tiempo' | 'sin-respuesta' | 'base'} tipo */
  constructor(mensaje, tipo) { super(mensaje); this.name = 'ErrorCarga'; this.tipo = tipo; }
}

const conOrden = (q, orden) => orden.split(',').reduce((q2, col) => q2.order(col, { ascending: true }), q);

/**
 * Trae todas las tablas y devuelve sus filas tal como llegan, por tabla (S45: la copia local de B guarda estas,
 * sin los datos de contacto; ver calculo/cache.js).
 * @param {{alProgreso?: (hecho: number, total: number, tabla: string) => void, timeoutMs?: number}} [opciones]
 * @returns {Promise<import('./adaptador.js').Filas>}
 */
export const cargarFilas = async ({ alProgreso = () => {}, timeoutMs = CARGA_TIMEOUT_MS } = {}) => {
  const control = new AbortController();
  let porTiempo = false;
  const reloj = setTimeout(() => { porTiempo = true; control.abort(); }, timeoutMs);
  const totales = new Map(TABLAS.map(([t]) => [t, 0]));
  const recibidas = new Map(TABLAS.map(([t]) => [t, 0]));
  const avisar = tabla => {
    const total = [...totales.values()].reduce((a, b) => a + b, 0);
    const hecho = [...recibidas.values()].reduce((a, b) => a + b, 0);
    alProgreso(hecho, total, tabla);
  };

  const leerTabla = async ([tabla, columnas, orden]) => {
    const filas = [];
    for (let desde = 0; ; desde += POR_PAGINA) {
      const q = conOrden(supabase.from(tabla).select(columnas, desde === 0 ? { count: 'exact' } : undefined), orden)
        .range(desde, desde + POR_PAGINA - 1)
        .abortSignal(control.signal);
      const { data, error, count, status } = await q;
      if (error && sinTabla(tabla, error)) return [tabla, []];
      if (error) throw Object.assign(error, { status }); // S75: un 5xx es la base sin responder (errorDeCarga)
      if (desde === 0) totales.set(tabla, count ?? data.length);
      filas.push(...data);
      recibidas.set(tabla, filas.length);
      avisar(tabla);
      if (data.length < POR_PAGINA) return [tabla, filas];
    }
  };

  try {
    const leidas = await Promise.all(TABLAS.map(t => leerTabla(t).catch(e => { control.abort(); throw e; })));
    return /** @type {any} */ (Object.fromEntries(leidas));
  } catch (e) {
    const { tipo, mensaje } = errorDeCarga({ porTiempo, enLinea: navigator.onLine !== false, error: e });
    throw new ErrorCarga(mensaje, tipo);
  } finally {
    clearTimeout(reloj);
  }
};

/**
 * S47: vuelve a leer algunas tablas enteras (paginadas, con las mismas columnas y el mismo orden que la carga),
 * después de un corte de los cambios en vivo. Lanza si algo falla.
 * @param {string[]} nombres
 * @returns {Promise<Record<string, any[]>>}
 */
export const leerTablas = async nombres => {
  const leer = async ([tabla, columnas, orden]) => {
    const filas = [];
    for (let desde = 0; ; desde += POR_PAGINA) {
      const { data, error } = await conOrden(supabase.from(tabla).select(columnas), orden).range(desde, desde + POR_PAGINA - 1);
      if (error && sinTabla(tabla, error)) return [tabla, []];
      if (error) throw error;
      filas.push(...data);
      if (data.length < POR_PAGINA) return [tabla, filas];
    }
  };
  return Object.fromEntries(await Promise.all(TABLAS.filter(([t]) => nombres.includes(t)).map(leer)));
};

/**
 * Trae todas las tablas y devuelve `{meta, personas}`, con la forma del JSON de antes.
 * @param {{alProgreso?: (hecho: number, total: number, tabla: string) => void, timeoutMs?: number}} [opciones]
 * @returns {Promise<{meta: any, personas: any[]}>}
 */
export const cargarDatos = async (opciones = {}) => adaptar(await cargarFilas(opciones));
