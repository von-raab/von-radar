// COD-10 (S116): fuera de src/revisiones/, un test prueba comportamiento: llama a la función o pinta la vista y mira
// lo que sale. Leer el texto de un .js (o .mjs) por su ruta y compararlo con una expresión regular se rompe al mover
// un archivo y no prueba lo que hace el código: eso es una regla del código y vive aquí, en revisiones/, donde se
// sabe que lee texto. Los tests de fuera pueden leer HTML, CSS o SQL (el esqueleto, las hojas, las migraciones).
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const raiz = join(import.meta.dirname, '..', '..');
const TESTS = readdirSync(join(raiz, 'src'), { recursive: true })
  .filter(n => typeof n === 'string' && n.endsWith('.test.js'))
  .map(n => relative(raiz, join(raiz, 'src', n)).split(sep).join('/'))
  .filter(r => !r.startsWith('src/revisiones/'));

// Lo que delata que un test lee código como texto: una ruta a un .js/.mjs en readFileSync, new URL o join, o un
// recorrido de carpetas que se queda con los .js. Las líneas de import y de vi.mock no cuentan.
const LEE_CODIGO = [
  /(readFileSync|new URL|join)\([^)\n]*\.m?js['`]/,
  /endsWith\(['`]\.m?js['`]\)/,
  /\/\\\.\(?(m?js|js\|html)\)?\$\//,
  /\b(?!importActual\b)[a-zA-Z]+\(['`]\.{1,2}\/[^'`\n]*\.m?js['`]\)/,   // leer('../app/main.js')
];
const leeCodigo = texto => texto.split('\n')
  .filter(l => !/^\s*import\b|vi\.\w*[mM]ock\(|import\(|importActual\(/.test(l))
  .some(l => LEE_CODIGO.some(p => p.test(l)));

describe('COD-10: fuera de revisiones/, los tests no comparan el texto del código', () => {
  test('el detector reconoce las formas de leer código', () => {
    expect(leeCodigo("const a = readFileSync(new URL('../app/arranque.js', import.meta.url), 'utf8');")).toBe(true);
    expect(leeCodigo("const s = readFileSync(join(DIR, '..', 'vistas', 'plan.js'), 'utf8');")).toBe(true);
    expect(leeCodigo("readdirSync(dir).filter(n => n.endsWith('.js'))")).toBe(true);
    expect(leeCodigo("readdirSync(dir).filter(n => /\\.js$/.test(n))")).toBe(true);
    expect(leeCodigo("const main = leer('../app/main.js');")).toBe(true);
    expect(leeCodigo("const real = await vi.importActual('../ui/dom.js');")).toBe(false);
    expect(leeCodigo("const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');")).toBe(false);
    expect(leeCodigo("import { x } from './plan.js';\nvi.mock('../ui/dom.js', () => ({}));")).toBe(false);
  });

  test('ningún test fuera de src/revisiones/ lee un .js para comparar su texto', () => {
    const leen = TESTS.filter(r => leeCodigo(readFileSync(join(raiz, r), 'utf8')));
    expect(leen).toEqual([]);
  });
});
