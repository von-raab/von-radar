// Prueba A/B del diseño. "a" es el Radar de siempre; "b", el rediseño que vive en src/estilos/b/.
// La elección es del aparato, como el tema. Desde S60 B es la versión por defecto: A (el "diseño clásico") solo
// se abre si en este navegador alguien la eligió con el interruptor de Ajustes, que ve solo un admin.
// También aplica el tema guardado antes del login (temaGuardado/aplicarTema): hasta ahora la pantalla de
// acceso solo seguía al sistema, porque el tema lo ponía main.js después de entrar.
// El CSS de B va bajo :root[data-diseno="b"]. Desde S30 el JS también puede pintar distinto en B
// (esB() de ui/version.js): al aplicar una versión se despacha el evento `radar:diseno` en document y
// main.js vuelve a pintar la vista visible, sin recargar. Lo que se ve en A sigue idéntico.
//
// No importa nada a propósito: arranque.js lo usa antes del login, y lo que se importa allá queda en el
// archivo de entrada (ver el comentario de arriba de arranque.js).
// S60: el interruptor "Diseño clásico" guarda acá '1' (A) o '0' (B). La clave del selector A | B de antes
// (radar_diseno) ya no cuenta y se borra al abrir: un miembro del equipo que alguna vez apretó "A" quedaría atrapado
// en A, porque el interruptor nuevo es solo de admin.
// 2026-11-16 (decisión del usuario): para las personas solo existe B. El diseño clásico se abre solo en el build de
// pruebas (vite build --mode test, el dist-test/ de los E2E, que siguen corriendo en A; Vitest también corre en modo
// test). En producción (npm run build, lo que publica Vercel) y en `npm run dev`, radar_diseno_clasico no cuenta y se
// borra al abrir: un navegador que había quedado en A vuelve solo a B. El modo lo fija Vite al armar, como el puente
// de pruebas de main.js.
const CLAVE = 'radar_diseno_clasico';
const CLAVE_VIEJA = 'radar_diseno';
const hayClasico = () => import.meta.env.MODE === 'test';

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

/**
 * La versión que abre este navegador: 'b'. Solo en el build de pruebas, 'a' si se guardó el diseño clásico (S60).
 * De paso borra la elección vieja del selector A | B y, fuera del build de pruebas, la del diseño clásico.
 */
export const disenoGuardado = () => {
  try { localStorage.removeItem(CLAVE_VIEJA); } catch { /* sin almacenamiento: no hay nada que borrar */ }
  if (!hayClasico()) {
    try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento: no hay nada que borrar */ }
    return 'b';
  }
  try { return localStorage.getItem(CLAVE) === '1' ? 'a' : 'b'; } catch { return 'b'; }
};

/**
 * Pone la versión `d` en la página (A solo en el build de pruebas; si no, B), deja el interruptor "Diseño clásico" de
 * Ajustes como corresponde y avisa con el evento `radar:diseno` (detail: 'a' | 'b') para que main.js vuelva a pintar
 * la vista visible.
 * @param {'a'|'b'} d
 */
export const aplicarDiseno = d => {
  const v = d === 'a' && hayClasico() ? 'a' : 'b';
  const r = document.documentElement;
  if (v === 'b') r.dataset.diseno = 'b'; else delete r.dataset.diseno;
  document.querySelectorAll('[data-diseno-clasico]').forEach(b => b.setAttribute('aria-checked', String(v === 'a')));
  document.dispatchEvent(new CustomEvent('radar:diseno', { detail: v }));
};

/**
 * Guarda la versión `d` en este navegador y la aplica. Es lo que hace el interruptor de Ajustes (y lo que
 * usan los E2E para cambiar de versión sin pasar por la pantalla).
 * @param {'a'|'b'} d
 */
export const elegirDiseno = d => {
  const v = d === 'a' && hayClasico() ? 'a' : 'b';
  if (hayClasico()) {
    try { localStorage.setItem(CLAVE, v === 'a' ? '1' : '0'); } catch { /* sin almacenamiento: dura hasta recargar */ }
  }
  aplicarDiseno(v);
};

/**
 * S60: el interruptor "Diseño clásico (la versión anterior)" de Ajustes, solo para admin (data-solo-admin). Se ve en
 * A y en B: en A es la única forma de volver. Encendido = A.
 */
export const montarInterruptorDiseno = () => {
  document.querySelectorAll('[data-diseno-clasico]').forEach(b => {
    b.addEventListener('click', e => {
      e.stopPropagation();
      elegirDiseno(b.getAttribute('aria-checked') === 'true' ? 'b' : 'a');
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
