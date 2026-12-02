// Mejoras · el reporte final que recibe el cliente, impreso y en el celular (estilos/reporte-final.css, el mismo CSS
// de /p/reporte y de la vista del Radar en B).
//
//   * Las cifras de "Los mejores contenidos" no se parten en dos líneas ni se salen de la tarjeta a ningún ancho ni al
//     imprimir (antes: '$12.445.6' / '25' a 600 y 900 px y en el PDF, por overflow-wrap:anywhere en 3 columnas).
//   * Al imprimir, la tabla "Por creador" puede empezar en la misma página (antes saltaba entera y dejaba media página
//     en blanco) y el Total sale una sola vez, al final (antes Chrome repetía el tfoot al pie de cada página).
//   * En el celular, la columna del creador queda fija al deslizar la tabla y un degradado en el borde derecho avisa
//     que hay más columnas; en escritorio y al imprimir la tabla queda como antes.
//
// Sin Supabase: la página pública se abre con las dos RPC contestadas acá (page.route) con un reporte sintético de
// 40 creadores y 60 piezas. Ningún dato real.
import { test, expect } from '@playwright/test';
import { bloquearRedExterna } from './radar.mjs';

const TOKEN = 'R'.repeat(43);
const RUTA = `/p/reporte/${TOKEN}`;

// 40 creadores con usuarios largos y 60 piezas con cifras de 8 dígitos (las que se partían).
const reporte = () => {
  const creadores = Array.from({ length: 40 }, (_, i) => ({
    n: i + 1, usuario: `creadora.sintetica.${String(i + 1).padStart(2, '0')}`, seg: 20000 + i * 1371, redes: ['INSTA', 'TIKTOK'],
    activado: i < 30, piezas: i < 30 ? 2 : null, impresiones: i < 30 ? 120000 + i * 3917 : null, emv: i < 30 ? 1500000 + i * 87013 : null,
    estado: i < 30 ? 'publico' : 'invitado', piezas_por_formato: { reel: 1, post: 1 },
  }));
  const piezas = Array.from({ length: 60 }, (_, i) => ({
    n: (i % 30) + 1, usuario: `creadora.sintetica.${String((i % 30) + 1).padStart(2, '0')}`, red: i % 2 ? 'TIKTOK' : 'INSTA',
    tipo: i % 2 ? 'video' : 'reel', fecha: '2026-11-01', link: `https://www.instagram.com/reel/Sintetico${i}xyz/`,
    impresiones: 1234567 + i * 1013, alcance: 900000 + i * 777, er: 0.031 + (i % 7) / 1000, emv: 12445625 - i * 10007, origen: 'radar',
  }));
  return {
    campana: { nombre: 'Campaña sintética de verano', cliente: 'Cliente de prueba', desde: '2026-10-01', hasta: '2026-11-30',
      objetivo: 'Alcance en la temporada', plataformas: ['INSTA', 'TIKTOK'], formatos: ['reel', 'video'], keywords: ['verano'] },
    creadores, piezas,
  };
};

const abrir = async (page, { width, height = 900 }) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', e => errores.push(String(e)));
  await page.route('**/rest/v1/rpc/enlace_publico_estado*', route => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ valido: true, tipo: 'reporte', vence: '2099-01-01T00:00:00Z' }) }));
  await page.route('**/rest/v1/rpc/reporte_publico*', route => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify(reporte()) }));
  await page.setViewportSize({ width, height });
  await page.goto(RUTA);
  await expect(page.locator('#pubContenido .rf')).toBeVisible();
  await expect(page.locator('#rfMejores .rf-pieza')).toHaveCount(6);
  await expect(page.locator('#rfCreadores tbody tr')).toHaveCount(40);
  return errores;
};

// Cada cifra de las tarjetas: cuántas líneas ocupa su texto y si se sale de la tarjeta.
const cifrasDeTarjetas = page => page.locator('#rfMejores').evaluate(sec => [...sec.querySelectorAll('.rf-pieza-cifras dd')].map(dd => {
  const r = document.createRange();
  r.selectNodeContents(dd);
  const lineas = new Set([...r.getClientRects()].map(x => Math.round(x.top))).size;
  const caja = r.getBoundingClientRect();
  const tarjeta = dd.closest('.rf-pieza').getBoundingClientRect();
  return { texto: dd.textContent, lineas, fuera: caja.right > tarjeta.right + 0.5 || caja.left < tarjeta.left - 0.5 };
}));

test('las cifras de los mejores contenidos van enteras en una línea y dentro de la tarjeta, a todo ancho y al imprimir', async ({ page }) => {
  const errores = await abrir(page, { width: 1280 });
  const casos = [390, 600, 768, 900, 1024, 1280].map(width => ({ width, media: 'screen' }))
    .concat([{ width: 718, media: 'print' }]);   // A4 con los márgenes de Chrome: unos 718 px de ancho útil
  for (const { width, media } of casos) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ media });
    const cifras = await cifrasDeTarjetas(page);
    expect(cifras, `${media} ${width} px`).toHaveLength(18);
    expect(cifras.filter(c => c.lineas !== 1 || c.fuera), `${media} ${width} px`).toEqual([]);
  }
  await page.emulateMedia({ media: 'screen' });
  expect(errores).toEqual([]);
});

test('al imprimir, la tabla por creador no salta entera de página y el Total sale una sola vez, al final', async ({ page }) => {
  const errores = await abrir(page, { width: 718 });
  await page.emulateMedia({ media: 'print' });
  const imp = await page.locator('#rfCreadores').evaluate(sec => ({
    tabla: getComputedStyle(sec.querySelector('.rf-tabla')).breakInside,
    fila: getComputedStyle(sec.querySelector('tbody tr')).breakInside,
    // un tfoot que no es table-footer-group no se repite al pie de cada página
    tfoot: getComputedStyle(sec.querySelector('tfoot')).display,
    primera: getComputedStyle(sec.querySelector('tbody th')).position,
  }));
  expect(imp).toEqual({ tabla: 'auto', fila: 'avoid', tfoot: 'table-row-group', primera: 'static' });
  // el Total sigue después de la última fila
  const pos = await page.locator('#rfCreadores').evaluate(sec => ({
    ultima: sec.querySelector('tbody tr:last-child').getBoundingClientRect().bottom,
    total: sec.querySelector('tfoot tr').getBoundingClientRect().top,
  }));
  expect(pos.total).toBeGreaterThanOrEqual(pos.ultima - 0.5);
  await page.emulateMedia({ media: 'screen' });
  expect(errores).toEqual([]);
});

// Lo que se ve de la tabla por creador después de deslizarla hasta el final.
const tablaDeslizada = page => page.locator('#rfCreadores .rf-tabla').evaluate(t => {
  t.scrollLeft = t.scrollWidth;
  const caja = t.getBoundingClientRect();
  const celda = t.querySelector('tbody tr:nth-child(3) th').getBoundingClientRect();
  const cab = t.querySelector('thead th').getBoundingClientRect();
  const st = getComputedStyle(t);
  const res = {
    desliza: t.scrollWidth > t.clientWidth,
    nombreVisible: celda.left >= caja.left - 0.5 && celda.left <= caja.left + 1.5,
    cabeceraVisible: cab.left >= caja.left - 0.5 && cab.left <= caja.left + 1.5,
    aviso: /gradient/.test(st.backgroundImage),
  };
  t.scrollLeft = 0;
  return res;
});

test('en el celular, la columna del creador queda fija al deslizar y un degradado avisa que hay más columnas', async ({ page }) => {
  const errores = await abrir(page, { width: 390, height: 844 });
  expect(await tablaDeslizada(page)).toEqual({ desliza: true, nombreVisible: true, cabeceraVisible: true, aviso: true });
  // la celda fija tapa lo que pasa por debajo: tiene el fondo de la tabla, sin transparencia
  const fondos = await page.locator('#rfCreadores .rf-tabla').evaluate(t => ({
    tabla: getComputedStyle(t).backgroundColor,
    celdas: [...t.querySelectorAll(':is(thead,tbody,tfoot) tr > :first-child')].map(c => getComputedStyle(c).backgroundColor),
  }));
  expect(new Set(fondos.celdas)).toEqual(new Set([fondos.tabla]));
  expect(fondos.tabla).not.toBe('rgba(0, 0, 0, 0)');
  // la página no se desborda hacia el costado
  const { ancho, doc } = await page.evaluate(() => ({ ancho: innerWidth, doc: document.documentElement.scrollWidth }));
  expect(doc).toBeLessThanOrEqual(ancho);
  // en escritorio la tabla cabe: ni columna fija ni degradado
  await page.setViewportSize({ width: 1280, height: 900 });
  const escritorio = await page.locator('#rfCreadores .rf-tabla').evaluate(t => ({
    desliza: t.scrollWidth > t.clientWidth, primera: getComputedStyle(t.querySelector('tbody th')).position,
    aviso: /gradient/.test(getComputedStyle(t).backgroundImage),
  }));
  expect(escritorio).toEqual({ desliza: false, primera: 'static', aviso: false });
  // impreso en una hoja angosta tampoco: la tabla se imprime entera
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ media: 'print' });
  const impreso = await page.locator('#rfCreadores .rf-tabla').evaluate(t => ({
    primera: getComputedStyle(t.querySelector('tbody th')).position, aviso: /gradient/.test(getComputedStyle(t).backgroundImage),
  }));
  expect(impreso).toEqual({ primera: 'static', aviso: false });
  await page.emulateMedia({ media: 'screen' });
  expect(errores).toEqual([]);
});
