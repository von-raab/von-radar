// Cómo habla con la base lo que guarda el Radar (datos/trabajo.js y el resto de datos/): pedir corre una consulta y
// devuelve sus filas, y toda falla sale como ErrorGuardado, con un mensaje para la persona y un `tipo` (red,
// conflicto, permiso, repetido, base): nunca el mensaje técnico ni datos de filas. Quien guarda lo muestra con
// ui/guardado.js. También las filas que vuelven de un guardado y quedan en memoria (alDia, S62).
import { anotarFilas } from './memoria.js';
import { motivoAprobacion } from '../calculo/aprobacion.js';
import { esFallaDeRed, MSJ_SESION_SIN_RENOVAR } from '../calculo/red.js';
/** @import { SinColumnasMalas } from './tipos-de-la-base.js' */

export class ErrorGuardado extends Error {
  /** @param {string} mensaje @param {'red' | 'conflicto' | 'permiso' | 'repetido' | 'base'} tipo */
  constructor(mensaje, tipo) { super(mensaje); this.name = 'ErrorGuardado'; this.tipo = tipo; this.generico = false; }
}

/**
 * S66: el error sin causa conocida. Dice qué hacer y, si la base dio un código con forma de código (23514,
 * PGRST204…), lo lleva para que un admin lo encuentre. Nunca el mensaje técnico: puede traer datos de la fila.
 * `generico` le dice a ui/guardado.js que el mensaje ya es una instrucción, no un porqué.
 * @param {unknown} codigo
 */
export const errorGenerico = codigo => {
  const c = String(codigo ?? '').trim();
  const visible = /^[A-Z0-9]{2,10}$/i.test(c) ? ` (código ${c})` : '';
  const e = new ErrorGuardado(`Vuelve a intentar; si sigue pasando, avísale a un admin${visible}.`, 'base');
  e.generico = true;
  return e;
};

// 2026-11-17: por qué la base no deja quitar a un creador de una campaña (RPC quitar_creador; códigos propios del
// Radar, como VR001 de S64). `motivo` es el de motivoNoQuitar (calculo/seguimiento.js).
/** @type {Record<string, [string, string]>} */
const RAZONES = {
  VR002: ['publicaciones', 'Tiene publicaciones en esta campaña: no se puede quitar.'],
  VR003: ['importada', 'La campaña viene del export de Lefty: se actualiza al importar.'],
  // S83: cambiar_personalidad_lote con más de 500 ids (la barra no lo ofrece)
  VR010: ['demasiados', 'Son demasiados: elige 500 o menos.'],
  // S84: el responsable de un creador tiene que ser del equipo (la lista pudo cambiar mientras se elegía)
  VR004: ['no-equipo', 'Esa persona ya no es del equipo: elige a otra.'],
  // S84: guardar_estado_creadores con alguien que ya no está en la campaña (otra persona lo quitó)
  VR011: ['no-esta', 'Alguno ya no está en la campaña: actualiza la página y vuelve a intentarlo.'],
  // S89: el tope de recordatorios sin hacer por persona (trigger de la migración recordatorios)
  VR012: ['tope-recordatorios', 'Tienes 200 recordatorios sin hacer: marca alguno como hecho antes de crear otro.'],
  // S91: el tope de favoritos por persona (trigger de la migración favoritos)
  VR013: ['tope-favoritos', 'Tienes 50 favoritos: quita alguno antes de agregar otro.'],
  // S119: contacto_de, más de 2000 personas distintas en la última hora fuera de sus campañas
  VR016: ['tope-contactos', 'Contactos fuera de tus campañas en pausa por seguridad (más de 2.000 en la última '
    + 'hora): se reanudan solos antes de una hora.'],
};

// S103 y S111: por qué Deshacer ya no devuelve una pieza quitada (VR015 de restaurar_piezas_plan).
/** @type {Record<string, string>} */
const NO_SE_DEVUELVE = {
  vencida: 'Pasaron más de 24 horas: ya no se puede deshacer.',
  no_existe: 'Ya no se puede devolver: ya se deshizo o se borró la campaña.',
  no_es_tuya: 'Ya no puedes devolverla: no la quitaste tú o ya no ves la campaña.',
  // S111 (BUG-4): volvería a una campaña de la que su creador ya salió
  sin_creador: 'Esa pieza no volvió: el creador ya no está en la campaña.',
};

// El error de supabase-js → lo que se le dice a la persona. Nunca el mensaje técnico ni datos de filas.
// S106 (R2): qué es falta de red lo dice calculo/red.js (también el "Load failed" de Safari); `status` es el de la
// respuesta de postgrest-js (0 si el pedido no llegó), que no viene dentro del error. R8: el pedido que datos/cliente.js
// no dejó salir como anónimo dice que no se pudo renovar la sesión.
export const traducir = (error, status = error?.status) => {
  const codigo = String(error?.code || '');
  const texto = String(error?.message || error?.name || '');
  if (!navigator.onLine || esFallaDeRed({ name: error?.name, message: texto, code: codigo, status })) {
    return new ErrorGuardado(texto.includes(MSJ_SESION_SIN_RENOVAR) ? MSJ_SESION_SIN_RENOVAR
      : 'No hay conexión con la base.', 'red');
  }
  if (codigo === '42501' || codigo === 'PGRST301' || /row-level security|permission denied/i.test(texto))
    return new ErrorGuardado('La base no te dejó guardar. Revisa que sigas con acceso.', 'permiso');
  if (codigo === '23505') return new ErrorGuardado('Ya existe uno igual en la base.', 'repetido');
  // S96: el flujo de aprobación de una pieza dice su motivo en el mensaje (falta_borrador, movida…), que no trae datos
  if (codigo === 'VR014') {
    const motivo = texto.trim();
    return Object.assign(new ErrorGuardado(motivoAprobacion(motivo), 'conflicto'), { motivo });
  }
  // S103: Deshacer de quitar piezas (restaurar_piezas_plan) dice por qué ya no se puede, con el motivo como mensaje
  if (codigo === 'VR015') {
    const motivo = texto.trim();
    return Object.assign(new ErrorGuardado(NO_SE_DEVUELVE[motivo] || NO_SE_DEVUELVE.no_existe, 'conflicto'), { motivo });
  }
  if (RAZONES[codigo]) return Object.assign(new ErrorGuardado(RAZONES[codigo][1], 'conflicto'), { motivo: RAZONES[codigo][0] });
  return errorGenerico(codigo);
};

/** Lo que trae `data` cuando la consulta sale bien (la respuesta de supabase-js sin error). @template R @typedef {R extends {error: null, data: infer D} ? D : never} DatosDe */

/**
 * Corre una consulta y devuelve sus filas (lo que trae `data` cuando sale bien); si falla, lanza un ErrorGuardado. Una
 * consulta cuyo select pide una columna que la tabla no tiene no se acepta: el typecheck lo dice (SinColumnasMalas).
 * @template {{data: unknown, error: unknown, status?: number}} R
 * @param {PromiseLike<R> & SinColumnasMalas<DatosDe<R>>} consulta
 * @returns {Promise<DatosDe<R>>}
 */
export const pedir = async consulta => {
  let r;
  try { r = await consulta; } catch (e) { throw traducir(e); }
  if (r.error) throw traducir(r.error, r.status);
  return /** @type {DatosDe<R>} */ (r.data);
};
// Un UPDATE que la RLS no deja pasar no da error: afecta 0 filas. Eso también es una falla.
export const alMenosUna = filas => {
  if (!filas || !filas.length) throw new ErrorGuardado('La base no te dejó guardar. Revisa que sigas con acceso.', 'permiso');
  return filas;
};
/**
 * Solo las columnas que el cliente escribe (las que vienen; undefined pasa a null). Plan y recordatorios.
 * @template {string} C
 * @param {Record<string, any>} f @param {readonly C[]} columnas
 * @returns {{[K in C]: any}}
 */
export const solo = (f, columnas) =>
  /** @type {any} */ (Object.fromEntries(columnas.filter(c => c in f).map(c => [c, f[c] ?? null])));

/* ---------- las filas en memoria (S62) ---------- */
// Cada guardado pide de vuelta las filas con las mismas columnas que la carga (COLUMNAS_CARGA) y las anota en memoria
// (anotarFilas, datos/memoria.js): los cambios en vivo de otra persona rearman el estado desde ahí, y así lo propio
// recién guardado no vuelve al valor viejo y la copia local de S45 queda al día.
export const CLAVES_FILAS = { contactos: ['persona_id'], campana_creadores: ['campana_id', 'persona_id'] };
/** @param {string} tabla @param {any[]} filas @returns {any[]} las mismas filas */
export const alDia = (tabla, filas) => anotarFilas(tabla, filas, CLAVES_FILAS[tabla]);
/** Solo esas columnas de cada fila (lo que devolvía el guardado antes de S62). */
export const soloColumnas = (filas, columnas) => filas.map(f => Object.fromEntries(columnas.split(',').map(c => c.trim()).map(c => [c, f[c]])));
