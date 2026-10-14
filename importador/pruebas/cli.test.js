import { describe, test, expect } from 'vitest';
import { parsearArgs, lineasInforme, lineasVerificacion, revisarDondeCorre } from '../cli.js';

describe('parsearArgs', () => {
  test('sin argumentos escribe de verdad, desde la raíz del repo', () => {
    expect(parsearArgs([])).toEqual({ dryRun: false, raiz: '..' });
  });

  test('--dry-run no escribe', () => {
    expect(parsearArgs(['--dry-run']).dryRun).toBe(true);
  });

  test('--raiz cambia de dónde salen los datos', () => {
    expect(parsearArgs(['--raiz=/tmp/radar']).raiz).toBe('/tmp/radar');
  });

  test('un argumento que no existe corta la corrida', () => {
    expect(() => parsearArgs(['--borrar-todo'])).toThrow(/--borrar-todo/);
  });
});

describe('lineasInforme', () => {
  const informe = {
    personas: { nuevas: 4, actualizadas: 1, iguales: 2, total: 7 },
    cuentas: { nuevas: 0, actualizadas: 0, iguales: 5, total: 5 },
  };

  test('una línea por tabla, con los cuatro números', () => {
    const l = lineasInforme(informe);
    expect(l[0]).toMatch(/personas/);
    expect(l[0]).toMatch(/4/);
    expect(l).toHaveLength(3); // dos tablas y el total
  });

  test('cierra con el total de cambios', () => {
    expect(lineasInforme(informe).at(-1)).toMatch(/5 cambios/);
  });

  test('avisa cuando fue un ensayo', () => {
    expect(lineasInforme(informe, { dryRun: true }).at(-1)).toMatch(/ensayo|no se escribió/i);
  });

  test('en los logs solo salen nombres de tabla y números', () => {
    for (const linea of lineasInforme(informe)) {
      expect(linea).toMatch(/^[a-z_áéíóúñ0-9 :·,.()—-]+$/i);
    }
  });
});

describe('lineasVerificacion', () => {
  test('marca la tabla que no cuadra', () => {
    const l = lineasVerificacion({ personas: { json: 5, base: 4 }, cuentas: { json: 5, base: 5 } });
    expect(l.find(x => x.includes('personas'))).toMatch(/5.*4/);
    expect(l.find(x => x.includes('personas'))).toMatch(/✗|no cuadra/);
    expect(l.find(x => x.includes('cuentas'))).not.toMatch(/✗/);
  });
});

describe('revisarDondeCorre', () => {
  test('en el computador de alguien del equipo escribe sin problema', () => {
    expect(() => revisarDondeCorre({}, { dryRun: false })).not.toThrow();
  });

  test('en CI no escribe: la clave secreta no va a un PR', () => {
    expect(() => revisarDondeCorre({ CI: 'true' }, { dryRun: false })).toThrow(/CI/);
  });

  test('en CI sí deja hacer un ensayo', () => {
    expect(() => revisarDondeCorre({ CI: 'true' }, { dryRun: true })).not.toThrow();
  });
});
