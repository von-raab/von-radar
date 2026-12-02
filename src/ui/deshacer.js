// El botón "Deshacer" de la barra (2026-11-17, solo en B, todos los roles): deshace lo último del historial de la
// sesión (ui/avisos.js) aunque su aviso ya se haya ido. Está siempre a la vista: arriba de la barra lateral junto a
// "Buscar…" y, bajo 1100 px, en la fila de arriba junto a la lupa (también en el celular). Sin nada que deshacer queda
// con aria-disabled (no `disabled`: así no pierde el foco justo después de deshacer lo último). Su nombre y su
// tooltip dicen qué va a deshacer y el atajo (calculo/deshacer.js, estadoBotonDeshacer); el resultado lo dice el aviso
// "Deshecho: …" o "No se pudo deshacer: …", que el lector de pantalla lee (role="status").
import { alCambiarDeshacer, deshacerUltimo } from './avisos.js';
import { estadoBotonDeshacer } from '../calculo/deshacer.js';

const esMacDeshacer = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

/**
 * Deja el botón como dice el historial.
 * @param {{title: string, dataset: Record<string, string | undefined>, setAttribute: (k: string, v: string) => void,
 *   removeAttribute: (k: string) => void}} boton
 * @param {import('../calculo/deshacer.js').EstadoDeshacer} estado
 * @param {boolean} mac
 */
export const pintarBotonDeshacer = (boton, estado, mac) => {
  const b = estadoBotonDeshacer({ entrada: estado.entrada, ocupado: estado.ocupado, mac });
  boton.setAttribute('aria-disabled', String(b.desactivado));
  boton.setAttribute('aria-label', b.etiqueta);
  boton.title = b.titulo;
  if (b.ocupado) boton.setAttribute('aria-busy', 'true'); else boton.removeAttribute('aria-busy');
  boton.dataset.estado = b.ocupado ? 'ocupado' : b.desactivado ? 'vacio' : 'listo';
};

/** main.js lo llama al arrancar. */
export const montarBotonDeshacer = () => {
  const boton = document.getElementById('bDeshacer');
  if (!boton) return;
  const mac = esMacDeshacer();
  alCambiarDeshacer(e => pintarBotonDeshacer(boton, e, mac));
  boton.addEventListener('click', async () => {
    if (boton.getAttribute('aria-disabled') === 'true') return;
    await deshacerUltimo();
    // el foco se queda en el botón, para seguir deshaciendo (si deshacer repintó y lo dejó en el body, vuelve)
    if (!document.activeElement || document.activeElement === document.body) boton.focus({ preventScroll: true });
  });
};
