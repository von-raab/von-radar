// S45, abrir al instante (solo en B): con una copia local (IndexedDB) del mismo usuario y de menos de 7 días, el
// Radar abre al tiro con ella, marcado "Datos de hace X · actualizando…", y la carga real corre detrás. La copia
// nunca tiene datos de contacto (contactos, despachos ni ediciones de RUT, teléfono, dirección o correo): llegan
// con la carga real. Salir la borra.
// Los tests miran conteos y nombres de tablas, nunca valores de contacto.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, vigilarErrores } from './radar.mjs';
import { CLAVE_SEMILLA, USUARIOS, idDe, leerBase } from './sesiones.mjs';
import { ESQUEMA_COPIA } from '../src/calculo/cache.js';

// Lo que hay en la copia, dicho en conteos. null si no hay base o no hay copia.
const copiaLocal = page => page.evaluate(() => new Promise(ok => {
  indexedDB.databases().then(lista => {
    if (!lista.some(d => d.name === 'radar-copia')) return ok(null);
    const q = indexedDB.open('radar-copia');
    q.onsuccess = () => {
      const bd = q.result;
      if (!bd.objectStoreNames.contains('copia')) { bd.close(); return ok(null); }
      const g = bd.transaction('copia').objectStore('copia').get('ultima');
      g.onsuccess = () => {
        const c = g.result; bd.close();
        if (!c) return ok(null);
        const personales = ['rut', 'telefono', 'direccion', 'email'];
        ok({
          esquema: c.esquema, user_id: c.user_id,
          filas: Object.fromEntries(Object.entries(c.filas).map(([t, l]) => [t, l.length])),
          edicionesPersonales: (c.filas.ediciones || []).filter(e => personales.includes(e.campo)).length,
        });
      };
      g.onerror = () => { bd.close(); ok(null); };
    };
    q.onerror = () => ok(null);
  });
}));
const hayBase = page => page.evaluate(async () => (await indexedDB.databases()).some(d => d.name === 'radar-copia'));
// Cuántas personas en memoria tienen algo de `contactos` (solo el conteo). Desde las mejoras después de la v4 la carga
// de B trae de contactos solo la tarifa (contactos-a-pedido.spec.mjs): eso es lo que llega con ella.
const conContacto = page => enRadar(page, () =>
  P.filter(p => p.contacto && (p.contacto.tarifa || p.contacto.telefono || p.contacto.email || p.contacto.rut
    || p.contacto.direccion)).length);
// Lo mismo, sin contar lo que viene de una edición del equipo (EDITS, que sí va en la copia): con la suite en paralelo
// (desde mejoras), otro test edita la tarifa de un creador y esa tarifa llega con la copia, como debe.
const conContactoDeLaBase = page => enRadar(page, () => P.filter(p => {
  const c = p.contacto || {}, e = EDITS[p.id] || {};
  return ['tarifa', 'telefono', 'email', 'rut', 'direccion'].some(k => c[k] && e[k] == null);
}).length);
// Las personas que no son altas (las del importador y el seed), ordenadas: ningún test las crea ni las borra. Las altas
// sí (origen 'manual', con un sufijo por corrida): otros tests en paralelo las agregan y quitan entre dos cargas.
const noAltas = page => enRadar(page, () => P.filter(p => !p.manual).map(p => String(p.id)).sort());
// El índice por id (PID) es el de P: cada persona con su id y, desde S108 (C3), una fundida también con cada id de
// `p.ids`. Por eso PID tiene más entradas que P cuando hay fundidas. Devuelve lo que no calza (vacío si está bien).
const indiceDescuadrado = page => enRadar(page, () => {
  const ids = new Set(P.flatMap(p => [p.id, ...(Array.isArray(p.ids) ? p.ids : [])]));
  const mal = [];
  if (new Set(P.map(p => p.id)).size !== P.length) mal.push('ids repetidos en P');
  if (PID.size !== ids.size) mal.push(`PID con ${PID.size} entradas, P con ${ids.size} ids`);
  if (P.some(p => PID.get(p.id) !== p)) mal.push('una persona de P no está en PID con su id');
  return mal;
});
// Los datos personales (teléfono, correo, RUT, dirección) no llegan con ninguna carga de B.
const conDatosPersonales = page => enRadar(page, () =>
  P.filter(p => p.contacto && (p.contacto.telefono || p.contacto.email || p.contacto.rut || p.contacto.direccion)).length);

test('en B, la segunda entrada abre con la copia (sin contactos) y después se actualiza sin perder el lugar', async ({ page }) => {
  const contactosBase = await leerBase('contactos?select=persona_id', { contar: true });
  expect(contactosBase).toBeGreaterThan(0);
  const errores = await abrirRadar(page);
  await expect(page.locator('#copiaAviso')).toBeHidden();   // la primera entrada es la carga de siempre

  // la copia queda guardada, del usuario que entró y sin ningún dato de contacto
  await expect.poll(() => copiaLocal(page).then(c => c?.filas.personas || 0)).toBeGreaterThan(0);
  const copia = await copiaLocal(page);
  expect(copia.esquema).toBe(ESQUEMA_COPIA);   // sube con cada tabla o columna nueva de la copia (calculo/cache.js)
  expect(copia.user_id).toBe(idDe('equipo'));
  expect(copia.filas.contactos).toBe(0);
  expect(copia.filas.despachos).toBe(0);
  expect(copia.edicionesPersonales).toBe(0);
  const personas = await enRadar(page, () => P.length);
  const importadas = await noAltas(page);
  expect(await indiceDescuadrado(page)).toEqual([]);
  expect(await conContacto(page)).toBeGreaterThan(0);

  // segunda entrada: la carga real se queda esperando en `contactos` hasta que el test la suelta
  let soltar;
  const suelta = new Promise(r => { soltar = r; });
  await page.route(/\/rest\/v1\/contactos/, async route => { await suelta; await route.continue(); });
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(page.locator('#copiaAviso')).toBeVisible();
  await expect(page.locator('#copiaAvisoTxt')).toHaveText(/^Datos de hace .+ · actualizando…$/);
  expect(await enRadar(page, () => P.length)).toBe(personas);
  expect(await conContactoDeLaBase(page)).toBe(0);         // los contactos no vienen de la copia

  // se cambia de vista mientras tanto: al llegar la carga, la vista se repinta ahí mismo
  await page.click('#navCamps');
  await page.waitForSelector('#vCamps:not(.oculto)');
  soltar();
  await expect(page.locator('#copiaAviso')).toBeHidden({ timeout: 15000 });
  await expect(page.locator('#vCamps')).toBeVisible();
  await expect(page.locator('#vHome')).toBeHidden();
  expect(await conContacto(page)).toBeGreaterThan(0);      // llegaron de la base (las tarifas)
  expect(await conDatosPersonales(page)).toBe(0);           // los datos personales, solo al abrir una ficha
  // las mismas personas, sin repetir ni perder ninguna, y el índice rearmado (las altas de otros tests no cuentan)
  expect(await noAltas(page)).toEqual(importadas);
  expect(await indiceDescuadrado(page)).toEqual([]);
  // la copia sigue sin contactos después de actualizarse
  const despues = await copiaLocal(page);
  expect(despues.filas.contactos).toBe(0);
  expect(despues.edicionesPersonales).toBe(0);
  expect(errores).toEqual([]);
});

test('en B, si la carga de fondo falla, se queda con la copia y ofrece reintentar', async ({ page }) => {
  const errores = await abrirRadar(page);
  await expect.poll(() => copiaLocal(page).then(c => c?.filas.personas || 0)).toBeGreaterThan(0);
  let fallar = true;
  await page.route(/\/rest\/v1\/piezas/, route => (fallar ? route.fulfill({ status: 500, body: '{}' }) : route.continue()));
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(page.locator('#copiaAvisoTxt')).toHaveText(/no se pudieron actualizar/);
  await expect(page.locator('#copiaReintentar')).toBeVisible();
  fallar = false;
  await page.click('#copiaReintentar');
  await expect(page.locator('#copiaAviso')).toBeHidden({ timeout: 15000 });
  expect(await conContacto(page)).toBeGreaterThan(0);
  // la carga fallida avisa en la consola (500 de la base); nada más
  expect(errores.filter(e => !/500/.test(e))).toEqual([]);
});

test('en B, Salir borra la copia local', async ({ page }) => {
  // Con una sesión propia (entrar por la pantalla): Salir cierra la sesión y no debe tocar la de los otros tests.
  const errores = await vigilarErrores(page, { consola: false });
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'nunca'));
  await page.goto('/');
  await page.fill('#accEmail', USUARIOS.equipo);
  await page.fill('#accClave', CLAVE_SEMILLA);
  await page.click('#accEntrarBtn');
  await page.waitForSelector('#hKpis .hk');
  await expect.poll(() => copiaLocal(page).then(c => c?.filas.personas || 0)).toBeGreaterThan(0);

  await page.click('#quien');
  await page.click('#bSalir');
  await expect(page.locator('#accEntrar')).toBeVisible();
  expect(await hayBase(page)).toBe(false);
  expect(errores).toEqual([]);
});

