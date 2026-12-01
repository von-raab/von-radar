// PT-1 (S116): la fecha y la hora de Chile se calculan solo en src/calculo/fechas.js (hoyChile, diaDeChile, sumarDias,
// partesChile, instanteChile y ZONA_CHILE). Había 7 copias de "sumar días" con 4 nombres, 3 formateadores de la fecha
// de Chile y 2 desfases con UTC de signo opuesto, y cada arreglo de fechas dejaba otros lugares mal (BUG-11: el
// formulario vencía una hora antes; BUG-12: Auditoría contaba desde la medianoche del aparato). Este test falla si
// vuelve a aparecer otra definición en src/. Se revisa el JS sin los comentarios.
//
// Fuera de src/ quedan las de las Edge Functions (supabase/functions/captura/: perfiles.js, topes.js y mapeo.js):
// Deno no importa src/ y PRD v5.2 §5.12 deja las funciones sin tocar en orden-archivos.
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const raiz = join(import.meta.dirname, '..', '..');
const sinComentarios = t => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, ' ');
const JS = readdirSync(join(raiz, 'src'), { recursive: true })
  .filter(n => typeof n === 'string' && n.endsWith('.js') && !n.endsWith('.test.js'))
  .map(n => ({ ruta: relative(raiz, join(raiz, 'src', n)).split(sep).join('/'),
    texto: sinComentarios(readFileSync(join(raiz, 'src', n), 'utf8')) }));
const FECHAS = 'src/calculo/fechas.js';
const fuera = JS.filter(f => f.ruta !== FECHAS);

// Los formateadores de TEXTO que pueden llevar la zona de Chile (ZONA_CHILE, importada de fechas.js) a propósito, cada
// uno con su porqué: los que escriben una hora o una fecha con hora para leer y no calculan el día. Hoy no hay
// ninguno: la hora de una corrida (captura.js) y la de una historia (historias-capturadas.js) salen de partesChile.
// Uno nuevo se agrega aquí con su razón; si lo que necesita es la fecha o la hora como datos, va con partesChile.
/** @type {Record<string, string>} */
const FORMATEADORES_DE_TEXTO = {};

// Los nombres de las copias que había (y los de fechas.js): ninguno se define fuera de fechas.js.
const NOMBRES = ['sumarDias', 'masDias', 'diaMasCli', 'menosDias', 'ayerDe', 'FECHA_CHILE', 'diaDeChile', 'diaChile',
  'desfaseChile', 'desfase', 'partesChile', 'instanteChile', 'hoyChile', 'ZONA', 'ZONA_CAPTURA', 'ZONA_CHILE'];

describe('PT-1: una sola hora de Chile, en calculo/fechas.js', () => {
  // S117 (UX-14) suma fechaComoISO: lee las fechas escritas de otras formas y usa diaDeChile para un instante.
  test('fechas.js define hoyChile, diaDeChile, sumarDias, partesChile, instanteChile, fechaComoISO y ZONA_CHILE', async () => {
    const f = await import('../calculo/fechas.js');
    expect(Object.keys(f).sort()).toEqual(['ZONA_CHILE', 'diaDeChile', 'fechaComoISO', 'hoyChile', 'instanteChile',
      'partesChile', 'sumarDias']);
  });

  test('"America/Santiago" se escribe solo en fechas.js', () => {
    expect(fuera.filter(f => f.texto.includes('America/Santiago')).map(f => f.ruta)).toEqual([]);
  });

  test('nadie más define "hoy", sumar días, las partes de una fecha o el desfase de Chile', () => {
    const malas = fuera.flatMap(f => NOMBRES.filter(n => new RegExp(`\\b(const|let|var|function)\\s+${n}\\b`).test(f.texto))
      .map(n => `${f.ruta}: ${n}`));
    expect(malas).toEqual([]);
  });

  test('nadie más suma días a mano (Date.UTC con + días y toISOString, o setUTCDate)', () => {
    const SUMA = /Date\.UTC\([^()]*[+-]\s*\w+\s*\)\s*\)\s*\.toISOString\(\)|setUTCDate\(/;
    expect(fuera.filter(f => SUMA.test(f.texto)).map(f => f.ruta)).toEqual([]);
  });

  test('la zona de Chile en un formateador, solo en los de texto de la lista (con su porqué)', () => {
    const conZona = fuera.filter(f => /timeZone:\s*ZONA_CHILE\b/.test(f.texto)).map(f => f.ruta).sort();
    expect(conZona).toEqual(Object.keys(FORMATEADORES_DE_TEXTO).sort());
  });
});
