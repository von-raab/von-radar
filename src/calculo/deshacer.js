// "Deshacer" siempre a la vista (solo en B, 2026-11-17): lo puro. El historial de la sesión con lo que se puede
// deshacer (en orden, con tope, solo en memoria de esta pestaña), el rótulo del botón de la barra, cuándo Ctrl/⌘ Z es
// nuestro (fuera de un campo de texto y sin un diálogo abierto) y las frases del resultado. El DOM, el reloj y quién
// llena el historial (todo avisar(…, {deshacer})) están en ui/avisos.js y ui/deshacer.js.

/** Cuántas cosas recuerda el historial: con una más se olvida la más vieja. */
export const TOPE_DESHACER = 20;

/**
 * @typedef {{id: number, que: string, deshacer: () => unknown} & Record<string, any>} EntradaDeshacer
 * `que`: lo que se deshace, dicho para la persona ("estado de @ana a Aceptó"). Lo demás (el aviso, de dónde vino el
 * foco) lo guarda quien la agrega.
 */

/**
 * El historial de la sesión. Vive en memoria: se pierde al recargar, al salir y al vencer la sesión (las dos
 * recargan la página), y cada pestaña tiene el suyo.
 * @param {{tope?: number}} [opciones]
 */
export const crearHistorial = ({ tope = TOPE_DESHACER } = {}) => {
  /** @type {EntradaDeshacer[]} */
  let entradas = [];
  let n = 0;
  return {
    /** @param {{que: string, deshacer: () => unknown} & Record<string, any>} e @returns {EntradaDeshacer} */
    agregar: e => {
      const entrada = { ...e, id: ++n };
      entradas.push(entrada);
      while (entradas.length > tope) entradas.shift();
      return entrada;
    },
    /** La más nueva (la que deshace el botón y Ctrl/⌘ Z), o null. @returns {EntradaDeshacer | null} */
    ultima: () => entradas[entradas.length - 1] ?? null,
    /** @param {(e: EntradaDeshacer) => boolean} cumple @returns {EntradaDeshacer | null} */
    buscar: cumple => entradas.find(cumple) ?? null,
    /** La saca y la devuelve (null si ya no estaba). @param {number} id @returns {EntradaDeshacer | null} */
    sacar: id => {
      const e = entradas.find(x => x.id === id) ?? null;
      if (e) entradas = entradas.filter(x => x !== e);
      return e;
    },
    vaciar: () => { entradas = []; },
    /** @returns {EntradaDeshacer[]} */
    lista: () => [...entradas],
  };
};

/**
 * El rótulo de una entrada que no trae el suyo, sacado del texto de su aviso: "Filtro borrado: Micro" → "filtro
 * borrado (Micro)". Va en minúscula salvo que empiece con un número, un @ o una sigla.
 * @param {string} texto
 */
export const queDeAviso = texto => {
  const t = String(texto ?? '').trim();
  if (!t) return 'lo último';
  const i = t.indexOf(': ');
  const cabeza = i < 0 ? t : t.slice(0, i), detalle = i < 0 ? '' : t.slice(i + 2).trim();
  const minuscula = /^\p{Lu}\p{Ll}/u.test(cabeza) ? cabeza[0].toLowerCase() + cabeza.slice(1) : cabeza;
  return detalle ? `${minuscula} (${detalle})` : minuscula;
};

/** El atajo como se escribe en cada sistema: "⌘Z" en un Mac, "Ctrl+Z" en los demás. @param {boolean} mac */
export const atajoDeshacerTexto = mac => mac ? '⌘Z' : 'Ctrl+Z';

/**
 * Cómo se ve el botón "Deshacer" de la barra: desactivado sin nada que deshacer o mientras deshace, y un nombre (el
 * accesible y el del tooltip) que dice qué va a deshacer y con qué atajo.
 * @param {{entrada: {que: string} | null, ocupado: {que: string} | null, mac: boolean}} o
 * @returns {{desactivado: boolean, ocupado: boolean, etiqueta: string, titulo: string}}
 */
export const estadoBotonDeshacer = ({ entrada, ocupado, mac }) => {
  if (ocupado) {
    const t = `Deshaciendo: ${ocupado.que}…`;
    return { desactivado: true, ocupado: true, etiqueta: t, titulo: t };
  }
  if (!entrada) return { desactivado: true, ocupado: false, etiqueta: 'Deshacer: nada por ahora', titulo: 'Nada que deshacer por ahora' };
  const t = `Deshacer: ${entrada.que} · ${atajoDeshacerTexto(mac)}`;
  return { desactivado: false, ocupado: false, etiqueta: t, titulo: t };
};

/**
 * ¿Esta tecla es "deshacer lo último del Radar"? Ctrl/⌘ Z sin Mayúscula ni Alt, fuera de un campo de texto (ahí es
 * el deshacer del navegador) y sin un diálogo abierto encima.
 * @param {{key: string, ctrlKey: boolean, metaKey: boolean, shiftKey: boolean, altKey: boolean}} tecla
 * @param {{enCampo: boolean, conDialogo: boolean}} donde
 */
export const esAtajoDeshacer = (tecla, { enCampo, conDialogo }) =>
  String(tecla.key).toLowerCase() === 'z' && (tecla.ctrlKey || tecla.metaKey) && !tecla.shiftKey && !tecla.altKey
  && !enCampo && !conDialogo;

/**
 * Lo que devolvió una función de deshacer, leído: nada, true u {ok: true} es que se deshizo; false, que no (sin
 * motivo); {ok: false, motivo} o {ok: false, error} (lo que devuelve `guardando`), que no y por qué.
 * @param {unknown} valor
 * Desde S84, {ok: true, nota}: se deshizo, con algo que decir (lo que no se tocó porque otra persona lo cambió).
 * @returns {{ok: true, nota?: string} | {ok: false, motivo: string | null}}
 */
export const resultadoDeshacer = valor => {
  if (valor === false) return { ok: false, motivo: null };
  // S84: un lote que se deshizo a medias (lo que otra persona cambió después no se pisa) lo dice en `nota`
  if (valor && typeof valor === 'object' && /** @type {any} */ (valor).ok === true && /** @type {any} */ (valor).nota)
    return { ok: true, nota: String(/** @type {any} */ (valor).nota) };
  if (valor && typeof valor === 'object' && /** @type {any} */ (valor).ok === false) {
    const v = /** @type {any} */ (valor);
    return { ok: false, motivo: v.motivo || v.error?.message || null };
  }
  return { ok: true };
};

/** El motivo cuando no se sabe cuál fue. */
export const MOTIVO_SIN_DATOS = 'Ya no está como lo dejaste: puede que otra persona lo haya cambiado.';

/** @param {string} que @param {string} [nota] S84: lo que no se tocó (lo cambió otra persona después) */
export const textoDeshecho = (que, nota = '') => `Deshecho: ${que}${nota ? `. ${nota}` : ''}`;

/**
 * @param {string} que
 * @param {string | null} motivo
 */
export const textoNoDeshecho = (que, motivo) => {
  const m = String(motivo ?? '').trim();
  const frase = m ? m[0].toUpperCase() + m.slice(1) + (/[.!?…]$/.test(m) ? '' : '.') : MOTIVO_SIN_DATOS;
  return `No se pudo deshacer: ${que}. ${frase}`;
};

/**
 * El motivo de un error de guardado (`ErrorGuardado` de datos/trabajo.js), dicho para la persona.
 * @param {{tipo?: string, message?: string} | null | undefined} e
 */
export const motivoDeError = e => {
  if (!e) return null;
  if (e.tipo === 'red') return 'Sin conexión: no llegó a la base.';
  return e.message || null;
};

/** "No se pudo deshacer: …" se lee con más calma que un "Guardado" (5 s). */
export const DURACION_NO_DESHECHO = 8000;

/**
 * @typedef {{entrada: EntradaDeshacer | null, ocupado: EntradaDeshacer | null}} EstadoDeshacer
 */

/**
 * El que deshace: el historial de la sesión, una cosa a la vez y el aviso del resultado. La entrada sale del
 * historial al empezar (salga bien o no); mientras corre, `ocupado` es ella y otro pedido no hace nada (devuelve
 * null). Sin DOM: el aviso, cuántos guardados fallaron (para el motivo) y lo de la pantalla (los ganchos) llegan por
 * parámetro.
 * @param {{avisar: (texto: string, opciones?: {duracion: number}) => unknown, fallas?: () => {n: number, error: any},
 *   tope?: number}} o
 */
export const crearDeshacedor = ({ avisar, fallas = () => ({ n: 0, error: null }), tope = TOPE_DESHACER }) => {
  const historial = crearHistorial({ tope });
  /** @type {EntradaDeshacer | null} */
  let ocupado = null;
  /** @type {Set<(e: EstadoDeshacer) => void>} */
  const oyentes = new Set();
  /** @returns {EstadoDeshacer} */
  const estado = () => ({ entrada: historial.ultima(), ocupado });
  const cambio = () => { const e = estado(); oyentes.forEach(f => f(e)); };
  return {
    /** @param {{que: string, deshacer: () => unknown} & Record<string, any>} e */
    agregar: e => { const x = historial.agregar(e); cambio(); return x; },
    ultima: historial.ultima,
    buscar: historial.buscar,
    lista: historial.lista,
    vaciar: () => { historial.vaciar(); cambio(); },
    estado,
    /** @param {(e: EstadoDeshacer) => void} f @returns {() => void} deja de escuchar */
    alCambiar: f => { oyentes.add(f); f(estado()); return () => { oyentes.delete(f); }; },
    /**
     * Deshace una entrada. `antes`: al empezar (sacar su aviso, mover el foco); `despues`: al terminar, antes del
     * aviso del resultado. Devuelve si se deshizo, o null si había otra corriendo.
     * @param {EntradaDeshacer} e
     * @param {{antes?: () => void, despues?: () => void}} [ganchos]
     * @returns {Promise<boolean | null>}
     */
    deshacer: async (e, { antes, despues } = {}) => {
      if (ocupado) return null;
      historial.sacar(e.id);
      antes?.();
      ocupado = e; cambio();
      const fallasAntes = fallas().n;
      /** @type {{ok: true, nota?: string} | {ok: false, motivo: string | null}} */
      let r;
      try { r = resultadoDeshacer(await e.deshacer()); }
      catch (err) { r = { ok: false, motivo: motivoDeError(/** @type {any} */ (err)) }; }
      ocupado = null; cambio();
      despues?.();
      if (r.ok) avisar(textoDeshecho(e.que, r.nota));
      else {
        // sin un motivo propio, el del guardado que falló mientras deshacía (si falló alguno)
        const f = fallas();
        avisar(textoNoDeshecho(e.que, r.motivo || (f.n > fallasAntes ? motivoDeError(f.error) : null)),
          { duracion: DURACION_NO_DESHECHO });
      }
      return r.ok;
    },
  };
};
