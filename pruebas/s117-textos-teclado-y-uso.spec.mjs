// S117 · Textos, teclado y uso (auditoría del 2026-12-01, UX-3 a UX-9 y UX-16). Lo que se prueba en el navegador:
//
//   * UX-3: a 1280×860, en Creadores, "Vista lista" (ahora en la fila de Comparar y Crear campaña), tu menú, el "?" y
//     Kal.AI (el pie de la barra lateral, pegado abajo) se ven sin desplazarse.
//   * UX-4: la barra de comparar escondida no recibe el foco; al limpiarla con el foco adentro, vuelve a "Comparar".
//   * UX-5 y UX-6: tras "Agregar los N" el foco no queda en el body, y al deshacer el mensaje de la barra se limpia.
//   * UX-7: a 390 px, Buscar deja los resultados a la vista, con el foco en su título (el teclado se cierra).
//   * UX-8: a 390 px, la ficha empieza por el nombre (sin la plantilla) y "Contacto" lleva a esa sección.
//   * UX-9: la plantilla de un creador es un <article>; su nombre es un botón con nombre que abre la ficha con Enter.
//   * UX-16: "Crear campaña" sin creadores lo dice (role="alert") y lleva al paso 2.
// Lo que no necesita navegador (los textos, el brief, BUG-5, BUG-6, UX-10, UX-11) va en Vitest. Todo sintético: la
// campaña de UX-5 lleva un nombre único por corrida y se borra al final; en la base se miran conteos e ids.
import { test, expect } from '@playwright/test';
import { abrirRadar, irACreadores, abrirNuevaCampana, enRadar, q } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
/** ¿La caja está entera dentro de la pantalla, sin desplazarse? */
const dentroDe = (caja, vista) => Boolean(caja) && caja.x >= 0 && caja.y >= 0
  && caja.x + caja.width <= vista.width && caja.y + caja.height <= vista.height;
const foco = page => page.evaluate(() => {
  const a = document.activeElement;
  return a && a !== document.body ? (a.id || a.className || a.tagName) : 'body';
});

test.describe('a 1280×860', () => {
  test.use({ viewport: { width: 1280, height: 860 } });

  test('117.1 · UX-3: "Vista lista", tu menú, el "?" y Kal.AI se ven sin desplazarse', async ({ page }) => {
    const errores = await abrirRadar(page);
    await irACreadores(page);
    const vista = page.viewportSize();
    for (const sel of ['#bLista', '#quien', '#bAyuda', '#bTut'])
      expect(dentroDe(await page.locator(sel).boundingBox(), vista), `${sel} a la vista`).toBe(true);
    // "Vista lista" va en la fila de Comparar y Crear campaña, no en la barra lateral
    await expect(page.locator('#vBusca .rbar #bLista')).toBeVisible();
    await expect(page.locator('header #bLista')).toHaveCount(0);
    const [lista, armar] = await Promise.all(['#bLista', '#bArmarCamp'].map(s => page.locator(s).boundingBox()));
    expect(Math.abs(lista.y - armar.y)).toBeLessThan(4);
    // el pie de la barra queda pegado abajo aunque la barra no quepa
    await expect(page.locator('header .hcta')).toHaveCSS('position', 'sticky');
    expect(errores).toEqual([]);
  });

  test('117.2 · UX-4: la barra de comparar escondida no recibe el foco', async ({ page }) => {
    const errores = await abrirRadar(page);
    await irACreadores(page);
    const enfocable = sel => page.evaluate(s => { const el = document.querySelector(s); el.focus(); return document.activeElement === el; }, sel);
    await expect(page.locator('#cmpdock')).toHaveCSS('visibility', 'hidden');
    expect(await enfocable('#cmpClr')).toBe(false);
    // con un creador marcado se ve y se usa; "Limpiar" la esconde y el foco vuelve a "Comparar"
    await page.locator('#grid .cmpchip[data-cmp]').first().click();
    await expect(page.locator('#cmpdock')).toHaveCSS('visibility', 'visible');
    await page.locator('#cmpClr').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#cmpdock')).toHaveCSS('visibility', 'hidden');
    await expect(page.locator('#bCmp')).toBeFocused();
    expect(await enfocable('#cmpClr')).toBe(false);
    expect(errores).toEqual([]);
  });

  test('117.3 · UX-5 y UX-6: tras "Agregar los 2" el foco sigue en la barra; Deshacer limpia su mensaje', async ({ page }) => {
    const suf = SUF();
    const campId = `s117-${suf}`, campNom = `Prueba S117 ${suf}`;
    const c = await escribirBase('campanas', { cuerpo: { id: campId, nombre: campNom, tipo: 'campana', origen: 'radar' } });
    expect(c.status).toBe(201);
    try {
      const errores = await abrirRadar(page, { rol: 'admin' });
      await irACreadores(page);
      if ((await page.locator('#bLista').getAttribute('aria-pressed')) !== 'true') await page.click('#bLista');
      await page.waitForSelector('#lbody tr');
      for (let i = 0; i < 2; i++) await page.locator('#lbody input[data-sel]').nth(i).check();
      await page.click('#loteBarra [data-panel="campana"]');
      await page.fill('#loteDestino', campNom);
      await page.locator('#loteDestino-lista [role="option"]', { hasText: campNom }).click();
      const agregar = page.locator('#loteBarra [data-accion="lote-agregar"]');
      await expect(agregar).toHaveText('Agregar los 2');
      await agregar.focus();
      await page.keyboard.press('Enter');
      const msg = page.locator('#loteBarra .lotemsg');
      await expect(msg).toContainText(campNom);
      await expect(page.locator('#lotePanel')).toBeHidden();
      expect(await foco(page)).not.toBe('body');
      expect(await page.evaluate(() => document.querySelector('#loteBarra').contains(document.activeElement))).toBe(true);
      await expect.poll(async () => (await leerBase(`campana_creadores?select=persona_id&campana_id=eq.${q(campId)}`,
        { rol: 'admin' })).length).toBe(2);
      // Deshacer (el botón de la barra): salen los 2 y el mensaje "2 agregados a «…»" se va
      await page.click('#bDeshacer');
      await expect(page.locator('#avisos')).toContainText('Deshecho');
      await expect(msg).toHaveText('');
      await expect.poll(async () => (await leerBase(`campana_creadores?select=persona_id&campana_id=eq.${q(campId)}`,
        { rol: 'admin' })).length).toBe(0);
      expect(errores).toEqual([]);
    } finally {
      await escribirBase(`campanas?id=eq.${q(campId)}`, { metodo: 'DELETE' });
    }
  });

  test('117.4 · UX-9: la plantilla es un article; su nombre es el botón que abre la ficha con Enter', async ({ page }) => {
    const errores = await abrirRadar(page);
    await irACreadores(page);
    const carta = page.locator('#grid .carta').first();
    expect(await carta.evaluate(el => [el.tagName, el.getAttribute('role'), el.getAttribute('tabindex')])).toEqual(['ARTICLE', null, null]);
    const boton = carta.getByRole('button', { name: /^Abrir la plantilla de / });
    await expect(boton).toHaveCount(1);
    const id = await carta.getAttribute('data-id');
    await boton.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#ficha.on')).toBeVisible();
    expect(await enRadar(page, () => fichaAbierta())).toBe(id);
    // al cerrar, el foco vuelve al botón del nombre
    await page.keyboard.press('Escape');
    await expect(boton).toBeFocused();
    expect(errores).toEqual([]);
  });

  test('117.5 · UX-16: "Crear campaña" sin creadores lo dice y lleva al paso 2', async ({ page }) => {
    const errores = await abrirRadar(page);
    await abrirNuevaCampana(page);
    await page.fill('#cNom', `Sin creadores ${SUF()}`);
    await page.fill('#cHasta', '2099-12-20');
    await page.click('#bCrear');
    const aviso = page.locator('#invitarAviso');
    await expect(aviso).toBeVisible();
    await expect(aviso).toHaveAttribute('role', 'alert');
    await expect(aviso).toContainText('Agrega al menos un creador');
    await expect(page.locator('#pegaIn')).toBeFocused();
    expect(dentroDe(await page.locator('#pegaIn').boundingBox(), page.viewportSize())).toBe(true);
    // con alguien en la lista, el aviso se va
    await page.locator('#sug [data-add]').first().click();
    await expect(aviso).toBeHidden();
    expect(errores).toEqual([]);
  });
});

test.describe('en el celular (390×844)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('117.6 · UX-7: Buscar deja los resultados a la vista y el foco en su título', async ({ page }) => {
    const errores = await abrirRadar(page);
    await irACreadores(page);
    await page.fill('#q', 'sintetica');
    await page.locator('#bBuscar').tap();
    await expect(page.locator('#rtit')).toBeFocused();
    expect(dentroDe(await page.locator('#rtit').boundingBox(), page.viewportSize())).toBe(true);
    await expect(page.locator('#grid .carta').first()).toBeInViewport();
    expect(errores).toEqual([]);
  });

  test('117.7 · UX-8: la ficha empieza por el nombre y "Contacto" lleva a esa sección', async ({ page }) => {
    const errores = await abrirRadar(page);
    await irACreadores(page);
    await page.locator('#grid .carta .carta-abrir').first().tap();
    await expect(page.locator('#ficha.on')).toBeVisible();
    await expect(page.locator('#ficha .fcarta')).toBeHidden();
    await expect(page.locator('#ficha h2')).toBeInViewport();
    await page.locator('#ficha .fsaltos').getByRole('button', { name: 'Contacto' }).tap();
    await expect(page.locator('#fcontactosec > summary')).toBeFocused();
    await expect(page.locator('#fcontactosec > summary')).toBeInViewport();
    expect(errores).toEqual([]);
  });
});
