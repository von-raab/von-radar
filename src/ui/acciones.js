// Un solo listener de clic para las vistas, en document.body. Lo que se puede apretar lleva
// data-accion="nombre" (y sus datos en otros data-*), y la vista que lo pinta registra qué hacer
// en su montar…() con acciones({nombre: (el, e) => …}). Manda el data-accion más cercano al
// clic: si un botón con acción está dentro de una fila que también tiene la suya, hace lo del botón.
const ACCIONES = {
  // "Imprimir / PDF": la propuesta de Crear campaña, el informe de Audiencia y los reportes
  imprimir: () => window.print(),
};

/**
 * Registra lo que hace cada acción. Recibe el elemento que trae el data-accion y el evento.
 * @param {Record<string, (el: HTMLElement, e: MouseEvent) => unknown>} mapa
 */
export const acciones = mapa => { Object.assign(ACCIONES, mapa); };

// main.js lo monta antes que las vistas: así es el primer listener de clic del body, el lugar
// que tenía el de la ficha.
export const montarAcciones = () => {
  document.body.addEventListener('click', e => {
    const el = e.target.closest('[data-accion]');
    const accion = el && ACCIONES[el.dataset.accion];
    if (accion) accion(el, e);
  });
  // Lo que se abre con clic pero no es un botón nativo (plantillas, filas de ranking, campañas) lleva
  // role="button" o role="link" con tabindex: Enter y la barra espaciadora lo activan como un clic.
  document.body.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target instanceof Element ? e.target.closest('[role="button"], [role="link"]') : null;
    if (!el || el === e.target.closest('button, a, input, select, textarea')) return;
    if (el !== e.target) return;
    e.preventDefault(); el.click();
  });
};
