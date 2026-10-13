import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, inyectarAccesoAlIIFE } from './radar.mjs';

const RUTA_INDEX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html');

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

test('la inyección de acceso al IIFE es solo de prueba: el index.html del disco no la tiene', () => {
  const html = readFileSync(RUTA_INDEX, 'utf8');
  expect(html).not.toContain('__radar');
});

test('si no se encuentra el cierre del IIFE, la inyección falla con un error explícito', () => {
  expect(() => inyectarAccesoAlIIFE('<script>sin cierre de IIFE</script>'))
    .toThrow('no encontré el cierre del IIFE del Radar');
});

test('el webServer de los tests sirve el index.html de este workspace', async ({ page }) => {
  // En la Ola 1 corren hasta 7 workspaces de Conductor en paralelo, cada uno con su propio
  // puerto (ver playwright.config.mjs). Si por error dos terminaran compartiendo puerto, o
  // reuseExistingServer reusara un servidor de otro proceso, este test lo detecta: el HTML
  // servido dejaría de coincidir byte a byte con el index.html de ESTE workspace.
  // abrirRadar()/enRadar() hacen route.fetch() contra esa misma URL antes de inyectar el
  // puente al IIFE, así que esta comprobación cubre también ese caso.
  const resp = await page.goto('/');
  const servido = await resp.text();
  const enDisco = readFileSync(RUTA_INDEX, 'utf8');
  expect(servido).toBe(enDisco);
});
