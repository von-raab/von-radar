// ui/dom.js: ponerHTML no reemplaza los nodos si el HTML es el mismo de la última vez (2026-11-17). Elementos de
// mentira: solo importa qué se asigna a innerHTML.
import { describe, it, expect } from 'vitest';
import { ponerHTML, olvidarHTML } from './dom.js';

const elemento = () => {
  const el = { asignaciones: 0, _html: '' };
  Object.defineProperty(el, 'innerHTML', { get: () => el._html, set: v => { el.asignaciones++; el._html = v; } });
  return el;
};

describe('ponerHTML', () => {
  it('pone el HTML la primera vez y cuando cambia', () => {
    const el = elemento();
    expect(ponerHTML(el, '<b>a</b>')).toBe(true);
    expect(ponerHTML(el, '<b>b</b>')).toBe(true);
    expect(el.innerHTML).toBe('<b>b</b>');
    expect(el.asignaciones).toBe(2);
  });
  it('con el mismo HTML no lo vuelve a asignar (los nodos, las fotos cargadas y el foco se quedan)', () => {
    const el = elemento();
    ponerHTML(el, '<b>a</b>');
    expect(ponerHTML(el, '<b>a</b>')).toBe(false);
    expect(el.asignaciones).toBe(1);
  });
  it('cada elemento lleva su propia cuenta', () => {
    const a = elemento(), b = elemento();
    ponerHTML(a, 'x');
    expect(ponerHTML(b, 'x')).toBe(true);
  });
  it('olvidarHTML: quien cambió los nodos por su cuenta hace que el próximo se asigne igual', () => {
    const el = elemento();
    ponerHTML(el, 'x');
    olvidarHTML(el);
    expect(ponerHTML(el, 'x')).toBe(true);
    expect(el.asignaciones).toBe(2);
  });
});
