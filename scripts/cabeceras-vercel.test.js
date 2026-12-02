// S22 · Las cabeceras de vercel.json y cómo se reproducen fuera de Vercel (vite preview y los E2E).
import { describe, test, expect } from 'vitest';
import { loadEnv } from 'vite';
import { execSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PRODUCCION, PREVIEWS, SUPABASE, TURNSTILE, leerVercel, cabecerasPara, cspConSupabase, cspConCaptcha,
  cabecerasDePreview, directivas,
} from './cabeceras-vercel.js';

const VERCEL = leerVercel();
const WSS = SUPABASE.replace('https://', 'wss://');
// Un preview de rama, uno de commit y la URL propia de un despliegue de producción: todos fuera del dominio de
// producción, todos detrás de la protección de Vercel.
const OTROS = ['von-radar-git-s22-vercel-seguridad-vonraab.vercel.app', 'von-radar-imlwb5hcx-vonraab.vercel.app',
  'von-radar-30b31km9u-vonraab.vercel.app'];
// S70: un dominio propio (cualquiera que no sea un preview) recibe la CSP en enforce, igual que producción.
const PROPIOS = ['radar.example.com', 'von-radar.example.cl'];
const S22A = ['X-Robots-Tag', 'Strict-Transport-Security', 'X-Content-Type-Options', 'Referrer-Policy',
  'X-Frame-Options', 'Permissions-Policy'];

describe('vercel.json', () => {
  test('producción recibe la CSP en modo enforce, con las directivas del slice', () => {
    const c = cabecerasPara(VERCEL, PRODUCCION);
    expect(directivas(c['Content-Security-Policy'])).toEqual({
      'default-src': ["'self'"],
      // S71: el script y el iframe de Cloudflare Turnstile (el CAPTCHA del login), solo esos dos
      'script-src': ["'self'", TURNSTILE],
      // 2026-11-18 · Las fuentes se sirven desde el propio sitio (src/estilos/fuentes/): sin Google en la CSP.
      'style-src': ["'self'", "'unsafe-inline'"],
      'font-src': ["'self'"],
      'img-src': ["'self'", 'data:', 'blob:', SUPABASE],
      'connect-src': ["'self'", SUPABASE, WSS],
      'frame-src': [TURNSTILE],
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

  test('S70 · un dominio propio recibe la CSP en enforce, sin tocar vercel.json', () => {
    const csp = cabecerasPara(VERCEL, PRODUCCION)['Content-Security-Policy'];
    for (const host of PROPIOS) {
      const c = cabecerasPara(VERCEL, host);
      expect(c['Content-Security-Policy'], host).toBe(csp);
      expect(c['Content-Security-Policy-Report-Only'], host).toBeUndefined();
    }
  });

  test('S70 · solo los hosts de preview del equipo vonraab van en Report-Only', () => {
    // otro equipo de Vercel, o un host que solo contiene el patrón, no es un preview nuestro: enforce
    for (const host of ['von-radar-x-otroequipo.vercel.app', 'von-radar-x-vonraab.vercel.app.example.com',
      'evil-von-radar-x-vonraab.vercel.app']) {
      expect(cabecerasPara(VERCEL, host)['Content-Security-Policy'], host).toBeTruthy();
    }
    // las dos reglas de la CSP se separan por el mismo patrón, el que documenta cabeceras-vercel.js
    const conds = VERCEL.headers.flatMap(r => [...(r.has || []), ...(r.missing || [])]);
    expect(conds).toEqual([{ type: 'host', value: PREVIEWS }, { type: 'host', value: PREVIEWS }]);
  });

  test('las cabeceras de S22a siguen llegando a producción, al dominio propio y a los previews', () => {
    for (const host of [PRODUCCION, ...PROPIOS, ...OTROS]) {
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

  test('una regla con otra condición que el host, o con una ruta que no sabe leer, falla: no se sabría reproducir', () => {
    expect(() => cabecerasPara({ headers: [regla([h('A')], { source: '/:ruta*' })] }, 'x', '/a')).toThrow(/source/);
    expect(() => cabecerasPara({ headers: [regla([h('A')], { has: [{ type: 'header', key: 'k' }] })] }, 'x'))
      .toThrow(/header/);
  });

  test('S70 · con una ruta, suma las reglas cuyo source calza entero con ella; sin ruta, solo las de /(.*)', () => {
    const config = { headers: [
      regla([h('A', '1')]),
      regla([h('B', '2')], { source: '/assets/(.*)' }),
      regla([h('C', '3')], { source: '/' }),
      regla([h('C', '4')], { source: '/p/(.*)' }),
    ] };
    expect(cabecerasPara(config, 'x', '/assets/index-abc.js')).toEqual({ A: '1', B: '2' });
    expect(cabecerasPara(config, 'x', '/')).toEqual({ A: '1', C: '3' });
    expect(cabecerasPara(config, 'x', '/p/lista/abc')).toEqual({ A: '1', C: '4' });
    expect(cabecerasPara(config, 'x', '/assetsx/a.js')).toEqual({ A: '1' });
    expect(cabecerasPara(config, 'x', '/x/assets/a.js')).toEqual({ A: '1' });
    expect(cabecerasPara(config, 'x')).toEqual({ A: '1' });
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
    expect(VERCEL.rewrites).toContainEqual({ source: '/p/(.*)', destination: '/publico.html' });
    for (const ruta of ['/p/lista/abc', '/publico.html']) {
      const c = cabecerasPara(VERCEL, PRODUCCION, ruta);
      expect(c['Content-Security-Policy'], ruta).toBeTruthy();
      for (const k of S22A) expect(c[k], `${k} en ${ruta}`).toBeTruthy();
    }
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

describe('la página para crear la contraseña (S80)', () => {
  test('vercel.json manda /crear-clave a crear-clave.html (y nada más: los rewrites son esos dos)', () => {
    expect(VERCEL.rewrites).toEqual([{ source: '/p/(.*)', destination: '/publico.html' },
      { source: '/crear-clave', destination: '/crear-clave.html' }]);
  });
  test('va con no-cache, la CSP en enforce y las cabeceras de S22a: noindex y sin Referer (el token va en la URL)', () => {
    for (const ruta of ['/crear-clave', '/crear-clave.html']) {
      const c = cabecerasPara(VERCEL, PRODUCCION, ruta);
      expect(c['Cache-Control'], ruta).toBe('no-cache');
      expect(c['Content-Security-Policy'], ruta).toBe(cabecerasPara(VERCEL, PRODUCCION)['Content-Security-Policy']);
      for (const k of S22A) expect(c[k], `${k} en ${ruta}`).toBeTruthy();
      expect(c['Referrer-Policy']).toBe('no-referrer');
      expect(c['X-Robots-Tag']).toMatch(/noindex/);
    }
  });
  test('vite (dev y preview) reescribe /crear-clave (con su query), y solo eso', async () => {
    const { RUTA_CREAR_CLAVE } = await import('../vite.config.js');
    expect(RUTA_CREAR_CLAVE.test('/crear-clave')).toBe(true);
    expect(RUTA_CREAR_CLAVE.test('/crear-clave?token_hash=abc&type=invite')).toBe(true);
    expect(RUTA_CREAR_CLAVE.test('/crear-clave.html')).toBe(false);
    expect(RUTA_CREAR_CLAVE.test('/crear-clave/otra')).toBe(false);
    expect(RUTA_CREAR_CLAVE.test('/crear-claves')).toBe(false);
    expect(RUTA_CREAR_CLAVE.test('/')).toBe(false);
  });
  test('crear-clave.html: noindex, sin Referer, y es una entrada del build', async () => {
    const { readFileSync } = await import('node:fs');
    const html = readFileSync(new URL('../crear-clave.html', import.meta.url), 'utf8');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow, noarchive">');
    expect(html).toContain('<meta name="referrer" content="no-referrer">');
    expect(html).toContain('src="/src/crear-clave/main.js"');
    expect(readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8')).toContain("new URL('./crear-clave.html', import.meta.url)");
  });
});

describe('cspConCaptcha (S71)', () => {
  const csp = `default-src 'self'; script-src 'self' ${TURNSTILE}; connect-src 'self'; frame-src ${TURNSTILE}; object-src 'none'`;

  test('Turnstile es el origen de Cloudflare que pide su doc (script-src y frame-src)', () => {
    expect(TURNSTILE).toBe('https://challenges.cloudflare.com');
  });

  test('con la clave del sitio, la CSP queda igual', () => {
    expect(cspConCaptcha(csp, '1x00000000000000000000AA')).toBe(csp);
  });

  test('sin la clave, saca Cloudflare y la directiva que queda vacía: la CSP de antes de S71', () => {
    for (const sitio of [undefined, '', '   ']) {
      expect(cspConCaptcha(csp, sitio)).toBe("default-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'");
    }
  });
});

describe('cabecerasDePreview', () => {
  test('son las de producción, con la CSP apuntando al Supabase con que se armó el build', () => {
    const prod = cabecerasPara(VERCEL, PRODUCCION);
    const local = cabecerasDePreview(VERCEL, 'http://127.0.0.1:54321', 'x');
    expect(Object.keys(local).sort()).toEqual(Object.keys(prod).sort());
    for (const k of S22A) expect(local[k]).toBe(prod[k]);
    expect(local['Content-Security-Policy']).toBe(cspConSupabase(prod['Content-Security-Policy'], 'http://127.0.0.1:54321'));
    expect(local['Content-Security-Policy']).not.toContain(SUPABASE);
  });

  test('S71 · sin VITE_TURNSTILE_SITE_KEY la CSP del preview no nombra a Cloudflare; con ella, sí', () => {
    const sin = cabecerasDePreview(VERCEL, 'http://127.0.0.1:54321');
    expect(sin['Content-Security-Policy']).not.toContain('cloudflare');
    expect(directivas(sin['Content-Security-Policy'])['frame-src']).toBeUndefined();
    const con = directivas(cabecerasDePreview(VERCEL, 'http://127.0.0.1:54321', '1x00000000000000000000AA')['Content-Security-Policy']);
    expect(con['script-src']).toEqual(["'self'", TURNSTILE]);
    expect(con['frame-src']).toEqual([TURNSTILE]);
  });

  test('vite preview las usa con el build de producción, y no con el de test (su puente necesita eval)', async () => {
    const { default: viteConfig } = await import('../vite.config.js');
    const prod = viteConfig({ mode: 'production', command: 'serve' });
    const env = loadEnv('production', process.cwd(), 'VITE_');
    expect(prod.preview.headers).toEqual(
      cabecerasDePreview(VERCEL, env.VITE_SUPABASE_URL, env.VITE_TURNSTILE_SITE_KEY));
    expect(viteConfig({ mode: 'test', command: 'serve' }).preview?.headers).toBeUndefined();
  });
});

// S70 · P20: los assets llevan hash en el nombre (assets/index-<hash>.js): se cachean un año y no se revalidan.
// Los HTML (y las rutas que caen en ellos) se revalidan siempre, para que un deploy nuevo se vea al recargar.
describe('Cache-Control (S70)', () => {
  const INMUTABLE = 'public, max-age=31536000, immutable';
  test('/assets/* va inmutable por un año, en producción, en el dominio propio y en los previews', () => {
    for (const host of [PRODUCCION, ...PROPIOS, ...OTROS]) {
      // 2026-11-16: también las poses de Kal.AI, que Vite publica en assets/ con hash (ui/kal/*.webp)
      for (const ruta of ['/assets/index-AbC123.js', '/assets/main-x9.css', '/assets/piensa-XuotHRId.webp']) {
        expect(cabecerasPara(VERCEL, host, ruta)['Cache-Control'], `${host}${ruta}`).toBe(INMUTABLE);
      }
    }
    expect(JSON.stringify(VERCEL)).toContain('immutable');
  });
  test('index.html, publico.html y las rutas que caen en ellos van con no-cache', () => {
    for (const ruta of ['/', '/index.html', '/publico.html', '/p/lista/abc', '/p/form/xyz']) {
      expect(cabecerasPara(VERCEL, PRODUCCION, ruta)['Cache-Control'], ruta).toBe('no-cache');
    }
  });
  test('S75 · manual.html va con no-cache, la CSP en enforce y las cabeceras de S22a (noindex incluido)', () => {
    const c = cabecerasPara(VERCEL, PRODUCCION, '/manual.html');
    expect(c['Cache-Control']).toBe('no-cache');
    expect(c['Content-Security-Policy']).toBe(cabecerasPara(VERCEL, PRODUCCION)['Content-Security-Policy']);
    expect(c['X-Robots-Tag']).toMatch(/noindex/);
  });
  test('S75 · ningún rewrite se traga /manual.html', () => {
    for (const r of VERCEL.rewrites ?? []) {
      expect(new RegExp(`^${r.source.replace(/\(\.\*\)/g, '.*')}$`).test('/manual.html'), r.source).toBe(false);
    }
  });
  test('lo demás (robots.txt, favicon) queda con lo que decida Vercel', () => {
    expect(cabecerasPara(VERCEL, PRODUCCION, '/robots.txt')['Cache-Control']).toBeUndefined();
  });
});

// S70 · P19: ignoreCommand compara contra el último commit desplegado (VERCEL_GIT_PREVIOUS_SHA), no contra HEAD^:
// con varios commits seguidos a main y el último solo de docs, el código de los anteriores igual se despliega.
// Exit 0 = Vercel se salta el build; cualquier otro = arma.
describe('ignoreCommand (S70)', () => {
  const sh = (cmd, cwd, env = {}) => execSync(cmd, { cwd, env: { ...process.env, ...env }, stdio: 'pipe' }).toString().trim();
  const correr = (cwd, env) => {
    try { execSync(VERCEL.ignoreCommand, { cwd, env: { ...process.env, ...env }, stdio: 'pipe', shell: '/bin/sh' }); return 0; }
    catch (e) { return e.status; }
  };
  const repo = () => {
    const dir = mkdtempSync(join(tmpdir(), 's70-ignore-'));
    sh('git init -q && git config user.email ficticio@example.com && git config user.name ficticio', dir);
    const commit = (archivo, texto) => {
      mkdirSync(join(dir, archivo, '..'), { recursive: true });
      writeFileSync(join(dir, archivo), texto);
      sh(`git add -A && git commit -qm "${archivo}"`, dir);
      return sh('git rev-parse HEAD', dir);
    };
    return { dir, commit };
  };

  test('código y después solo docs, desde el último deploy: arma', () => {
    const { dir, commit } = repo();
    try {
      const desplegado = commit('src/a.js', '1');
      commit('src/a.js', '2');
      commit('docs/nota.md', 'x');
      expect(correr(dir, { VERCEL_GIT_PREVIOUS_SHA: desplegado })).not.toBe(0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  // Preview de v5 (PR #112) en rojo: el clon de Vercel es poco profundo y el último commit desplegado de la rama ya no
  // estaba ("fatal: bad object", git sale con 128). Vercel solo entiende 0 (se salta) y 1 (arma): con otro código falla
  // el deploy. Sin ese commit, arma (1).
  test('el último deploy no está en el clon (poco profundo): arma con 1, no falla con 128', () => {
    const { dir, commit } = repo();
    try {
      commit('src/a.js', '1');
      expect(correr(dir, { VERCEL_GIT_PREVIOUS_SHA: 'ea81dd098f8afc3eee7305f7a914b57a4de59272' })).toBe(1);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('solo docs o markdown desde el último deploy: se salta', () => {
    const { dir, commit } = repo();
    try {
      const desplegado = commit('src/a.js', '1');
      commit('docs/nota.md', 'x');
      commit('LEEME.md', 'y');
      expect(correr(dir, { VERCEL_GIT_PREVIOUS_SHA: desplegado })).toBe(0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('S75 · un cambio solo en docs/manual-del-radar.md arma: manual.html sale de ahí', () => {
    const { dir, commit } = repo();
    try {
      const desplegado = commit('src/a.js', '1');
      commit('docs/manual-del-radar.md', 'x');
      expect(correr(dir, { VERCEL_GIT_PREVIOUS_SHA: desplegado })).not.toBe(0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('sin VERCEL_GIT_PREVIOUS_SHA (primer deploy de la rama) compara con HEAD^', () => {
    const { dir, commit } = repo();
    try {
      commit('src/a.js', '1');
      commit('docs/nota.md', 'x');
      expect(correr(dir, { VERCEL_GIT_PREVIOUS_SHA: '' })).toBe(0);
      commit('src/a.js', '2');
      expect(correr(dir, { VERCEL_GIT_PREVIOUS_SHA: '' })).not.toBe(0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('si el commit desplegado no está en el clon, arma (no se salta a ciegas)', () => {
    const { dir, commit } = repo();
    try {
      commit('src/a.js', '1');
      commit('docs/nota.md', 'x');
      expect(correr(dir, { VERCEL_GIT_PREVIOUS_SHA: 'f'.repeat(40) })).not.toBe(0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
