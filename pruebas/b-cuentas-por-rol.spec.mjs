// Revisión de la versión B · las cuentas por rol (migración cuentas_del_equipo_v2). En el editor de B el equipo
// agrega redes, pero el usuario de una red que ya existe lo corrige solo un admin; la base calcula usuario_norm y
// guarda el handle anterior en extra.alias (lo usa el importador). Fixture sintético: solo ids y usuarios del seed.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36);
const q = v => encodeURIComponent(v);
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const guardado = page => enRadar(page, () => guardadosPendientes());

test('B · equipo: el usuario de una red existente es de solo lectura y la base no lo deja cambiar', async ({ page }) => {
  const [{ id }] = await leerBase('personas?select=id&usuario=eq.sintetica_26');
  await enB(page);
  const errores = await abrirRadar(page);
  await enRadar(page, x => abrirEditor(x), id);
  await page.waitForSelector('#cmpw.on');
  const existente = page.locator('#edRedLista .edred:not(.nueva) .edredu').first();
  await expect(existente).toHaveAttribute('readonly', '');
  await expect(page.locator('#edRedMas')).toBeVisible();   // agregar redes sí
  await page.click('#edCancelar');

  // por la API, saltándose la app: ni corregir el usuario ni inventar seguidores
  const cambio = await escribirBase(`cuentas?persona_id=eq.${q(id)}`,
    { metodo: 'PATCH', cuerpo: { usuario: 'robado' + SUF } });
  expect(cambio.status).toBe(403);
  const alta = await escribirBase('cuentas',
    { cuerpo: { persona_id: id, red: 'YOUTUBE', usuario: 'inventada' + SUF, seg: 999999 } });
  expect(alta.status).toBe(403);
  const [c] = await leerBase(`cuentas?select=usuario&persona_id=eq.${q(id)}&order=id&limit=1`);
  expect(c.usuario).toBe('sintetica_26');
  expect(errores).toEqual([]);
});

test('B · admin: corrige el usuario de una red; la base lo normaliza y guarda el anterior como alias', async ({ page }) => {
  const [{ id }] = await leerBase('personas?select=id&usuario=eq.sintetica_22');
  const [antes] = await leerBase(`cuentas?select=id,red,usuario&persona_id=eq.${q(id)}&order=id&limit=1`);
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, x => abrirEditor(x), id);
  await page.waitForSelector('#cmpw.on');
  const nuevo = 'Sintetica_22_Corr' + SUF;
  const fila = page.locator(`#edRedLista .edred[data-red="${antes.red}"] .edredu`);
  await expect(fila).not.toHaveAttribute('readonly', '');
  await fila.fill('@' + nuevo);
  await page.click('#edGuardar');
  await page.waitForSelector('#cmpw:not(.on)');
  await guardado(page);

  const [despues] = await leerBase(`cuentas?select=usuario,usuario_norm,extra&id=eq.${antes.id}`, { rol: 'admin' });
  expect(despues.usuario).toBe(nuevo);
  expect(despues.usuario_norm).toBe(nuevo.toLowerCase());
  expect(despues.extra.alias).toEqual([antes.usuario]);
  expect(errores).toEqual([]);
});
