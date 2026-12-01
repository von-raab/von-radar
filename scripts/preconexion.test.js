// S115 (CAR-3): el preconnect de publico.html a Supabase lleva el origen de VITE_SUPABASE_URL; sin esa variable se
// quita, para no dejar un link a "%VITE_SUPABASE_URL%".
import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { conPreconexion, PRECONEXION } from '../vite.config.js';

const HTML = readFileSync(new URL('../publico.html', import.meta.url), 'utf8');

describe('conPreconexion', () => {
  test('publico.html trae la marca', () => {
    expect(HTML).toMatch(PRECONEXION);
  });
  test('con la URL del build, el origen (sin ruta)', () => {
    const h = conPreconexion(HTML, 'https://ejemplo-ficticio.supabase.co/');
    expect(h).toContain('<link rel="preconnect" href="https://ejemplo-ficticio.supabase.co" crossorigin>');
    expect(h).not.toContain('%VITE_SUPABASE_URL%');
  });
  test('la base local también', () => {
    expect(conPreconexion(HTML, 'http://127.0.0.1:54321')).toContain('href="http://127.0.0.1:54321" crossorigin');
  });
  test('sin URL, o con una que no es http(s), no queda el link', () => {
    for (const url of [undefined, '', 'no es una url', 'javascript:alert(1)']) {
      const h = conPreconexion(HTML, url);
      expect(h, String(url)).not.toContain('preconnect');
      expect(h).not.toContain('%VITE_SUPABASE_URL%');
    }
  });
});
