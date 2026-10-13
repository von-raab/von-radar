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

// Intenta dar de alta a alguien que ya está en la base y devuelve el aviso y si entró o no.
const intentarDuplicado = async (page, u) => {
  const antes = await enRadar(page, () => P.length);
  await page.click('#bAlta');
  await page.fill('#ma_u', u);
  await page.fill('#ma_seg', '1000');
  await page.click('#maGuardar');
  const aviso = await page.evaluate(() => document.getElementById('maAviso')?.textContent || '');
  await page.evaluate(() => document.getElementById('maCancelar')?.click());
  const despues = await enRadar(page, () => P.length);
  return { aviso, entro: despues !== antes };
};

test('3.2 · el duplicado se detecta con mayúsculas y en las otras redes', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  // alguien de la base que tenga una cuenta con un usuario distinto al que se muestra
  const quien = await enRadar(page, () => {
    const p = P.find(x => x.cuentas.some(c => c.u && c.u.toLowerCase() !== x.u.toLowerCase()));
    const c = p.cuentas.find(c => c.u.toLowerCase() !== p.u.toLowerCase());
    return { principal: p.u, soloEnCuenta: c.u };
  });

  const mayus = await intentarDuplicado(page, quien.principal.toUpperCase());
  expect(mayus.aviso).toContain('Ya existe');
  expect(mayus.entro).toBe(false);

  const otraRed = await intentarDuplicado(page, quien.soloEnCuenta);
  expect(otraRed.aviso).toContain('Ya existe');
  expect(otraRed.entro).toBe(false);

  expect(errores).toEqual([]);
});
