// S59: lo puro de la sección Usuarios de Ajustes (B): validar el alta antes de llamar a la función y decir el último acceso.
import { describe, test, expect } from 'vitest';
import { validarAlta, ultimoAccesoTxt, CLAVE_MINIMA } from './usuarios.js';

describe('validarAlta', () => {
  test('un alta completa no tiene problemas', () => {
    expect(validarAlta({ usuario: 'prueba.nueva', clave: 'abc123', rol: 'equipo' })).toBeNull();
  });
  test('dice qué campo falla primero, en el orden del formulario', () => {
    expect(validarAlta({ usuario: '', clave: '', rol: 'equipo' })).toEqual({ campo: 'usuario', mensaje: 'Escribe el usuario.' });
    expect(validarAlta({ usuario: 'ana', clave: 'abc', rol: 'equipo' }))
      .toEqual({ campo: 'clave', mensaje: `La clave tiene que tener al menos ${CLAVE_MINIMA} caracteres.` });
    expect(validarAlta({ usuario: 'ana', clave: 'abcdef', rol: 'x' })?.campo).toBe('rol');
  });
});

describe('ultimoAccesoTxt', () => {
  const ahora = new Date('2026-11-05T15:00:00-03:00');
  test('sin acceso: "Nunca entró"', () => {
    expect(ultimoAccesoTxt(null, ahora)).toBe('Nunca entró');
  });
  test('hoy y ayer, con la hora', () => {
    expect(ultimoAccesoTxt('2026-11-05T12:30:00-03:00', ahora)).toMatch(/^Hoy, \d{2}:\d{2}$/);
    expect(ultimoAccesoTxt('2026-11-04T09:05:00-03:00', ahora)).toMatch(/^Ayer, \d{2}:\d{2}$/);
  });
  test('antes, la fecha corta', () => {
    expect(ultimoAccesoTxt('2026-10-20T09:05:00-03:00', ahora)).toMatch(/20/);
    expect(ultimoAccesoTxt('2026-10-20T09:05:00-03:00', ahora)).not.toMatch(/Hoy|Ayer/);
  });
});
