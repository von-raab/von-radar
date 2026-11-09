// S69 · H-seg 16: pptxgenjs (el export a .pptx) trae image-size 1.x, con dos avisos altos de npm audit (bucles
// infinitos en los parsers de JXL, HEIF e ICNS; arreglado en 2.0.3). package.json lo fuerza con `overrides`. El
// export no lo usa (pptxgenjs no lo importa en ninguno de sus builds); que el .pptx siga saliendo lo prueban
// src/calculo/exportar-reporte.test.js y el E2E de S39.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, test } from 'vitest';

const leer = (ruta) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8'));
const version = (v) => v.split(/[.-]/).slice(0, 3).map(Number);
const alMenos = (v, min) => {
  const [a, b] = [version(v), version(min)];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
};

describe('image-size parchado', () => {
  test('package.json lo fuerza con overrides', () => {
    expect(leer('../package.json').overrides?.['image-size']).toMatch(/^\d+\.\d+\.\d+$/);
  });

  test('la versión instalada (la que trae pptxgenjs) es 2.0.3 o más nueva', () => {
    const lock = leer('../package-lock.json');
    const instaladas = Object.entries(lock.packages)
      .filter(([ruta]) => ruta.endsWith('node_modules/image-size'))
      .map(([, p]) => p.version);
    expect(instaladas.length).toBeGreaterThan(0);
    for (const v of instaladas) expect(alMenos(v, '2.0.3'), `image-size ${v}`).toBe(true);
  });

  test('pptxgenjs sigue cargando', () => {
    const require = createRequire(import.meta.url);
    expect(() => require.resolve('pptxgenjs')).not.toThrow();
  });
});
