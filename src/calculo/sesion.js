// S82: "Mantener mi sesión iniciada en este aparato" (hasta el 2026-11-17, "en este equipo"). Lo puro: la
// preferencia del aparato (marcada por defecto), los días que dura una sesión mantenida (config_equipo.sesion_dias,
// entre 1 y 90), cuándo venció y el almacenamiento
// de la sesión que usa supabase-js. El reloj, lo guardado y los almacenamientos del navegador llegan por parámetro
// (datos/cliente.js es quien toca los del navegador).
//
// - Marcada: la sesión queda en el almacenamiento del navegador (el que sobrevive a cerrarlo), no se cierra por inactividad (S76) y
//   dura como máximo esos días desde que se entró con la clave.
// - Sin marcar: queda en el de la pestaña (se va al cerrarla) y se cierra por inactividad.

/** Días que dura una sesión mantenida, si nadie eligió otra cosa. */
export const DIAS_SESION = 30;
export const DIAS_MIN = 1;
export const DIAS_MAX = 90;

/** Dónde se recuerda la casilla en el aparato ('1' o '0') y desde cuándo corre la sesión mantenida (ms). */
export const CLAVE_MANTENER = 'radar_mantener_sesion';
export const CLAVE_DESDE = 'radar_sesion_desde';
/** El aviso para la pantalla de entrar después del cierre (guarda los días con que venció). */
export const CLAVE_AVISO_VENCIDA = 'radar_cierre_vencida';

const DIA_MS = 24 * 3600 * 1000;

/**
 * ¿La casilla va marcada? Sí salvo que en este aparato se haya entrado sin ella.
 * @param {string | null | undefined} guardado lo que hay en CLAVE_MANTENER
 * @returns {boolean}
 */
export const mantenerDe = (guardado) => guardado !== '0';

/** Lo que se guarda en CLAVE_MANTENER. @param {boolean} mantener @returns {'1' | '0'} */
export const textoMantener = (mantener) => (mantener ? '1' : '0');

/**
 * @param {unknown} valor
 * @returns {number} días enteros entre 1 y 90 (30 si no es un número)
 */
export const diasSesion = (valor) => {
  const n = Number(valor);
  if (valor === null || valor === undefined || valor === '' || !Number.isFinite(n)) return DIAS_SESION;
  return Math.min(DIAS_MAX, Math.max(DIAS_MIN, Math.round(n)));
};

/**
 * Lo que escribe un admin en Ajustes → Seguridad: días enteros entre 1 y 90. Lo que no sirve se dice, no se sanea.
 * @param {string} texto
 * @returns {{ok: true, dias: number} | {ok: false, mensaje: string}}
 */
export const validarDias = (texto) => {
  const t = String(texto ?? '').trim();
  if (/^\d+[.,]\d+$/.test(t)) return { ok: false, mensaje: 'Escribe días enteros, sin decimales.' };
  if (!/^\d+$/.test(t)) return { ok: false, mensaje: `Escribe cuántos días: entre ${DIAS_MIN} y ${DIAS_MAX}.` };
  const n = Number(t);
  if (n < DIAS_MIN || n > DIAS_MAX) return { ok: false, mensaje: `Tiene que ser entre ${DIAS_MIN} y ${DIAS_MAX} días.` };
  return { ok: true, dias: n };
};

/**
 * Cuándo se entró con la clave, según el access token de Auth: el `timestamp` más antiguo de su `amr` (los métodos
 * con que se autenticó la sesión; se conserva al renovar el token). Sirve para las sesiones que ya estaban abiertas
 * antes de S82, que no tienen la marca del aparato. No verifica la firma: es solo para contar los días acá.
 * @param {unknown} accessToken
 * @returns {number | null} ms
 */
export const inicioDeToken = (accessToken) => {
  try {
    const medio = String(accessToken ?? '').split('.')[1];
    if (!medio) return null;
    const payload = JSON.parse(atob(medio.replace(/-/g, '+').replace(/_/g, '/')));
    const tiempos = (Array.isArray(payload?.amr) ? payload.amr : [])
      .map(m => Number(m?.timestamp)).filter(t => Number.isFinite(t) && t > 0);
    return tiempos.length ? Math.min(...tiempos) * 1000 : null;
  } catch { return null; }
};

/**
 * Desde cuándo cuenta la sesión mantenida de este aparato: ahora si se acaba de entrar con la clave; si no, la marca
 * del aparato; sin marca, lo que diga el token; y sin nada, ahora. Una marca del futuro (reloj cambiado) no cuenta.
 * @param {{recienEntrado: boolean, marca: number | null, token: unknown, ahora: number}} datos
 * @returns {number} ms
 */
export const inicioSesion = ({ recienEntrado, marca, token, ahora }) => {
  if (recienEntrado) return ahora;
  const vale = t => t !== null && Number.isFinite(t) && t > 0 && t <= ahora;
  if (vale(marca)) return /** @type {number} */ (marca);
  const delToken = inicioDeToken(token);
  return vale(delToken) ? /** @type {number} */ (delToken) : ahora;
};

/**
 * ¿Pasaron más de `dias` desde que se entró?
 * @param {number | null} inicio ms
 * @param {number} ahora ms
 * @param {unknown} dias
 * @returns {boolean}
 */
export const vencioSesion = (inicio, ahora, dias) => {
  if (inicio === null || !Number.isFinite(inicio)) return false;
  return ahora - inicio > diasSesion(dias) * DIA_MS;
};

/**
 * S118: ¿la base cerró esta sesión? Es miembro (miembros lo dice) pero config_equipo vuelve sin fila. Salvo un admin
 * que todavía no puso su código (aal1 con aal2 posible): eso lo resuelve el paso del código, no es un cierre.
 * @param {{sinFila: boolean, actual?: string | null, siguiente?: string | null}} p
 * @returns {boolean}
 */
export const sesionCerradaEnLaBase = ({ sinFila, actual, siguiente }) =>
  sinFila && !(actual === 'aal1' && siguiente === 'aal2');

/** Lo que dice la pantalla de entrar después del cierre. 'cerrada': la cerró la base (S118). @param {unknown} dias @returns {string} */
export const avisoVencida = (dias) => {
  if (dias === 'cerrada') return 'Tu sesión se cerró: vuelve a entrar.';
  const d = diasSesion(dias);
  return d === 1 ? 'Pasó 1 día: vuelve a entrar.' : `Pasaron ${d} días: vuelve a entrar.`;
};

/**
 * @typedef {{getItem: (k: string) => string | null, setItem: (k: string, v: string) => void, removeItem: (k: string) => void}} Almacen
 */

/**
 * El `storage` que se le pasa a supabase-js: delega en el almacenamiento del navegador (manteniendo) o en el de la
 * pestaña (sin mantener). Guardar en uno borra del otro, así que la sesión nunca queda en los dos; "Salir" borra de
 * ambos. Nada lanza: si el navegador no deja (modo privado, cuota llena, datos del sitio bloqueados), la sesión vive
 * en memoria mientras dure la página.
 * @param {{local: () => Almacen | null, pestana: () => Almacen | null, mantener: boolean}} opciones
 * @returns {Almacen & {mantener: () => boolean, elegir: (mantener: boolean) => void}}
 */
export const crearAlmacenSesion = ({ local, pestana, mantener }) => {
  let m = Boolean(mantener);
  /** @type {Map<string, string>} */
  const memoria = new Map();
  const dar = (cual) => { try { return cual() || null; } catch { return null; } };
  const activo = () => dar(m ? local : pestana);
  const otro = () => dar(m ? pestana : local);
  const quitar = (almacen, k) => { try { almacen?.removeItem(k); } catch { /* sin almacenamiento */ } };
  return {
    getItem: (k) => {
      try {
        const v = activo()?.getItem(k);
        if (v !== null && v !== undefined) { memoria.delete(k); return v; }
      } catch { /* queda la de memoria */ }
      return memoria.has(k) ? /** @type {string} */ (memoria.get(k)) : null;
    },
    setItem: (k, v) => {
      quitar(otro(), k);
      try {
        const a = activo();
        if (!a) throw new Error('sin almacenamiento');
        a.setItem(k, v);
        memoria.delete(k);
      } catch { memoria.set(k, String(v)); }
    },
    removeItem: (k) => {
      memoria.delete(k);
      quitar(dar(local), k);
      quitar(dar(pestana), k);
    },
    mantener: () => m,
    elegir: (nuevo) => { m = Boolean(nuevo); },
  };
};
