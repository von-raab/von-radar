import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { leerDatos } from '../leer-datos.js';

let raiz;
beforeEach(() => { raiz = mkdtempSync(join(tmpdir(), 'radar-')); });
afterEach(() => { rmSync(raiz, { recursive: true, force: true }); });

const JSON_MINIMO = '{"meta":{"bench":{}},"personas":[{"id":"IG:1","u":"ana"}]}';

describe('leerDatos', () => {
  test('prefiere src/datos/datos.json cuando existe', () => {
    mkdirSync(join(raiz, 'src', 'datos'), { recursive: true });
    writeFileSync(join(raiz, 'src', 'datos', 'datos.json'), JSON_MINIMO);
    writeFileSync(join(raiz, 'index.html'),
      '<script id="datos" type="application/json">{"meta":{},"personas":[]}</script>');
    expect(leerDatos(raiz).personas).toHaveLength(1);
  });

  test('si no está el JSON suelto, saca el <script id="datos"> de index.html', () => {
    writeFileSync(join(raiz, 'index.html'),
      `<html><body><script id="datos" type="application/json">${JSON_MINIMO}</script>\n` +
      '<script>const x = 1;</script></body></html>');
    const D = leerDatos(raiz);
    expect(D.personas[0].id).toBe('IG:1');
    expect(D.meta.bench).toEqual({});
  });

  test('si no encuentra datos en ninguna parte, falla diciendo dónde buscó', () => {
    writeFileSync(join(raiz, 'index.html'), '<html><body>sin datos</body></html>');
    expect(() => leerDatos(raiz)).toThrow(/src\/datos\/datos\.json/);
  });
});
