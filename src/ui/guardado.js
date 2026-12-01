// El indicador de guardado (S19). Desde que el trabajo del equipo vive en Supabase, guardar es ir a la red:
// puede tardar y puede fallar. Este módulo lo dice siempre en pantalla ("Guardando…", "Guardado",
// "Sin conexión" o qué no se guardó y por qué): ninguna falla queda en silencio.
//
// Quien guarda llama a guardando(promesa, 'la propuesta', {id, reintentar}) y recibe {ok, valor} o {ok: false, error}:
// así decide qué deshacer en memoria si no se pudo. guardando() nunca lanza. `id` (el registro) y `reintentar` (cómo
// volver a guardarlo desde la barra) son opcionales.
import { $ } from './dom.js';

/**
 * @typedef {'guardando' | 'guardado' | 'sin-conexion' | 'error'} Estado
 * @typedef {{ok: true, valor: any} | {ok: false, error: any}} Resultado
 * @typedef {'reintentar' | 'cerrar' | ''} Boton
 */

// Lo que la base rechazó por una razón que no cambia al reintentar: alguien más editó (conflicto), no te deja
// (permiso) o ya existe (repetido). Sin red, el tope de tiempo, un 5xx o un error sin tipo sí pueden salir al reintentar.
const DEFINITIVOS = new Set(['conflicto', 'permiso', 'repetido']);
/** ¿Volver a intentar este guardado podría salir bien? @param {any} e el error del guardado */
const sePuedeReintentar = e => !DEFINITIVOS.has(e?.tipo);

// Qué hacer con lo que no se guardó. Si quien guarda le dio a la barra cómo reintentarlo (`reintentar`), el botón
// Reintentar de al lado lo hace y el texto lo dice; si no, "Vuelve a intentarlo" (lo siguiente que la persona guarde
// lo reintenta). S107: antes decía "Haz clic aquí para reintentar", sobre una barra que el lector no hallaba como botón.
// S113: "Toca" es del dedo; en el escritorio, "Aprieta" (`verbo`, de quien arma el indicador).
/** @typedef {'Aprieta' | 'Toca'} Verbo */
const comoReintentar = (/** @type {Verbo} */ verbo) => `${verbo} Reintentar`;
const hacer = (clic, verbo) => (clic ? comoReintentar(verbo) : 'Vuelve a intentarlo');
/**
 * El estado y el texto de la barra para un guardado que falló.
 * @param {any} e el error @param {string} que @param {boolean} clic ¿la barra puede reintentarlo? @param {Verbo} verbo
 * @returns {{estado: Estado, texto: string}}
 */
const textoFalla = (e, que, clic, verbo) => {
  const como = comoReintentar(verbo);
  if (e?.tipo === 'red') return { estado: 'sin-conexion', texto: `Sin conexión: no se guardó ${que}. ${hacer(clic, verbo)}` };
  // S66: el genérico ya dice qué hacer ("Vuelve a intentar; si sigue pasando…"): va como frase aparte, no como el
  // porqué. Con el clic, el "Vuelve a intentar" pasa a decir cómo.
  if (e?.generico) {
    const m = String(e.message);
    const texto = !clic ? m : /^Vuelve a intentar\b/.test(m) ? m.replace(/^Vuelve a intentar\b/, como)
      : `${m.replace(/\.$/, '')}. ${como}`;
    return { estado: 'error', texto: `No se guardó ${que}. ${texto}` };
  }
  const porque = e?.message || 'algo falló';
  return { estado: 'error', texto: clic ? `No se guardó ${que}: ${porque.replace(/\.$/, '')}. ${como}`
    : `No se guardó ${que}: ${porque}` };
};

/**
 * La lógica del indicador, sin DOM: `pintar(estado, texto, boton)` es quien lo muestra. `boton` es lo que hace el botón
 * de al lado (alClic): 'reintentar' si el error que se ve trae `reintentar`, 'cerrar' si es un error que solo se puede
 * descartar, '' si no hay botón (guardando, guardado o solo "Sin conexión", que vuelve sola con la red). `verbo` (S113):
 * "Aprieta" (por defecto, el escritorio) o "Toca" (el dedo), en "… Reintentar".
 * @param {{pintar: (estado: Estado, texto: string, boton: Boton) => void, verbo?: () => Verbo}} opciones
 */
export const crearIndicador = ({ pintar, verbo = () => 'Aprieta' }) => {
  const enCurso = new Set();
  // Dos cosas distintas (auditoría de fiabilidad, 2026-11-18):
  // - `errores`: lo que no se guardó, por `que` (lo que lee la persona: "la propuesta", "el estado"…) y por registro
  //   (`id`, si quien guarda lo tiene: el estado de dos creadores son dos fallas), del más viejo al más nuevo; la barra
  //   dice el más nuevo. `deRed` si fue por falta de red: ese lo borra el siguiente guardado que sale bien (S63), no la
  //   vuelta de la red, porque lo que falló sigue sin guardar. Cada uno sale también cuando eso mismo (el mismo `que`
  //   y el mismo `id`) se guarda bien —el reintento, a mano o solo—, con yaNoFalta(que, id) y al cerrarlo en la barra;
  //   mientras quede uno que se pueda reintentar, cerrar la pestaña pregunta (haySinGuardar).
  // - `faltaRed`: el navegador dijo que no hay red ('offline'), sin que se haya perdido nada.
  // `reintentar`: cómo volver a intentarlo desde la barra (solo si reintentar podría guardarlo).
  /** @type {Map<string, {estado: Estado, texto: string, deRed: boolean, que: string, reintentable: boolean,
   *   reintentar: (() => any) | null}>} */
  const errores = new Map();
  // `que` solo, o `que` con el registro: la llave de cada falla en `errores`.
  const llave = (que, id) => JSON.stringify(id == null ? [que] : [que, String(id)]);
  let faltaRed = false;
  // Cuántos guardados fallaron y el último error: "No se pudo deshacer" (ui/avisos.js) dice el motivo con él.
  let nFallas = 0, ultimaFalla = null;
  // La falla que dice la barra: la más nueva. Sin red, un error de la base de antes queda debajo: "Sin conexión" es lo
  // que importa ahora. Un guardado que falló por la red dice más ("…no se guardó la propuesta") y va primero.
  const aLaVista = () => {
    const ultima = [...errores.entries()].pop();
    return ultima && (ultima[1].deRed || !faltaRed) ? ultima : null;
  };
  const repintar = () => {
    if (enCurso.size) return pintar('guardando', 'Guardando…', '');
    const [, error] = aLaVista() || [];
    if (error) return pintar(error.estado, error.texto, error.reintentar ? 'reintentar' : 'cerrar');
    if (faltaRed) return pintar('sin-conexion', 'Sin conexión', '');
    pintar('guardado', 'Guardado', '');
  };
  const olvidarError = () => {
    const [k] = aLaVista() || [];
    if (k) errores.delete(k); else faltaRed = false;
    repintar();
  };
  return {
    /**
     * @param {Promise<any>} promesa el guardado
     * @param {string} que qué se guarda, dicho para la persona ("la propuesta")
     * @param {{id?: string | number, reintentar?: () => any}} [o] `id`: el registro (la propuesta, la campaña,
     *   "campaña|creador"…), si quien guarda lo tiene a mano. Con él, la falla de un registro y la de otro cuentan
     *   aparte. `reintentar`: cómo volver a guardar eso mismo; si falla por algo que reintentar podría arreglar, la
     *   barra lo ofrece ("Aprieta Reintentar") y el botón Reintentar lo llama.
     * @returns {Promise<Resultado>}
     */
    seguir: (promesa, que, { id, reintentar } = {}) => {
      const k = llave(que, id);
      const p = Promise.resolve(promesa).then(
        valor => ({ ok: /** @type {true} */ (true), valor }),
        e => {
          nFallas++; ultimaFalla = e;
          const reintentable = sePuedeReintentar(e);
          const clic = reintentable && typeof reintentar === 'function' ? reintentar : null;
          errores.delete(k);   // la falla nueva va al final: es la que dice la barra
          errores.set(k, { ...textoFalla(e, que, Boolean(clic), verbo()), deRed: e?.tipo === 'red', que, reintentable,
            reintentar: clic });
          return { ok: /** @type {false} */ (false), error: e };
        });
      enCurso.add(p);
      repintar();
      return p.then(r => {
        // Primero se saca de los en curso: si no, enCurso nunca está vacío acá y "Sin conexión" no se borra.
        enCurso.delete(p);
        if (r.ok) {
          errores.delete(k);
          if (!enCurso.size) for (const [k, x] of errores) if (x.deRed) errores.delete(k);
        }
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
    /**
     * ¿Quedó algo que falló y que volver a intentar podría guardar? Sin esperar: lo usa el aviso al cerrar la pestaña.
     * Un conflicto, la falta de permiso o un repetido se ven en la barra, pero no cuentan: quedarse no los guarda.
     */
    haySinGuardar: () => [...errores.values()].some(x => x.reintentable),
    /**
     * Lo que falló de `que` (de ese registro, con `id`) ya está como en la base (la persona lo deshizo): deja de estar
     * sin guardar. Las fallas de otros registros siguen.
     * @param {string} que @param {string | number} [id]
     */
    yaNoFalta: (que, id) => { if (errores.delete(llave(que, id))) repintar(); },
    /**
     * La persona cerró el error de la barra: descarta ese, el que se ve (o "Sin conexión", si es lo que dice). Si
     * quedan otros, la barra pasa al anterior.
     */
    olvidarError,
    /**
     * El botón de al lado (Reintentar o Cerrar): si el error que se ve se puede reintentar desde ahí, lo reintenta (sigue
     * sin guardar hasta que salga bien); si no, lo descarta. Mientras dice "Guardando…" no hay error a la vista: no hace
     * nada.
     */
    alClic: () => {
      if (enCurso.size) return undefined;
      const [, error] = aLaVista() || [];
      if (error?.reintentar) return error.reintentar();
      olvidarError();
      return undefined;
    },
    /** Lo que hay que decir sin red, aunque no se esté guardando nada. */
    sinRed: () => { faltaRed = true; repintar(); },
    /**
     * Volvió la red ('online'). Si no se había perdido nada, vuelve a "Guardado". Si un guardado falló por la red,
     * lo que falló sigue sin guardar: lo dice, hasta que un guardado salga bien (Scouting vuelve a guardar solo).
     */
    alVolverRed: () => {
      faltaRed = false;
      for (const [k, x] of errores) {
        if (x.deRed) errores.set(k, { ...x, estado: 'error', texto: `Sin guardar: ${x.que}. ${hacer(Boolean(x.reintentar), verbo())}` });
      }
      repintar();
    },
  };
};

/**
 * El aviso del navegador al cerrar o recargar la pestaña (beforeunload): solo mientras algo se está guardando, hay
 * un guardado automático programado o quedó un cambio que no se pudo guardar (`sinGuardar`, desde las mejoras del
 * 2026-11-18), y nunca cuando es el propio Radar el que recarga (Salir, la sesión cerrada).
 * @param {{hayPendientes: () => boolean, programado?: () => boolean, sinGuardar?: () => boolean,
 *   aProposito?: () => boolean}} d
 * @returns {(e: {preventDefault: () => void, returnValue?: any}) => void}
 */
export const avisoAlCerrar = ({ hayPendientes, programado = () => false, sinGuardar = () => false,
  aProposito = () => false }) => e => {
  if (aProposito() || !(hayPendientes() || programado() || sinGuardar())) return;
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

// El botón de al lado del aviso (en la barra y en la franja): "Reintentar" o "Cerrar", con su title y, si cierra, el
// nombre entero para el lector de pantalla.
const pintarBoton = (b, estado, boton) => {
  b.dataset.estado = estado;
  b.textContent = boton === 'reintentar' ? 'Reintentar' : 'Cerrar';
  // con la barra plegada el botón es solo ↻ o ✕: el title dice qué hace al pasar el mouse
  b.title = boton === 'reintentar' ? 'Reintentar' : 'Cerrar el aviso de guardado';
  if (boton === 'cerrar') b.setAttribute('aria-label', 'Cerrar el aviso de guardado');
  else b.removeAttribute('aria-label');
};

/* ---------- S113 (UX-1): la franja de arriba del contenido ----------
   Desde 1100 px el aviso vive al fondo de la barra lateral y a 1280×860 quedaba fuera de la pantalla; en el celular lo
   tapaba la ficha abierta (la barra de arriba queda detrás, inert). Un guardado que falló (con su botón: Reintentar o
   Cerrar) se ve también en #guardadoFranja, arriba del contenido y encima de las capas (capa.js no la deja inert), con
   el mismo texto. Se va cuando ya no hay error a la vista (el reintento salió bien, se cerró) o con su ✕, que solo la
   oculta: el aviso sigue en la barra. Una falla nueva la vuelve a mostrar. No es un role="status": el de la barra ya
   lo anuncia (S107, P13) y dos lo dirían dos veces. El CSS decide dónde va (pantallas/base-tokens-y-barra.css). */
/** Cuántas fallas había cuando la persona cerró la franja con su ✕ (-1: nunca). */
let franjaCerradaEn = -1;
/** Lo último que pintó el indicador, para volver a pintar la franja al cerrarla. */
let ultimo = /** @type {[Estado, string, Boton]} */ (['guardado', '', '']);
const pintarFranja = (estado, texto, boton) => {
  const f = $('guardadoFranja');
  if (!f) return;
  const ver = Boolean(boton) && indicador.fallas().n > franjaCerradaEn;
  // si se va con el foco adentro (Reintentar o la ✕ con teclado), el foco pasa al estado de la barra, como su botón
  if (!ver && !f.hidden && f.contains(document.activeElement)) $('guardado')?.focus({ preventScroll: true });
  f.hidden = !ver;
  if (!ver) return;
  f.dataset.estado = estado;
  const t = $('guardadoFranjaTxt');
  if (t) { t.textContent = texto; t.title = texto; }
  const b = $('guardadoFranjaAcc');
  if (b) pintarBoton(b, estado, boton);
  // con "Cerrar", la ✕ sobra: las dos harían lo mismo
  const x = $('guardadoFranjaX');
  if (x) x.hidden = boton !== 'reintentar';
};
const cerrarFranja = () => {
  franjaCerradaEn = indicador.fallas().n;
  pintarFranja(...ultimo);
};

// "Toca" con el dedo (el celular, una tablet); "Aprieta" con el mouse
const verbo = () => (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'Toca' : 'Aprieta');

// El de la página: el #guardado de la barra de arriba (S107: un role="status" que dice el estado) y, al lado, el botón
// #guardadoAcc, que aparece solo con un error a la vista: "Reintentar" si se puede reintentar desde ahí, "Cerrar" si no.
// S113: con un error a la vista, también la franja de arriba del contenido (arriba).
const indicador = crearIndicador({
  verbo,
  pintar: (estado, texto, boton) => {
    ultimo = [estado, texto, boton];
    const el = $('guardado');
    if (!el) return;
    el.dataset.estado = estado;
    el.textContent = texto;
    el.title = texto;
    // S117: con una capa abierta la barra está inert y su role="status" no se anuncia: lo dice #guardadoVivo (fuera de
    // la barra, en LIBRES de capa.js). Sin capa, vacío: el de la barra ya lo dice
    const vivo = $('guardadoVivo');
    if (vivo) vivo.textContent = el.closest?.('[inert]') ? texto : '';
    const b = $('guardadoAcc');
    if (b) {
      // Revisión v5.1: si se oculta con el foco encima (Reintentar o Cerrar con teclado), el foco pasa al estado, que
      // dice cómo quedó; si no, caía al body
      if (!boton && !b.hidden && document.activeElement === b) el.focus({ preventScroll: true });
      b.hidden = !boton;
      pintarBoton(b, estado, boton);
    }
    pintarFranja(estado, texto, boton);
  },
});
export const guardando = indicador.seguir;
export const guardadosPendientes = indicador.pendientes;
export const fallasDeGuardado = indicador.fallas;
export const yaNoFaltaGuardar = indicador.yaNoFalta;

/**
 * Escucha la conexión del navegador, el cierre de la pestaña y el clic en la barra. main.js lo llama al arrancar, con
 * lo que el indicador no sabe: si Scouting tiene un guardado automático programado o un cambio que no se pudo guardar
 * en la propuesta abierta y si es el Radar el que recarga (salida.js).
 * @param {{programado?: () => boolean, sinGuardar?: () => boolean, aProposito?: () => boolean}} [d]
 */
export const montarGuardado = ({ programado, sinGuardar = () => false, aProposito } = {}) => {
  addEventListener('offline', indicador.sinRed);
  addEventListener('online', indicador.alVolverRed);
  addEventListener('beforeunload', avisoAlCerrar({ hayPendientes: indicador.hayPendientes, programado,
    sinGuardar: () => indicador.haySinGuardar() || sinGuardar(), aProposito }));
  // el botón de al lado reintenta lo que se puede reintentar desde ahí (la propuesta de Scouting); si no, lo descarta
  $('guardadoAcc')?.addEventListener('click', indicador.alClic);
  // S113: el de la franja hace lo mismo; su ✕ solo la oculta
  $('guardadoFranjaAcc')?.addEventListener('click', indicador.alClic);
  $('guardadoFranjaX')?.addEventListener('click', cerrarFranja);
};
