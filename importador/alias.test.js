import { describe, test, expect } from 'vitest';
import { reconocerAlias } from './alias.js';

const cuenta = (red, norm, extra = {}) => ({ persona_id: 'p1', red, usuario: norm, usuario_norm: norm, link: null, extra });

describe('reconocerAlias', () => {
  test('una fila con el handle viejo pasa a ser la cuenta corregida, con su usuario, link y alias', () => {
    const base = [{ ...cuenta('INSTA', 'nuevo', { alias: ['viejo'] }), usuario: 'Nuevo', link: 'https://example.com/nuevo' }];
    const [f] = reconocerAlias([cuenta('INSTA', 'viejo', { sc: 1 })], base);
    expect(f).toMatchObject({ usuario: 'Nuevo', usuario_norm: 'nuevo', link: 'https://example.com/nuevo',
      extra: { sc: 1, alias: ['viejo'] } });
  });

  test('si el JSON ya trae el handle nuevo, el viejo no se toma por alias (no quedan dos filas iguales)', () => {
    const base = [cuenta('INSTA', 'nuevo', { alias: ['viejo'] })];
    const filas = reconocerAlias([cuenta('INSTA', 'viejo'), cuenta('INSTA', 'nuevo')], base);
    expect(filas.map(f => f.usuario_norm)).toEqual(['viejo', 'nuevo']);
  });

  test('una cuenta sin alias en la base queda igual', () => {
    const fila = cuenta('TIK_TOK', 'x');
    expect(reconocerAlias([fila], [cuenta('TIK_TOK', 'x')])[0]).toBe(fila);
  });
});
