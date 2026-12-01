// El aviso de un campo de monto o cantidad (ui/campos-num.js) sin navegador: document y el campo son de mentira.
// E2E de mejoras (alta-editor-b): con "150,000" en la tarifa, el primer clic en "Guardar creador" se perdía. Al salir
// del campo (el mousedown del clic) el aviso se insertaba debajo, el botón bajaba ~12 px y el mouseup caía fuera.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./version.js', () => ({ esB: () => true }));

const oyentes = {};
const nodo = () => {
  const attrs = {};
  return {
    attrs, className: '', textContent: '', id: '',
    classList: { contains(c) { return this.el.className.split(' ').includes(c); } },
    setAttribute(k, v) { attrs[k] = String(v); }, removeAttribute(k) { delete attrs[k]; },
    getAttribute(k) { return attrs[k] ?? null; },
    remove() {},
  };
};
let campo;
beforeEach(() => {
  for (const k of Object.keys(oyentes)) delete oyentes[k];
  vi.stubGlobal('document', {
    addEventListener: (t, f) => { (oyentes[t] ||= []).push(f); },
    querySelectorAll: () => [],
    createElement: () => { const n = nodo(); n.classList.el = n; return n; },
  });
  campo = Object.assign(nodo(), {
    id: 'ma_tarifa', value: '150,000', dataset: { num: 'monto' }, nextElementSibling: null,
    closest(sel) { return sel.startsWith('input[data-num]') ? campo : null; },
    insertAdjacentElement(_pos, el) { campo.nextElementSibling = el; },
  });
});
const disparar = (tipo, target = campo) => (oyentes[tipo] || []).forEach(f => f({ target }));
const tic = () => new Promise(r => setTimeout(r, 0));

describe('montarCamposNum', () => {
  it('al salir de un campo con algo que no sirve, el aviso aparece al tiro (con el teclado, sin clic)', async () => {
    const { montarCamposNum } = await import('./campos-num.js');
    montarCamposNum();
    disparar('change');
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(campo.nextElementSibling?.textContent).toBe('¿Son miles? Escríbelos con punto: 150.000.');
  });
  it('si se sale del campo con un clic, el aviso espera a que el clic termine (no mueve lo que se está apretando)',
    async () => {
    const { montarCamposNum } = await import('./campos-num.js');
    montarCamposNum();
    disparar('pointerdown', {});
    disparar('change');
    expect(campo.getAttribute('aria-invalid')).toBeNull();
    expect(campo.nextElementSibling).toBeNull();
    disparar('pointerup', {});
    expect(campo.nextElementSibling).toBeNull();   // el click llega después del pointerup, en el mismo evento
    await tic();
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(campo.nextElementSibling?.textContent).toBe('¿Son miles? Escríbelos con punto: 150.000.');
  });
  it('si el clic guarda y el formulario marca el campo (un monto fuera de rango), revisarlo después no le saca la marca',
    async () => {
    // E2E s102: "600" en el tope del mes es un número bien escrito, pero fuera de rango. El clic en "Guardar topes"
    // dispara el change (que espera al clic), el formulario lo marca con avisarCampo y después llegaba la revisión de
    // lo escrito, que lo daba por bueno y le sacaba el aria-invalid.
    const { montarCamposNum } = await import('./campos-num.js');
    montarCamposNum();
    campo.value = '600';
    disparar('pointerdown', {});
    disparar('change');
    disparar('pointerup', {});
    campo.setAttribute('aria-invalid', 'true');   // el submit, en el mismo evento que el pointerup
    await tic();
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(campo.nextElementSibling).toBeNull();
  });
  it('el aviso propio sí se va (con su marca) cuando lo escrito pasa a servir', async () => {
    const { montarCamposNum } = await import('./campos-num.js');
    montarCamposNum();
    disparar('change');
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    campo.value = '150.000';
    disparar('input', Object.assign(campo, { closest: () => campo }));
    expect(campo.getAttribute('aria-invalid')).toBeNull();
  });
});
