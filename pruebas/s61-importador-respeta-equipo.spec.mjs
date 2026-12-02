// S61 · Registrar en "Publicaciones" (B) un link que ya estaba en `piezas` (H-bug 9). El importador carga sin campaña
// las piezas del export cuya campaña no es clara (campana_id null): registrar ese link en una campaña se la asigna, y suma. Si el link
// ya es de otra campaña no se mueve, y el aviso dice en cuál. Links sintéticos, con un sufijo de esta corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;

const abrirEnB = async page => {
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  return abrirRadar(page);
};
const cifra = (page, etiqueta) => page.locator('#cvCifras .cv-cifra', { has: page.locator('span', { hasText: new RegExp(`^${etiqueta}$`) }) }).locator('b');

/** Crea en B una campaña con un creador y devuelve su código y el id del creador. */
const crearCampana = async (page, nombre) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.fill('#cHasta', '2026-12-20');
  await page.locator('#sug [data-add]:not([aria-disabled="true"])').first().click();
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', 'Cliente S61');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const [pid] = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  return { cod, pid };
};

/** Deja en `piezas` una pieza de ese creador, como la cargaría el importador (o en la campaña que se diga). */
const piezaPrevia = async (pid, link, campanaId = null) => {
  const r = await escribirBase('piezas', { cuerpo: { persona_id: pid, campana_id: campanaId, red: 'YOUTUBE', tipo: 'short',
    link, impresiones: 1200, emv: 3400, extra: { nota: 'del export' } } });
  expect(r.status).toBe(201);
  return r.filas[0].id;
};

const pegarYGuardar = async (page, pid, link) => {
  await page.fill('#cvLinks', link);
  await expect(page.locator('#cvPrev .cv-pz-prev li')).toHaveCount(1);
  const sel = page.locator('#cvPrev select[data-prev-i="0"]');
  if ((await sel.inputValue()) !== pid) await sel.selectOption(pid);
  await page.click('#cvPzGuardar');
};

test('en B, registrar un link que el importador trajo sin campaña se lo asigna a la campaña y suma en sus cifras', async ({ page }) => {
  const errores = await abrirEnB(page);
  const { cod, pid } = await crearCampana(page, `Sin campaña ${SUF}`);
  const link = `https://www.youtube.com/shorts/S61a${SUF}`;
  const id = await piezaPrevia(pid, link);

  await pegarYGuardar(page, pid, link);

  await expect(page.locator('#avisos .aviso-b', { hasText: '1 publicación guardada' })).toBeVisible();
  await expect(page.locator('#cvPiezas tbody tr')).toHaveCount(1);
  await expect(page.locator('#cvPubN')).toHaveText('1 registrada');
  await expect(cifra(page, 'Piezas')).toHaveText(/^1/);
  await expect(page.locator(`#vCampana select[data-estado="${pid}"]`)).toHaveValue('publico');
  await enRadar(page, () => guardadosPendientes());

  const [fila] = await leerBase(`piezas?select=id,campana_id,impresiones,extra&id=eq.${id}`);
  expect(fila.campana_id).toBe(cod);
  expect(Number(fila.impresiones)).toBe(1200);
  expect(fila.extra).toMatchObject({ nota: 'del export', origen: 'radar' });
  expect(await leerBase(`piezas?select=id&persona_id=eq.${q(pid)}&link=eq.${q(link)}`)).toHaveLength(1);
  expect(errores).toEqual([]);
});

test('en B, un link que ya es de otra campaña no se mueve y el aviso dice en cuál', async ({ page }) => {
  const errores = await abrirEnB(page);
  const [otra] = await leerBase('campanas?select=id,nombre&origen=eq.import&order=id&limit=1');
  expect(otra).toBeTruthy();
  const { cod, pid } = await crearCampana(page, `En otra ${SUF}`);
  const link = `https://www.youtube.com/shorts/S61b${SUF}`;
  const id = await piezaPrevia(pid, link, otra.id);

  await pegarYGuardar(page, pid, link);

  await expect(page.locator('#avisos .aviso-b', { hasText: `ya está en otra campaña: «${otra.nombre}»` })).toBeVisible();
  await expect(page.locator('#cvPzTabla')).toContainText('Todavía no hay publicaciones');
  await enRadar(page, () => guardadosPendientes());
  const [fila] = await leerBase(`piezas?select=campana_id&id=eq.${id}`);
  expect(fila.campana_id).toBe(otra.id);
  expect(await leerBase(`piezas?select=id&campana_id=eq.${q(cod)}`)).toHaveLength(0);
  expect(errores).toEqual([]);
});
