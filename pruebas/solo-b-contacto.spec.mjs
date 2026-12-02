// 2026-11-17 · Con solo B (el diseño clásico ya no se abre), la ficha de B muestra lo que antes mostraba solo A en
// Contacto: la ficha de envío (RUT, dirección, comuna, ciudad…) y los demás datos de `contactos`, para todos los que
// ven la ficha, como en A. Desde las mejoras después de la v4 la ficha pide la fila de la persona al abrirse
// (contactos-a-pedido.spec.mjs), también con la copia local abierta. Lo puro está en src/calculo/contacto.test.js y src/ui/contacto.test.js.
// Seed sintético: solo ids, conteos y usuarios del seed; los valores de contacto no se imprimen ni se comparan.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const enB = page => page.addInitScript(() => {
  if (localStorage.getItem('radar_diseno_clasico') === null) localStorage.setItem('radar_diseno_clasico', '0');
});
const abrirFicha = async (page, id) => {
  await enRadar(page, x => abrir(x), id);
  await page.waitForSelector('#ficha.on');
};
// del seed: con contacto (RUT, teléfono, dirección, mail, tarifa y nombre para la ficha), como en S35
const idConContacto = async () => (await leerBase('personas?select=id&usuario=eq.sintetica_20'))[0].id;
// el valor de una fila de una de las listas de Contacto, por su rótulo
const valorDe = (page, lista, rotulo) => page.locator(`#ficha .${lista} .cfil`, { has: page.locator('.k', { hasText: rotulo }) })
  .locator('.v');

for (const rol of ['equipo', 'admin']) {
  test(`${rol}: en B la ficha trae la ficha de envío con el RUT y la dirección, y nada manda a la versión A`, async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page, { rol });
    const id = await idConContacto();
    expect((await leerBase(`contactos?select=persona_id&persona_id=eq.${encodeURIComponent(id)}&rut=not.is.null&direccion=not.is.null`)).length).toBe(1);
    await abrirFicha(page, id);

    // los cinco de S35 siguen arriba, igual
    await expect(page.locator('#ficha .contb .cfil')).toHaveCount(5);
    // y debajo, lo que antes estaba solo en A
    await expect(page.locator('#ficha .conttit', { hasText: 'Ficha de envío' })).toBeVisible();
    for (const r of ['RUT', 'Dirección', 'Comuna', 'Ciudad']) await expect(valorDe(page, 'contenvio', r)).toHaveCount(1);
    for (const r of ['RUT', 'Dirección']) await expect(valorDe(page, 'contenvio', r)).not.toHaveText('—');
    await expect(valorDe(page, 'contenvio', 'RUT').locator('.e')).toHaveCount(1);   // válido o no, se dice
    await expect(valorDe(page, 'contmas', 'Tarifa base declarada')).toContainText('$');
    await expect(page.locator('#ficha .contpend')).toHaveCount(0);
    // el comentario que mandaba a la versión A no está, ni ningún otro
    await expect(page.locator('#ficha')).not.toContainText(/versi[oó]n A|dise[ñn]o cl[aá]sico/i);
    await expect(page.locator('#ficha [data-accion="copiar-contacto"]')).toBeVisible();
    expect(errores).toEqual([]);
  });
}

// Mejoras (contactos a pedido): la carga ya no trae los datos de contacto; la ficha pide la fila de la persona al
// abrirse. Con la copia local abierta no espera a la carga de fondo: se completa con su propio pedido.
test('con la copia local abierta, la ficha no espera la carga de fondo: pide la fila de esa persona y se completa', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const id = await idConContacto();
  // la primera entrada deja la copia (sin contactos) en el aparato
  await expect.poll(() => page.evaluate(() => new Promise(ok => {
    const q = indexedDB.open('radar-copia');
    q.onerror = () => ok(false);
    q.onsuccess = () => {
      const bd = q.result;
      if (!bd.objectStoreNames.contains('copia')) { bd.close(); return ok(false); }
      const g = bd.transaction('copia').objectStore('copia').get('ultima');
      g.onsuccess = () => { bd.close(); ok(Boolean(g.result)); };
      g.onerror = () => { bd.close(); ok(false); };
    };
  }))).toBe(true);

  // segunda entrada: abre con la copia y la carga real se queda esperando en `contactos` (el pedido de las tarifas)
  // hasta que el test la suelta; el de la ficha (persona_id=in.…) pasa
  let soltar;
  const suelta = new Promise(r => { soltar = r; });
  await page.route(/\/rest\/v1\/contactos\?.*tarifa=not\.is\.null/, async route => { await suelta; await route.continue(); });
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(page.locator('#copiaAviso')).toBeVisible();
  await abrirFicha(page, id);
  await expect(page.locator('#ficha .contpend')).toHaveCount(0);
  await expect(valorDe(page, 'contenvio', 'RUT')).not.toHaveText('—');
  await expect(page.locator('#copiaAviso')).toBeVisible();   // la carga de fondo sigue esperando

  // llega la carga: la ficha abierta sigue con su contacto
  soltar();
  await expect(page.locator('#copiaAviso')).toBeHidden({ timeout: 15000 });
  await expect(page.locator('#ficha.on')).toBeVisible();
  await expect(page.locator('#ficha .contpend')).toHaveCount(0);
  await expect(valorDe(page, 'contenvio', 'RUT')).not.toHaveText('—');
  expect(errores).toEqual([]);
});
