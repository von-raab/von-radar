// S91 · Los recientes: las últimas 10 fichas abiertas en este aparato, de la persona que entró.
import { describe, test, expect } from 'vitest';
import { sumarReciente, recientesDe, TOPE_RECIENTES } from './recientes.js';

const f = (tipo, ref) => ({ tipo, ref });

describe('sumarReciente', () => {
  test('el último va primero', () => {
    expect(sumarReciente([f('persona', 'a')], f('campana', 'c'))).toEqual([f('campana', 'c'), f('persona', 'a')]);
  });
  test('sin repetidos: abrir otra vez la misma la sube', () => {
    const l = [f('persona', 'a'), f('persona', 'b'), f('campana', 'a')];
    expect(sumarReciente(l, f('persona', 'b'))).toEqual([f('persona', 'b'), f('persona', 'a'), f('campana', 'a')]);
  });
  test('el mismo id en otro tipo no es repetido; un id numérico se guarda como texto', () => {
    expect(sumarReciente([f('persona', '7')], { tipo: 'propuesta', ref: 7 })).toEqual([f('propuesta', '7'), f('persona', '7')]);
    expect(sumarReciente([f('propuesta', '7')], { tipo: 'propuesta', ref: 7 })).toEqual([f('propuesta', '7')]);
  });
  test('hasta el tope (10 por defecto)', () => {
    let l = [];
    for (let i = 0; i < 15; i++) l = sumarReciente(l, f('persona', 'p' + i));
    expect(TOPE_RECIENTES).toBe(10);
    expect(l).toHaveLength(10);
    expect(l[0].ref).toBe('p14');
    expect(sumarReciente(l, f('persona', 'x'), 3)).toHaveLength(3);
  });
  test('no cambia la lista que recibe', () => {
    const l = [f('persona', 'a')];
    sumarReciente(l, f('persona', 'b'));
    expect(l).toEqual([f('persona', 'a')]);
  });
  test('lo que no es una ficha no entra', () => {
    expect(sumarReciente([], { tipo: 'cliente', ref: 'x' })).toEqual([]);
    expect(sumarReciente([], { tipo: 'persona', ref: '' })).toEqual([]);
  });
});

describe('recientesDe', () => {
  test('la lista guardada de quien entró', () => {
    expect(recientesDe({ uid: 'u1', lista: [f('persona', 'a')] }, 'u1')).toEqual([f('persona', 'a')]);
  });
  test('si es de otra persona en el mismo navegador, vacía', () => {
    expect(recientesDe({ uid: 'u1', lista: [f('persona', 'a')] }, 'u2')).toEqual([]);
  });
  test('nada guardado, o algo roto: vacía; y se queda solo con lo que es una ficha', () => {
    expect(recientesDe(null, 'u1')).toEqual([]);
    expect(recientesDe('basura', 'u1')).toEqual([]);
    expect(recientesDe({ uid: 'u1', lista: 'x' }, 'u1')).toEqual([]);
    expect(recientesDe({ uid: 'u1', lista: [f('persona', 'a'), { tipo: 'x', ref: 'b' }, null, f('campana', 'c')] }, 'u1'))
      .toEqual([f('persona', 'a'), f('campana', 'c')]);
  });
  test('sin uid de quien entró, vacía', () => {
    expect(recientesDe({ uid: 'u1', lista: [f('persona', 'a')] }, '')).toEqual([]);
  });
});
