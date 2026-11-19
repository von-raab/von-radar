// S83 · La selección múltiple (Creadores y Scouting): marcar uno, el rango con Shift, todo lo filtrado, cuántos
// elegidos no se ven con el filtro, el tope y qué tecla es de la selección. Todo inventado.
import { describe, test, expect } from 'vitest';
import { alternar, marcar, rango, todoLoFiltrado, estadoSeleccion, TOPE_LOTE, sobreTope, textosSeleccion,
  teclaSeleccion, crearSeleccion } from './seleccion.js';

describe('alternar', () => {
  test('marca al que no estaba y desmarca al que estaba, sin cambiar la que recibe', () => {
    const sel = new Set(['a']);
    expect([...alternar(sel, 'b')]).toEqual(['a', 'b']);
    expect([...alternar(sel, 'a')]).toEqual([]);
    expect([...sel]).toEqual(['a']);
  });
});

describe('marcar', () => {
  test('pone o saca varios a la vez', () => {
    expect([...marcar(new Set(['a']), ['b', 'c'], true)]).toEqual(['a', 'b', 'c']);
    expect([...marcar(new Set(['a', 'b', 'c']), ['a', 'c'], false)]).toEqual(['b']);
  });
});

describe('rango (Shift + clic)', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  test('del último marcado al actual, en el orden de la vista', () => {
    expect(rango(ids, 'b', 'd')).toEqual(['b', 'c', 'd']);
  });
  test('hacia arriba también', () => {
    expect(rango(ids, 'e', 'c')).toEqual(['c', 'd', 'e']);
  });
  test('sin ancla, o con un ancla que ya no se ve, es solo el actual', () => {
    expect(rango(ids, null, 'c')).toEqual(['c']);
    expect(rango(ids, 'z', 'c')).toEqual(['c']);
  });
  test('un actual que no está en la vista no marca nada más', () => {
    expect(rango(ids, 'b', 'z')).toEqual(['z']);
  });
});

describe('todoLoFiltrado', () => {
  test('todos los del filtro, no solo la página, sin repetir', () => {
    expect([...todoLoFiltrado(['a', 'b', 'a', 'c'])]).toEqual(['a', 'b', 'c']);
  });
});

describe('estadoSeleccion', () => {
  test('cuántos, si están todos los visibles, si algunos y cuántos no se ven con este filtro', () => {
    expect(estadoSeleccion(new Set(['a', 'b', 'x', 'y']), ['a', 'b', 'c']))
      .toEqual({ n: 4, todosVisibles: false, algunos: true, fueraDeVista: 2 });
    expect(estadoSeleccion(new Set(['a', 'b', 'c']), ['a', 'b', 'c']))
      .toEqual({ n: 3, todosVisibles: true, algunos: false, fueraDeVista: 0 });
    expect(estadoSeleccion(new Set(), ['a']))
      .toEqual({ n: 0, todosVisibles: false, algunos: false, fueraDeVista: 0 });
  });
  test('sin nada a la vista, nada está "todo elegido"', () => {
    expect(estadoSeleccion(new Set(['a']), []).todosVisibles).toBe(false);
  });
});

describe('el tope del lote', () => {
  test('son 500: con 501 las acciones se deshabilitan y dicen por qué', () => {
    expect(TOPE_LOTE).toBe(500);
    expect(sobreTope(500)).toBe(false);
    expect(sobreTope(501)).toBe(true);
  });
});

describe('textosSeleccion', () => {
  test('cuántos van y cuántos no se ven, con los miles a la chilena', () => {
    expect(textosSeleccion({ n: 1, fueraDeVista: 0 })).toEqual({ n: '1 elegido', fuera: '', tope: '' });
    expect(textosSeleccion({ n: 12, fueraDeVista: 3 })).toEqual({ n: '12 elegidos', fuera: '3 no se ven con este filtro', tope: '' });
    expect(textosSeleccion({ n: 1234, fueraDeVista: 1 })).toEqual({ n: '1.234 elegidos', fuera: '1 no se ve con este filtro',
      tope: 'Elige 500 o menos' });
  });
});

describe('teclaSeleccion', () => {
  const t = (key, mas = {}) => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mas });
  test('X marca la fila con foco; Ctrl o ⌘ A elige todo lo filtrado; Esc quita la selección', () => {
    expect(teclaSeleccion(t('x'), { enCampo: false })).toBe('alternar');
    expect(teclaSeleccion(t('X', { shiftKey: true }), { enCampo: false })).toBe('alternar');
    expect(teclaSeleccion(t('a', { ctrlKey: true }), { enCampo: false })).toBe('todo');
    expect(teclaSeleccion(t('a', { metaKey: true }), { enCampo: false })).toBe('todo');
    expect(teclaSeleccion(t('Escape'), { enCampo: false })).toBe('limpiar');
  });
  test('dentro de un campo de texto, X y Ctrl/⌘ A hacen lo de siempre', () => {
    expect(teclaSeleccion(t('x'), { enCampo: true })).toBe(null);
    expect(teclaSeleccion(t('a', { metaKey: true }), { enCampo: true })).toBe(null);
    expect(teclaSeleccion(t('Escape'), { enCampo: true })).toBe(null);
  });
  test('otras teclas o X con Ctrl no son de la selección', () => {
    expect(teclaSeleccion(t('x', { ctrlKey: true }), { enCampo: false })).toBe(null);
    expect(teclaSeleccion(t('a'), { enCampo: false })).toBe(null);
    expect(teclaSeleccion(t('Enter'), { enCampo: false })).toBe(null);
  });
  // S90: con "Atajos de una sola tecla" apagado (WCAG 2.1.4), X no elige; Ctrl/⌘ A y Esc siguen
  test('con los atajos de una tecla apagados, X no hace nada', () => {
    expect(teclaSeleccion(t('x'), { enCampo: false, unaTecla: false })).toBe(null);
    expect(teclaSeleccion(t('a', { ctrlKey: true }), { enCampo: false, unaTecla: false })).toBe('todo');
    expect(teclaSeleccion(t('Escape'), { enCampo: false, unaTecla: false })).toBe('limpiar');
  });
});

describe('crearSeleccion (el estado que usa ui/seleccion.js)', () => {
  const vista = ['a', 'b', 'c', 'd', 'e'];
  test('un clic marca y deja el ancla; Shift + clic marca el rango hasta ahí', () => {
    const s = crearSeleccion({ ids: () => vista });
    s.clic('b', { on: true });
    s.clic('d', { on: true, shift: true });
    expect([...s.sel()].sort()).toEqual(['b', 'c', 'd']);
  });
  test('Shift + clic sobre uno marcado desmarca el rango', () => {
    const s = crearSeleccion({ ids: () => vista });
    s.todo();
    s.clic('b', { on: false });
    s.clic('d', { on: false, shift: true });
    expect([...s.sel()].sort()).toEqual(['a', 'e']);
  });
  test('X alterna el que tiene el foco y lo deja de ancla', () => {
    const s = crearSeleccion({ ids: () => vista });
    s.tecla('alternar', 'c');
    s.clic('e', { on: true, shift: true });
    expect([...s.sel()].sort()).toEqual(['c', 'd', 'e']);
    s.tecla('alternar', 'c');
    expect(s.sel().has('c')).toBe(false);
  });
  test('todo elige lo filtrado; limpiar quita todo; los cambios avisan', () => {
    const cambios = [];
    const s = crearSeleccion({ ids: () => vista, alCambiar: e => cambios.push(e.n) });
    expect(s.tecla('todo', null)).toBe(true);
    expect(s.n()).toBe(5);
    expect(s.tecla('limpiar', null)).toBe(true);
    expect(s.n()).toBe(0);
    expect(cambios).toEqual([5, 0]);
  });
  test('Esc sin nada elegido, o X sin foco en una fila, no hace nada (la tecla sigue su camino)', () => {
    const s = crearSeleccion({ ids: () => vista });
    expect(s.tecla('limpiar', null)).toBe(false);
    expect(s.tecla('alternar', null)).toBe(false);
  });
  test('marcar varios (la página) y fijar desde afuera', () => {
    const s = crearSeleccion({ ids: () => vista });
    s.marcar(['a', 'b'], true);
    expect(s.tiene('a')).toBe(true);
    s.marcar(['a'], false);
    expect([...s.sel()]).toEqual(['b']);
    s.fijar(['z']);
    expect([...s.sel()]).toEqual(['z']);
  });
});
