// S11 — Exportar mis datos locales.
// El trabajo del equipo vive en localStorage, atado al dominio donde se abre el Radar. Al mudarnos
// de dominio ese localStorage no viaja: estos tests cuidan que la exportación lo saque entero.
// Nada de datos reales acá: todas las claves se siembran con valores inventados.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

// Un valor con comillas, acentos y una barra invertida: si algo lo reinterpreta por el camino
// (JSON.parse y JSON.stringify de ida y vuelta, por ejemplo), deja de ser igual byte a byte.
const EDITS = '{"ig:uno":{"nom":"Añ\\"o \\\\ ñ"},"ig:dos":{"seg":"1"},"ig:tres":{"erpct":"2"}}';

// Una clave de cada tipo de trabajo, incluidas las dinámicas de audiencia (radar_aud_<id>|<red>)
// y una que todavía no existe, para ver que la regla es el prefijo y no una lista escrita a mano.
const TRABAJO = {
  radar_edits: EDITS,
  radar_manuales: '[{"u":"uno"},{"u":"dos"}]',
  radar_campanas: '[{"id":"c1"},{"id":"c2"},{"id":"c3"},{"id":"c4"}]',
  radar_propuestas: '[{"id":"p1"}]',
  'radar_aud_ig:uno|INSTA': '{"edad":[["18-24",0.5]]}',
  'radar_aud_ig:dos|TIKTOK': '{}',
  radar_cfg: '{"erMin":0.01}',
  radar_uso: '{"dias":{}}',
  radar_equipo: '[{"nom":"alguien"}]',
  radar_form: '{"emv":"x"}',
  radar_noti: '[]',
  radar_pers: '{"ig:uno":"cercana"}',
  radar_tend: '1',
  radar_tut: '1',
  radar_er_v2: '1',
  radar_clave_futura: 'no es JSON: "raro" \\n\ty con tabulador',
};

// Preferencias del aparato: se quedan en este navegador, no son trabajo y no viajan.
const DISPOSITIVO = {
  radar_tema: 'dark',
  radar_son: '1',
  radar_intro: '2026-10-14',
  radar_intro_modo: 'nunca',
  // S76: la marca de inactividad (se escribe al entrar sin mantener la sesión) y el aviso de cierre, de src/sesion/inactividad.js
  radar_ultima_actividad: '1760000000000',
  radar_cierre_inactividad: '1',
  // S82: la casilla "Mantener mi sesión iniciada", desde cuándo corre esa sesión y su aviso de cierre (datos/cliente.js)
  radar_mantener_sesion: '0',
  radar_sesion_desde: '1760000000000',
  radar_cierre_vencida: '30',
};

// Deja el localStorage exactamente con las claves dadas (y nada más), después de que el Radar
// cargó: la exportación lee localStorage en el momento, no una copia en memoria.
const sembrar = (page, claves) => enRadar(page, (claves) => {
  localStorage.clear();
  Object.entries(claves).forEach(([k, v]) => localStorage.setItem(k, v));
}, claves);

const TODO = { ...TRABAJO, ...DISPOSITIVO };

test('11.1 · el paquete trae todas las claves de trabajo y ninguna del dispositivo', async ({ page }) => {
  const errores = await abrirRadar(page);
  await sembrar(page, TODO);

  const paq = await enRadar(page, () => expPaquete());

  expect(paq.formato).toBe('radar-datos-locales');
  expect(paq.version).toBe(1);
  expect(Object.keys(paq.claves).sort()).toEqual(Object.keys(TRABAJO).sort());
  expect(errores).toEqual([]);
});

test('11.1 · los valores salen crudos, byte a byte iguales a lo guardado', async ({ page }) => {
  const errores = await abrirRadar(page);
  await sembrar(page, TODO);

  // Por el camino real: el texto que se descarga y se copia, vuelto a leer con JSON.parse.
  const claves = JSON.parse(await enRadar(page, () => expTexto())).claves;

  expect(claves).toEqual(TRABAJO);
  expect(errores).toEqual([]);
});

test('11.1 · exportado es una fecha ISO y el nombre del archivo lleva el día', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => ({ exp: expPaquete().exportado, nom: expArchivo(), hoy: hoyISO() }));

  expect(new Date(r.exp).toISOString()).toBe(r.exp);
  expect(r.nom).toBe(`radar-mis-datos-${r.hoy}.json`);
  expect(r.nom).toMatch(/^radar-mis-datos-\d{4}-\d{2}-\d{2}\.json$/);
  expect(errores).toEqual([]);
});

test('11.2 · el resumen cuenta bien cada tipo', async ({ page }) => {
  const errores = await abrirRadar(page);
  await sembrar(page, TODO);

  expect(await enRadar(page, () => expResumen())).toEqual({
    ediciones: 3, altas: 2, campanas: 4, propuestas: 1, audiencias: 2, claves: 16,
  });
  expect(errores).toEqual([]);
});

test('11.2 · un valor corrupto no rompe el resumen ni se pierde en el paquete', async ({ page }) => {
  const errores = await abrirRadar(page);
  const roto = '{esto no es JSON';
  await sembrar(page, { ...TRABAJO, radar_campanas: roto });

  expect(await enRadar(page, () => expResumen().campanas)).toBe(0);
  expect(await enRadar(page, () => expPaquete().claves.radar_campanas)).toBe(roto);
  expect(errores).toEqual([]);
});

test('11.3 · con localStorage vacío exporta un JSON válido con claves vacías', async ({ page }) => {
  const errores = await abrirRadar(page);
  await sembrar(page, {});

  const texto = await enRadar(page, () => expTexto());
  const paq = JSON.parse(texto);

  expect(paq.claves).toEqual({});
  expect(paq.formato).toBe('radar-datos-locales');
  expect(await enRadar(page, () => expResumen())).toEqual({
    ediciones: 0, altas: 0, campanas: 0, propuestas: 0, audiencias: 0, claves: 0,
  });
  expect(errores).toEqual([]);
});

test('11.3 · con localStorage vacío el panel lo dice', async ({ page }) => {
  const errores = await abrirRadar(page);
  await sembrar(page, {});
  await enRadar(page, () => abrirExportar());

  await expect(page.locator('#cmpbox')).toContainText('No hay nada guardado');
  expect(errores).toEqual([]);
});

test('11.3 · el panel muestra el resumen y el aviso de datos de contacto', async ({ page }) => {
  // S66: en el menú está bajo "Migración desde la versión sin login", solo para admin
  const errores = await abrirRadar(page, { rol: 'admin' });
  await sembrar(page, TODO);

  await page.click('#navMas');
  await page.click('#bExportar');
  await page.waitForSelector('#cmpw.on');

  // cada cifra pegada a lo que nombra, no sueltas por la pantalla
  const filas = await page.$$eval('#cmpbox .params .pr',
    prs => prs.map(p => [p.querySelector('span').textContent, p.querySelector('b').textContent]));
  expect(Object.fromEntries(filas)).toEqual({
    'Ediciones a la plantilla': '3',
    'Creadores dados de alta a mano': '2',
    'Campañas armadas acá': '4',
    'Propuestas de scouting': '1',
  });
  // los análisis de audiencia y el total de claves van en la línea de abajo
  const mas = await page.textContent('#expMas');
  expect(mas.replace(/\s+/g, ' ')).toContain('2 análisis de audiencia');
  expect(mas.replace(/\s+/g, ' ')).toContain('16 claves');

  const texto = await page.textContent('#cmpbox');
  expect(texto).toContain('datos de contacto');
  expect(texto).toContain('no lo compartas');
  // el menú se cierra al elegir, como con el resto de sus botones
  expect(await page.locator('#menuMas.on').count()).toBe(0);
  expect(errores).toEqual([]);
});

test('11.2 · el botón descarga el archivo con el JSON completo', async ({ page }) => {
  const errores = await abrirRadar(page);
  await sembrar(page, TODO);
  await enRadar(page, () => abrirExportar());

  const [descarga] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#expBajar'),
  ]);

  expect(descarga.suggestedFilename()).toMatch(/^radar-mis-datos-\d{4}-\d{2}-\d{2}\.json$/);
  const flujo = await descarga.createReadStream();
  const trozos = [];
  for await (const t of flujo) trozos.push(t);
  expect(JSON.parse(Buffer.concat(trozos).toString('utf8')).claves).toEqual(TRABAJO);
  expect(errores).toEqual([]);
});

test('11.2 · el botón de copiar deja el mismo JSON en el portapapeles', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errores = await abrirRadar(page);
  await sembrar(page, TODO);
  await enRadar(page, () => abrirExportar());

  await page.click('#expCopiar');
  await expect(page.locator('#expCopiar')).toContainText('✓');

  const texto = await page.evaluate(() => navigator.clipboard.readText());
  expect(JSON.parse(texto).claves).toEqual(TRABAJO);
  expect(errores).toEqual([]);
});
