// Lo guardado en este navegador. Todo acceso a localStorage pasa por acá, dentro de try/catch:
// en modo privado, con los datos del sitio bloqueados o con la cuota llena puede fallar (hasta
// nombrar localStorage puede lanzar), y ahí no queda más que seguir con el valor por defecto.

/**
 * @typedef {{getItem: (k: string) => string|null, setItem: (k: string, v: string) => void}} Almacen
 */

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
  get: (clave, porDefecto) => {
    try { const t = dame().getItem(clave); return t ? JSON.parse(t) : porDefecto; }
    catch { return porDefecto; }
  },
  /**
   * Guarda `valor` como JSON. Devuelve false si no se pudo (por ejemplo, con la cuota llena).
   * @param {string} clave
   * @param {unknown} valor
   * @returns {boolean}
   */
  set: (clave, valor) => {
    try { dame().setItem(clave, JSON.stringify(valor)); return true; }
    catch { return false; }
  },
  /**
   * El texto guardado tal cual (sin JSON), o null si no hay o no se puede leer.
   * @param {string} clave
   * @returns {string|null}
   */
  getTexto: clave => {
    try { return dame().getItem(clave); }
    catch { return null; }
  },
  /**
   * Guarda el texto tal cual. Devuelve false si no se pudo.
   * @param {string} clave
   * @param {string} texto
   * @returns {boolean}
   */
  setTexto: (clave, texto) => {
    try { dame().setItem(clave, texto); return true; }
    catch { return false; }
  },
});

/** El de la página: el localStorage del navegador. */
export const store = crearStore(() => localStorage);
