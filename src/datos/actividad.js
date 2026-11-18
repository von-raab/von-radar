// La actividad de cada persona del equipo (S20): lo que antes contaba `USO` en el navegador (sesiones, vistas,
// fichas, búsquedas, duelos, campañas, altas, ediciones y el tiempo con la pestaña visible) ahora va a la tabla
// `actividad`, a nombre de quien entró. El autor y la fecha los pone la base (user_id = auth.uid(), creado = now()).
//
// - Los eventos se juntan en una cola y se mandan en lote cada 30 s y al ocultar la pestaña: nunca una petición
//   por evento. Si el envío falla, vuelven a la cola; si la base lo rechaza por permiso, se descartan sin ruido.
// - El tiempo de uso se acumula y sale como un evento `tiempo` cada 5 minutos o al ocultar la pestaña.
// - Sin datos personales: el detalle solo lleva ids y tipos (ver DETALLE). Lo escrito en la búsqueda nunca sale.
// - Solo un admin lee la actividad (RLS): leerActividad y leerMiembros son para Auditoría.
import { supabase } from './cliente.js';
import { antesDeSalir } from './memoria.js';

/** Las claves que puede llevar el detalle de un evento, y qué valor acepta cada una. */
const ID = v => typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
const DETALLE = {
  persona_id: ID,
  campana_id: ID,
  vista: v => typeof v === 'string' && /^[a-z]{1,20}$/.test(v),
  personas: v => Array.isArray(v) && v.length <= 10 && v.every(x => typeof x === 'string'),
  seg: v => typeof v === 'number' && Number.isFinite(v) && v >= 0,
  // S83: un lote (`registrar('lote', {accion, n})`): qué acción, como clave en minúscula, y a cuántos creadores
  accion: v => typeof v === 'string' && /^[a-z-]{1,30}$/.test(v),
  n: v => Number.isInteger(v) && v >= 0,
};
const limpiar = detalle => Object.fromEntries(Object.entries(detalle || {})
  .filter(([k, v]) => DETALLE[k] && DETALLE[k](v)));

/**
 * Una cola de eventos de actividad. `enviar(lote)` los manda; si lanza, el lote vuelve a la cola, salvo que el
 * error traiga `descartar: true` (la base no lo va a aceptar nunca).
 * @param {{enviar: (lote: {tipo: string, detalle: any}[]) => Promise<any>, tiempoMaxSeg?: number, maxPendientes?: number}} opciones
 */
export const crearCola = ({ enviar, tiempoMaxSeg = 300, maxPendientes = 500 }) => {
  let cola = [];
  let seg = 0, segSesion = 0;
  let enCurso = Promise.resolve(true);
  const cuenta = {};

  const meter = ev => {
    cola.push(ev);
    if (cola.length > maxPendientes) cola = cola.slice(-maxPendientes);   // sin red por horas: los más viejos se van
  };
  const sacarTiempo = () => { if (seg > 0) { meter({ tipo: 'tiempo', detalle: { seg } }); seg = 0; } };

  /** @param {string} tipo @param {Record<string, any>} [detalle] */
  const registrar = (tipo, detalle = {}) => {
    cuenta[tipo] = (cuenta[tipo] || 0) + 1;
    meter({ tipo, detalle: limpiar(detalle) });
  };
  /** @param {number} s segundos con la pestaña visible */
  const sumarTiempo = s => { seg += s; segSesion += s; if (seg >= tiempoMaxSeg) sacarTiempo(); };

  const mandar = async () => {
    if (!cola.length) return true;
    const lote = cola; cola = [];
    try { await enviar(lote); return true; }
    catch (e) {
      if (!e?.descartar) cola = [...lote, ...cola].slice(-maxPendientes);
      return false;
    }
  };
  /**
   * Manda lo pendiente. Con `conTiempo`, también el tiempo acumulado (al ocultar la pestaña). Los vaciados van en
   * fila: dos seguidos nunca mandan el mismo evento dos veces.
   * @param {{conTiempo?: boolean}} [opciones]
   * @returns {Promise<boolean>} si quedó todo enviado
   */
  const vaciar = ({ conTiempo = false } = {}) => {
    if (conTiempo) sacarTiempo();
    enCurso = enCurso.then(mandar, mandar);
    return enCurso;
  };

  return { registrar, sumarTiempo, vaciar, pendientes: () => cola.length, contados: () => ({ ...cuenta }),
    tiempo: () => segSesion };
};

/**
 * Engancha una cola a la página: cada `cadaMs` suma el tiempo (si la pestaña está a la vista) y manda lo
 * pendiente; al ocultar la pestaña o salir de la página manda todo, con el tiempo. Devuelve cómo soltarla.
 * @param {ReturnType<typeof crearCola>} cola
 * @param {{doc?: any, ventana?: any, cadaMs?: number}} [opciones]
 */
export const engancharCola = (cola, { doc = document, ventana = null, cadaMs = 30000 } = {}) => {
  const tic = () => {
    if (doc.visibilityState === 'visible') cola.sumarTiempo(cadaMs / 1000);
    cola.vaciar();
  };
  const alOcultar = () => { if (doc.visibilityState === 'hidden') cola.vaciar({ conTiempo: true }); };
  const alSalir = () => cola.vaciar({ conTiempo: true });
  const reloj = setInterval(tic, cadaMs);
  doc.addEventListener('visibilitychange', alOcultar);
  ventana?.addEventListener('pagehide', alSalir);
  return () => {
    clearInterval(reloj);
    doc.removeEventListener('visibilitychange', alOcultar);
    ventana?.removeEventListener('pagehide', alSalir);
  };
};

/* ---------- la cola del Radar, contra Supabase ---------- */

// Un error de permiso (RLS, sin membresía) no se arregla reintentando: se descarta.
const enviarASupabase = async lote => {
  const { error } = await supabase.from('actividad').insert(lote);
  if (!error) return;
  const permiso = ['42501', 'PGRST301'].includes(String(error.code || '')) || /row-level security|permission denied/i.test(String(error.message || ''));
  throw Object.assign(new Error('No se pudo registrar la actividad'), { descartar: permiso });
};

const COLA = crearCola({ enviar: enviarASupabase });
let soltar = null;

/** Registra un evento de quien usa el Radar (sesion, vista, ficha, busqueda, duelo, campana, alta, edicion). */
export const registrar = (tipo, detalle) => COLA.registrar(tipo, detalle);
/** Manda ya lo pendiente (lo usan "Salir" y los E2E). */
export const vaciarActividad = (opciones) => COLA.vaciar(opciones);
/** Cuántos eventos de cada tipo registró esta sesión (los E2E lo miran sin esperar a la base). */
export const actividadDeSesion = () => COLA.contados();
/** Los segundos con la pestaña a la vista en esta sesión. */
export const actividadTiempo = () => COLA.tiempo();
/** Arranca el envío periódico y el de al ocultar la pestaña. Una sola vez, al montar el Radar. */
export const iniciarActividad = () => {
  if (soltar) return;
  soltar = engancharCola(COLA, { doc: document, ventana: window });
  antesDeSalir(() => COLA.vaciar({ conTiempo: true }));
};

/* ---------- Auditoría (solo admin) ---------- */

const POR_PAGINA = 1000;

/**
 * Las personas del equipo (la RLS solo le muestra todas a un admin).
 * @returns {Promise<{user_id: string | null, email: string, nombre: string | null, rol: string}[]>}
 */
export const leerMiembros = async () => {
  const { data, error } = await supabase.from('miembros').select('user_id, email, nombre, rol').order('email');
  if (error) throw new Error('No se pudo leer el equipo');
  return data || [];
};

/**
 * La actividad de una persona desde una fecha (o desde el principio), paginada.
 * @param {string} userId
 * @param {string | null} desde ISO
 * @returns {Promise<{tipo: string, detalle: any, creado: string}[]>}
 */
export const leerActividad = async (userId, desde) => {
  const filas = [];
  for (let i = 0; ; i += POR_PAGINA) {
    let q = supabase.from('actividad').select('tipo, detalle, creado').eq('user_id', userId);
    if (desde) q = q.gte('creado', desde);
    const { data, error } = await q.order('id', { ascending: true }).range(i, i + POR_PAGINA - 1);
    if (error) throw new Error('No se pudo leer la actividad');
    filas.push(...data);
    if (data.length < POR_PAGINA) return filas;
  }
};
