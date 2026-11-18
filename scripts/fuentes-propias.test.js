// 2026-11-18 · Las fuentes (Archivo y Barlow Condensed) se sirven desde el propio sitio: src/estilos/fuentes.css y
// los woff2 de src/estilos/fuentes/. Ninguna página pide nada a Google (ni CSS que bloquee el render, ni la IP de los
// clientes y creadores que abren las páginas públicas).
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const RAIZ = resolve(import.meta.dirname, '..');
const leer = (...ruta) => readFileSync(join(RAIZ, ...ruta), 'utf8');
const PAGINAS = ['index.html', 'publico.html', 'crear-clave.html', 'manual.html'];
const CSS = existsSync(join(RAIZ, 'src', 'estilos', 'fuentes.css')) ? leer('src', 'estilos', 'fuentes.css') : '';
const caras = [...CSS.matchAll(/@font-face\s*{([^}]*)}/g)].map((m) => m[1]);
const prop = (cara, nombre) => (cara.match(new RegExp(`${nombre}\\s*:\\s*([^;]+);`)) || [])[1]?.trim();

describe('fuentes propias', () => {
  test.each(PAGINAS)('%s no enlaza a Google y carga src/estilos/fuentes.css antes que su hoja propia', (pagina) => {
    const html = leer(pagina);
    expect(html).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    const hojas = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
    expect(hojas[0]).toBe('/src/estilos/fuentes.css');
  });

  test.each(PAGINAS)('%s precarga el woff2 de Archivo (el texto base) con crossorigin', (pagina) => {
    const html = leer(pagina);
    const preload = html.match(/<link[^>]*rel="preload"[^>]*>/g) || [];
    const archivo = preload.find((l) => /href="\/src\/estilos\/fuentes\/archivo-latin\.woff2"/.test(l));
    expect(archivo).toBeTruthy();
    expect(archivo).toMatch(/as="font"/);
    expect(archivo).toMatch(/type="font\/woff2"/);
    expect(archivo).toMatch(/\scrossorigin[\s>]/);
  });

  test('fuentes.css declara Archivo 400-700 y Barlow Condensed 500, 600 y 700, con swap y el rango latin', () => {
    const familias = caras.map((c) => `${prop(c, 'font-family')} ${prop(c, 'font-weight')}`).sort();
    expect(familias).toEqual(['"Barlow Condensed" 500', '"Barlow Condensed" 600', '"Barlow Condensed" 700',
      'Archivo 400 700']);
    for (const cara of caras) {
      expect(prop(cara, 'font-display')).toBe('swap');
      expect(prop(cara, 'font-style')).toBe('normal');
      expect(prop(cara, 'unicode-range')).toMatch(/^U\+0000-00FF/);
      // sin url() a otro dominio: solo los woff2 de al lado, que existen y son woff2 de verdad
      const url = prop(cara, 'src').match(/url\("?\.\/fuentes\/([a-z0-9-]+\.woff2)"?\)\s*format\("woff2"\)/);
      expect(url, prop(cara, 'src')).toBeTruthy();
      const ruta = join(RAIZ, 'src', 'estilos', 'fuentes', url[1]);
      expect(existsSync(ruta), url[1]).toBe(true);
      expect(statSync(ruta).size).toBeGreaterThan(5000);
      expect(readFileSync(ruta).subarray(0, 4).toString('latin1'), url[1]).toBe('wOF2');
    }
  });

  test('los woff2 van con su licencia (SIL Open Font License)', () => {
    expect(existsSync(join(RAIZ, 'src', 'estilos', 'fuentes', 'OFL.txt'))).toBe(true);
    expect(leer('src', 'estilos', 'fuentes', 'OFL.txt')).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/);
  });
});
