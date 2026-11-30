// S79: lo que ve quien entró. La regla está en calculo/permisos.js; acá se le suma quién entró (datos/memoria.js).
// marcarPermisos() deja `data-sin-permiso` en lo que este rol no tiene (la barra, los atajos de Más, el menú) y el
// CSS lo esconde (pantallas/base-componentes.css). El nombre del botón del menú lo pone rotularMenu().
import { miembroActual } from '../datos/memoria.js';
import { puedeVer, vistaPermitida, filtrarVistas, modulosPermitidos, enLaBarra, entradaVisible, rotuloMenu,
  preguntaVisible, pasosPermitidos } from '../calculo/permisos.js';

const rol = () => miembroActual()?.rol;

/** ¿Quien entró ve esta vista (o zona del menú)? @param {string} vista */
export const ve = vista => puedeVer(vista, rol());

/** La vista que de verdad se abre: la pedida, o el Home si no la tiene. @param {string} vista */
export const vistaQueAbre = vista => vistaPermitida(vista, rol());

/** Las vistas y acciones de ⌘K que puede abrir. @template {{id: string}} T @param {T[]} lista @returns {T[]} */
export const vistasQueVe = lista => filtrarVistas(lista, rol());

/** Los módulos que vale la pena precargarle. @param {string[]} modulos */
export const modulosQueVe = modulos => modulosPermitidos(modulos, rol());

/** ¿Kal.AI le ofrece esta pregunta? @param {{de?: string}} pregunta */
export const preguntaQueVe = pregunta => preguntaVisible(pregunta, rol());

/** Los pasos del recorrido que puede seguir. @template {{ir?: string}} T @param {T[]} pasos @returns {T[]} */
export const pasosQueVe = pasos => pasosPermitidos(pasos, rol());

const BARRA = { navAud: 'aud', navEst: 'est', navRep: 'rep' };
const sinPermiso = (el, sin) => el?.toggleAttribute('data-sin-permiso', sin);

/**
 * Marca con `data-sin-permiso` lo que este rol no tiene a la vista: las secciones de la barra (enLaBarra: Audiencia,
 * que el equipo abre desde la plantilla de un creador, tampoco va en la suya), los atajos de Más (#atajosBarra) y las
 * entradas del menú. Un grupo del menú sin ninguna entrada se marca entero; uno al que le quedan algunas lleva
 * `data-menu-parcial` (su título ya no las describe). `body[data-menu-sesion]`: el menú es solo el de la sesión.
 * Lo esconde el CSS (pantallas/base-componentes.css).
 */
export const marcarPermisos = () => {
  const r = rol();
  Object.entries(BARRA).forEach(([id, vista]) => sinPermiso(document.getElementById(id), !enLaBarra(vista, r)));
  document.querySelectorAll('[data-ir-atajo]').forEach(b => sinPermiso(b, !puedeVer(/** @type {HTMLElement} */ (b).dataset.irAtajo || '', r)));
  let algo = false;
  document.querySelectorAll('#menuMas .mgrupo').forEach(g => {
    // S91: los favoritos (#mFavs, bajo 1100 px) son de cada uno, no una sección: todo rol los ve (revisión v5: antes
    // quedaban marcados y el equipo no los veía en el celular)
    if (g.id === 'mFavs') return;
    const entradas = [...g.querySelectorAll('.mit')];
    const fuera = entradas.filter(m => {
      const ir = /** @type {HTMLElement} */ (m).dataset.ir;
      const sin = ir ? !puedeVer(ir, r) : !entradaVisible(m.id, r);
      sinPermiso(m, sin);
      return sin;
    });
    sinPermiso(g, entradas.length > 0 && fuera.length === entradas.length);
    g.toggleAttribute('data-menu-parcial', fuera.length > 0 && fuera.length < entradas.length);
    algo = algo || fuera.length > 0;
  });
  if (algo) document.body.dataset.menuSesion = '1'; else delete document.body.dataset.menuSesion;
};

/** Cómo se llama el botón del menú de quien entró: "Mi cuenta" para el equipo, "Más" para el resto. */
export const nombreMenu = () => rotuloMenu(rol());

/** Le pone su nombre al botón del menú (nombreMenu). Se llama al arrancar. */
export const rotularMenu = () => {
  const texto = nombreMenu();
  const boton = document.getElementById('navMas');
  const lbl = boton?.querySelector('.lbl');
  if (lbl) lbl.textContent = texto;
  if (boton) boton.title = texto;
  document.getElementById('menuMas')?.setAttribute('aria-label', texto === 'Más' ? 'Más secciones' : texto);
};
