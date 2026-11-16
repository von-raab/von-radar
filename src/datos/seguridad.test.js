// S76: lo de seguridad de config_equipo (exigir el código a los admins, horas de inactividad), con su respaldo.
import { describe, test, expect } from 'vitest';
import { seguridadDe } from './seguridad.js';

describe('seguridadDe', () => {
  test('la fila tal cual', () => {
    expect(seguridadDe({ exigir_codigo_admins: false, inactividad_horas: 8 })).toEqual({ exigir: false, horas: 8 });
  });
  test('sin fila (o sin las columnas, antes de la migración): se exige el código y 12 horas', () => {
    expect(seguridadDe(null)).toEqual({ exigir: true, horas: 12 });
    expect(seguridadDe({})).toEqual({ exigir: true, horas: 12 });
  });
  test('horas fuera de rango quedan dentro', () => {
    expect(seguridadDe({ exigir_codigo_admins: true, inactividad_horas: 999 })).toEqual({ exigir: true, horas: 72 });
  });
});
