// S51 · La lógica de la vigilancia de producción (scripts/vigia.js): qué pedidos se cortan para no escribir nada,
// cómo se limpia un mensaje antes de que salga del navegador y el texto del issue. Todo sintético.
import { describe, expect, test } from 'vitest';
import {
  UMBRAL_ERRORES, contarErrores, cuerpoErrores, esEscritura, hayQueAvisar, limpiarTexto, resumenIssue, secretosFaltantes,
} from './vigia.js';

const SB = 'https://abc.supabase.co';

describe('esEscritura', () => {
  test('las lecturas pasan', () => {
    expect(esEscritura('GET', `${SB}/rest/v1/personas?select=id`)).toBe(false);
    expect(esEscritura('HEAD', `${SB}/rest/v1/personas`)).toBe(false);
    expect(esEscritura('OPTIONS', `${SB}/rest/v1/actividad`)).toBe(false);
  });

  test('entrar y renovar la sesión, y firmar las URLs de las fotos, no escriben datos del Radar', () => {
    expect(esEscritura('POST', `${SB}/auth/v1/token?grant_type=password`)).toBe(false);
    expect(esEscritura('POST', `${SB}/auth/v1/token?grant_type=refresh_token`)).toBe(false);
    expect(esEscritura('POST', `${SB}/storage/v1/object/sign/fotos`)).toBe(false);
  });

  test('todo lo demás que no sea leer se corta: tablas, Storage y cambios de la cuenta', () => {
    expect(esEscritura('POST', `${SB}/rest/v1/actividad`)).toBe(true);
    expect(esEscritura('PATCH', `${SB}/rest/v1/personas?id=eq.x`)).toBe(true);
    expect(esEscritura('DELETE', `${SB}/rest/v1/propuestas?id=eq.x`)).toBe(true);
    expect(esEscritura('POST', `${SB}/storage/v1/object/fotos/x.webp`)).toBe(true);
    expect(esEscritura('PUT', `${SB}/auth/v1/user`)).toBe(true);
    expect(esEscritura('post', 'https://von-radar.vercel.app/algo')).toBe(true);
  });
});

describe('limpiarTexto', () => {
  test('quita correos, RUT, números largos y claves', () => {
    const t = limpiarTexto('falló ana.perez@correo.cl 12.345.678-5 tel 56912345678 '
      + 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.firma sb_publishable_abcDEF123');
    expect(t).not.toMatch(/ana|12\.345|56912345678|eyJ|abcDEF/);
    expect(t).toContain('[correo]');
    expect(t).toContain('[número]');
    expect(t).toContain('[clave]');
  });

  test('las URLs quedan sin la consulta (puede traer nombres o ids)', () => {
    expect(limpiarTexto('GET https://abc.supabase.co/rest/v1/personas?usuario=eq.alguien 500'))
      .toBe('GET https://abc.supabase.co/rest/v1/personas?… 500');
  });

  test('recorta a 200 caracteres y aguanta lo que no es texto', () => {
    expect(limpiarTexto('x'.repeat(500))).toHaveLength(200);
    expect(limpiarTexto(undefined)).toBe('');
    expect(limpiarTexto(42)).toBe('42');
  });
});

describe('resumenIssue', () => {
  test('lista los fallos agrupados, sin repetir, con el enlace a la corrida', () => {
    const cuerpo = resumenIssue({
      fallos: [
        { tipo: 'vista', vista: 'Campañas', detalle: 'no cargó en 30 s' },
        { tipo: 'consola', vista: 'Home', detalle: 'TypeError: x is undefined' },
        { tipo: 'consola', vista: 'Home', detalle: 'TypeError: x is undefined' },
        { tipo: 'csp', vista: 'Reportes', detalle: 'img-src https://otro.example/x.png' },
      ],
      enlace: 'https://github.com/o/r/actions/runs/1',
      fecha: '2026-11-03',
    });
    expect(cuerpo).toContain('2026-11-03');
    expect(cuerpo).toContain('https://github.com/o/r/actions/runs/1');
    expect(cuerpo).toContain('**Campañas** · vista: no cargó en 30 s');
    expect(cuerpo.match(/TypeError/g)).toHaveLength(1);
    expect(cuerpo).toContain('**Reportes** · CSP: img-src https://otro.example/x.png');
  });

  test('los detalles se limpian también acá', () => {
    const cuerpo = resumenIssue({ fallos: [{ tipo: 'consola', vista: 'Home', detalle: 'de ana@correo.cl' }],
      enlace: 'e', fecha: 'f' });
    expect(cuerpo).not.toContain('ana@correo.cl');
  });

  test('a lo más 20 fallos, y avisa cuántos quedaron fuera', () => {
    const fallos = Array.from({ length: 25 }, (_, i) => ({ tipo: 'consola', vista: 'Home', detalle: `error ${'a'.repeat(i + 1)}` }));
    const cuerpo = resumenIssue({ fallos, enlace: 'e', fecha: 'f' });
    expect(cuerpo.match(/^- /gm)).toHaveLength(20);
    expect(cuerpo).toContain('5 más');
  });

  test('sin resultado (la prueba se cayó antes de terminar) lo dice y manda al log', () => {
    const cuerpo = resumenIssue({ fallos: null, enlace: 'https://x/runs/2', fecha: 'f' });
    expect(cuerpo).toContain('no terminó');
    expect(cuerpo).toContain('https://x/runs/2');
  });
});

describe('secretosFaltantes', () => {
  test('devuelve los nombres vacíos o ausentes, en orden', () => {
    expect(secretosFaltantes({ A: 'x', B: '', D: '  ' }, ['A', 'B', 'C', 'D'])).toEqual(['B', 'C', 'D']);
    expect(secretosFaltantes({ A: 'x' }, ['A'])).toEqual([]);
  });
});

// S69 · errores_cliente desde la vigía: entra con el usuario vigía y pide solo el conteo de las últimas 24 h.
describe('contarErrores', () => {
  const respuesta = (status, cuerpo) => ({ ok: status < 300, status, json: async () => cuerpo });

  test('entra con la sesión del usuario vigía y pide solo el conteo por la RPC errores_recientes', async () => {
    const pedidos = [];
    const fetch = async (url, opciones) => {
      pedidos.push({ url, opciones });
      return pedidos.length === 1 ? respuesta(200, { access_token: 'tok-sintetico' }) : respuesta(200, 23);
    };
    const n = await contarErrores({ url: `${SB}/`, clave: 'pub', usuario: 'vigia@example.com', contrasena: 'x', fetch });
    expect(n).toBe(23);
    expect(pedidos[0].url).toBe(`${SB}/auth/v1/token?grant_type=password`);
    expect(pedidos[0].opciones.method).toBe('POST');
    expect(pedidos[1].url).toBe(`${SB}/rest/v1/rpc/errores_recientes`);
    expect(pedidos[1].opciones.method).toBe('POST');
    expect(pedidos[1].opciones.headers.Authorization).toBe('Bearer tok-sintetico');
    expect(pedidos[1].opciones.headers.apikey).toBe('pub');
  });

  test('si no entra o la RPC falla, lanza un error sin la respuesta ni la clave', async () => {
    const noEntra = async () => respuesta(400, { error: 'invalid_grant', msg: 'vigia@example.com' });
    await expect(contarErrores({ url: SB, clave: 'pub', usuario: 'u', contrasena: 'secreta', fetch: noEntra }))
      .rejects.toThrow(/HTTP 400/);
    let i = 0;
    const rpcFalla = async () => (i++ === 0 ? respuesta(200, { access_token: 't' }) : respuesta(404, { message: 'x' }));
    const error = await contarErrores({ url: SB, clave: 'pub', usuario: 'u', contrasena: 'secreta', fetch: rpcFalla })
      .catch((e) => e);
    expect(error.message).toMatch(/errores_recientes.*HTTP 404/);
    expect(error.message).not.toMatch(/secreta|pub/);
  });

  test('una respuesta que no es un número es un error', async () => {
    let i = 0;
    const raro = async () => (i++ === 0 ? respuesta(200, { access_token: 't' }) : respuesta(200, [{ n: 1 }]));
    await expect(contarErrores({ url: SB, clave: 'p', usuario: 'u', contrasena: 'c', fetch: raro })).rejects.toThrow();
  });
});

describe('hayQueAvisar y cuerpoErrores', () => {
  test('avisa con más de 20 en 24 h, no con 20', () => {
    expect(UMBRAL_ERRORES).toBe(20);
    expect(hayQueAvisar(20)).toBe(false);
    expect(hayQueAvisar(21)).toBe(true);
  });

  test('el cuerpo trae el número, el umbral, dónde mirar y el enlace; nada más', () => {
    const c = cuerpoErrores({ n: 57, enlace: 'https://x/runs/3', fecha: '2026-11-09' });
    expect(c).toContain('57');
    expect(c).toContain('20');
    expect(c).toContain('Eficiencia');
    expect(c).toContain('https://x/runs/3');
    expect(c).toContain('2026-11-09');
  });
});
