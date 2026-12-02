// Los campos de monto y de cantidad (revisión de código 2026-11-16, #6; solo en B). En Chile un monto se escribe
// "50.000": un <input type="number"> toma ese punto como decimal y el canje quedaba en 50, el presupuesto de Scouting
// "3.000.000" en 3, sin ningún aviso. Cada campo dice su tipo en `data-num` (TIPOS_NUM de ui/formato.js: `monto`,
// `cantidad` o `fraccion`); en B es de texto (con el teclado numérico del celular), se lee con leerNumero según su
// tipo y, si lo escrito no se entiende, lo dice debajo como los campos de Ajustes (S67). En A todo sigue como antes:
// `type="number"` y `+el.value`.
import { esB } from './version.js';
import { leerNumero, avisoNumero } from './formato.js';

const TECLADO = /** @type {Record<string, string>} */ ({ monto: 'numeric', cantidad: 'numeric', fraccion: 'decimal' });

/**
 * Deja cada `input[data-num]` de `raiz` como corresponde a la versión: de texto en B, de número en A. Se llama al
 * arrancar, al cambiar A ↔ B y después de pintar un campo nuevo. No toca el que ya está bien (no mueve el cursor).
 * @param {ParentNode} [raiz]
 */
export const prepararCamposNum = (raiz = document) => {
  const b = esB();
  raiz.querySelectorAll('input[data-num]').forEach(el => {
    const i = /** @type {HTMLInputElement} */ (el);
    if (b && i.type !== 'text') {
      i.type = 'text';
      i.inputMode = TECLADO[i.dataset.num || ''] || 'numeric';
      i.autocomplete = 'off';
    } else if (!b && i.type !== 'number') {
      // de vuelta en A, el campo de número no aceptaría "3.000.000": queda el número ya leído
      const v = leerNumero(i.value, i.dataset.num);
      marcarAviso(i, null);
      i.type = 'number';
      i.value = Number.isFinite(v) ? String(v) : '';
    }
  });
};

/**
 * El número de un campo con `data-num`: en B, leído según su tipo; en A, como siempre (`+el.value`). NaN si está vacío
 * o no se entiende (quien lo usa decide qué vale entonces, como antes con `|| 0`).
 * @param {HTMLInputElement} el
 * @returns {number}
 */
export const leerCampoNum = el => {
  if (esB()) return leerNumero(el.value, el.dataset.num);
  return el.value.trim() === '' ? NaN : +el.value;
};

/** ¿Tiene debajo el aviso que puso este módulo? @param {HTMLInputElement} el */
const conAvisoPropio = el => !!el.nextElementSibling?.classList.contains('numaviso');

/** Pone o saca el aviso de un campo. @param {HTMLInputElement} el @param {string | null} texto */
const marcarAviso = (el, texto) => {
  const id = el.id ? `${el.id}-aviso` : '';
  const sig = el.nextElementSibling;
  const actual = sig && sig.classList.contains('numaviso') ? sig : null;
  if (!texto) {
    actual?.remove();
    el.removeAttribute('aria-invalid');
    if (id && el.getAttribute('aria-describedby') === id) el.removeAttribute('aria-describedby');
    return;
  }
  el.setAttribute('aria-invalid', 'true');
  const aviso = actual || document.createElement('span');
  aviso.className = 'numaviso';
  aviso.setAttribute('role', 'alert');
  aviso.textContent = texto;
  if (id) { aviso.id = id; el.setAttribute('aria-describedby', id); }
  if (!actual) el.insertAdjacentElement('afterend', aviso);
};

/**
 * Revisa lo escrito en un campo `data-num` y, en B, dice debajo si no sirve ("No es un número: escríbelo como
 * 50.000."). En A no dice nada (como antes). Devuelve si lo escrito sirve (vacío también sirve).
 * @param {HTMLInputElement} el
 * @returns {boolean}
 */
export const revisarCampoNum = el => {
  if (!esB()) return true;
  const texto = avisoNumero(el.value, el.dataset.num);
  marcarAviso(el, texto);
  return !texto;
};

/** main.js lo monta una vez: prepara los campos, los vuelve a preparar al cambiar A ↔ B y avisa al salir de uno. */
export const montarCamposNum = () => {
  prepararCamposNum();
  document.addEventListener('radar:diseno', () => prepararCamposNum());
  // Si se sale del campo con un clic (el mousedown en "Guardar" le quita el foco), el aviso espera a que el clic termine:
  // insertarlo debajo del campo bajaba el botón ~12 px, el mouseup caía fuera y el clic se perdía (E2E alta-editor-b,
  // "150,000" de tarifa). El click llega en el mismo evento que el pointerup: el setTimeout lo deja pasar primero.
  let apretando = false;
  /** @type {Set<HTMLInputElement>} */
  const despues = new Set();
  document.addEventListener('pointerdown', () => { apretando = true; }, true);
  const soltar = () => {
    if (!apretando) return;
    apretando = false;
    // Lo que hizo ese clic manda: si guardó y el formulario marcó el campo (un monto bien escrito pero fuera de rango,
    // avisarCampo), la revisión que llega después no le saca la marca que no puso (E2E s102, "600" en el tope del mes).
    setTimeout(() => {
      despues.forEach(el => { if (avisoNumero(el.value, el.dataset.num) || conAvisoPropio(el)) revisarCampoNum(el); });
      despues.clear();
    }, 0);
  };
  document.addEventListener('pointerup', soltar, true);
  document.addEventListener('pointercancel', soltar, true);
  document.addEventListener('change', e => {
    const el = /** @type {HTMLInputElement | null} */ (/** @type {Element} */ (e.target).closest?.('input[data-num]'));
    if (!el) return;
    if (apretando) despues.add(el); else revisarCampoNum(el);
  });
  // el aviso se va apenas lo escrito sirve, sin esperar a salir del campo (pero no aparece a mitad de escribir)
  document.addEventListener('input', e => {
    const el = /** @type {Element} */ (e.target).closest?.('input[data-num][aria-invalid="true"]');
    if (el && !avisoNumero(/** @type {HTMLInputElement} */ (el).value, /** @type {HTMLInputElement} */ (el).dataset.num))
      revisarCampoNum(/** @type {HTMLInputElement} */ (el));
  });
};
