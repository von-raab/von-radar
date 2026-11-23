// Lo guardado en este navegador. Todo acceso a localStorage pasa por acá, dentro de try/catch:
// desde S19 son solo las preferencias de este aparato (tema, sonido, entrada, tutorial, flechas de demo) y
// lo que S20 todavía no lleva a la base (configuración, fórmulas, noticias, equipo, uso). El trabajo del
// equipo vive en Supabase (datos/trabajo.js); lo viejo de antes de S19 solo se lee para exportarlo.
// en modo privado, con los datos del sitio bloqueados o con la cuota llena puede fallar (hasta
// nombrar localStorage puede lanzar), y ahí no queda más que seguir con el valor por defecto.
// storePestana es lo mismo sobre sessionStorage, para lo que vale solo en esta pestaña (2026-11-18: la vista a la que
// vuelve "Reintentar" después de recargar, ui/recarga-vista.js). La sesión de Supabase no pasa por acá (datos/cliente.js).

/**
 * @typedef {{getItem: (k: string) => string|null, setItem: (k: string, v: string) => void,
 *   removeItem?: (k: string) => void, key?: (i: number) => string|null, length?: number}} Almacen
 */

/** Lo que devuelva `f`, o `siFalla` si lanza: el único try/catch del store. @template T @param {() => T} f @param {T} siFalla */
const intentar = (f, siFalla) => { try { return f(); } catch { return siFalla; } };

/**
 * Un store sobre el almacenamiento que entregue `dame` (se pide en cada acceso, dentro del try).
 * @param {() => Almacen} dame
 */
export const crearStore = dame => ({
  /**
   * Lo guardado como JSON en `clave`; si no hay nada, está vacío o no se puede leer, `porDefecto`.
   * @template T
   * @param {string} clave
   * @param {T} porDefecto
   * @returns {any}
   */
  get: (clave, porDefecto) => intentar(() => { const t = dame().getItem(clave); return t ? JSON.parse(t) : porDefecto; }, porDefecto),
  /**
   * Guarda `valor` como JSON. Devuelve false si no se pudo (por ejemplo, con la cuota llena).
   * @param {string} clave
   * @param {unknown} valor
   * @returns {boolean}
   */
  set: (clave, valor) => intentar(() => { dame().setItem(clave, JSON.stringify(valor)); return true; }, false),
  /**
   * El texto guardado tal cual (sin JSON), o null si no hay o no se puede leer.
   * @param {string} clave
   * @returns {string|null}
   */
  getTexto: clave => intentar(() => dame().getItem(clave), null),
  /**
   * Guarda el texto tal cual. Devuelve false si no se pudo.
   * @param {string} clave
   * @param {string} texto
   * @returns {boolean}
   */
  setTexto: (clave, texto) => intentar(() => { dame().setItem(clave, texto); return true; }, false),
  /**
   * Borra `clave`. Devuelve false si no se pudo.
   * @param {string} clave
   * @returns {boolean}
   */
  quitar: clave => intentar(() => { dame().removeItem?.(clave); return true; }, false),
  /**
   * Todas las claves guardadas, ordenadas (las junta antes de que nadie toque nada). Vacía si no se puede leer.
   * @returns {string[]}
   */
  claves: () => intentar(() => {
    const a = dame(), out = [];
    for (let i = 0; i < (a.length || 0); i++) { const k = a.key(i); if (k !== null) out.push(k); }
    return out.sort();
  }, []),
});

/** El de la página: el localStorage del navegador. */
export const store = crearStore(() => localStorage);
/** El de esta pestaña (sessionStorage): lo que no debe pasar a otra pestaña ni sobrevivir al cerrarla, como la vista
 * a la que vuelve "Reintentar" después de recargar (ui/recarga-vista.js). */
export const storePestana = crearStore(() => sessionStorage);
