// S20 — La configuración del equipo es una sola fila (config_equipo): este test la cambia de verdad y la deja como
// estaba. Corre solo, después de todos los demás (proyecto `config-compartida` de playwright.config.mjs), para que
// ningún otro test cargue la configuración mientras está cambiada.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const unico = base => `${base} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

test('20.3 · un admin guarda la configuración y una noticia; otro usuario las ve al recargar', async ({ browser }) => {
  const [original] = await leerBase('config_equipo?select=cfg,noticias', { rol: 'admin' });
  const valor = 10000 + Math.floor(Math.random() * 80000);
  const titular = unico('Noticia de prueba');
  try {
    const admin = await browser.newContext();
    const pa = await admin.newPage();
    const erroresAdmin = await abrirRadar(pa, { rol: 'admin' });
    await enRadar(pa, () => irA('cfg'));
    await pa.fill('#cfg_costo_producto', String(valor));
    await pa.click('#cfgSave');
    await expect.poll(() => enRadar(pa, () => CFG.costo_producto)).toBe(valor);
    await enRadar(pa, () => guardadosPendientes());
    await enRadar(pa, () => irA('home'));
    await pa.click('#hNotiAdd');
    await pa.fill('#nt_tit', titular);
    await pa.click('#ntGuardar');
    await enRadar(pa, () => guardadosPendientes());
    expect(erroresAdmin).toEqual([]);
    await admin.close();

    const [enBase] = await leerBase('config_equipo?select=cfg,noticias', { rol: 'admin' });
    expect(enBase.cfg.costo_producto).toBe(valor);
    expect(enBase.noticias.some(n => n.tit === titular)).toBe(true);

    const otro = await browser.newContext();
    const pe = await otro.newPage();
    const errores = await abrirRadar(pe);
    expect(await enRadar(pe, () => CFG.costo_producto)).toBe(valor);
    await expect(pe.locator('#hNoti')).toContainText(titular);
    expect(errores).toEqual([]);
    await otro.close();
  } finally {
    await escribirBase('config_equipo?id=eq.true', { rol: 'admin', metodo: 'PATCH', cuerpo: original });
  }
});
