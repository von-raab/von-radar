// S53 · Enlaces públicos: la ruta /p/<tipo>/<token>, el link que se comparte y el estado que ve quien lo abre.
import { describe, test, expect } from 'vitest';
import {
  TIPOS_ENLACE, RUTA_DE_TIPO, leerRutaPublica, urlEnlace, estadoPublico, venceTexto, esTokenValido, filasEnlaces,
  confirmarRevocar,
} from './enlaces.js';

// Un token sintético con la forma real: 32 bytes en base64url = 43 caracteres.
const TOKEN = 'A'.repeat(21) + '-_' + 'z9'.repeat(10);

describe('esTokenValido', () => {
  test('acepta 43 caracteres base64url, nada más', () => {
    expect(TOKEN).toHaveLength(43);
    expect(esTokenValido(TOKEN)).toBe(true);
    expect(esTokenValido(TOKEN.slice(1))).toBe(false);
    expect(esTokenValido(TOKEN + 'A')).toBe(false);
    expect(esTokenValido(TOKEN.slice(1) + '=')).toBe(false);
    expect(esTokenValido(TOKEN.slice(1) + '+')).toBe(false);
    expect(esTokenValido('')).toBe(false);
    expect(esTokenValido(null)).toBe(false);
  });
});

describe('leerRutaPublica', () => {
  test('lee el tipo de la base y el token de /p/<ruta>/<token>', () => {
    expect(leerRutaPublica(`/p/lista/${TOKEN}`)).toEqual({ tipo: 'lista', token: TOKEN });
    expect(leerRutaPublica(`/p/form/${TOKEN}`)).toEqual({ tipo: 'formulario', token: TOKEN });
    expect(leerRutaPublica(`/p/reporte/${TOKEN}/`)).toEqual({ tipo: 'reporte', token: TOKEN });
  });
  test('una ruta rara, un tipo que no existe o un token mal formado no es enlace', () => {
    expect(leerRutaPublica('/')).toBeNull();
    expect(leerRutaPublica('/p/lista')).toBeNull();
    expect(leerRutaPublica(`/p/otra/${TOKEN}`)).toBeNull();
    expect(leerRutaPublica(`/p/formulario/${TOKEN}`)).toBeNull();
    expect(leerRutaPublica('/p/lista/corto')).toBeNull();
    expect(leerRutaPublica(`/x/lista/${TOKEN}`)).toBeNull();
    expect(leerRutaPublica(`/p/lista/${TOKEN}/mas`)).toBeNull();
  });
});

describe('urlEnlace', () => {
  test('arma el link que se comparte, con la ruta corta de cada tipo', () => {
    expect(urlEnlace('https://von-radar.vercel.app', 'lista', TOKEN)).toBe(`https://von-radar.vercel.app/p/lista/${TOKEN}`);
    expect(urlEnlace('http://127.0.0.1:4173/', 'formulario', TOKEN)).toBe(`http://127.0.0.1:4173/p/form/${TOKEN}`);
    expect(urlEnlace('https://x.example', 'reporte', TOKEN)).toBe(`https://x.example/p/reporte/${TOKEN}`);
  });
  test('ida y vuelta con leerRutaPublica para cada tipo', () => {
    for (const tipo of TIPOS_ENLACE) {
      expect(leerRutaPublica(new URL(urlEnlace('https://x.example', tipo, TOKEN)).pathname)).toEqual({ tipo, token: TOKEN });
    }
    expect(Object.keys(RUTA_DE_TIPO).sort()).toEqual([...TIPOS_ENLACE].sort());
  });
  test('un tipo desconocido no arma link', () => {
    expect(() => urlEnlace('https://x.example', 'otro', TOKEN)).toThrow();
  });
});

describe('estadoPublico', () => {
  test('válido: lo que responde la RPC', () => {
    expect(estadoPublico({ tipo: 'lista', valido: true, vence: '2026-12-05T12:00:00Z', motivo: null }))
      .toEqual({ estado: 'valido', tipo: 'lista', vence: '2026-12-05T12:00:00Z' });
  });
  test('vencido, revocado y agotado tienen su estado; lo demás es no válido', () => {
    expect(estadoPublico({ valido: false, motivo: 'vencido' }).estado).toBe('vencido');
    expect(estadoPublico({ valido: false, motivo: 'revocado' }).estado).toBe('revocado');
    expect(estadoPublico({ valido: false, motivo: 'agotado' }).estado).toBe('agotado');
    expect(estadoPublico({ valido: false, motivo: 'no_existe' }).estado).toBe('no_valido');
    expect(estadoPublico({ valido: false, motivo: 'raro' }).estado).toBe('no_valido');
    expect(estadoPublico(null).estado).toBe('no_valido');
    expect(estadoPublico(undefined).estado).toBe('no_valido');
  });
  test('un "valido" que no es true no cuenta', () => {
    expect(estadoPublico({ tipo: 'lista', valido: 'true', motivo: null }).estado).toBe('no_valido');
  });
});

describe('venceTexto', () => {
  const AHORA = new Date('2026-11-05T12:00:00Z');
  test('dice cuánto falta, en días', () => {
    expect(venceTexto('2026-12-05T12:00:00Z', AHORA)).toBe('Vence en 30 días');
    expect(venceTexto('2026-11-06T12:00:00Z', AHORA)).toBe('Vence mañana');
    expect(venceTexto('2026-11-05T18:00:00Z', AHORA)).toBe('Vence hoy');
  });
  test('un enlace recién creado dice 30 días, aunque hayan pasado unos segundos', () => {
    expect(venceTexto('2026-12-05T11:59:57Z', AHORA)).toBe('Vence en 30 días');
    expect(venceTexto('2026-11-06T11:59:00Z', AHORA)).toBe('Vence mañana');
  });
  test('vencido, revocado o sin fecha', () => {
    expect(venceTexto('2026-11-01T12:00:00Z', AHORA)).toBe('Venció');
    expect(venceTexto('2026-12-05T12:00:00Z', AHORA, { revocado: true })).toBe('Desactivado');
    expect(venceTexto(null, AHORA)).toBe('');
    expect(venceTexto('no es fecha', AHORA)).toBe('');
  });
});

describe('filasEnlaces', () => {
  const AHORA = new Date('2026-11-05T12:00:00Z');
  const e = (id, extra = {}) => ({ id, expira_en: '2026-12-05T12:00:00Z', revocado_en: null, usos: 0, max_usos: null,
    created_at: '2026-11-05T11:00:00Z', ...extra });
  test('activos primero, cada uno con su vencimiento; los demás dicen por qué no sirven', () => {
    const filas = filasEnlaces([
      e(1, { revocado_en: '2026-11-05T11:30:00Z' }),
      e(2),
      e(3, { expira_en: '2026-11-01T12:00:00Z', created_at: '2026-10-20T12:00:00Z' }),
      e(4, { usos: 3, max_usos: 3 }),
      e(5, { expira_en: '2026-11-06T12:00:00Z' }),
    ], AHORA);
    expect(filas.map(f => [f.id, f.activo, f.estado])).toEqual([
      [2, true, 'Vence en 30 días'], [5, true, 'Vence mañana'],
      [1, false, 'Desactivado'], [3, false, 'Venció'], [4, false, 'Ya se usó'],
    ]);
  });
  test('sin enlaces, lista vacía', () => {
    expect(filasEnlaces([], AHORA)).toEqual([]);
    expect(filasEnlaces(null, AHORA)).toEqual([]);
  });
});

// S66 (U20): desactivar un enlace no tiene vuelta atrás. El segundo toque dice qué hace y la consecuencia, con quién
// deja de poder abrirlo según el tipo.
describe('confirmarRevocar', () => {
  test('el botón dice la acción y la consecuencia nombra a quien lo recibió', () => {
    expect(confirmarRevocar('lista')).toEqual({
      boton: 'Sí, desactivar el enlace',
      consecuencia: 'El cliente ya no podrá abrirlo; no se puede deshacer.',
    });
    expect(confirmarRevocar('reporte').consecuencia).toBe('El cliente ya no podrá abrirlo; no se puede deshacer.');
    expect(confirmarRevocar('formulario').consecuencia).toBe('El creador ya no podrá abrirlo; no se puede deshacer.');
  });
  test('un tipo desconocido no deja la frase a medias', () => {
    expect(confirmarRevocar('otro').consecuencia).toBe('Quien lo tenga ya no podrá abrirlo; no se puede deshacer.');
  });
});
