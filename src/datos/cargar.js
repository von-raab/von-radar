// La carga de datos de S18: trae de Supabase, tabla por tabla, las filas que el Radar necesita (la forma de antes se
// la da adaptador.js, en arranque.js). Se llama solo con sesión y con membresía confirmada; sin eso no se pide nada.
//
// - Lee tabla por tabla, paginado: PostgREST entrega como mucho 1.000 filas por pedido (max_rows).
// - Las tablas se piden en paralelo, y dentro de cada tabla también las páginas (rendimiento, 2026-11-16): la primera
//   trae el total (count=exact) y con él salen las demás juntas, de a PAGINAS_A_LA_VEZ. Con 6.504 personas son 2 idas
//   y vueltas a Supabase en vez de 7 seguidas.
// - Cada página después de la primera empieza en la última fila de la anterior y tiene que empezar justo con ella
//   (calculo/carga.js, juntarPaginas): si entró o salió una fila antes de ese corte mientras se pedían (se repetiría
//   una fila o se perdería otra), la tabla se vuelve a leer, hasta INTENTOS veces; si la última página llega llena
//   (entraron filas al final después del conteo), se siguen pidiendo hasta que una llegue incompleta.
// - El progreso es real: filas recibidas sobre el total que informa la base.
// - Todo o nada: si algo falla (la red, la base, el tiempo) se cancela lo que queda y se lanza un error.
//   Nada queda a medias en memoria: quien llama recién usa los datos cuando todo llegó.
// - Tope de 15 s sin avanzar (S113, CAR-4a; antes, 15 s para la carga entera): el reloj se reinicia cada vez que
//   termina un pedido de la carga. Con mala señal, una carga que viene llegando ya no se rinde casi lista. No hay tope
//   total: cada pedido trae el suyo (20 s, datos/cliente.js).
import { supabase, sondearBase } from './cliente.js';
import { errorDeCarga, faltaLaTabla, desdesDePaginas, desdeDePagina, claveDeOrden, juntarPaginas, pideSonda, trasSonda }
  from '../calculo/carga.js';
/** @import { NombreTabla, FilaDelSelect, SinColumnasMalas } from './tipos-de-la-base.js' */
import { CAMPOS_PERSONALES } from '../calculo/cache.js';

/** S113: cuánto puede pasar sin que termine ningún pedido de la carga antes de rendirse (ms). */
export const CARGA_TIMEOUT_MS = 15000;
const POR_PAGINA = 1000;
// Páginas de una misma tabla en vuelo a la vez, además de la primera: con hasta ~7.000 filas sale todo en la segunda
// ida y vuelta. Las tres tablas grandes juntas son ~18 pedidos por la misma conexión HTTP/2.
const PAGINAS_A_LA_VEZ = 6;
// Lecturas de una tabla cuyas páginas no calzan antes de quedarse con la última (sin filas repetidas): solo pasa si la
// tabla cambia justo mientras se lee, y lo que falte lo trae la carga siguiente (o los cambios en vivo).
const INTENTOS = 3;

// Qué se pide de cada tabla y en qué orden (el orden fija el de las listas en memoria); el cuarto elemento, si está,
// filtra las filas. `contactos` (datos personales), desde las mejoras después de la v4, solo trae la tarifa de quien la
// declaró: es lo único que se usa fuera de la ficha y el editor (el costo en Scouting y el canje de invitados) y, desde
// la revisión del 2026-12-03, las banderas `ficha_envio` y `tiene_email` que la base calcula para quien tiene algo
// corregido (null, y no se piden, para los demás: manda la planilla; datos/adaptador.js, banderasDe). La fila
// completa de un creador se pide al abrir su ficha o su editor (datos/contactos.js, por RPC desde S119). `despachos`,
// desde el 2026-11-18, solo si
// quien llama lo pide (`despachos: true`: quien puede abrir Despacho, cargaDespachos de calculo/permisos.js) y sin el
// teléfono, que no se muestra en ninguna parte (el RUT sí: Despacho cuenta los que no validan).
/** S89: hasta cuándo atrás trae la carga los recordatorios ya hechos (7 días). */
export const RECORDATORIOS_HECHOS_MS = 7 * 86400000;
/**
 * Una tabla de la carga: [tabla, columnas, orden, filtro?]. Las columnas pasan por el mismo parser de postgrest-js que
 * un select escrito a mano (FilaDelSelect): si la tabla no tiene una, el typecheck lo dice acá. Las columnas van en un
 * solo texto fijo, para que tsc pueda leerlo.
 * @template {NombreTabla} T @template {string} C
 * @param {T} tabla @param {C & SinColumnasMalas<FilaDelSelect<T, C>>} columnas @param {string} orden
 * @param {(q: any) => any} [filtro]
 * @returns {[T, C, string, ((q: any) => any)?]}
 */
const tabla = (tabla, columnas, orden, filtro) => (filtro ? [tabla, columnas, orden, filtro] : [tabla, columnas, orden]);

const TABLAS = [
  tabla('personas', 'id, usuario, nombre, tramo, seg, er, comuna, nicho, origen, personalidad, foto, extra, updated_at', 'id'),
  tabla('cuentas', 'id, persona_id, red, usuario, link, seg, er, tramo, audiencia, audiencia_manual, extra', 'id'),
  tabla('contactos', 'persona_id, tarifa, ficha_envio, tiene_email', 'persona_id',
    q => q.or('tarifa.not.is.null,ficha_envio.not.is.null')),
  tabla('campanas', 'id, nombre, tipo, cliente, desde, hasta, redes, origen, influencers, perfiles, activos, piezas, impresiones, emv, archivo, carga, extra, version, updated_at, created_by, updated_by, archivada_en', 'id'),
  // S84: `responsable`, quién del equipo sigue a ese creador en esa campaña
  tabla('campana_creadores', 'campana_id, persona_id, piezas, activado, publico, impresiones, emv, extra, responsable', 'campana_id,persona_id'),
  tabla('piezas', 'id, persona_id, campana_id, red, tipo, fecha, link, impresiones, alcance, likes, comentarios, compartidos, er, emv, extra', 'id'),
  // S88: con la fecha del despacho (Mi día estima cuándo llegó)
  tabla('despachos', 'id, persona_id, archivo, hoja, lote, nombre, rut, comuna, producto, bultos, fecha, extra', 'id'),
  // S20: la configuración del equipo (valores, fórmulas, noticias, la lista del equipo) con su versión.
  tabla('config_equipo', 'bench, cfg, formulas, noticias, equipo, version', 'id'),
  // S19: el trabajo del equipo. Las ediciones son el historial entero (la vigente de cada campo es la última).
  tabla('propuestas', 'id, owner, nombre, estado, brief, seleccion, version, created_at, updated_at, updated_by', 'id'),
  // S112 (SEG-1): sin los campos de contacto (la base ya los rechaza; esto es por si quedara alguna fila de antes)
  tabla('ediciones', 'id, persona_id, campo, valor, autor, creado', 'id',
    q => q.not('campo', 'in', `(${CAMPOS_PERSONALES.join(',')})`)),
  // S81: quién está a cargo de cada campaña y propuesta (las filas que la RLS deja ver: las propias y las de lo
  // que uno ve; un admin, todas). Lo que se ve de campanas, propuestas y lo que cuelga ya viene filtrado por la base.
  tabla('responsables', 'id, campana_id, propuesta_id, user_id, agregado_por, created_at', 'id'),
  // S87: las piezas comprometidas con fecha de las campañas que se ven (la RLS de S81 filtra). Pocas por campaña.
  // S96: con la aprobación (el link del borrador, quién revisó, el estado de antes de publicarse y extra.sin_aprobar)
  tabla('piezas_plan', 'id, campana_id, persona_id, red, formato, fecha, estado, pieza_id, orden, borrador_link, revisado_por, revisado_en, estado_previo, extra, created_by, updated_by, updated_at', 'id'),
  // S89: los recordatorios de quien entra (la RLS deja ver solo los propios): los sin hacer y los hechos de la última
  // semana (Deshacer y "hecho hace poco"); los más viejos se quedan en la base.
  tabla('recordatorios', 'id, owner, persona_id, campana_id, propuesta_id, texto, para, pospuesto, hecho_en, updated_at', 'id',
    q => q.or(`hecho_en.is.null,hecho_en.gte.${new Date(Date.now() - RECORDATORIOS_HECHOS_MS).toISOString()}`)),
  // S91: los favoritos de quien entra (la RLS deja ver solo los propios; 50 como mucho), por su clave
  tabla('favoritos', 'owner, tipo, ref, orden', 'owner,tipo,ref'),
  // S92: los avisos sin leer de quien entra (la RLS deja ver solo los propios; agrupados, son pocos). Los leídos los
  // pide la bandeja al abrirse (datos/avisos.js).
  tabla('avisos', 'id, para, tipo, de, persona_id, campana_id, propuesta_id, nota_id, detalle, leido_en, archivado_en, creado', 'id',
    q => q.is('leido_en', null).is('archivado_en', null)),
];
/** @typedef {typeof TABLAS[number]} DefTabla */
// S81, S87, S89, S91, S92: una tabla que puede no existir todavía (el Radar desplegado antes que su migración): se carga vacía.
const OPCIONALES = new Set(['responsables', 'piezas_plan', 'recordatorios', 'favoritos', 'avisos']);
const sinTabla = (tabla, error) => OPCIONALES.has(tabla) && faltaLaTabla(error);

/**
 * Las columnas que lee la carga de cada tabla (S47: los cambios en vivo dejan cada fila con esta misma forma). Cada
 * una con su texto fijo, para que un select(COLUMNAS_CARGA.personas) también lo revise tsc.
 * @type {{ [D in DefTabla as D[0]]: D[1] }}
 */
export const COLUMNAS_CARGA = /** @type {any} */ (Object.fromEntries(TABLAS.map(([t, columnas]) => [t, columnas])));

/** Un error de carga con un mensaje para la persona (nunca datos de filas). */
export class ErrorCarga extends Error {
  /** @param {string} mensaje @param {'red' | 'tiempo' | 'sin-respuesta' | 'base'} tipo */
  constructor(mensaje, tipo) { super(mensaje); this.name = 'ErrorCarga'; this.tipo = tipo; }
}

const conOrden = (q, orden) => orden.split(',').reduce((q2, col) => q2.order(col, { ascending: true }), q);

/**
 * Una página de una tabla: `POR_PAGINA` filas desde `desde`, con sus columnas y su orden. Lanza si la base da error.
 * @param {DefTabla} def @param {number} desde @param {{contar?: boolean, signal?: AbortSignal}} [o]
 * @returns {Promise<{filas: any[], total: number | null}>}
 */
const pedirPagina = ([tabla, columnas, orden, filtro], desde, { contar = false, signal } = {}) => {
  // `any`: la unión de las 20 tablas por sus columnas ya no la aguanta tsc (TS2590); cada select lo revisa `tabla()`.
  const sel = /** @type {any} */ (supabase).from(tabla).select(columnas, contar ? { count: 'exact' } : undefined);
  let q = conOrden(filtro ? filtro(sel) : sel, orden).range(desde, desde + POR_PAGINA - 1);
  if (signal) q = q.abortSignal(signal);
  return q.then(({ data, error, count, status }) => {
    if (error) throw Object.assign(error, { status }); // S75: un 5xx es la base sin responder (errorDeCarga)
    return { filas: data || [], total: count };
  });
};

// Corre las tareas con a lo más `n` a la vez y devuelve sus resultados en el mismo orden. Si una falla, no empieza las
// que faltan y rechaza con ese error (lo que sigue en vuelo lo corta el AbortController de quien llama).
/** @template T @param {(() => Promise<T>)[]} tareas @param {number} n @returns {Promise<T[]>} */
const enParalelo = async (tareas, n) => {
  const resultados = new Array(tareas.length);
  let siguiente = 0;
  let fallo = false;
  const turno = async () => {
    while (!fallo && siguiente < tareas.length) {
      const i = siguiente++;
      try { resultados[i] = await tareas[i](); } catch (e) { fallo = true; throw e; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, tareas.length) }, turno));
  return resultados;
};

/**
 * Lee una tabla entera: la primera página con el total y las demás en paralelo, revisando que calcen (ver arriba).
 * `alAvanzar(total, recibidas)` cuenta las filas de esta tabla cada vez que llega una página (al volver a leerla
 * empieza de nuevo) y al final, con las que quedaron.
 * @param {DefTabla} def
 * @param {{signal?: AbortSignal, alAvanzar?: (total: number, recibidas: number) => void}} [o]
 * @returns {Promise<any[]>}
 */
const leerTabla = async (def, { signal, alAvanzar = () => {} } = {}) => {
  const [tabla, , orden] = def;
  const clave = claveDeOrden(orden);
  for (let intento = 1; ; intento++) {
    let primera;
    try { primera = await pedirPagina(def, 0, { contar: true, signal }); }
    catch (e) { if (sinTabla(tabla, e)) return []; throw e; }
    const total = primera.total ?? primera.filas.length;
    let recibidas = primera.filas.length;
    alAvanzar(total, recibidas);
    // Con el total dentro de la primera página, ya llegó la tabla entera.
    if (primera.total !== null && primera.total <= POR_PAGINA) return primera.filas;
    const llego = filas => { recibidas += Math.max(0, filas.length - 1); alAvanzar(total, recibidas); return filas; };
    const pedir = desde => pedirPagina(def, desde, { signal }).then(p => llego(p.filas));
    const paginas = [primera.filas,
      ...await enParalelo(desdesDePaginas(total, POR_PAGINA).map(desde => () => pedir(desde)), PAGINAS_A_LA_VEZ)];
    let r = juntarPaginas(paginas, clave, POR_PAGINA);
    while (r.estado === 'sigue') {
      paginas.push(await pedir(desdeDePagina(paginas.length, POR_PAGINA)));
      r = juntarPaginas(paginas, clave, POR_PAGINA);
    }
    if (r.estado === 'completa' || intento >= INTENTOS) {
      alAvanzar(r.filas.length, r.filas.length);
      return r.filas;
    }
  }
};

/**
 * Lee varias tablas en paralelo, todo o nada: si una falla, corta las demás con `control`.
 * @param {DefTabla[]} defs @param {AbortController} control
 * @param {(tabla: string, total: number, recibidas: number) => void} [alAvanzar]
 * @returns {Promise<[string, any[]][]>}
 */
const leerVarias = (defs, control, alAvanzar = () => {}) => Promise.all(defs.map(def =>
  leerTabla(def, { signal: control.signal, alAvanzar: (total, recibidas) => alAvanzar(def[0], total, recibidas) })
    .then(filas => /** @type {[string, any[]]} */ ([def[0], filas]))
    .catch(e => { control.abort(); throw e; })));

/**
 * Trae todas las tablas y devuelve sus filas tal como llegan, por tabla (S45: la copia local de B guarda estas,
 * sin los datos de contacto; ver calculo/cache.js). Sin `despachos: true` no pide esa tabla y la deja vacía. De
 * `contactos` trae solo persona_id y tarifa de las filas con tarifa.
 * `timeoutMs` es el tope sin avanzar (S113): se reinicia cada vez que termina un pedido.
 * @param {{alProgreso?: (hecho: number, total: number, tabla: string) => void, timeoutMs?: number,
 *   despachos?: boolean}} [opciones]
 * @returns {Promise<import('./adaptador.js').Filas>}
 */
export const cargarFilas = async ({ alProgreso = () => {}, timeoutMs = CARGA_TIMEOUT_MS, despachos = false } = {}) => {
  const control = new AbortController();
  let porTiempo = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let reloj;
  // S113: 15 s sin avanzar. Se arma al empezar y de nuevo cada vez que termina un pedido (avisar).
  const armar = () => {
    clearTimeout(reloj);
    reloj = setTimeout(() => { porTiempo = true; control.abort(); }, timeoutMs);
  };
  armar();
  const tablas = despachos ? TABLAS : TABLAS.filter(([t]) => t !== 'despachos');
  const totales = new Map(tablas.map(([t]) => [t, 0]));
  const recibidas = new Map(tablas.map(([t]) => [t, 0]));
  const avisar = (tabla, total, hechas) => {
    armar();
    // Si entraron filas después del conteo, el total de esa tabla sube: el progreso nunca pasa del 100 %.
    totales.set(tabla, Math.max(total, hechas));
    recibidas.set(tabla, hechas);
    const sumar = m => [...m.values()].reduce((a, b) => a + b, 0);
    alProgreso(sumar(recibidas), sumar(totales), tabla);
  };

  try {
    return /** @type {any} */ ({ despachos: [], ...Object.fromEntries(await leerVarias(tablas, control, avisar)) });
  } catch (e) {
    clearTimeout(reloj);
    const { tipo, mensaje } = await conSonda(errorDeCarga({ porTiempo, enLinea: navigator.onLine !== false, error: e }));
    throw new ErrorCarga(mensaje, tipo);
  } finally {
    clearTimeout(reloj);
  }
};

/**
 * S106 (R1): un error de carga o de acceso por 'tiempo' o 'red' con el aparato en línea pasa por la sonda de la base
 * (datos/cliente.js, sondearBase: hasta 5 s más): si tampoco llega, dice que puede que la base esté en pausa.
 * @template {{tipo: string, mensaje: string}} E
 * @param {E} error
 */
export const conSonda = async error =>
  (pideSonda(error.tipo, navigator.onLine === true) ? trasSonda(error, await sondearBase()) : error);

/**
 * S47: vuelve a leer algunas tablas enteras (paginadas, con las mismas columnas y el mismo orden que la carga, y
 * con las páginas en paralelo como ella), después de un corte de los cambios en vivo. Lanza si algo falla, y lo
 * que seguía en vuelo se corta.
 * @param {string[]} nombres
 * @returns {Promise<Record<string, any[]>>}
 */
export const leerTablas = async nombres =>
  Object.fromEntries(await leerVarias(TABLAS.filter(([t]) => nombres.includes(t)), new AbortController()));
