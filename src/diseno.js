// El diseño del Radar: B, el rediseño que vive en src/estilos/pantallas/ (su CSS va bajo :root[data-diseno="b"], y index.html
// trae ese atributo fijo en <html>). 2026-11-19 (decisión del usuario): el diseño clásico (A) se retiró, también del
// build de pruebas. Un navegador que lo había guardado entra a B sin aviso: limpiarDisenoViejo borra las claves de antes.
// También aplica el tema guardado antes del login (temaGuardado/aplicarTema): hasta ahora la pantalla de
// acceso solo seguía al sistema, porque el tema lo ponía main.js después de entrar.
//
// No importa nada a propósito: arranque.js lo usa antes del login, y lo que se importa allá queda en el
// archivo de entrada (ver el comentario de arriba de arranque.js).

/** El tema guardado en este navegador ('light' o 'dark'), o null si sigue al sistema. */
export const temaGuardado = () => {
  try { const t = localStorage.getItem('radar_tema'); return t === 'light' || t === 'dark' ? t : null; }
  catch { return null; }
};

/** Pone el tema `t` en la página (null = seguir al sistema): antes del login y en pintarTema de main.js. */
export const aplicarTema = t => {
  const r = document.documentElement;
  if (t) r.setAttribute('data-theme', t); else r.removeAttribute('data-theme');
};

/**
 * Borra lo que guardaba la elección de diseño: radar_diseno_clasico (S60, '1' = A) y radar_diseno (el selector A | B de
 * antes). Ya no cuentan: el Radar abre siempre en B.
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
export const montarAtajosB = irA => {
  const caja = document.getElementById('bSecciones');
  if (!caja) return;
  caja.addEventListener('click', e => {
    const b = e.target.closest('[data-ir-b]');
    if (b) irA(b.dataset.irB);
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
export const montarBarraB = ({ atajoMenu = 'Ctrl \\' } = {}) => {
  const r = document.documentElement;
  const boton = document.getElementById('bPlegar');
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
  document.querySelectorAll('#navPrincipal button').forEach(b => {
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
