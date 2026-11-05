// S22 · Las cabeceras de vercel.json y cómo se reproducen fuera de Vercel (vite preview y los E2E).
import { describe, test, expect } from 'vitest';
import { loadEnv } from 'vite';
import {
  PRODUCCION, SUPABASE, leerVercel, cabecerasPara, cspConSupabase, cabecerasDePreview, directivas,
} from './cabeceras-vercel.js';

const VERCEL = leerVercel();
const WSS = SUPABASE.replace('https://', 'wss://');
// Un preview de rama, uno de commit y la URL propia de un despliegue de producción: todos fuera del dominio de
// producción, todos detrás de la protección de Vercel.
const OTROS = ['von-radar-git-s22-vercel-seguridad-vonraab.vercel.app', 'von-radar-imlwb5hcx-vonraab.vercel.app',
  'von-radar-30b31km9u-vonraab.vercel.app'];
const S22A = ['X-Robots-Tag', 'Strict-Transport-Security', 'X-Content-Type-Options', 'Referrer-Policy',
  'X-Frame-Options', 'Permissions-Policy'];

describe('vercel.json', () => {
  test('producción recibe la CSP en modo enforce, con las directivas del slice', () => {
    const c = cabecerasPara(VERCEL, PRODUCCION);
    expect(directivas(c['Content-Security-Policy'])).toEqual({
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      'font-src': ['https://fonts.gstatic.com'],
      'img-src': ["'self'", 'data:', 'blob:', SUPABASE],
      'connect-src': ["'self'", SUPABASE, WSS],
      'frame-ancestors': ["'none'"],
      'base-uri': ["'none'"],
      'form-action': ["'none'"],
      'object-src': ["'none'"],
    });
    expect(c['Content-Security-Policy-Report-Only']).toBeUndefined();
  });

  test('los previews y las URLs de cada despliegue reciben la misma política, solo en Report-Only', () => {
    const csp = cabecerasPara(VERCEL, PRODUCCION)['Content-Security-Policy'];
    expect(csp).toBeTruthy();
    for (const host of OTROS) {
      const c = cabecerasPara(VERCEL, host);
      expect(c['Content-Security-Policy-Report-Only'], host).toBe(csp);
      expect(c['Content-Security-Policy'], host).toBeUndefined();
    }
  });

  test('las cabeceras de S22a siguen llegando a producción y a los previews', () => {
    for (const host of [PRODUCCION, ...OTROS]) {
      const c = cabecerasPara(VERCEL, host);
      for (const k of S22A) expect(c[k], `${k} en ${host}`).toBeTruthy();
    }
  });

  test('el Supabase de la CSP es el del proyecto real', () => {
    expect(SUPABASE).toBe('https://fxnohhtyhchxvjhpedzd.supabase.co');
  });
});

describe('cabecerasPara', () => {
  const regla = (headers, extra = {}) => ({ source: '/(.*)', headers, ...extra });
  const h = (key, value = 'x') => ({ key, value });

  test('una regla sin condiciones vale para todos; has y missing filtran por host', () => {
    const config = { headers: [
      regla([h('A', '1')]),
      regla([h('B', '2')], { has: [{ type: 'host', value: 'prod.example' }] }),
      regla([h('C', '3')], { missing: [{ type: 'host', value: 'prod.example' }] }),
    ] };
    expect(cabecerasPara(config, 'prod.example')).toEqual({ A: '1', B: '2' });
    expect(cabecerasPara(config, 'otro.example')).toEqual({ A: '1', C: '3' });
    // el host se compara entero: un preview que lo contiene no es producción
    expect(cabecerasPara(config, 'x-prod.example')).toEqual({ A: '1', C: '3' });
  });

  test('si dos reglas le mandan la misma cabecera a un host, falla: Vercel mandaría una sola', () => {
    const config = { headers: [regla([h('A', '1')]), regla([h('A', '2')])] };
    expect(() => cabecerasPara(config, 'prod.example')).toThrow(/A/);
  });

  test('una regla con otra ruta u otra condición que el host falla: no se sabría reproducir', () => {
    expect(() => cabecerasPara({ headers: [regla([h('A')], { source: '/assets/(.*)' })] }, 'x')).toThrow(/source/);
    expect(() => cabecerasPara({ headers: [regla([h('A')], { has: [{ type: 'header', key: 'k' }] })] }, 'x'))
      .toThrow(/header/);
  });
});

describe('cspConSupabase', () => {
  const csp = `img-src 'self' ${SUPABASE}; connect-src 'self' ${SUPABASE} ${WSS}`;

  test('cambia el Supabase real por el local: https por http y wss por ws', () => {
    expect(cspConSupabase(csp, 'http://127.0.0.1:54321')).toBe(
      "img-src 'self' http://127.0.0.1:54321; connect-src 'self' http://127.0.0.1:54321 ws://127.0.0.1:54321");
  });

  test('con otro Supabase https usa wss, y se queda solo con el origen de la URL', () => {
    expect(cspConSupabase(csp, 'https://otro.supabase.co/')).toBe(
      "img-src 'self' https://otro.supabase.co; connect-src 'self' https://otro.supabase.co wss://otro.supabase.co");
  });

  test('sin URL o con la del proyecto real la deja igual', () => {
    expect(cspConSupabase(csp, '')).toBe(csp);
    expect(cspConSupabase(csp, undefined)).toBe(csp);
    expect(cspConSupabase(csp, SUPABASE)).toBe(csp);
  });
});

describe('las páginas públicas (S53)', () => {
  test('vercel.json manda /p/… a publico.html, y las cabeceras (CSP incluida) siguen valiendo en todo', () => {
    expect(VERCEL.rewrites).toEqual([{ source: '/p/(.*)', destination: '/publico.html' }]);
    expect(VERCEL.headers.every(r => r.source === '/(.*)')).toBe(true);
  });
  test('vite (dev y preview) reescribe solo las rutas /p/…, como Vercel', async () => {
    const { RUTA_PUBLICA } = await import('../vite.config.js');
    expect(RUTA_PUBLICA.test('/p/lista/abc')).toBe(true);
    expect(RUTA_PUBLICA.test('/p/form/abc?x=1')).toBe(true);
    expect(RUTA_PUBLICA.test('/')).toBe(false);
    expect(RUTA_PUBLICA.test('/publico.html')).toBe(false);
    expect(RUTA_PUBLICA.test('/assets/p/x.js')).toBe(false);
  });
});

describe('cabecerasDePreview', () => {
  test('son las de producción, con la CSP apuntando al Supabase con que se armó el build', () => {
    const prod = cabecerasPara(VERCEL, PRODUCCION);
    const local = cabecerasDePreview(VERCEL, 'http://127.0.0.1:54321');
    expect(Object.keys(local).sort()).toEqual(Object.keys(prod).sort());
    for (const k of S22A) expect(local[k]).toBe(prod[k]);
    expect(local['Content-Security-Policy']).toBe(cspConSupabase(prod['Content-Security-Policy'], 'http://127.0.0.1:54321'));
    expect(local['Content-Security-Policy']).not.toContain(SUPABASE);
  });

  test('vite preview las usa con el build de producción, y no con el de test (su puente necesita eval)', async () => {
    const { default: viteConfig } = await import('../vite.config.js');
    const prod = viteConfig({ mode: 'production', command: 'serve' });
    expect(prod.preview.headers).toEqual(
      cabecerasDePreview(VERCEL, loadEnv('production', process.cwd(), 'VITE_').VITE_SUPABASE_URL));
    expect(viteConfig({ mode: 'test', command: 'serve' }).preview?.headers).toBeUndefined();
  });
});
