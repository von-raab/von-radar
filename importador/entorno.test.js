// Las barreras del entorno: de dónde sale la clave y qué no se deja cargar. Claves y URLs inventadas.
import { describe, test, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cargarEnv, esLocal, resolverEntorno } from './entorno.js';
import { ErrorImportador } from './errores.js';

const LOCAL = 'http://127.0.0.1:54321';
const REMOTA = 'https://abcdefghij.supabase.co';
const SECRETA = 'sb_secret_FALSA_01';   // corta a propósito: no parece una clave real (la regla genérica de gitleaks la marca igual: gitleaks:allow)
const real = { meta: {}, personas: [] };
const sintetico = { meta: { sintetico: true }, personas: [] };

// Un JWT como los de las claves legacy (anon y service_role): solo importa el rol del payload.
const jwt = rol => `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ role: rol })).toString('base64url')}.firma`;
const falla = (f, codigo = 2) => {
  try { f(); } catch (e) { expect(e).toBeInstanceOf(ErrorImportador); expect(e.codigo).toBe(codigo); return e; }
  throw new Error('se esperaba un ErrorImportador');
};

describe('resolverEntorno', () => {
  test('toma SUPABASE_URL y SUPABASE_SECRET_KEY', () => {
    expect(resolverEntorno({ env: { SUPABASE_URL: REMOTA, SUPABASE_SECRET_KEY: SECRETA }, datos: real }))
      .toEqual({ url: REMOTA, clave: SECRETA, local: false });
  });

  test('si no hay SUPABASE_URL usa VITE_SUPABASE_URL, la misma del frontend', () => {
    const r = resolverEntorno({ env: { VITE_SUPABASE_URL: REMOTA, SUPABASE_SECRET_KEY: SECRETA }, datos: real });
    expect(r.url).toBe(REMOTA);
    expect(resolverEntorno({ env: { SUPABASE_URL: LOCAL, VITE_SUPABASE_URL: REMOTA, SUPABASE_SECRET_KEY: SECRETA }, datos: real }).url).toBe(LOCAL);
  });

  test('sin URL o sin clave se detiene y dice qué falta, sin imprimir ningún valor', () => {
    expect(falla(() => resolverEntorno({ env: {}, datos: real })).message).toMatch(/SUPABASE_URL .* y SUPABASE_SECRET_KEY/);
    const e = falla(() => resolverEntorno({ env: { SUPABASE_URL: REMOTA }, datos: real }));
    expect(e.message).toMatch(/Falta SUPABASE_SECRET_KEY/);
    expect(falla(() => resolverEntorno({ env: { SUPABASE_SECRET_KEY: SECRETA }, datos: real })).message).toMatch(/Falta SUPABASE_URL/);
    expect(e.message).not.toContain(REMOTA);
  });

  test('una URL que no es URL se rechaza', () => {
    falla(() => resolverEntorno({ env: { SUPABASE_URL: 'no es una url', SUPABASE_SECRET_KEY: SECRETA }, datos: real }));
  });

  test('rechaza una clave publicable (sb_publishable_ o la anon legacy): no salta la RLS', () => {
    for (const clave of ['sb_publishable_ABC123', jwt('anon')]) {
      const e = falla(() => resolverEntorno({ env: { SUPABASE_URL: REMOTA, SUPABASE_SECRET_KEY: clave }, datos: real }));
      expect(e.message).toMatch(/clave publicable/);
      expect(e.message).not.toContain(clave);
    }
  });

  test('acepta la clave secreta nueva (sb_secret_) y la service_role legacy', () => {
    for (const clave of [SECRETA, jwt('service_role')]) {
      expect(resolverEntorno({ env: { SUPABASE_URL: REMOTA, SUPABASE_SECRET_KEY: clave }, datos: real }).clave).toBe(clave);
    }
  });

  test('los datos sintéticos solo se cargan en un Supabase local', () => {
    const env = { SUPABASE_URL: REMOTA, SUPABASE_SECRET_KEY: SECRETA };
    expect(falla(() => resolverEntorno({ env, datos: sintetico })).message).toMatch(/sintéticos .* solo se cargan en un Supabase local/);
    expect(resolverEntorno({ env: { ...env, SUPABASE_URL: LOCAL }, datos: sintetico })).toMatchObject({ local: true });
  });

  describe('en la CI (la variable CI está puesta)', () => {
    const envCI = { SUPABASE_URL: LOCAL, SUPABASE_SECRET_KEY: SECRETA, CI: 'true' };

    test('no deja cargar datos que no sean el fixture sintético, ni siquiera en el Supabase local', () => {
      expect(falla(() => resolverEntorno({ env: envCI, datos: real })).message).toMatch(/En la CI no se cargan datos reales/);
    });
    test('el fixture sintético sí, y solo contra el Supabase local', () => {
      expect(resolverEntorno({ env: envCI, datos: sintetico }).local).toBe(true);
      // Un proyecto real con un fixture sintético ya lo frena la regla de los sintéticos; con datos reales, la de la CI.
      falla(() => resolverEntorno({ env: { ...envCI, SUPABASE_URL: REMOTA }, datos: sintetico }));
      falla(() => resolverEntorno({ env: { ...envCI, SUPABASE_URL: REMOTA }, datos: real }));
    });
    test('CI=false o CI=0 o vacía no cuentan como CI', () => {
      for (const CI of ['false', '0', '', 'FALSE']) {
        expect(resolverEntorno({ env: { ...envCI, SUPABASE_URL: REMOTA, CI }, datos: real }).local).toBe(false);
      }
    });
  });
});

describe('esLocal', () => {
  test('127.0.0.1, localhost y ::1 son locales; un proyecto de supabase.co o un host parecido, no', () => {
    expect(['http://127.0.0.1:54321', 'http://localhost:54321', 'http://[::1]:54321'].map(esLocal)).toEqual([true, true, true]);
    expect([REMOTA, 'https://localhost.supabase.co', 'https://127.0.0.1.example.com', 'basura'].map(esLocal)).toEqual([false, false, false, false]);
  });
});

describe('cargarEnv', () => {
  const dirs = [];
  afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); delete process.env.IMPORTADOR_PRUEBA_A; delete process.env.IMPORTADOR_PRUEBA_B; });
  const envEn = contenido => {
    const dir = mkdtempSync(join(tmpdir(), 'importador-env-'));
    dirs.push(dir);
    const ruta = join(dir, '.env');
    writeFileSync(ruta, contenido);
    return ruta;
  };

  test('carga las variables del .env y no pisa las que ya estaban puestas (la CI manda)', () => {
    process.env.IMPORTADOR_PRUEBA_B = 'de la CI';
    cargarEnv(envEn('IMPORTADOR_PRUEBA_A=del archivo\nIMPORTADOR_PRUEBA_B=del archivo\n'));
    expect(process.env.IMPORTADOR_PRUEBA_A).toBe('del archivo');
    expect(process.env.IMPORTADOR_PRUEBA_B).toBe('de la CI');
  });

  test('sin .env no hace nada', () => {
    expect(() => cargarEnv(join(tmpdir(), 'importador-no-existe', '.env'))).not.toThrow();
  });
});
