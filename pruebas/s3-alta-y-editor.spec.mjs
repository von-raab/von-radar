// S3 — Alta manual y editor de plantillas (docs/slices/S3-alta-manual-y-editor.md).
// Los datos de contacto reales no se tocan acá: los creadores de prueba se inventan y de los
// que ya están en la base solo se usan ids, conteos y el usuario público.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

// Da de alta un creador por la interfaz, como lo haría el equipo.
const altaManual = async (page, campos) => {
  await page.click('#navBusca');
  await page.click('#bAlta');
  for (const [k, v] of Object.entries(campos)) await page.fill('#ma_' + k, v);
  await page.click('#maGuardar');
};

test('3.1 · un creador agregado a mano sigue completo después de recargar', async ({ page }) => {
  const errores = await abrirRadar(page);
  await altaManual(page, { u: 'creadordeprueba3', seg: '23000', er: '4.5' });
  await page.waitForSelector('#cmpw:not(.on)');

  await page.reload();
  await page.waitForSelector('#hKpis .hk');

  const d = await enRadar(page, (u) => {
    const p = P.find(x => x.id === 'man:' + u);
    if (!p) return { existe: false };
    return { existe: true, tier: p.tier, tipoErOk: typeof p.erOk, erOk: p.erOk,
             tieneChl: 'chl' in p, tieneMarcas: Array.isArray(p.marcas),
             cartaRota: carta(p).includes('t-undefined') };
  }, 'creadordeprueba3');

  expect(d.existe).toBe(true);
  expect(d.tier).toBe('plata');          // 23.000 seguidores → Micro
  expect(d.tipoErOk).toBe('boolean');
  expect(d.erOk).toBe(true);
  expect(d.tieneChl).toBe(true);
  expect(d.tieneMarcas).toBe(true);
  expect(d.cartaRota).toBe(false);
  expect(errores).toEqual([]);
});
