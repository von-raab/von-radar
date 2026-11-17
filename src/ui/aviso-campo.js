// El error de un formulario dentro del modal general (Agregar creador, Editar plantilla; 2026-11-17), con el patrón
// del brief de campaña (avisarBrief, vistas/campanas.js): el aviso es role="alert" (se anuncia al cambiar), el campo que
// falla queda con aria-invalid y aria-describedby apuntando al aviso, y recibe el foco. El error anterior se limpia.

const sinToken = (lista, t) => (lista || '').split(/\s+/).filter(x => x && x !== t).join(' ');

/**
 * @param {{aviso: HTMLElement, html: string, campo?: HTMLElement | null, en: ParentNode}} o html: el texto (ya
 *   escapado); campo: el que falla (sin campo, solo se avisa); en: el formulario, para limpiar la marca anterior
 */
export const avisarCampo = ({ aviso, html, campo = null, en }) => {
  aviso.innerHTML = html;
  for (const el of /** @type {Iterable<HTMLElement>} */ (en.querySelectorAll('[aria-invalid]'))) {
    el.removeAttribute('aria-invalid');
    const resto = sinToken(el.getAttribute('aria-describedby'), aviso.id);
    if (resto) el.setAttribute('aria-describedby', resto); else el.removeAttribute('aria-describedby');
  }
  if (!campo) return;
  campo.setAttribute('aria-invalid', 'true');
  campo.setAttribute('aria-describedby', [sinToken(campo.getAttribute('aria-describedby'), aviso.id), aviso.id]
    .filter(Boolean).join(' '));
  campo.focus();
};
