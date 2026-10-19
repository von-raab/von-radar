import { describe, test, expect } from 'vitest';
import { emailDeUsuario, DOMINIO } from './usuario.js';

describe('emailDeUsuario', () => {
  test('un usuario sin @ se completa con el dominio del equipo', () => {
    expect(emailDeUsuario('admin')).toBe(`admin@${DOMINIO}`);
    expect(emailDeUsuario('maria.perez')).toBe('maria.perez@vonraab.com');
  });
  test('un correo completo se usa tal cual', () => {
    expect(emailDeUsuario('alguien@vonraab.com')).toBe('alguien@vonraab.com');
  });
  test('ignora mayúsculas y espacios alrededor', () => {
    expect(emailDeUsuario('  Admin ')).toBe('admin@vonraab.com');
    expect(emailDeUsuario(' Alguien@VonRaab.com ')).toBe('alguien@vonraab.com');
  });
  test('vacío o nulo da cadena vacía', () => {
    expect(emailDeUsuario('')).toBe('');
    expect(emailDeUsuario('   ')).toBe('');
    expect(emailDeUsuario(null)).toBe('');
  });
});
