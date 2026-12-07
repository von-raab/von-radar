// Seguridad (docs/PRD-seguridad.md, S-CI-3): una variable VITE_ con la clave secreta de Supabase hace fallar el build
// (vite.config.js, variablesConClaveSecreta). Las claves de prueba se arman por partes: este archivo no las trae escritas.
import { describe, test, expect } from 'vitest';
import viteConfig, { variablesConClaveSecreta } from '../vite.config.js';

const jwt = (payload) => ['{"alg":"HS256","typ":"JWT"}', JSON.stringify(payload), 'firma']
  .map((p, i) => (i < 2 ? Buffer.from(p).toString('base64url') : p)).join('.');
const SECRETA = ['sb', 'secret', 'Xq7Lp2Vn9Rt4Kw8Zc3Hy6Jb1'].join('_'); // gitleaks:allow (inventada)

describe('variablesConClaveSecreta', () => {
  test('la secreta nueva y el JWT de service_role: sí', () => {
    expect(variablesConClaveSecreta({ VITE_SUPABASE_PUBLISHABLE_KEY: SECRETA })).toEqual(['VITE_SUPABASE_PUBLISHABLE_KEY']);
    expect(variablesConClaveSecreta({ VITE_X: ` ${jwt({ role: 'service_role' })}\n` })).toEqual(['VITE_X']);
  });

  test('la publishable, el JWT de anon, una URL y lo vacío: no', () => {
    expect(variablesConClaveSecreta({
      VITE_SUPABASE_PUBLISHABLE_KEY: ['sb', 'publishable', 'Xq7Lp2Vn9Rt4Kw8Zc3Hy6Jb1'].join('_'),
      VITE_ANON: jwt({ role: 'anon' }),
      VITE_SUPABASE_URL: 'https://algo.supabase.co',
      VITE_TURNSTILE_SITE_KEY: '',
    })).toEqual([]);
  });

  test('el build se niega a armar con una secreta en una VITE_', () => {
    process.env.VITE_PRUEBA_CLAVE = SECRETA;
    try {
      expect(() => viteConfig({ mode: 'production', command: 'build' })).toThrow(/VITE_PRUEBA_CLAVE: trae la clave secreta/);
    } finally {
      delete process.env.VITE_PRUEBA_CLAVE;
    }
    expect(() => viteConfig({ mode: 'production', command: 'build' })).not.toThrow();
  });
});
