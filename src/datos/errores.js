// El registro de errores de la app (S48): lo que falla en el navegador de cada miembro y nadie atrapó
// (window.onerror y unhandledrejection) va a la tabla `errores_cliente`, a nombre de quien entró (user_id y creado
// los pone la base). Es infraestructura invisible: corre igual en A y en B, y no cambia nada de lo que se ve.
//
// - Se engancha antes del login (arranque.js, capturarErrores), pero manda recién con sesión y membresía
//   (activarErrores): antes no hay con qué. Los de la pantalla de acceso esperan en la cola.
// - Cada error se limpia antes de entrar a la cola (calculo/errores.js): sin correos, RUT, números largos ni
//   parámetros de URL. Solo el mensaje del error, su archivo y su línea: nunca textos de la pantalla ni datos de
//   creadores. El mismo mensaje se manda una vez por sesión, y no más de 20 (la base además corta en 100 por hora).
// - En lote: cada 15 s, al ocultar la pestaña y al salir. Si la red falla, vuelven a la cola; si la base contesta
//   con un error (permiso, tope, la tabla aún no existe), se descartan sin ruido.
// - Solo un admin lee (RLS): leerErrores es para la pestaña Eficiencia (B).
// No importa ui/ ni vistas/: arranque.js lo importa y queda en el archivo de entrada (ver CLAUDE.md).
import { supabase } from './cliente.js';
import { armarError, crearTope, TOPE_SESION } from '../calculo/errores.js';

/**
 * La cola de errores de una sesión. `enviar(lote)` los manda; si lanza, el lote vuelve a la cola, salvo que el
 * error traiga `descartar: true`.
 * @param {{enviar: (lote: object[]) => Promise<any>, contexto?: () => {vista?: string, version?: string}, navegador?: string, max?: number}} opciones
 */
export const crearRegistro = ({ enviar, contexto = () => ({}), navegador = '', max = TOPE_SESION }) => {
  let cola = [];
  let activo = false;
  let enCurso = Promise.resolve(true);
  const admite = crearTope({ max });

  /** @param {{mensaje?: unknown, archivo?: unknown, linea?: unknown}} e */
  const anotar = e => {
    try {
      let ctx = {};
      try { ctx = contexto() || {}; } catch { /* sin vista ni versión */ }
      const fila = armarError({ mensaje: e?.mensaje, archivo: e?.archivo, linea: e?.linea,
        vista: ctx.vista, version: ctx.version, navegador });
      if (fila && admite(fila.mensaje)) cola.push(fila);
    } catch { /* el registro de errores nunca lanza */ }
  };

  const mandar = async () => {
    if (!activo || !cola.length) return false;
    const lote = cola; cola = [];
    try { await enviar(lote); return true; }
    catch (e) {
      if (!e?.descartar) cola = [...lote, ...cola].slice(-max);
      return false;
    }
  };
  /** Manda lo pendiente; los vaciados van en fila. @returns {Promise<boolean>} si mandó algo */
  const vaciar = () => { enCurso = enCurso.then(mandar, mandar); return enCurso; };

  return { anotar, vaciar, activar: () => { activo = true; }, pendientes: () => cola.length };
};

/**
 * El motivo de una promesa rechazada, como texto corto. De un objeto que no es Error no se saca nada: podría traer
 * datos.
 * @param {unknown} motivo
 */
export const mensajeDeRechazo = motivo => {
  const t = motivo instanceof Error ? `${motivo.name}: ${motivo.message}`
    : typeof motivo === 'string' ? motivo
    : motivo == null ? '(sin motivo)' : '(objeto)';
  return `Promesa rechazada · ${t}`;
};

/**
 * Engancha el registro a la ventana: errores sin atrapar y promesas rechazadas. Devuelve cómo soltarlo.
 * @param {{anotar: (e: {mensaje: unknown, archivo?: unknown, linea?: unknown}) => void}} registro
 * @param {EventTarget} ventana
 */
export const engancharErrores = (registro, ventana) => {
  /** @param {any} e */
  const alError = e => registro.anotar({ mensaje: e.message, archivo: e.filename, linea: e.lineno });
  /** @param {any} e */
  const alRechazo = e => registro.anotar({ mensaje: mensajeDeRechazo(e.reason) });
  ventana.addEventListener('error', alError);
  ventana.addEventListener('unhandledrejection', alRechazo);
  return () => {
    ventana.removeEventListener('error', alError);
    ventana.removeEventListener('unhandledrejection', alRechazo);
  };
};

/* ---------- el registro del Radar, contra Supabase ---------- */

// Si la base contestó (trae código: permiso, tope, tabla que no existe), reintentar no sirve: se descarta.
const enviarASupabase = async lote => {
  const { error } = await supabase.from('errores_cliente').insert(lote);
  if (!error) return;
  throw Object.assign(new Error('No se pudo registrar el error'), { descartar: Boolean(error.code) });
};

let contextoActual = () => ({ vista: 'acceso' });
const REGISTRO = crearRegistro({
  enviar: enviarASupabase,
  contexto: () => contextoActual(),
  navegador: typeof navigator === 'undefined' ? '' : navigator.userAgent,
});
let enganchado = false, reloj = null;

/** Empieza a anotar los errores de la página. Una sola vez, lo primero del arranque. */
export const capturarErrores = () => {
  if (enganchado) return;
  enganchado = true;
  engancharErrores(REGISTRO, window);
};

/** Con sesión y membresía: manda lo anotado y empieza el envío periódico y el de al ocultar o salir. */
export const activarErrores = () => {
  if (reloj) return;
  REGISTRO.activar();
  REGISTRO.vaciar();
  reloj = setInterval(() => REGISTRO.vaciar(), 15000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') REGISTRO.vaciar(); });
  window.addEventListener('pagehide', () => REGISTRO.vaciar());
};

/** main.js dice en qué vista y versión está el Radar, para anotarlo con cada error. @param {() => {vista?: string, version?: string}} f */
export const contextoErrores = f => { contextoActual = f; };

/** Manda ya lo pendiente (lo usan "Salir" y los E2E). */
export const vaciarErrores = () => REGISTRO.vaciar();

/* ---------- Eficiencia (solo admin) ---------- */

const POR_PAGINA = 1000;

/**
 * Los errores desde una fecha, del más reciente al más viejo (la RLS solo se los muestra a un admin).
 * @param {string} desde ISO
 * @returns {Promise<{mensaje: string, vista: string | null, version: string | null, creado: string}[]>}
 */
export const leerErrores = async desde => {
  const filas = [];
  for (let i = 0; ; i += POR_PAGINA) {
    const { data, error } = await supabase.from('errores_cliente').select('mensaje, vista, version, creado')
      .gte('creado', desde).order('creado', { ascending: false }).range(i, i + POR_PAGINA - 1);
    if (error) throw new Error('No se pudieron leer los errores');
    filas.push(...(data || []));
    if (!data || data.length < POR_PAGINA) return filas;
  }
};
