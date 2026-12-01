// El tema (claro u oscuro) y la barra lateral de la app, más la limpieza de la preferencia de diseño de antes.
//
// - temaGuardado / aplicarTema: el tema guardado en el aparato se pone antes del login (arranque.js), así la pantalla
//   de acceso ya sale con él; después lo maneja montarBotonTema (lo llama main.js).
// - montarAtajosDeLaBarra / montarBarraPlegable: los atajos a Despacho, Auditoría y Ajustes de la barra lateral y el
//   botón que la pliega (los llama main.js).
// - limpiarDisenoViejo: ver su comentario.
//
// No importa nada a propósito: arranque.js lo usa antes del login, y lo que se importa allá queda en el
// archivo de entrada (ver el comentario de arriba de arranque.js).

/** El tema guardado en este navegador ('light' o 'dark'), o null si sigue al sistema. */
export const temaGuardado = () => {
  try { const t = localStorage.getItem('radar_tema'); return t === 'light' || t === 'dark' ? t : null; }
  catch { return null; }
};

/** Pone el tema `t` en la página (null = seguir al sistema): antes del login y en el botón del tema. */
export const aplicarTema = t => {
  const r = document.documentElement;
  if (t) r.setAttribute('data-theme', t); else r.removeAttribute('data-theme');
};

// El botón del tema (#bTema, en el menú de la barra) tiene tres estados: sigue al sistema, o se fija claro u oscuro.
// Se recuerda en radar_tema ('auto', 'light' o 'dark'); #temaVal dice el que va.
const TEMAS = ['auto', 'light', 'dark'];
const TEMA_LBL = /** @type {Record<string, string>} */ ({ auto: 'Automático', light: 'Claro', dark: 'Oscuro' });

let tema = 'auto';

/**
 * Pone el tema `t` ('auto', 'light' o 'dark'; otro cuenta como 'auto') y su rótulo, sin guardarlo. Devuelve el que
 * quedó.
 * @param {string} t
 */
const fijarTema = t => {
  tema = TEMAS.includes(t) ? t : 'auto';
  aplicarTema(tema === 'auto' ? null : tema);
  const e = document.getElementById('temaVal'); if (e) e.textContent = TEMA_LBL[tema];
  return tema;
};

/**
 * Monta el botón del tema y pinta el guardado. `alCambiar` corre en cada clic (main.js le pasa el sonido).
 * Devuelve fijarTema: los E2E (tema-oscuro.spec.mjs) lo usan por el puente de pruebas para poner un tema sin el clic.
 * @param {{alCambiar?: () => void}} [o]
 * @returns {(t: string) => string}
 */
export const montarBotonTema = ({ alCambiar = () => {} } = {}) => {
  const boton = document.getElementById('bTema');
  if (boton) boton.onclick = e => {
    e.stopPropagation();
    fijarTema(TEMAS[(TEMAS.indexOf(tema) + 1) % TEMAS.length]);
    try { localStorage.setItem('radar_tema', tema); } catch { /* dura hasta recargar */ }
    alCambiar();
  };
  fijarTema(temaGuardado() || 'auto');
  return fijarTema;
};

/**
 * Borra las claves de la elección de diseño de antes: radar_diseno_clasico (S60, '1' = el diseño clásico) y
 * radar_diseno (el selector A | B). Nadie las lee ya: el Radar tiene un solo diseño. Se queda porque producción
 * (`main`) todavía trae ese selector, así que sus usuarios las tienen guardadas; esto las borra la primera vez que
 * abren la versión nueva. Se puede quitar (con su test y pruebas/s60-b-por-defecto.spec.mjs) cuando la v5 lleve un
 * tiempo en producción.
 */
export const limpiarDisenoViejo = () => {
  for (const k of ['radar_diseno_clasico', 'radar_diseno']) {
    try { localStorage.removeItem(k); } catch { /* sin almacenamiento: no hay nada que borrar */ }
  }
};

/**
 * Despacho, Auditoría y Ajustes también están a la vista en la barra lateral. `irA` es el de main.js.
 * @param {(vista: string) => unknown} irA
 */
export const montarAtajosDeLaBarra = irA => {
  const caja = document.getElementById('atajosBarra');
  if (!caja) return;
  caja.addEventListener('click', e => {
    const b = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest('[data-ir-atajo]'));
    if (b) irA(/** @type {string} */ (b.dataset.irAtajo));   // el selector pide que lo tenga
  });
};

/*
 * En escritorio la barra lateral se pliega a una franja de íconos para dejarle el ancho al trabajo.
 * Se recuerda en este aparato (radar_menu = 'plegado'). Atajo: Ctrl o ⌘ + \.
 * S90: los atajos (Ctrl/⌘ \ y "/") pasaron al registro de calculo/atajos.js y al único keydown de ui/atajos.js; acá
 * queda el botón. `atajoMenu` es cómo se lee el atajo en este sistema ("⌘ \"), para su tooltip.
 * @param {{atajoMenu?: string}} [o]
 * @returns {() => void} plegar o desplegar la barra (lo llama el atajo)
 */
export const montarBarraPlegable = ({ atajoMenu = 'Ctrl \\' } = {}) => {
  const r = document.documentElement;
  const boton = document.getElementById('plegarBarra');
  const leer = () => { try { return localStorage.getItem('radar_menu') === 'plegado'; } catch { return false; } };
  const poner = plegado => {
    if (plegado) r.dataset.menu = 'plegado'; else delete r.dataset.menu;
    if (!boton) return;
    const texto = plegado ? 'Mostrar el menú' : 'Ocultar el menú';
    boton.setAttribute('aria-pressed', String(plegado));
    boton.title = `${texto} (${atajoMenu})`;
    const l = boton.querySelector('.lbl'); if (l) l.textContent = texto;
  };
  // con la barra plegada las secciones quedan solo con su ícono: el nombre va como título al pasar el mouse
  document.querySelectorAll('#navPrincipal button').forEach((/** @type {HTMLElement} */ b) => {
    const l = b.querySelector('.lbl'); if (l && !b.title) b.title = l.textContent.trim();
  });
  const alternar = () => {
    const plegado = r.dataset.menu !== 'plegado';
    try { localStorage.setItem('radar_menu', plegado ? 'plegado' : 'abierto'); } catch { /* dura hasta recargar */ }
    poner(plegado);
  };
  poner(leer());
  boton?.addEventListener('click', e => { e.stopPropagation(); alternar(); });
  return alternar;
};
