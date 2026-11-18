// "Reintentar" en una vista que carga aparte y no llegó (auditoría de fiabilidad, 2026-11-18).
//
// Vercel (Hobby) borra los /assets/*-hash.js del deploy anterior y la sesión dura días: una pestaña abierta antes de un
// deploy pide el archivo viejo de Clientes, Reportes, etc. y recibe 404. Volver a pedirlo (lo que hacía Reintentar) da
// el mismo 404. Con red, Reintentar recarga la página, que trae el index.html nuevo (no-cache en vercel.json) con los
// nombres nuevos, y al volver abre la misma vista. Es un clic explícito: si algo se está guardando, el aviso al cerrar
// (ui/guardado.js) pregunta antes. Sin red, recargar dejaría la página del navegador sin conexión: vuelve a pedir la
// vista, como antes. La vista va en el store de esta pestaña (storePestana de ui/store.js, siempre con try/catch).
import { storePestana } from './store.js';

/** @typedef {Pick<ReturnType<typeof import('./store.js').crearStore>, 'getTexto' | 'setTexto' | 'quitar'>} AlmacenTexto */

export const CLAVE_VISTA = 'radar_vista_tras_recargar';

/** Las vistas que necesitan algo más al volver: Clientes abre su lista; el reporte final, sin su campaña, Campañas. */
const AL_VOLVER = { clientes: { vista: 'clientes', quien: 'lista' }, repfinal: { vista: 'camps' } };

/**
 * Lo que hace "Reintentar" en una vista que no llegó.
 * @param {string} vista
 * @param {{ enLinea?: boolean, almacen?: AlmacenTexto, recargar?: () => void, irA: (v: string) => unknown }} d
 */
export const reintentarVista = (vista, {
  enLinea = globalThis.navigator?.onLine !== false,
  almacen = storePestana,
  recargar = () => location.reload(),
  irA,
}) => {
  if (!enLinea) { irA(vista); return; }
  almacen.setTexto(CLAVE_VISTA, vista);   // si no se puede guardar, se vuelve al Home
  recargar();
};

/**
 * La vista que hay que abrir al arrancar porque "Reintentar" recargó la página, o null. La borra al leerla.
 * @param {{ almacen?: AlmacenTexto, validas: readonly string[] }} d
 * @returns {{ vista: string, quien?: string } | null}
 */
export const vistaTrasRecarga = ({ almacen = storePestana, validas }) => {
  const v = almacen.getTexto(CLAVE_VISTA);
  if (v === null) return null;
  almacen.quitar(CLAVE_VISTA);
  if (!validas.includes(v)) return null;
  return AL_VOLVER[v] || { vista: v };
};
