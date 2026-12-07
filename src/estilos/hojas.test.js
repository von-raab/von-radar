// La app carga sus estilos de una sola forma: index.html enlaza fuentes.css y app.css, y app.css importa cada hoja de
// radar/ y pantallas/ una vez, en el orden en que se pisan. Una hoja que no está en app.css no se carga (y nadie lo
// nota).
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { HOJAS, leerArea } from './hojas.js';

const DIR = import.meta.dirname;
const css = dir => readdirSync(join(DIR, dir)).filter(n => n.endsWith('.css')).map(n => `${dir}/${n}`);
// reporte-final-radar.css la importa vistas/reporte-final.js, que carga aparte
const APARTE = ['pantallas/reporte-final-radar.css'];

describe('cómo se cargan los estilos de la app', () => {
  test('index.html enlaza fuentes.css y app.css, y ninguna otra hoja', () => {
    const html = readFileSync(join(DIR, '..', '..', 'index.html'), 'utf8');
    const hojas = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(m => m[1]);
    expect(hojas).toEqual(['/src/estilos/fuentes.css', '/src/estilos/app.css']);
  });

  test('app.css importa cada hoja de radar/ y pantallas/ una sola vez, primero las de radar/', () => {
    expect(new Set(HOJAS).size).toBe(HOJAS.length);
    expect([...HOJAS].sort()).toEqual([...css('radar'), ...css('pantallas')].filter(h => !APARTE.includes(h)).sort());
    const ultimaRadar = HOJAS.findLastIndex(h => h.startsWith('radar/'));
    expect(HOJAS.findIndex(h => h.startsWith('pantallas/'))).toBe(ultimaRadar + 1);
  });

  test('las hojas de un área van seguidas y leerArea las une en ese orden', () => {
    const areas = ['pantallas/base', 'pantallas/creadores', 'pantallas/campanas', 'pantallas/analitica', 'pantallas/admin'];
    for (const area of areas) {
      const idx = HOJAS.flatMap((h, i) => (h.startsWith(`${area}-`) ? [i] : []));
      expect(idx.length, area).toBeGreaterThan(1);
      expect(idx.at(-1) - idx[0], area).toBe(idx.length - 1);
      expect(leerArea(area)).toBe(idx.map(i => readFileSync(join(DIR, HOJAS[i]), 'utf8')).join('\n'));
    }
  });
});

// S115 (COD-12): dos hojas con el mismo nombre en carpetas distintas confunden a quien busca una (había dos
// reporte-final.css: la compartida con la página pública y la del Radar).
test('ninguna hoja de src/estilos/ repite el nombre de otra', () => {
  const nombres = readdirSync(DIR, { recursive: true }).filter(n => n.endsWith('.css')).map(n => n.split('/').at(-1));
  expect(nombres.filter((n, i) => nombres.indexOf(n) !== i)).toEqual([]);
});
