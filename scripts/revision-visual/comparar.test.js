// La lógica de comparar de la revisión visual (comparar.mjs) con PNG armados aquí: iguales, distintos, de distinto
// tamaño, carpetas con un PNG de un solo lado y la imagen de la diferencia.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { compararPng, compararCarpetas, describir, imagenDeDiferencia, resumen, cajaDe } from './comparar.mjs';

/** Un PNG blanco de w x h, con rectángulos de color encima. @param {number} w @param {number} h */
const png = (w, h, rects = []) => sharp({ create: { width: w, height: h, channels: 4, background: '#ffffff' } })
  .composite(rects.map(({ x, y, ancho, alto, color }) => ({
    input: { create: { width: ancho, height: alto, channels: 4, background: color } }, left: x, top: y })))
  .png().toBuffer();

let blanco; let conMancha; let conDos; let masAlto; let casiIgual;
beforeAll(async () => {
  blanco = await png(20, 10);
  conMancha = await png(20, 10, [{ x: 5, y: 3, ancho: 2, alto: 2, color: '#ff0000' }]);
  // dos manchas lejos una de otra: dos zonas
  conDos = await png(20, 30, [{ x: 1, y: 1, ancho: 1, alto: 1, color: '#000000' }, { x: 10, y: 20, ancho: 3, alto: 1, color: '#000000' }]);
  masAlto = await png(20, 12);
  casiIgual = await png(20, 10, [{ x: 0, y: 0, ancho: 1, alto: 1, color: '#fefefe' }]);
});

describe('compararPng', () => {
  test('dos PNG iguales', async () => {
    const r = await compararPng(blanco, await png(20, 10));
    expect(r).toMatchObject({ igual: true, tamano: null, px: 0, max: 0, zonas: [] });
  });

  test('dos PNG distintos: cuántos pixeles, cuánto y dónde', async () => {
    const r = await compararPng(blanco, conMancha);
    expect(r.igual).toBe(false);
    expect(r.px).toBe(4);
    expect(r.max).toBe(255);
    expect(r.tramos).toEqual({ '<5': 0, '<20': 0, '<60': 0, '>=60': 4 });
    expect(r.zonas).toEqual([{ x0: 5, x1: 6, y0: 3, y1: 4, px: 4 }]);
    expect(describir('a.png', r)).toEqual(['a.png: 4 px distintos (y 3-4)']);
  });

  test('una diferencia de un tono también cuenta', async () => {
    const r = await compararPng(blanco, casiIgual);
    expect(r).toMatchObject({ igual: false, px: 1, max: 1, tramos: { '<5': 1 } });
  });

  test('las filas con diferencias lejos unas de otras son zonas aparte', async () => {
    const r = await compararPng(await png(20, 30), conDos);
    expect(r.zonas).toEqual([{ x0: 1, x1: 1, y0: 1, y1: 1, px: 1 }, { x0: 10, x1: 12, y0: 20, y1: 20, px: 3 }]);
    expect(cajaDe(r.zonas)).toEqual({ x0: 1, x1: 12, y0: 1, y1: 20, px: 4 });
    const [, maximo, zonas] = describir('b.png', r, { detalle: true });
    expect(maximo).toBe('    máx. 255 · >=60: 4');
    expect(zonas).toBe('    2 zona(s): x 1-1 y 1-1 (1 px); x 10-12 y 20-20 (3 px)');
  });

  test('de distinto tamaño: no son iguales aunque el área común lo sea', async () => {
    const r = await compararPng(blanco, masAlto);
    expect(r).toMatchObject({ igual: false, tamano: { antes: [20, 10], despues: [20, 12] }, ancho: 20, alto: 10, px: 0 });
    expect(describir('c.png', r)).toEqual(['c.png: tamaño 20x10 → 20x12; sin pixeles distintos en el área común']);
  });

  test('de distinto tamaño y además distintos arriba: dice dónde, en el área común', async () => {
    const r = await compararPng(conMancha, masAlto);
    expect(r).toMatchObject({ igual: false, px: 4, zonas: [{ x0: 5, x1: 6, y0: 3, y1: 4, px: 4 }] });
  });
});

describe('compararCarpetas', () => {
  let dir;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'comparar-test-'));
    for (const d of ['antes', 'despues']) mkdirSync(join(dir, d));
    writeFileSync(join(dir, 'antes', 'igual.png'), blanco); writeFileSync(join(dir, 'despues', 'igual.png'), blanco);
    writeFileSync(join(dir, 'antes', 'distinta.png'), blanco); writeFileSync(join(dir, 'despues', 'distinta.png'), conMancha);
    writeFileSync(join(dir, 'antes', 'solo-antes.png'), blanco);
    writeFileSync(join(dir, 'despues', 'consola.json'), '{}');   // lo que no es PNG no cuenta
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test('cuenta los pares, los iguales y los que faltan de un lado', async () => {
    const c = await compararCarpetas(join(dir, 'antes'), join(dir, 'despues'));
    expect(c.pares).toBe(3);
    expect(c.iguales).toBe(1);
    expect(resumen(c)).toEqual(['3 pares, 1 iguales', '  distinta.png: 4 px distintos (y 3-4)', '  solo-antes.png: falta en después']);
  });

  test('con carpeta de diferencias, deja antes | después | lo distinto, recortado a las zonas', async () => {
    const diferencias = join(dir, 'diferencias');
    await compararCarpetas(join(dir, 'antes'), join(dir, 'despues'), { diferencias });
    const m = await sharp(join(diferencias, 'distinta.png')).metadata();
    // la caja (2 x 2) con su borde cabe entera en 20 x 10: tres paneles de 20 y dos separadores de 8
    expect([m.width, m.height]).toEqual([20 * 3 + 16, 10]);
    const { data, info } = await sharp(join(diferencias, 'distinta.png')).raw().toBuffer({ resolveWithObject: true });
    const pixel = (x, y) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)];
    expect(pixel(5, 3)).toEqual([255, 255, 255]);        // antes: blanco
    expect(pixel(28 + 5, 3)).toEqual([255, 0, 0]);       // después: la mancha roja
    expect(pixel(56 + 5, 3)).toEqual([255, 0, 255]);     // lo distinto, en magenta
  });

  test('sin diferencias, no hace imagen', async () => {
    expect(await imagenDeDiferencia(blanco, blanco, await compararPng(blanco, blanco), join(dir, 'nada.png'))).toBe(false);
  });
});
