import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, verificarPuente } from './radar.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Lo que se publica (npm run build) y lo que sirve el webServer de los tests (npm run build:test).
const RUTA_PUBLICADO = path.join(RAIZ, 'dist', 'index.html');
const RUTA_SERVIDO = path.join(RAIZ, 'dist-test', 'index.html');

// Las 8 vistas del menú (ver header en index.html) y cómo se confirma que cada una quedó
// visible tras hacer clic en su botón de navegación.
const VISTAS = [
  { boton: '#navHome', visible: '#vHome:not(.oculto)' },
  { boton: '#navBusca', visible: '#vBusca:not(.oculto)' },
  { boton: '#navCamps', visible: '#vCamps:not(.oculto)' },
  { boton: '#navScout', visible: '#vScout:not(.oculto)' },
  { boton: '#navAud', visible: '#vAud:not(.oculto)' },
  { boton: '#navEst', visible: '#vEst:not(.oculto)' },
  { boton: '#navRep', visible: '#vRep:not(.oculto)' },
  { boton: '#navMas', visible: '#menuMas.on' },
];

test('el Radar carga con las 6.513 personas crudas, fusionadas en 6.504', async ({ page }) => {
  const errores = await abrirRadar(page);
  expect(await enRadar(page, () => D.personas.length)).toBe(6513);
  expect(await enRadar(page, () => P.length)).toBe(6504);
  expect(errores).toEqual([]);
});

test('se navega por las 8 vistas del menú sin errores de consola', async ({ page }) => {
  const errores = await abrirRadar(page);
  for (const { boton, visible } of VISTAS) {
    await page.click(boton);
    await page.waitForSelector(visible);
  }
  expect(errores).toEqual([]);
});

test('las funciones internas que usan otros slices existen', async ({ page }) => {
  const errores = await abrirRadar(page);
  const tipos = await enRadar(page, () => ({
    tramoDe: typeof tramoDe,
    logStats: typeof logStats,
    manAPersona: typeof manAPersona,
    aplicarEdit: typeof aplicarEdit,
    erPercentil: typeof erPercentil,
    fitER: typeof fitER,
  }));
  expect(tipos).toEqual({
    tramoDe: 'function',
    logStats: 'function',
    manAPersona: 'function',
    aplicarEdit: 'function',
    erPercentil: 'function',
    fitER: 'function',
  });
  expect(errores).toEqual([]);
});

test('lo guardado en localStorage sobrevive a una recarga', async ({ page }) => {
  // S3 (alta manual) guarda en localStorage, recarga y revisa que el creador siga ahí.
  // abrirRadar no puede romper eso: addInitScript vuelve a correr en cada navegación,
  // incluido page.reload(), así que no debe borrar nada.
  await abrirRadar(page);
  await page.evaluate(() => localStorage.setItem('radar_prueba', 'sigo acá'));

  await page.reload();
  await page.waitForSelector('#hKpis .hk');

  expect(await page.evaluate(() => localStorage.getItem('radar_prueba'))).toBe('sigo acá');
  // el puente al IIFE también tiene que seguir en pie después de recargar
  expect(await enRadar(page, () => typeof P)).toBe('object');
});

test('el puente de pruebas es solo del build de test: el index.html que se publica no lo tiene', () => {
  const html = readFileSync(RUTA_PUBLICADO, 'utf8');
  expect(html).not.toContain('__radar');
});

test('si la página no trae el puente de pruebas, abrirRadar falla con un error explícito', async ({ page }) => {
  await page.setContent('<p>una página sin el puente</p>');
  await expect(verificarPuente(page)).rejects.toThrow('la página no trae el puente de pruebas');
});

test('el webServer de los tests sirve el build de test de este workspace', async ({ page }) => {
  // En la Ola 1 corren hasta 7 workspaces de Conductor en paralelo, cada uno con su propio
  // puerto (ver playwright.config.mjs). Si por error dos terminaran compartiendo puerto, o
  // reuseExistingServer reusara un servidor de otro proceso, este test lo detecta: el HTML
  // servido dejaría de coincidir byte a byte con el dist-test/index.html de ESTE workspace.
  const resp = await page.goto('/');
  const servido = await resp.text();
  const enDisco = readFileSync(RUTA_SERVIDO, 'utf8');
  expect(servido).toBe(enDisco);
});
