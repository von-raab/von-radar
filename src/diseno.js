// Prueba A/B del diseño. "a" es el Radar de siempre; "b", el rediseño que vive en src/estilos/b/.
// La elección es del aparato, como el tema, y se cambia con el selector "A | B" de la barra.
// También aplica el tema guardado antes del login (temaGuardado/aplicarTema): hasta ahora la pantalla de
// acceso solo seguía al sistema, porque el tema lo ponía main.js después de entrar.
// El CSS de B va bajo :root[data-diseno="b"]. Desde S30 el JS también puede pintar distinto en B
// (esB() de ui/version.js): al aplicar una versión se despacha el evento `radar:diseno` en document y
// main.js vuelve a pintar la vista visible, sin recargar. Lo que se ve en A sigue idéntico.
//
// No importa nada a propósito: arranque.js lo usa antes del login, y lo que se importa allá queda en el
// archivo de entrada (ver el comentario de arriba de arranque.js).
const CLAVE = 'radar_diseno';

/** El tema guardado en este navegador ('light' o 'dark'), o null si sigue al sistema. */
export const temaGuardado = () => {
  try { const t = localStorage.getItem('radar_tema'); return t === 'light' || t === 'dark' ? t : null; }
  catch { return null; }
};

/** Pone el tema `t` en la página (null = seguir al sistema), igual que pintarTema en main.js. */
export const aplicarTema = t => {
  const r = document.documentElement;
  if (t) r.setAttribute('data-theme', t); else r.removeAttribute('data-theme');
};

/** La versión guardada en este navegador: 'b' si alguien la eligió, 'a' en cualquier otro caso. */
export const disenoGuardado = () => {
  try { return localStorage.getItem(CLAVE) === 'b' ? 'b' : 'a'; } catch { return 'a'; }
};

/**
 * Pone la versión `d` en la página, marca el botón que corresponde en el selector y avisa con el
 * evento `radar:diseno` (detail: 'a' | 'b') para que main.js vuelva a pintar la vista visible.
 * @param {'a'|'b'} d
 */
export const aplicarDiseno = d => {
  const r = document.documentElement;
  if (d === 'b') r.dataset.diseno = 'b'; else delete r.dataset.diseno;
  document.querySelectorAll('[data-diseno-btn]').forEach(b =>
    b.setAttribute('aria-pressed', String(b.dataset.disenoBtn === d)));
  document.dispatchEvent(new CustomEvent('radar:diseno', { detail: d }));
};

/**
 * S40: en B, bajo 1100 px, el selector A | B va dentro del menú Más (#abMenu) en vez de flotar abajo a la izquierda,
 * donde tapaba botones. En A, y en B de escritorio, vuelve a su lugar en la barra (antes de #guardado). Es el mismo
 * elemento: se mueve, no se copia.
 */
export const ubicarSelectorDiseno = () => {
  const sel = document.querySelector('.abtest'), fila = document.getElementById('abMenu'),
    casa = document.getElementById('guardado');
  if (!sel || !fila || !casa || typeof matchMedia !== 'function') return;
  const angosta = matchMedia('(max-width:1099.98px)');
  const poner = () => {
    const enMenu = document.documentElement.dataset.diseno === 'b' && angosta.matches;
    if (enMenu && sel.parentElement !== fila) fila.append(sel);
    else if (!enMenu && sel.parentElement === fila) casa.before(sel);
    fila.hidden = !enMenu;
  };
  angosta.addEventListener('change', poner);
  document.addEventListener('radar:diseno', poner);
  poner();
};

/** Engancha el selector A | B: cada botón aplica su versión y la deja guardada en este navegador. */
export const montarSelectorDiseno = () => {
  ubicarSelectorDiseno();
  document.querySelectorAll('[data-diseno-btn]').forEach(b => {
    b.addEventListener('click', e => {
      e.stopPropagation();
      const d = b.dataset.disenoBtn === 'b' ? 'b' : 'a';
      try { localStorage.setItem(CLAVE, d); } catch { /* sin almacenamiento: dura hasta recargar */ }
      aplicarDiseno(d);
    });
  });
};

/**
 * En B, Despacho, Auditoría y Ajustes también están a la vista en la barra lateral (en A siguen
 * solo dentro de "Más"). `irA` es el de main.js.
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
 * En B de escritorio la barra lateral se pliega a una franja de íconos para dejarle el ancho al trabajo.
 * Se recuerda en este aparato (radar_menu = 'plegado'). Atajo: Ctrl o ⌘ + \. En A el botón no se ve.
 * Además, en B: "/" lleva al buscador de Creadores desde cualquier vista (como en las herramientas de
 * marketing que el equipo ya usa), salvo que se esté escribiendo en un campo.
 * @param {(vista: string) => unknown} irA
 */
export const montarBarraB = irA => {
  const r = document.documentElement;
  const boton = document.getElementById('bPlegar');
  const leer = () => { try { return localStorage.getItem('radar_menu') === 'plegado'; } catch { return false; } };
  const poner = plegado => {
    if (plegado) r.dataset.menu = 'plegado'; else delete r.dataset.menu;
    if (!boton) return;
    const texto = plegado ? 'Mostrar el menú' : 'Ocultar el menú';
    boton.setAttribute('aria-pressed', String(plegado));
    boton.title = `${texto} (Ctrl + \\)`;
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
  document.addEventListener('keydown', e => {
    if (r.dataset.diseno !== 'b') return;
    const escribiendo = e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]');
    if ((e.ctrlKey || e.metaKey) && e.key === '\\') { e.preventDefault(); alternar(); return; }
    if (e.key === '/' && !escribiendo && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      Promise.resolve(irA('busca')).then(() => document.getElementById('q')?.focus());
    }
  });
};
