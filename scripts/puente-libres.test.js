// 2026-11-18 · Puente de pruebas chequeado. Las funciones que los E2E pasan a enRadar() se ejecutan con un eval directo
// dentro de main.js (window.__radar, solo en el build de test) y usan por nombre lo que ese módulo ve (P, CFG, tramoDe…).
// ESLint no lo puede revisar (pruebas/** tiene no-undef apagado): un renombre se descubría a mitad de la suite E2E.
// scripts/puente-libres.mjs saca los nombres libres de cada una de esas funciones y revisa que el archivo main-*.js de
// dist-test los declare con ese nombre exacto en su primer nivel. Acá se prueba con código armado a mano.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { libresDeLambdas, declaradosArriba, revisarPuente, nombresDelVoid, libresDeCarpeta } from './puente-libres.mjs';

const SPEC = `import { test } from '@playwright/test';
import { enRadar } from './radar.mjs';
const delTest = 1;
test('algo', async ({ page }) => {
  await enRadar(page, (v) => { const n = tramoDe(v); return [n, P.length, document.title, Math.max(1, 2)]; }, 5);
  await enRadar(page, () => ({ CFG: 1 }).CFG + delTest);
  await enRadar(page, async () => { for (const p of P) await abrir(p.id); return JSON.stringify(window.x); });
});
`;

describe('libresDeLambdas: los nombres que la función de enRadar toma del módulo del Radar', () => {
  const usos = libresDeLambdas(SPEC, 'algo.spec.mjs');
  const nombres = [...new Set(usos.map((u) => u.nombre))].sort();

  test('lo que no declara la función y no es del navegador ni de JavaScript', () => {
    // delTest es del test: en la página no existe (enRadar no cierra sobre variables), así que también se avisa
    expect(nombres).toEqual(['P', 'abrir', 'delTest', 'tramoDe']);
  });
  test('cada uso dice el archivo y la línea', () => {
    expect(usos.find((u) => u.nombre === 'tramoDe')).toEqual({ nombre: 'tramoDe', archivo: 'algo.spec.mjs', linea: 5 });
    expect(usos.find((u) => u.nombre === 'abrir')).toEqual({ nombre: 'abrir', archivo: 'algo.spec.mjs', linea: 7 });
  });
  test('una función que se pasa por nombre se busca en el mismo archivo', () => {
    const src = 'const espiar = () => UNIVERSOS.size;\nawait enRadar(page, espiar);\nfunction otra() { return K; }\nawait enRadar(page, otra);\n';
    expect(libresDeLambdas(src, 'b.spec.mjs').map((u) => u.nombre)).toEqual(['UNIVERSOS', 'K']);
  });
  test('si no se encuentra la función que se pasa por nombre, falla con el archivo y la línea', () => {
    expect(() => libresDeLambdas('import { f } from "./x.mjs";\nawait enRadar(page, f);\n', 'c.spec.mjs'))
      .toThrow(/c\.spec\.mjs:2/);
  });
});

describe('declaradosArriba: lo que el archivo de main.js declara en su primer nivel', () => {
  const chunk = `import { a } from './x.js';
const P = [];
function tramoDe$1() { const interno = 1; return interno; }
var CFG = {};
class K {}
let { x, y: [z] } = {};
`;
  const d = declaradosArriba(chunk);
  test('imports, const, var, let, function y class, también desarmados', () => {
    for (const n of ['a', 'P', 'tramoDe$1', 'CFG', 'K', 'x', 'z']) expect(d.has(n), n).toBe(true);
  });
  test('ni lo de adentro de una función ni el nombre que el bundler cambió', () => {
    expect(d.has('interno')).toBe(false);
    expect(d.has('tramoDe')).toBe(false);
    expect(d.has('y')).toBe(false);
  });
});

describe('revisarPuente y el script (node scripts/puente-libres.mjs <dist-test> <pruebas>)', () => {
  let carpeta, dist, pruebas;
  const SCRIPT = new URL('./puente-libres.mjs', import.meta.url).pathname;
  const correr = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
  beforeAll(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'radar-puente-'));
    dist = join(carpeta, 'dist-test'); pruebas = join(carpeta, 'pruebas');
    mkdirSync(join(dist, 'assets'), { recursive: true }); mkdirSync(join(pruebas, 'sub'), { recursive: true });
    writeFileSync(join(pruebas, 'a.spec.mjs'), 'await enRadar(page, () => P.length + tramoDe(3));\n');
    writeFileSync(join(pruebas, 'sub', 'b.spec.mjs'), 'await enRadar(page, () => CFG.er_tope);\n');
    writeFileSync(join(dist, 'assets', 'index-abc.js'), 'const tramoDe = 1;\n');
  });
  afterAll(() => rmSync(carpeta, { recursive: true, force: true }));

  test('con todos los nombres declarados pasa', () => {
    writeFileSync(join(dist, 'assets', 'main-abc.js'), 'const P = []; function tramoDe() {} const CFG = {};\nwindow.__radar = (src) => eval(src);\n');
    expect(revisarPuente({ dist, pruebas }).faltan).toEqual([]);
    const r = correr(dist, pruebas);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/3 nombres/);
  });
  test('un nombre que el bundler cambió (tramoDe$1) o que no está falla con el nombre y el spec', () => {
    writeFileSync(join(dist, 'assets', 'main-abc.js'), 'const P = []; function tramoDe$1() {}\nwindow.__radar = (src) => eval(src);\n');
    const { faltan } = revisarPuente({ dist, pruebas });
    expect(faltan.map((f) => f.nombre).sort()).toEqual(['CFG', 'tramoDe']);
    const r = correr(dist, pruebas);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/tramoDe.*a\.spec\.mjs:1/);
    expect(r.stderr).toMatch(/CFG.*sub[\\/]b\.spec\.mjs:1/);
  });
  test('sin el archivo main-*.js con el puente falla y dice que falta el build de test', () => {
    rmSync(join(dist, 'assets', 'main-abc.js'));
    const r = correr(dist, pruebas);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/build:test/);
  });
});

describe('la línea void [...] de main.js no tiene entradas muertas', () => {
  test('cada nombre del void lo usa alguna función de enRadar en pruebas/', () => {
    const main = readFileSync(new URL('../src/app/main.js', import.meta.url), 'utf8');
    const delVoid = nombresDelVoid(main);
    expect(delVoid.length).toBeGreaterThan(40);
    const usados = new Set(libresDeCarpeta(new URL('../pruebas', import.meta.url).pathname).map((u) => u.nombre));
    expect(delVoid.filter((n) => !usados.has(n))).toEqual([]);
  });
});
