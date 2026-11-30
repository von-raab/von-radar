// El menú «Más» (#menuMas) con el teclado (2026-11-17). Es un panel que despliegan #navMas y #quien (el patrón
// "disclosure": los dos llevan aria-expanded y aria-controls). Cerrado queda `inert`: nada de adentro se alcanza con
// Tab ni aparece para un lector de pantalla (en B además se oculta, pantallas/base-componentes.css). Al abrirlo, el
// foco va a la primera entrada que se ve; las flechas, Inicio y Fin recorren las entradas; Escape lo cierra y, si el
// foco estaba adentro, el foco vuelve al botón que lo abrió; y se cierra solo cuando el foco sale a otra parte de la
// página (no a la barra: en el celular, «Más» despliega ahí una fila con Clientes, Audiencia, Estadística y Reportes,
// y tocar una mueve el foco).
// main.js decide qué hace cada entrada y los sonidos.

/**
 * @param {{doc: Document, menu: HTMLElement, botones: HTMLElement[], junto?: Node[], items?: string,
 *   visible?: (el: HTMLElement) => boolean}} o botones: los que lo abren (el primero, si no se dice cuál); junto: lo
 *   que, si recibe el foco, no lo cierra (la barra)
 */
export const crearMenu = ({
  doc,
  menu,
  botones,
  junto = [],
  items = '.mit',
  visible = el => el.getClientRects().length > 0,
}) => {
  let abridor = botones[0];
  const abierto = () => menu.classList.contains('on');
  const entradas = () => [.../** @type {NodeListOf<HTMLElement>} */ (menu.querySelectorAll(items))].filter(visible);
  const expandir = on => botones.forEach(b => b.setAttribute('aria-expanded', String(on)));

  /** @param {HTMLElement} [desde] el botón que lo abre (a él vuelve el foco) */
  const abrir = (desde = botones[0]) => {
    abridor = desde;
    menu.inert = false;
    menu.classList.add('on');
    expandir(true);
    entradas()[0]?.focus({ preventScroll: true });
  };
  const cerrar = () => {
    const adentro = menu.contains(doc.activeElement);
    menu.classList.remove('on');
    menu.inert = true;
    expandir(false);
    if (adentro) abridor?.focus({ preventScroll: true });
  };
  /** @param {HTMLElement} [desde] */
  const alternar = desde => (abierto() ? cerrar() : abrir(desde));

  /** @param {KeyboardEvent} e el keydown del documento */
  const tecla = e => {
    if (!abierto()) return;
    if (e.key === 'Escape') { cerrar(); return; }
    const l = entradas();
    const i = l.indexOf(/** @type {HTMLElement} */ (doc.activeElement));
    if (i < 0) return;
    const j = { ArrowDown: (i + 1) % l.length, ArrowUp: (i - 1 + l.length) % l.length, Home: 0, End: l.length - 1 }[e.key];
    if (j === undefined) return;
    e.preventDefault();
    l[j].focus({ preventScroll: true });
  };
  /** @param {FocusEvent} e el focusout del menú */
  const salida = e => {
    const a = /** @type {HTMLElement | null} */ (e.relatedTarget);
    if (!a || !abierto() || menu.contains(a) || botones.includes(a) || junto.some(j => j.contains(a))) return;
    cerrar();
  };

  return { abrir, cerrar, alternar, abierto, tecla, salida };
};
