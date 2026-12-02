// S51 · La lógica de la vigilancia de producción (scripts/vigia.js): qué pedidos se cortan para no escribir nada,
// cómo se limpia un mensaje antes de que salga del navegador y el texto del issue. Todo sintético.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  UMBRAL_ERRORES, contarErrores, cuerpoErrores, esEscritura, hayQueAvisar, limpiarTexto, resumenIssue, secretosFaltantes,
  CaptchaActivo, AVISO_CAPTCHA, apiResponde, comprobarApi, avisoCaptcha, VISTAS_VIGIA,
  PAGINAS_SIN_SESION, TOKEN_INVENTADO,
} from './vigia.js';
import { puedeVer } from '../src/calculo/permisos.js';
import { esTokenValido, leerRutaPublica } from '../src/calculo/enlaces.js';
import { contenidoEstado } from '../src/publico/estados.js';
import { conManual } from './manual.js';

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

  test('la página pública pregunta por su enlace (enlace_publico_estado, solo lee); las RPC que responden se cortan', () => {
    expect(esEscritura('POST', `${SB}/rest/v1/rpc/enlace_publico_estado`)).toBe(false);
    expect(esEscritura('POST', `${SB}/rest/v1/rpc/enlace_publico_estado_x`)).toBe(true);
    expect(esEscritura('POST', `${SB}/rest/v1/rpc/responder_lista`)).toBe(true);
    expect(esEscritura('POST', `${SB}/rest/v1/rpc/enviar_formulario`)).toBe(true);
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

  test('una falla de la página pública no se presenta como de la versión B (la abren los clientes)', () => {
    const cuerpo = resumenIssue({ fallos: [{ tipo: 'vista', vista: 'Página pública', detalle: 'respondió 404' }],
      enlace: 'e', fecha: '2026-11-18' });
    expect(cuerpo).toMatch(/^La vigilancia de producción del 2026-11-18 encontró problemas en producción\./);
    expect(cuerpo).not.toMatch(/versión B/);
    expect(cuerpo).toContain('**Página pública** · vista: respondió 404');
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

// S75 · Con el CAPTCHA de Supabase encendido la vigía no puede entrar con sesión (Supabase no exime a nadie). No es
// un fallo de producción: comprueba lo que sí puede (que la página carga y la API responde) y lo deja dicho.
describe('la vigía con el CAPTCHA activo', () => {
  const respuesta = (status, cuerpo) => ({ ok: status < 300, status, json: async () => cuerpo });

  test('si Auth pide el CAPTCHA, contarErrores lanza CaptchaActivo (no un error común)', async () => {
    const conCaptcha = async () => respuesta(400, { code: 400, error_code: 'captcha_failed',
      msg: 'captcha protection: request disallowed (no captcha response)' });
    const e = await contarErrores({ url: SB, clave: 'pub', usuario: 'u', contrasena: 'c', fetch: conCaptcha }).catch((x) => x);
    expect(e).toBeInstanceOf(CaptchaActivo);
  });

  test('otro 400 sigue siendo un error de la vigía', async () => {
    const mala = async () => respuesta(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
    const e = await contarErrores({ url: SB, clave: 'pub', usuario: 'u', contrasena: 'c', fetch: mala }).catch((x) => x);
    expect(e).not.toBeInstanceOf(CaptchaActivo);
    expect(e.message).toMatch(/HTTP 400/);
  });

  test('el aviso es una ::notice con el texto del slice', () => {
    expect(AVISO_CAPTCHA).toBe('CAPTCHA activo: la vigía no entra con sesión');
    expect(avisoCaptcha({ captcha: true })).toMatch(/^::notice title=Vigilancia de producción::CAPTCHA activo: la vigía no entra con sesión/);
    expect(avisoCaptcha({ captcha: false })).toBe('');
    expect(avisoCaptcha(null)).toBe('');
  });

  test('la API responde como en supabase-sin-pausas: 200, o 401 con el código 42501 (anon sin permisos)', () => {
    expect(apiResponde(200, '')).toBe(true);
    expect(apiResponde(401, '42501')).toBe(true);
    expect(apiResponde(401, 'PGRST301')).toBe(false);
    expect(apiResponde(540, '')).toBe(false);
    expect(apiResponde(0, '')).toBe(false);
  });

  test('comprobarApi pide la consulta liviana con la clave pública, sin sesión', async () => {
    const pedidos = [];
    const fetch = async (url, opciones) => { pedidos.push({ url, opciones }); return respuesta(401, { code: '42501' }); };
    expect(await comprobarApi({ url: `${SB}/`, clave: 'pub', fetch })).toEqual({ ok: true, status: 401 });
    expect(pedidos[0].url).toBe(`${SB}/rest/v1/miembros?select=email&limit=1`);
    expect(pedidos[0].opciones.headers.apikey).toBe('pub');
    expect(pedidos[0].opciones.headers.Authorization).toBeUndefined();
    const caida = async () => { throw new TypeError('fetch failed'); };
    expect(await comprobarApi({ url: SB, clave: 'pub', fetch: caida })).toEqual({ ok: false, status: 0 });
  });
});

// Salida v4 · El usuario vigía es `equipo` (y sin código, S76). Desde S79, en B el equipo no ve Estadística, Reportes,
// Audiencia ni lo de Más: si la vigía los pidiera, quedaría en rojo todos los días después de desplegar la v4.
describe('VISTAS_VIGIA: lo que recorre la vigía', () => {
  test('solo vistas que el rol equipo ve en B (calculo/permisos.js)', () => {
    expect(VISTAS_VIGIA.length).toBeGreaterThan(0);
    for (const v of VISTAS_VIGIA) expect(puedeVer(v.id, 'equipo'), v.nombre).toBe(true);
    expect(VISTAS_VIGIA.map((v) => v.id)).not.toContain('est');
    expect(VISTAS_VIGIA.map((v) => v.id)).not.toContain('rep');
  });
  test('cada una con su botón de la barra y su contenedor; el Home al final, con sus cifras', () => {
    for (const v of VISTAS_VIGIA) {
      expect(v.boton).toMatch(/^#nav[A-Z]\w+$/);
      expect(v.visible).toMatch(/^#v[A-Z]\w+:not\(\.oculto\)$/);
    }
    expect(VISTAS_VIGIA.map((v) => v.id)).toEqual(['busca', 'camps', 'clientes', 'scout', 'home']);
    expect(VISTAS_VIGIA.at(-1).listo).toBe('#hKpis .hk');
  });
  test('el spec de la vigía recorre VISTAS_VIGIA, no una lista propia', () => {
    const spec = readFileSync(new URL('../pruebas/vigia/vigia.spec.mjs', import.meta.url), 'utf8');
    expect(spec).toMatch(/VISTAS_VIGIA/);
    expect(spec).not.toMatch(/^const VISTAS = /m);
    expect(spec).not.toMatch(/#navEst|#navRep/);
  });
});

// Mejoras · operacion-4: la vigía también abre, sin sesión, lo que abren los clientes (una página pública con un
// enlace inventado) y el manual. Si producción no las sirve o la base no contesta, el cliente lo ve antes que nadie.
describe('PAGINAS_SIN_SESION: lo que la vigía abre antes de entrar', () => {
  const porNombre = Object.fromEntries(PAGINAS_SIN_SESION.map((p) => [p.nombre, p]));

  test('la página pública con un enlace inventado y el manual, en ese orden', () => {
    expect(PAGINAS_SIN_SESION.map((p) => p.nombre)).toEqual(['Página pública', 'Manual']);
    for (const p of PAGINAS_SIN_SESION) {
      expect(p.ruta, p.nombre).toMatch(/^\//);
      expect(p.listo, p.nombre).toBeTruthy();
    }
  });

  test('el enlace inventado tiene forma de token: la página le pregunta a la base (no corta antes por la forma)', () => {
    expect(esTokenValido(TOKEN_INVENTADO)).toBe(true);
    expect(TOKEN_INVENTADO).toMatch(/vigia/);
    expect(leerRutaPublica(porNombre['Página pública'].ruta)).toEqual({ tipo: 'lista', token: TOKEN_INVENTADO });
  });

  test('espera el estado "no válido" y el mismo título que pinta la página (src/publico/estados.js)', () => {
    const pub = porNombre['Página pública'];
    expect(pub.listo).toBe('#pub[data-estado="no_valido"]');
    expect(pub.texto).toBe(contenidoEstado({ estado: 'no_valido' }).titulo);
  });

  test('el manual es /manual.html y espera un capítulo dentro de #manual (lo que arma scripts/manual.js)', () => {
    const man = porNombre.Manual;
    expect(man.ruta).toBe('/manual.html');
    expect(man.listo).toBe('#manual h2');
    const html = conManual(readFileSync(new URL('../manual.html', import.meta.url), 'utf8'), '# Manual\n\n## Entrar\n\nTexto.');
    expect(html).toMatch(/<main[^>]*id="manual"[^>]*>[\s\S]*<h2 id="entrar">/);
  });

  test('el spec de la vigía abre PAGINAS_SIN_SESION sin sesión, antes de entrar', () => {
    const spec = readFileSync(new URL('../pruebas/vigia/vigia.spec.mjs', import.meta.url), 'utf8');
    const recorrido = spec.indexOf('for (const p of PAGINAS_SIN_SESION)');
    expect(recorrido).toBeGreaterThan(-1);
    expect(recorrido).toBeLessThan(spec.indexOf("page.fill('#accEmail'"));
  });
});
