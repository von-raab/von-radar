// Los textos de la proyección, en las vistas que la muestran (COD-10, S116: venía de vistas/proyeccion-textos.test.js y
// vistas/referencia.test.js, que prueban lo que arman esos textos). Es una regla del código y se revisa leyendo el JS.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const VISTAS = join(import.meta.dirname, '..', 'vistas');
const leer = f => readFileSync(join(VISTAS, f), 'utf8');
// Crear campaña es vistas/campanas.js y su carpeta vistas/campanas/: se lee todo junto.
const codigoDeCampanas = () => [join(VISTAS, 'campanas.js'), ...(existsSync(join(VISTAS, 'campanas'))
  ? readdirSync(join(VISTAS, 'campanas')).filter(f => f.endsWith('.js') && !f.endsWith('.test.js'))
    .map(f => join(VISTAS, 'campanas', f)) : [])].map(f => readFileSync(f, 'utf8')).join('\n');

// Crear campaña arma estos textos con CFG (lo que usa proyectar), nunca con los valores del benchmark BENCH.
describe('Crear campaña (src/vistas/campanas.js y src/vistas/campanas/)', () => {
  const js = codigoDeCampanas();
  test('no cita BENCH.emv_imp, BENCH.imp_seg_* ni BENCH.activacion', () => {
    expect(js.match(/\bBENCH\.(emv_imp|imp_seg_\w+|activacion)\b/g) || []).toEqual([]);
  });
  test('arma la nota, los mensajes y el pie con CFG y CFG_DEF', () => {
    expect(js).toMatch(/notaComoSeCalcula\(BENCH, CFG, CFG_DEF/);
    expect(js).toMatch(/msgsProyectar\(\{[^}]*cfg: CFG, def: CFG_DEF/);
    expect(js).toMatch(/pieProyeccion\(BENCH, CFG, CFG_DEF\)/);
  });
});

// Donde se muestra una proyección va la línea: la nota bajo los KPI y el pie de Crear campaña, el brief copiable,
// la nota de la comparación y la propuesta de scouting (para el cliente, sin mandar a Ajustes).
describe('las vistas que proyectan citan la referencia', () => {
  test('Crear campaña: la nota, el pie y el brief', () => {
    const js = codigoDeCampanas();
    expect(js).toMatch(/proyNota'\)\.innerHTML = notaComoSeCalcula\([^;]*\+ notaReferencia\(gente\)/);
    expect(js).toMatch(/pieCamp[\s\S]{0,400}referenciaDe\(\[\]\)/);
    expect(js).toMatch(/'PROYECCIÓN', ' {2}' \+ referenciaDe\(gente\)/);
  });
  test('la comparación', () => {
    expect(leer('duelo.js')).toMatch(/\$\{esc\(referenciaDe\(ps\)\)\}/);
  });
  test('la propuesta de scouting, para el cliente', () => {
    expect((leer('scouting/propuesta.js').match(/referenciaDe\(ps, \{ paraCliente: true \}\)/g) || []).length).toBe(2);
  });
});
