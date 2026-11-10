// S75 · El panel "?" enlaza el manual dentro del Radar: la agencia no tiene acceso al repo privado.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { MANUAL_URL } from './ayuda.js';

test('el manual es /manual.html, no GitHub', () => {
  expect(MANUAL_URL).toBe('/manual.html');
});

test('el enlace del HTML ya trae esa dirección (antes de que montarAyuda la ponga)', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  expect(html).toMatch(/<a class="ay-manual" data-manual href="\/manual\.html"/);
  expect(html).not.toContain('github.com/von-raab/von-radar/blob/main/docs/manual-del-radar.md');
});
