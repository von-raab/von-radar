// Compara las capturas de dos versiones, pixel a pixel (RGBA, sin tolerancia: la página es repetible y una diferencia de
// un tono es una diferencia). Lo usa scripts/revision-visual/revision.mjs; también se corre solo:
//
//   node scripts/revision-visual/comparar.mjs <carpeta-antes> <carpeta-despues> [--detalle]
//
// Imprime "N pares, M iguales" y una línea por cada par distinto. Con --detalle, además, la diferencia más grande de un
// canal (0-255), cuántos pixeles caen en cada tramo de diferencia, las zonas (filas seguidas con diferencias) y una
// imagen por par en <carpeta de las dos>/diferencias/: antes | después | lo distinto en magenta. Si las dos capturas
// no miden lo mismo, el detalle compara el área común (la parte de arriba y de la izquierda).
// Sale con 0 si todo es igual y con 1 si algo cambió. Test: comparar.test.js.
import { readdirSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

/** Filas con diferencias a esta distancia o menos van en la misma zona. */
const JUNTAR_FILAS = 3;
/** Tramos de la diferencia más grande de un canal en un pixel. */
const TRAMOS = [[5, '<5'], [20, '<20'], [60, '<60'], [Infinity, '>=60']];

/** @typedef {{x0: number, x1: number, y0: number, y1: number, px: number}} Zona */
/**
 * @typedef {{igual: boolean, ancho: number, alto: number, tamano: null | {antes: number[], despues: number[]},
 *   px: number, max: number, tramos: Record<string, number>, zonas: Zona[]}} Resultado
 * `tamano` solo si no miden lo mismo; `px`, `max`, `tramos` y `zonas` son del área común.
 */

/** @param {string | Buffer} img */
const leer = async img => {
  const { data, info } = await sharp(img).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, ancho: info.width, alto: info.height };
};

/** Recorta un raw RGBA a w x h desde arriba a la izquierda. */
const recortar = (img, w, h) => {
  if (img.ancho === w && img.alto === h) return img.data;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) img.data.copy(out, y * w * 4, y * img.ancho * 4, (y * img.ancho + w) * 4);
  return out;
};

/** La diferencia de cada pixel: el canal que más cambió (0 = igual). */
const diferencias = (a, b) => {
  const d = new Uint8Array(a.length / 4);
  for (let i = 0, p = 0; i < a.length; i += 4, p++) {
    d[p] = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
  }
  return d;
};

/**
 * Compara dos PNG (rutas o Buffers).
 * @param {string | Buffer} a antes @param {string | Buffer} b después
 * @returns {Promise<Resultado>}
 */
export const compararPng = async (a, b) => {
  const [A, B] = await Promise.all([leer(a), leer(b)]);
  const mismoTamano = A.ancho === B.ancho && A.alto === B.alto;
  const ancho = Math.min(A.ancho, B.ancho); const alto = Math.min(A.alto, B.alto);
  const tamano = mismoTamano ? null : { antes: [A.ancho, A.alto], despues: [B.ancho, B.alto] };
  const tramos = Object.fromEntries(TRAMOS.map(([, n]) => [n, 0]));
  if (mismoTamano && A.data.equals(B.data)) return { igual: true, ancho, alto, tamano, px: 0, max: 0, tramos, zonas: [] };
  const d = diferencias(recortar(A, ancho, alto), recortar(B, ancho, alto));
  let px = 0; let max = 0;
  /** @type {Zona[]} */
  const zonas = [];
  let z = null;
  for (let y = 0; y < alto; y++) {
    let x0 = -1; let x1 = -1; let n = 0;
    for (let x = 0, p = y * ancho; x < ancho; x++, p++) {
      const v = d[p];
      if (!v) continue;
      n++; if (x0 < 0) x0 = x; x1 = x;
      if (v > max) max = v;
      tramos[TRAMOS.find(([tope]) => v < tope)[1]]++;
    }
    if (!n) continue;
    px += n;
    if (z && y - z.y1 <= JUNTAR_FILAS) { z.y1 = y; z.x0 = Math.min(z.x0, x0); z.x1 = Math.max(z.x1, x1); z.px += n; }
    else { z = { x0, x1, y0: y, y1: y, px: n }; zonas.push(z); }
  }
  return { igual: px === 0 && mismoTamano, ancho, alto, tamano, px, max, tramos, zonas };
};

/** La caja que junta todas las zonas, o null. @param {Zona[]} zonas */
export const cajaDe = zonas => zonas.length ? zonas.reduce((c, z) => ({
  x0: Math.min(c.x0, z.x0), x1: Math.max(c.x1, z.x1), y0: Math.min(c.y0, z.y0), y1: Math.max(c.y1, z.y1), px: c.px + z.px })) : null;

/**
 * Una línea que describe un par distinto; con `detalle`, más líneas con el máximo, los tramos y las zonas.
 * @param {string} archivo @param {Resultado} r @param {{detalle?: boolean}} [o] @returns {string[]}
 */
export const describir = (archivo, r, { detalle = false } = {}) => {
  const caja = cajaDe(r.zonas);
  const donde = caja ? `${r.px} px distintos (y ${caja.y0}-${caja.y1})` : 'sin pixeles distintos en el área común';
  const linea = r.tamano
    ? `${archivo}: tamaño ${r.tamano.antes.join('x')} → ${r.tamano.despues.join('x')}; ${donde}`
    : `${archivo}: ${donde}`;
  if (!detalle || !caja) return [linea];
  const tramos = Object.entries(r.tramos).filter(([, n]) => n).map(([t, n]) => `${t}: ${n}`).join(', ');
  const zonas = r.zonas.slice(0, 8).map(z => `x ${z.x0}-${z.x1} y ${z.y0}-${z.y1} (${z.px} px)`);
  const mas = r.zonas.length > 8 ? [`… y ${r.zonas.length - 8} zonas más`] : [];
  return [linea, `    máx. ${r.max} · ${tramos}`, `    ${r.zonas.length} zona(s): ${[...zonas, ...mas].join('; ')}`];
};

/** El borde alrededor de la caja en la imagen de diferencia, y su alto máximo. */
const MARGEN = 24;
const ALTO_MAX = 1600;

/**
 * Guarda antes | después | lo distinto en magenta (sobre el después aclarado), recortado a la caja de las zonas.
 * @param {string | Buffer} a @param {string | Buffer} b @param {Resultado} r @param {string} ruta
 */
export const imagenDeDiferencia = async (a, b, r, ruta) => {
  const caja = cajaDe(r.zonas);
  if (!caja) return false;
  const [A, B] = await Promise.all([leer(a), leer(b)]);
  const x0 = Math.max(0, caja.x0 - MARGEN); const y0 = Math.max(0, caja.y0 - MARGEN);
  const w = Math.min(r.ancho, caja.x1 + MARGEN + 1) - x0;
  const h = Math.min(r.alto, caja.y1 + MARGEN + 1, y0 + ALTO_MAX) - y0;
  const trozo = img => {
    const out = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) img.data.copy(out, y * w * 4, ((y0 + y) * img.ancho + x0) * 4, ((y0 + y) * img.ancho + x0 + w) * 4);
    return out;
  };
  const ta = trozo(A); const tb = trozo(B);
  const marca = Buffer.alloc(w * h * 4);
  for (let i = 0; i < marca.length; i += 4) {
    const distinto = ta[i] !== tb[i] || ta[i + 1] !== tb[i + 1] || ta[i + 2] !== tb[i + 2] || ta[i + 3] !== tb[i + 3];
    if (distinto) { marca[i] = 255; marca[i + 1] = 0; marca[i + 2] = 255; }
    else for (let k = 0; k < 3; k++) marca[i + k] = 255 - Math.round((255 - tb[i + k]) * 0.25);
    marca[i + 3] = 255;
  }
  const SEP = 8;
  const raw = buf => ({ input: buf, raw: { width: w, height: h, channels: 4 } });
  await sharp({ create: { width: w * 3 + SEP * 2, height: h, channels: 4, background: '#808080' } })
    .composite([{ ...raw(ta), left: 0, top: 0 }, { ...raw(tb), left: w + SEP, top: 0 }, { ...raw(marca), left: (w + SEP) * 2, top: 0 }])
    .png().toFile(ruta);
  return true;
};

/**
 * Compara todos los PNG de dos carpetas, por nombre. Un PNG que está en una sola cuenta como par distinto.
 * @param {string} antes @param {string} despues
 * @param {{diferencias?: string}} [o] carpeta donde dejar las imágenes de diferencia (si no, no se hacen)
 * @returns {Promise<{pares: number, iguales: number, distintos: {archivo: string, falta?: 'antes' | 'despues', r?: Resultado}[]}>}
 */
export const compararCarpetas = async (antes, despues, { diferencias: carpeta } = {}) => {
  const pngs = d => new Set(readdirSync(d).filter(f => f.endsWith('.png')));
  const [enA, enB] = [pngs(antes), pngs(despues)];
  const archivos = [...new Set([...enA, ...enB])].sort();
  const distintos = [];
  let iguales = 0;
  if (carpeta) mkdirSync(carpeta, { recursive: true });
  for (const archivo of archivos) {
    if (!enA.has(archivo) || !enB.has(archivo)) { distintos.push({ archivo, falta: enA.has(archivo) ? 'despues' : 'antes' }); continue; }
    const [a, b] = [join(antes, archivo), join(despues, archivo)];
    const r = await compararPng(a, b);
    if (r.igual) { iguales++; continue; }
    distintos.push({ archivo, r });
    if (carpeta) await imagenDeDiferencia(a, b, r, join(carpeta, archivo));
  }
  return { pares: archivos.length, iguales, distintos };
};

/** Las líneas del resumen. @param {Awaited<ReturnType<typeof compararCarpetas>>} c @param {{detalle?: boolean}} [o] */
export const resumen = (c, { detalle = false } = {}) => [
  `${c.pares} pares, ${c.iguales} iguales`,
  ...c.distintos.flatMap(d => d.falta
    ? [`  ${d.archivo}: falta en ${d.falta === 'antes' ? 'antes' : 'después'}`]
    : describir(d.archivo, d.r, { detalle }).map(l => '  ' + l)),
];

const principal = async () => {
  const args = process.argv.slice(2);
  const detalle = args.includes('--detalle');
  const [antes, despues] = args.filter(a => !a.startsWith('--')).map(a => resolve(a));
  if (!antes || !despues) {
    console.error('Uso: node scripts/revision-visual/comparar.mjs <carpeta-antes> <carpeta-despues> [--detalle]');
    process.exit(2);
  }
  const diferencias = detalle ? join(dirname(despues), 'diferencias') : undefined;
  const c = await compararCarpetas(antes, despues, { diferencias });
  resumen(c, { detalle }).forEach(l => console.log(l));
  if (diferencias && c.distintos.some(d => d.r)) console.log(`Imágenes de las diferencias: ${diferencias}`);
  process.exitCode = c.distintos.length ? 1 : 0;
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await principal();
