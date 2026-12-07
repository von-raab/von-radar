// La actividad de una persona del equipo (S20), resumida para Auditoría. Lógica pura: recibe las filas de la tabla
// `actividad` (tipo, detalle, creado) y devuelve los conteos. Los eventos traen solo ids y tipos, nunca textos de
// contacto ni lo que se escribió en la búsqueda.

import { hoyChile, instanteChile, sumarDias } from './fechas.js';

/** Qué cifra suma cada tipo de evento. `vista` y `tiempo` se cuentan aparte.
 * @type {Record<string, 'sesiones' | 'fichas' | 'busquedas' | 'duelos' | 'campanas' | 'altas' | 'ediciones'>} */
const CIFRA = { sesion: 'sesiones', ficha: 'fichas', busqueda: 'busquedas', duelo: 'duelos', campana: 'campanas',
  alta: 'altas', edicion: 'ediciones' };

/**
 * @typedef {{sesiones: number, fichas: number, busquedas: number, duelos: number, campanas: number, altas: number,
 *   ediciones: number, seg: number, vistas: Record<string, number>, ultima: string | null}} Resumen
 */

/**
 * Las filas de `actividad` de una persona → cuántas veces hizo cada cosa, el tiempo con la pestaña visible (en
 * segundos), las vistas que abrió y la fecha del último evento.
 * @param {{tipo: string, detalle?: any, creado?: string}[]} filas
 * @returns {Resumen}
 */
export const resumirActividad = filas => {
  /** @type {Resumen} */
  const r = { sesiones: 0, fichas: 0, busquedas: 0, duelos: 0, campanas: 0, altas: 0, ediciones: 0, seg: 0,
    vistas: {}, ultima: null };
  for (const f of filas || []) {
    const d = f.detalle || {};
    if (CIFRA[f.tipo]) r[CIFRA[f.tipo]]++;
    else if (f.tipo === 'tiempo') { const s = Number(d.seg); if (Number.isFinite(s) && s > 0) r.seg += s; }
    else if (f.tipo === 'vista' && typeof d.vista === 'string' && d.vista) r.vistas[d.vista] = (r.vistas[d.vista] || 0) + 1;
    if (f.creado && (!r.ultima || f.creado > r.ultima)) r.ultima = f.creado;
  }
  return r;
};

/** Los períodos que se eligen en Auditoría: [clave, etiqueta]. */
export const PERIODOS = [['hoy', 'Hoy'], ['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 90 días'],
  ['todo', 'Desde el principio']];

/**
 * Desde cuándo se lee la actividad de un período: la medianoche de Chile del primer día (hoy cuenta como uno), en
 * ISO, cualquiera sea la zona del aparato (BUG-12: antes, la del aparato). `todo` (o un período que no existe) no
 * tiene inicio.
 * @param {string} periodo
 * @param {Date} [ahora]
 * @returns {{desde: string | null}}
 */
export const rangoPeriodo = (periodo, ahora = new Date()) => {
  const dias = periodo === 'hoy' ? 1 : Number(periodo);
  if (!Number.isInteger(dias) || dias < 1) return { desde: null };
  return { desde: instanteChile(sumarDias(hoyChile(ahora), -(dias - 1)), 0).toISOString() };
};

/**
 * S76: las acciones de un admin sobre los usuarios (las filas admin_* que deja la Edge Function admin-usuarios), la
 * más nueva primero, cada una con su frase para Auditoría. El detalle trae solo el usuario (y el rol): nunca una clave.
 * @param {{tipo: string, detalle?: any, creado: string}[] | null | undefined} filas
 * @returns {{tipo: string, texto: string, creado: string}[]}
 */
export const accionesAdmin = filas => (filas || [])
  .filter(f => typeof f?.tipo === 'string' && f.tipo.startsWith('admin_'))
  .map(f => {
    const d = f.detalle && typeof f.detalle === 'object' ? f.detalle : {};
    const quien = typeof d.usuario === 'string' && d.usuario ? d.usuario : 'alguien';
    const rol = typeof d.rol === 'string' && d.rol ? d.rol : '';
    const texto = {
      admin_crear: `Creó a ${quien}${rol ? ` (${rol})` : ''}`,
      admin_cambiar_clave: `Cambió la contraseña de ${quien}`,
      admin_cambiar_rol: `Cambió el rol de ${quien}${rol ? ` a ${rol}` : ''}`,
      admin_eliminar: `Eliminó a ${quien}`,
      admin_quitar_factor: `Quitó el código de verificación de ${quien}`,
      admin_enviar_enlace: `Le envió a ${quien} el enlace para crear su contraseña`,   // S80
    }[f.tipo] || `Acción de admin (${f.tipo})`;
    return { tipo: f.tipo, texto, creado: f.creado };
  })
  .sort((a, b) => (a.creado < b.creado ? 1 : a.creado > b.creado ? -1 : 0));
