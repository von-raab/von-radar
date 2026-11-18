// El indicador de guardado (S19). Desde que el trabajo del equipo vive en Supabase, guardar es ir a la red:
// puede tardar y puede fallar. Este módulo lo dice siempre en pantalla ("Guardando…", "Guardado",
// "Sin conexión" o qué no se guardó y por qué): ninguna falla queda en silencio.
//
// Quien guarda llama a guardando(promesa, 'la propuesta') y recibe {ok, valor} o {ok: false, error}: así
// decide qué deshacer en memoria si no se pudo. guardando() nunca lanza.
import { $ } from './dom.js';

/**
 * @typedef {'guardando' | 'guardado' | 'sin-conexion' | 'error'} Estado
 * @typedef {{ok: true, valor: any} | {ok: false, error: any}} Resultado
 */

/**
 * La lógica del indicador, sin DOM: `pintar(estado, texto)` es quien lo muestra.
 * @param {{pintar: (estado: Estado, texto: string) => void}} opciones
 */
export const crearIndicador = ({ pintar }) => {
  const enCurso = new Set();
  // Dos cosas distintas (auditoría de fiabilidad, 2026-11-18):
  // - `error`: un guardado que falló, con qué no se guardó. `deRed` si fue por falta de red: ese lo borra el siguiente
  //   guardado que sale bien (S63), no la vuelta de la red, porque lo que falló sigue sin guardar.
  // - `faltaRed`: el navegador dijo que no hay red ('offline'), sin que se haya perdido nada.
  /** @type {{estado: Estado, texto: string, deRed: boolean, que: string} | null} */
  let error = null;
  let faltaRed = false;
  // Cuántos guardados fallaron y el último error: "No se pudo deshacer" (ui/avisos.js) dice el motivo con él.
  let nFallas = 0, ultimaFalla = null;
  const repintar = () => {
    if (enCurso.size) return pintar('guardando', 'Guardando…');
    // Sin red, un error de la base de antes queda debajo: "Sin conexión" es lo que importa ahora. Un guardado que
    // falló por la red dice más ("…no se guardó la propuesta") y va primero.
    if (error && (error.deRed || !faltaRed)) return pintar(error.estado, error.texto);
    if (faltaRed) return pintar('sin-conexion', 'Sin conexión');
    pintar('guardado', 'Guardado');
  };
  return {
    /**
     * @param {Promise<any>} promesa el guardado
     * @param {string} que qué se guarda, dicho para la persona ("la propuesta")
     * @returns {Promise<Resultado>}
     */
    seguir: (promesa, que) => {
      const p = Promise.resolve(promesa).then(
        valor => ({ ok: /** @type {true} */ (true), valor }),
        e => {
          nFallas++; ultimaFalla = e;
          error = e?.tipo === 'red'
            ? { estado: 'sin-conexion', texto: `Sin conexión: no se guardó ${que}`, deRed: true, que }
            : e?.generico
              // S66: el genérico ya dice qué hacer ("Vuelve a intentar…"): va como frase aparte, no como el porqué
              ? { estado: 'error', texto: `No se guardó ${que}. ${e.message}`, deRed: false, que }
              : { estado: 'error', texto: `No se guardó ${que}: ${e?.message || 'algo falló'}`, deRed: false, que };
          return { ok: /** @type {false} */ (false), error: e };
        });
      enCurso.add(p);
      repintar();
      return p.then(r => {
        // Primero se saca de los en curso: si no, enCurso nunca está vacío acá y "Sin conexión" no se borra.
        enCurso.delete(p);
        if (r.ok && !enCurso.size && error?.deRed) error = null;
        repintar();
        return r;
      });
    },
    /** Cuántos guardados fallaron hasta ahora y el último error. @returns {{n: number, error: any}} */
    fallas: () => ({ n: nFallas, error: ultimaFalla }),
    /** Espera a que termine todo lo que se está guardando (antes de recargar, y en los E2E). */
    pendientes: async () => { while (enCurso.size) await Promise.all([...enCurso]); },
    /** ¿Hay algún guardado en curso ahora? Sin esperar: lo usa el aviso al cerrar la pestaña. */
    hayPendientes: () => enCurso.size > 0,
    /** Cuando la persona ya vio el error (lo cerró o lo resolvió). */
    olvidarError: () => { error = null; faltaRed = false; repintar(); },
    /** Lo que hay que decir sin red, aunque no se esté guardando nada. */
    sinRed: () => { faltaRed = true; repintar(); },
    /**
     * Volvió la red ('online'). Si no se había perdido nada, vuelve a "Guardado". Si un guardado falló por la red,
     * lo que falló sigue sin guardar: lo dice, hasta que un guardado salga bien (Scouting vuelve a guardar solo).
     */
    alVolverRed: () => {
      faltaRed = false;
      if (error?.deRed) error = { ...error, estado: 'error', texto: `Sin guardar: ${error.que}. Vuelve a intentarlo` };
      repintar();
    },
  };
};

/**
 * El aviso del navegador al cerrar o recargar la pestaña (beforeunload): solo mientras algo se está guardando o hay
 * un guardado automático programado, y nunca cuando es el propio Radar el que recarga (Salir, la sesión cerrada).
 * Solo en B (`activo`): el diseño clásico existe únicamente en el build de pruebas, y sus E2E recargan a menudo.
 * @param {{hayPendientes: () => boolean, programado?: () => boolean, aProposito?: () => boolean, activo?: () => boolean}} d
 * @returns {(e: {preventDefault: () => void, returnValue?: any}) => void}
 */
export const avisoAlCerrar = ({ hayPendientes, programado = () => false, aProposito = () => false, activo = () => true }) => e => {
  if (!activo() || aProposito() || !(hayPendientes() || programado())) return;
  e.preventDefault();
  e.returnValue = '';   // Chrome y Safari todavía lo piden para mostrar el diálogo
};

/**
 * Corre `f` una sola vez, `ms` después del último programar(), con los últimos argumentos (el guardado
 * automático espera 1 s a que la persona deje de cambiar cosas).
 * @param {(...a: any[]) => any} f
 * @param {number} ms
 */
export const conPausa = (f, ms) => {
  let reloj = null, args = null;
  const correr = () => { reloj = null; const a = args; args = null; return f(...a); };
  return {
    programar: (...a) => { args = a; clearTimeout(reloj); reloj = setTimeout(correr, ms); },
    /** Lo programado, ahora mismo (por ejemplo, antes de abrir otra propuesta). */
    ya: () => { if (!reloj) return undefined; clearTimeout(reloj); return correr(); },
    cancelar: () => { clearTimeout(reloj); reloj = null; args = null; },
    /** ¿Hay algo esperando para correr? */
    programado: () => reloj !== null,
  };
};

// El de la página: el #guardado de la barra de arriba.
const indicador = crearIndicador({
  pintar: (estado, texto) => {
    const el = $('guardado');
    if (!el) return;
    el.dataset.estado = estado;
    el.textContent = texto;
    el.title = texto;
  },
});
export const guardando = indicador.seguir;
export const guardadosPendientes = indicador.pendientes;
export const olvidarErrorDeGuardado = indicador.olvidarError;
export const fallasDeGuardado = indicador.fallas;
export const hayGuardadosPendientes = indicador.hayPendientes;

/**
 * Escucha la conexión del navegador y el cierre de la pestaña. main.js lo llama al arrancar, con lo que el indicador
 * no sabe: si Scouting tiene un guardado automático programado y si es el Radar el que recarga (salida.js).
 * @param {{programado?: () => boolean, aProposito?: () => boolean, activo?: () => boolean}} [d]
 */
export const montarGuardado = ({ programado, aProposito, activo } = {}) => {
  addEventListener('offline', indicador.sinRed);
  addEventListener('online', indicador.alVolverRed);
  addEventListener('beforeunload', avisoAlCerrar({ hayPendientes: indicador.hayPendientes, programado, aProposito, activo }));
  $('guardado').addEventListener('click', indicador.olvidarError);
};
