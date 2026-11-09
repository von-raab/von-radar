// S63 · El guardado automático de Scouting con red lenta (H-bug 4) y al abrir otra propuesta mientras la recién
// guardada todavía se está creando (H-bug 20). Todo es sintético y lleva un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Arma una propuesta con lo que calce, sin guardarla todavía.
const armarPropuesta = (page, cli) => enRadar(page, (cli) => {
  irA('scout');
  $('scLimpiar').click();
  $('scCli').value = cli; $('scCamp').value = '';
  $('scMin').value = '0'; $('scPres').value = '0'; $('scPz').value = '1';
  $('scComuna').value = ''; $('scNicho').value = ''; $('scRed').value = '';
  $('scSoloDesp').checked = false;
  SC_TRAMOS.clear();
  scProponer();
}, cli);

// Demora las peticiones de un método a `propuestas`: así se ve una red lenta.
const demorar = (page, metodo, ms) => page.route(/\/rest\/v1\/propuestas/, async route => {
  if (route.request().method() !== metodo) return route.fallback();
  await new Promise(r => setTimeout(r, ms));
  return route.fallback();
});

test('H-bug 4: con red lenta, dos autoguardados seguidos no chocan entre sí', async ({ page }) => {
  const errores = await abrirRadar(page);
  const cli = `Cliente S63 ${SUF} lento`;
  await armarPropuesta(page, cli);
  await page.click('#scSalvar');
  await enRadar(page, () => guardadosPendientes());
  const id = await enRadar(page, () => scActual().id);
  expect(id).toBeTruthy();

  await demorar(page, 'PATCH', 2000);
  await page.fill('#scCamp', 'Primera');
  await page.waitForTimeout(1100);           // el primer autoguardado ya salió y sigue en camino
  await page.fill('#scCamp', 'Segunda');
  await page.waitForTimeout(1100);           // el segundo sale con el primero todavía en camino
  await enRadar(page, () => scGuardarYa());
  await enRadar(page, () => guardadosPendientes());

  await expect(page.locator('#scConflicto')).toBeHidden();
  const [fila] = await leerBase(`propuestas?select=brief,version&id=eq.${id}`);
  expect(fila.brief.camp).toBe('Segunda');
  expect(fila.version).toBe(3);
  await expect(page.locator('#guardado')).toHaveAttribute('data-estado', 'guardado');
  expect(errores).toEqual([]);
});

test('H-bug 20: abrir otra propuesta mientras la nueva se crea no le guarda la pantalla de la otra', async ({ page }) => {
  const errores = await abrirRadar(page);
  const otra = `Cliente S63 ${SUF} otra`;
  await armarPropuesta(page, otra);
  await page.click('#scSalvar');
  await enRadar(page, () => guardadosPendientes());

  const nueva = `Cliente S63 ${SUF} nueva`;
  await armarPropuesta(page, nueva);
  await demorar(page, 'POST', 2000);
  await page.click('#scSalvar');               // se está creando (x._creando)
  await page.fill('#scCamp', 'De la nueva');   // queda programado su autoguardado
  await enRadar(page, (otra) => scAbrirPropuesta(scPropuestas().find(x => x.brief?.cli === otra)), otra);
  await enRadar(page, () => scGuardarYa());
  await enRadar(page, () => guardadosPendientes());

  const deLaNueva = await leerBase(`propuestas?select=nombre,brief&brief->>cli=eq.${encodeURIComponent(nueva)}`);
  expect(deLaNueva).toHaveLength(1);
  const [x] = deLaNueva;
  expect(x.brief.camp).toBe('De la nueva');
  expect(x.nombre).toBe(`${nueva} · De la nueva`);
  const deLaOtra = await leerBase(`propuestas?select=nombre,brief&brief->>cli=eq.${encodeURIComponent(otra)}`);
  expect(deLaOtra).toHaveLength(1);
  const [y] = deLaOtra;
  expect(y.nombre).toBe(otra);
  expect(y.brief.camp || '').toBe('');
  expect(await enRadar(page, () => $('scCli').value)).toBe(otra);
  expect(errores).toEqual([]);
});
