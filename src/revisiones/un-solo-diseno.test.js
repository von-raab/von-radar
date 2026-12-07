// 2026-11-19 (decisión del usuario): el diseño clásico (A) se retiró. B es lo único: no queda esB() ni ramas de A en el
// código, ni el evento `radar:diseno` con que se cambiaba de versión sin recargar, ni el puente con que los E2E pasaban
// a A (elegirDiseno / cambiarDiseno), ni los E2E que entraban a B con un helper (enB) o a A con radar_diseno_clasico.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as temaYBarra from '../app/tema-y-barra.js';

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const archivos = (dir, ext) => readdirSync(dir, { recursive: true }).filter(f => ext.some(e => f.endsWith(e)))
  .map(f => join(dir, f));
const con = (lista, re) => lista.filter(p => re.test(readFileSync(p, 'utf8'))).map(p => relative(RAIZ, p)).sort();
// los tests que revisan justamente que esos nombres ya no estén
const PROPIOS = ['un-solo-diseno.test.js', 'version.test.js'];
const SRC = archivos(join(RAIZ, 'src'), ['.js']).filter(p => !PROPIOS.some(f => p.endsWith('/' + f)));
const PRUEBAS = archivos(join(RAIZ, 'pruebas'), ['.mjs']);
const leer = ruta => readFileSync(join(RAIZ, ruta), 'utf8');

describe('en src no quedan rastros de A', () => {
  test('nadie usa esB()', () => {
    expect(con(SRC, /\besB\b/)).toEqual([]);
  });
  test('nadie despacha ni escucha radar:diseno', () => {
    expect(con(SRC, /radar:diseno/)).toEqual([]);
  });
  test('nadie lee data-diseno desde el JS (el atributo es solo para el CSS)', () => {
    expect(con(SRC.filter(p => !p.includes('/estilos/')), /dataset\.diseno|dataset: \{ diseno/)).toEqual([]);
  });
  test('el puente de pruebas ya no lleva elegirDiseno', () => {
    expect(con(SRC, /elegirDiseno/)).toEqual([]);
  });
  test('la carga no tiene modo de A: ni contactos enteros ni despachos para todos', () => {
    expect(con(SRC, /contactosCompletos|CONTACTOS_COMPLETOS|cargaDespachos\([^)]*,/)).toEqual([]);
  });
  test('la clave del diseño clásico solo la nombra app/tema-y-barra.js, para borrarla', () => {
    expect(con(SRC.filter(p => !p.endsWith('.test.js')), /radar_diseno_clasico/)).toEqual(['src/app/tema-y-barra.js']);
  });
});

describe('los E2E corren en B sin pedirlo', () => {
  test('radar.mjs no exporta cambiarDiseno ni fija el diseño clásico', () => {
    const r = readFileSync(join(RAIZ, 'pruebas/radar.mjs'), 'utf8');
    expect(r).not.toMatch(/cambiarDiseno|radar_diseno_clasico/);
  });
  test('ningún spec usa cambiarDiseno ni un helper enB', () => {
    expect(con(PRUEBAS, /cambiarDiseno|const enB\b/)).toEqual([]);
  });
  test('radar_diseno_clasico aparece solo en el spec que prueba que una preferencia vieja entra a B', () => {
    expect(con(PRUEBAS, /radar_diseno_clasico/)).toEqual(['pruebas/s60-b-por-defecto.spec.mjs']);
  });
});

describe('B es el único diseño', () => {
  test('app/tema-y-barra.js no elige ni aplica versión', () => {
    for (const f of ['disenoGuardado', 'aplicarDiseno', 'elegirDiseno', 'montarInterruptorDiseno']) expect(f in temaYBarra, f).toBe(false);
  });
  test('index.html abre con data-diseno="b" fijo en <html>', () => {
    expect(leer('index.html')).toMatch(/<html lang="es" data-diseno="b">/);
  });
  test('arranque.js limpia las claves viejas y no aplica versión', () => {
    const a = leer('src/app/arranque.js');
    expect(a).toMatch(/limpiarDisenoViejo\(\);/);
    expect(a).not.toMatch(/aplicarDiseno|disenoGuardado|dataset\.diseno/);
  });
});

describe('no hay interruptor «Diseño clásico»', () => {
  test('ni en index.html', () => {
    const html = leer('index.html');
    for (const x of ['data-diseno-clasico', 'id="cfgClasico"', 'id="cfgDiseno"', 'Diseño clásico']) expect(html, x).not.toContain(x);
  });
  test('ni en el CSS', () => {
    const css = archivos(join(RAIZ, 'src', 'estilos'), ['.css']).map(p => relative(RAIZ, p));
    expect(css.length).toBeGreaterThan(5);
    for (const f of css) expect(leer(f), f).not.toMatch(/cfgdiseno|cfgClasico|diseno-clasico/);
  });
});
