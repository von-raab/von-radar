// 2026-11-19 (decisión del usuario): el diseño clásico (A) se retiró. B es lo único: no queda esB() ni ramas de A en el
// código, ni el evento `radar:diseno` con que se cambiaba de versión sin recargar, ni el puente con que los E2E pasaban
// a A (elegirDiseno / cambiarDiseno), ni los E2E que entraban a B con un helper (enB) o a A con radar_diseno_clasico.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const archivos = (dir, ext) => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  if (statSync(p).isDirectory()) return f === 'node_modules' ? [] : archivos(p, ext);
  return ext.some(e => f.endsWith(e)) ? [p] : [];
});
const con = (lista, re) => lista.filter(p => re.test(readFileSync(p, 'utf8'))).map(p => relative(RAIZ, p)).sort();
// los tests que revisan justamente que esos nombres ya no estén
const PROPIOS = ['solo-b.test.js', 'diseno.test.js', 'version.test.js'];
const SRC = archivos(join(RAIZ, 'src'), ['.js']).filter(p => !PROPIOS.some(f => p.endsWith('/' + f)));
const PRUEBAS = archivos(join(RAIZ, 'pruebas'), ['.mjs']);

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
  test('la clave del diseño clásico solo la nombra diseno.js, para borrarla', () => {
    expect(con(SRC.filter(p => !p.endsWith('.test.js')), /radar_diseno_clasico/)).toEqual(['src/diseno.js']);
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
