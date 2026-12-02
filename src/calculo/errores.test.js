import { describe, it, expect } from 'vitest';
import { limpiarMensaje, limpiarArchivo, armarError, crearTope, agruparErrores, MENSAJE_MAX, TOPE_SESION } from './errores.js';

describe('limpiarMensaje', () => {
  it('deja pasar un mensaje técnico tal cual', () => {
    expect(limpiarMensaje("TypeError: Cannot read properties of undefined (reading 'x')"))
      .toBe("TypeError: Cannot read properties of undefined (reading 'x')");
  });

  it('quita los correos', () => {
    expect(limpiarMensaje('No encontré a ficticio.uno@example.com en la lista')).toBe('No encontré a [correo] en la lista');
  });

  it('quita los RUT, con y sin puntos', () => {
    expect(limpiarMensaje('RUT 12.345.678-5 inválido')).toBe('RUT [rut] inválido');
    expect(limpiarMensaje('RUT 12345678-K inválido')).toBe('RUT [rut] inválido');
    expect(limpiarMensaje('rut 12.345.678-k')).toBe('rut [rut]');
  });

  it('quita los números de 6 dígitos o más, pero no los cortos', () => {
    expect(limpiarMensaje('teléfono 987654321 y fila 12345')).toBe('teléfono [número] y fila 12345');
    expect(limpiarMensaje('id 123456')).toBe('id [número]');
  });

  it('a una URL con parámetros le quita los parámetros y el fragmento', () => {
    expect(limpiarMensaje('falló https://radar.example.com/rest/v1/personas?usuario=eq.alguien&x=1 con 400'))
      .toBe('falló https://radar.example.com/rest/v1/personas?… con 400');
    expect(limpiarMensaje('ver https://radar.example.com/a#access_token=abc')).toBe('ver https://radar.example.com/a#…');
    expect(limpiarMensaje('ver https://radar.example.com/assets/main.js')).toBe('ver https://radar.example.com/assets/main.js');
  });

  it('quita los valores que la base repite en sus errores, como Key (columna)=(valor)', () => {
    expect(limpiarMensaje('duplicate key value violates unique constraint "x". Key (usuario_norm)=(alguien) already exists'))
      .toBe('duplicate key value violates unique constraint "x". Key (usuario_norm)=(…) already exists');
  });

  it('quita los teléfonos con separadores (espacios, puntos, guiones o paréntesis)', () => {
    expect(limpiarMensaje('llamar al +56 9 1234 5678 hoy')).toBe('llamar al [teléfono] hoy');
    expect(limpiarMensaje('fono +56-9-8765-4321')).toBe('fono [teléfono]');
    expect(limpiarMensaje('fijo (2) 2345 6789.')).toBe('fijo [teléfono].');
    expect(limpiarMensaje('cel 9 8765 4321')).toBe('cel [teléfono]');
  });

  it('también tapa el teléfono seguido de dos puntos, de una letra, o separado con otros espacios (H-seg 12)', () => {
    expect(limpiarMensaje('Error +56 9 1234 5678: duplicado')).toBe('Error [teléfono]: duplicado');
    expect(limpiarMensaje('Error 9 1234 5678: duplicado')).toBe('Error [teléfono]: duplicado');
    expect(limpiarMensaje('fono +56-9-8765-4321: ocupado')).toBe('fono [teléfono]: ocupado');
    expect(limpiarMensaje('fijo 2 2345 6789: ocupado')).toBe('fijo [teléfono]: ocupado');
    expect(limpiarMensaje('tel +56 9 1234 5678abc')).toBe('tel [teléfono]abc');
    expect(limpiarMensaje('tel +56\u00a09\u00a01234\u00a05678 hoy')).toBe('tel [teléfono] hoy');   // espacio no separable
    expect(limpiarMensaje('tel +56\u202f9\u202f1234\u202f5678 hoy')).toBe('tel [teléfono] hoy');   // espacio fino
    expect(limpiarMensaje('tel +56\t9\t1234\t5678 hoy')).toBe('tel [teléfono] hoy');
    expect(limpiarMensaje('tel +56  9  1234  5678 hoy')).toBe('tel [teléfono] hoy');
  });

  it('no confunde con teléfonos las fechas, horas, versiones ni los números cortos', () => {
    expect(limpiarMensaje('vence el 2026-11-09 a las 12:30')).toBe('vence el 2026-11-09 a las 12:30');
    expect(limpiarMensaje('versión 1.2.3, línea 120 col 45')).toBe('versión 1.2.3, línea 120 col 45');
    expect(limpiarMensaje('error 404 en 3 filas')).toBe('error 404 en 3 filas');
  });

  it('quita los tokens base64url de 43 caracteres, también dentro de la ruta de una URL', () => {
    const token = 'Ab3_dE-fGh1jKlMnOpQrStUvWxYz0123456789abcde'; // inventado (gitleaks:allow)
    expect(token).toHaveLength(43);
    expect(limpiarMensaje(`falló https://radar.example.com/p/lista/${token} con 404`))
      .toBe('falló https://radar.example.com/p/lista/[token] con 404');
    expect(limpiarMensaje(`token ${token}`)).toBe('token [token]');
    expect(limpiarMensaje(`otro largo ${token}x`)).not.toContain('[token]');
  });

  it('junta los espacios, recorta los extremos y corta en el máximo', () => {
    expect(limpiarMensaje('  uno \n\n  dos\t ')).toBe('uno dos');
    const largo = limpiarMensaje('x'.repeat(2000));
    expect(largo.length).toBe(MENSAJE_MAX);
    expect(largo.endsWith('…')).toBe(true);
  });

  it('acepta cualquier cosa sin lanzar', () => {
    expect(limpiarMensaje(undefined)).toBe('');
    expect(limpiarMensaje(null)).toBe('');
    expect(limpiarMensaje(42)).toBe('42');
    expect(limpiarMensaje({ toString: () => { throw new Error('no'); } })).toBe('');
  });
});

describe('limpiarArchivo', () => {
  it('deja solo la ruta del script, sin dominio ni parámetros', () => {
    expect(limpiarArchivo('https://radar.example.com/assets/main-abc123.js?v=2#x')).toBe('/assets/main-abc123.js');
  });
  it('sin archivo (o algo raro) da null', () => {
    expect(limpiarArchivo('')).toBeNull();
    expect(limpiarArchivo(undefined)).toBeNull();
  });
  it('limpia también lo que no es URL y lo corta', () => {
    expect(limpiarArchivo('main.js?correo=ficticio@example.com')).toBe('main.js');
    expect(limpiarArchivo('/' + 'a'.repeat(400)).length).toBeLessThanOrEqual(200);
  });
});

describe('armarError', () => {
  const base = { mensaje: 'Error: falla con 123456789', archivo: 'https://radar.example.com/assets/x.js?a=1', linea: 12,
    vista: 'busca', version: '1.0-b', navegador: 'Mozilla/5.0 (Macintosh) Chrome/130' };

  it('arma la fila limpia, con solo las columnas que acepta la base', () => {
    expect(armarError(base)).toEqual({ mensaje: 'Error: falla con [número]', archivo: '/assets/x.js', linea: 12,
      vista: 'busca', version: '1.0-b', navegador: 'Mozilla/5.0 (Macintosh) Chrome/130' });
  });

  it('sin mensaje no hay fila', () => {
    expect(armarError({ ...base, mensaje: '   ' })).toBeNull();
  });

  it('descarta la línea, la vista y la versión que no tienen la forma esperada', () => {
    const f = armarError({ ...base, linea: -3, vista: 'Una vista con espacios', version: 'x'.repeat(50) });
    expect(f).toMatchObject({ linea: null, vista: null, version: null });
    expect(armarError({ ...base, linea: 1.5 }).linea).toBeNull();
  });

  it('corta el navegador en 200 caracteres', () => {
    expect(armarError({ ...base, navegador: 'n'.repeat(500) }).navegador.length).toBe(200);
  });
});

describe('crearTope', () => {
  it('no deja pasar el mismo mensaje dos veces', () => {
    const admite = crearTope();
    expect(admite('a')).toBe(true);
    expect(admite('a')).toBe(false);
    expect(admite('b')).toBe(true);
  });

  it('corta en el máximo por sesión', () => {
    const admite = crearTope({ max: 3 });
    expect(['1', '2', '3', '4', '5'].map(admite)).toEqual([true, true, true, false, false]);
  });

  it('el máximo por defecto es 20', () => {
    const admite = crearTope();
    const pasan = Array.from({ length: 30 }, (_, i) => admite('m' + i)).filter(Boolean).length;
    expect(pasan).toBe(TOPE_SESION);
    expect(TOPE_SESION).toBe(20);
  });
});

describe('agruparErrores', () => {
  const f = (mensaje, creado, vista = 'home', version = '1.0-b') => ({ mensaje, creado, vista, version });

  it('agrupa por mensaje, con conteo, vistas, versiones y el último', () => {
    const g = agruparErrores([
      f('A', '2026-11-01T10:00:00Z', 'home'), f('B', '2026-11-02T10:00:00Z', 'busca'),
      f('A', '2026-11-03T10:00:00Z', 'busca', '1.0-a'), f('A', '2026-11-02T10:00:00Z', 'home'),
    ]);
    expect(g).toEqual([
      { mensaje: 'A', n: 3, vistas: ['busca', 'home'], versiones: ['1.0-a', '1.0-b'], ultimo: '2026-11-03T10:00:00Z' },
      { mensaje: 'B', n: 1, vistas: ['busca'], versiones: ['1.0-b'], ultimo: '2026-11-02T10:00:00Z' },
    ]);
  });

  it('con el mismo conteo, primero el más reciente; sin vista ni versión no suma vacíos', () => {
    const g = agruparErrores([f('viejo', '2026-11-01T00:00:00Z', null, null), f('nuevo', '2026-11-02T00:00:00Z')]);
    expect(g.map(x => x.mensaje)).toEqual(['nuevo', 'viejo']);
    expect(g[1]).toMatchObject({ vistas: [], versiones: [] });
  });

  it('sin filas, lista vacía', () => {
    expect(agruparErrores([])).toEqual([]);
  });
});
