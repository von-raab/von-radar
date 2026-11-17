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
  /** @type {[Estado, string] | null} */
  let error = null;
  // Cuántos guardados fallaron y el último error: "No se pudo deshacer" (ui/avisos.js) dice el motivo con él.
  let nFallas = 0, ultimaFalla = null;
  const repintar = () => {
    if (enCurso.size) return pintar('guardando', 'Guardando…');
    if (error) return pintar(...error);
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
            ? ['sin-conexion', `Sin conexión: no se guardó ${que}`]
            : e?.generico
              // S66: el genérico ya dice qué hacer ("Vuelve a intentar…"): va como frase aparte, no como el porqué
              ? ['error', `No se guardó ${que}. ${e.message}`]
              : ['error', `No se guardó ${que}: ${e?.message || 'algo falló'}`];
          return { ok: /** @type {false} */ (false), error: e };
        });
      enCurso.add(p);
      repintar();
      return p.then(r => {
        // Primero se saca de los en curso: si no, enCurso nunca está vacío acá y "Sin conexión" no se borra.
        enCurso.delete(p);
        if (r.ok && !enCurso.size) error = error && error[0] === 'sin-conexion' ? null : error;
        repintar();
        return r;
      });
    },
    /** Cuántos guardados fallaron hasta ahora y el último error. @returns {{n: number, error: any}} */
    fallas: () => ({ n: nFallas, error: ultimaFalla }),
    /** Espera a que termine todo lo que se está guardando (antes de recargar, y en los E2E). */
    pendientes: async () => { while (enCurso.size) await Promise.all([...enCurso]); },
    /** Cuando la persona ya vio el error (lo cerró o lo resolvió). */
    olvidarError: () => { error = null; repintar(); },
    /** Lo que hay que decir sin red, aunque no se esté guardando nada. */
    sinRed: () => { error = ['sin-conexion', 'Sin conexión']; repintar(); },
  };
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

/** Escucha la conexión del navegador. main.js lo llama al arrancar. */
export const montarGuardado = () => {
  addEventListener('offline', indicador.sinRed);
  addEventListener('online', indicador.olvidarError);
  $('guardado').addEventListener('click', indicador.olvidarError);
};
