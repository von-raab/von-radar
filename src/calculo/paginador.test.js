// El paginador de Creadores: qué números de página se muestran (la primera, la última, las vecinas de la actual y, cerca
// de una punta, las tres siguientes), sin pasarse de las que hay.
import { describe, test, expect } from 'vitest';
import { paginasAMostrar } from './paginador.js';

describe('paginasAMostrar', () => {
  test('al principio: 1 a 4 y la última', () => {
    expect(paginasAMostrar(1, 20)).toEqual([1, 2, 3, 4, 20]);
  });
  test('al medio: la primera, la actual con sus vecinas y la última', () => {
    expect(paginasAMostrar(10, 20)).toEqual([1, 9, 10, 11, 20]);
  });
  test('al final: la primera y las cuatro últimas', () => {
    expect(paginasAMostrar(20, 20)).toEqual([1, 17, 18, 19, 20]);
  });
  test('con pocas páginas no inventa ni repite', () => {
    expect(paginasAMostrar(1, 2)).toEqual([1, 2]);
    expect(paginasAMostrar(2, 3)).toEqual([1, 2, 3]);
  });
});
