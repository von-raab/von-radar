// El botón "Deshacer" de la barra (2026-11-17, solo en B): cómo queda pintado según el historial (desactivado sin
// nada, el nombre con qué deshace y el atajo, ocupado mientras deshace). Vitest corre sin DOM: el botón es de mentira.
import { describe, test, expect, vi } from 'vitest';

vi.mock('./avisos.js', () => ({ alCambiarDeshacer: () => () => {}, deshacerUltimo: async () => true }));
const { pintarBotonDeshacer } = await import('./deshacer.js');

const boton = () => {
  const attrs = new Map();
  return {
    title: '', dataset: {},
    setAttribute: (k, v) => { attrs.set(k, String(v)); },
    removeAttribute: k => { attrs.delete(k); },
    getAttribute: k => attrs.get(k) ?? null,
  };
};
const entrada = { id: 1, que: 'estado de @x a Aceptó', deshacer: () => true };

describe('pintarBotonDeshacer', () => {
  test('sin nada que deshacer: aria-disabled y lo dice (sigue enfocable: no se usa disabled)', () => {
    const b = boton();
    pintarBotonDeshacer(b, { entrada: null, ocupado: null }, true);
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.getAttribute('disabled')).toBeNull();
    expect(b.getAttribute('aria-label')).toBe('Deshacer: nada por ahora');
    expect(b.title).toBe('Nada que deshacer por ahora');
    expect(b.dataset.estado).toBe('vacio');
    expect(b.getAttribute('aria-busy')).toBeNull();
  });
  test('con algo: activo, y el nombre y el tooltip dicen qué deshace y el atajo', () => {
    const b = boton();
    pintarBotonDeshacer(b, { entrada, ocupado: null }, true);
    expect(b.getAttribute('aria-disabled')).toBe('false');
    expect(b.getAttribute('aria-label')).toBe('Deshacer: estado de @x a Aceptó · ⌘Z');
    expect(b.title).toBe('Deshacer: estado de @x a Aceptó · ⌘Z');
    expect(b.dataset.estado).toBe('listo');
  });
  test('en Windows dice Ctrl+Z', () => {
    const b = boton();
    pintarBotonDeshacer(b, { entrada, ocupado: null }, false);
    expect(b.getAttribute('aria-label')).toBe('Deshacer: estado de @x a Aceptó · Ctrl+Z');
  });
  test('mientras deshace: ocupado (aria-busy) y desactivado; al terminar se le saca el aria-busy', () => {
    const b = boton();
    pintarBotonDeshacer(b, { entrada: null, ocupado: entrada }, true);
    expect(b.getAttribute('aria-busy')).toBe('true');
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.getAttribute('aria-label')).toBe('Deshaciendo: estado de @x a Aceptó…');
    expect(b.dataset.estado).toBe('ocupado');
    pintarBotonDeshacer(b, { entrada: null, ocupado: null }, true);
    expect(b.getAttribute('aria-busy')).toBeNull();
  });
});
