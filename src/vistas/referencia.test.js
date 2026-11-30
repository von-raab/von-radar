// La línea "Referencia de alcance" con el estado del Radar (hallazgo datos-y-calculos-4, 2026-11-18): los tamaños medidos
// salen de M.eficiencia (la campaña medida), los valores de CFG y lo medido de CFG_DEF. Datos sintéticos.
import { describe, test, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fijarDatos } from '../datos/memoria.js';

let R, E;
beforeAll(async () => {
  fijarDatos({ meta: {
    bench: { emv_imp: 10, imp_seg_INSTA: 0.1, imp_seg_TIK_TOK: 0.2, activacion: 0.5, campana_base: 'Campaña Sintética',
      n_posts: 28 },
    eficiencia: [{ tramo: 'Nano', piezas: 20, publicaron: 9 }, { tramo: 'Micro', piezas: 8, publicaron: 4 }],
  }, personas: [] }, { email: 'sintetico@example.com', rol: 'equipo', nombre: null });
  R = await import('./referencia.js');
  E = await import('../app/estado.js');
});

describe('referenciaDe', () => {
  test('con los tamaños de los creadores proyectados, cuántas piezas y de qué tamaño', () => {
    expect(R.referenciaDe([{ tramo: 'Micro', seg: 20000 }, { tramo: 'Macro', seg: 300000 }]))
      .toBe('Referencia de alcance: medida con 28 piezas de creadores Nano y Micro en Campaña Sintética. Macro no tiene '
        + 'medición propia: usa la de Nano y Micro. Un admin la puede ajustar por tamaño en Ajustes y fórmulas.');
  });
  test('sigue a CFG: un ajuste por tamaño se ve al tiro', () => {
    E.CFG.ref_tramo = { Macro: { imp_seg_INSTA: 0.04 } };
    expect(R.referenciaDe([{ tramo: 'Macro', seg: 300000 }])).toContain('en Macro, ajustada por un admin: Instagram 4%');
    E.CFG.ref_tramo = {};
  });
  test('la nota escapa y se marca para encontrarla', () => {
    expect(R.notaReferencia([])).toMatch(/^<p class="nota refalc" data-ref-alcance>Referencia de alcance: /);
  });
});

// Donde se muestra una proyección (en B) va la línea: la nota bajo los KPI y el pie de Crear campaña, el brief copiable,
// la nota de la comparación y la propuesta de scouting (para el cliente, sin mandar a Ajustes).
// Crear campaña es vistas/campanas.js y su carpeta vistas/campanas/ (orden-archivos): se lee todo junto.
const codigoDeCampanas = () => [join(import.meta.dirname, 'campanas.js'), ...(existsSync(join(import.meta.dirname, 'campanas'))
  ? readdirSync(join(import.meta.dirname, 'campanas')).filter(f => f.endsWith('.js') && !f.endsWith('.test.js'))
    .map(f => join(import.meta.dirname, 'campanas', f)) : [])].map(f => readFileSync(f, 'utf8')).join('\n');
describe('las vistas que proyectan citan la referencia', () => {
  const leer = f => readFileSync(join(import.meta.dirname, f), 'utf8');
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
