// S72 (U15): la navegación de B en el celular y la tablet. Bajo 700 px las secciones van en una barra fija abajo
// (Home, Creadores, Campañas, Scouting y "Más", que despliega el resto); entre 700 y 1100 px siguen en una fila que
// se desliza de lado, con un degradado en el borde que avisa que sigue y scroll-snap; en pantallas táctiles, ningún
// botón de navegación mide menos de 44 px. En A y sobre 1100 px nada cambia.
// S79: esa barra completa es la del admin (Estadística, Reportes y lo de Más son solo suyos; Audiencia la abre también
// el equipo, pero desde la plantilla de un creador, no desde su barra). La del equipo, de seis botones y sin la fila de
// "Más", está en s79-vistas-por-rol.spec.mjs.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));

// Las 8 vistas de la barra de B (Clientes solo existe en B)
const VISTAS = [
  ['#navHome', '#vHome'], ['#navBusca', '#vBusca'], ['#navCamps', '#vCamps'], ['#navClientes', '#vClientes'],
  ['#navScout', '#vScout'], ['#navAud', '#vAud'], ['#navEst', '#vEst'], ['#navRep', '#vRep'],
];
const BARRA = ['#navHome', '#navBusca', '#navCamps', '#navScout', '#navMas'];

// Lo que mide cada botón de navegación que se ve (la barra, las secciones de "Más" y el menú)
const medidas = page => page.evaluate(() =>
  [...document.querySelectorAll('header nav button, #menuMas .mit')]
    .filter(b => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map(b => { const r = b.getBoundingClientRect(); return { id: b.id || b.dataset.ir || b.textContent.trim(), alto: r.height, ancho: r.width }; }));

test.describe('en el celular (390 px, táctil)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('las 8 vistas se alcanzan en 2 toques como máximo desde la barra de abajo', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page, { rol: 'admin' });
    const nav = page.locator('header nav');
    // la barra está fija abajo, a todo el ancho, con las 4 secciones y "Más" a la vista
    const caja = await nav.boundingBox();
    expect(Math.round(caja.y + caja.height)).toBe(844);
    expect(Math.round(caja.width)).toBe(390);
    for (const b of BARRA) await expect(page.locator(b)).toBeVisible();
    for (const b of ['#navClientes', '#navAud', '#navEst', '#navRep']) await expect(page.locator(b)).toBeHidden();

    for (const [boton, vista] of VISTAS) {
      let toques = 0;
      if (!(await page.locator(boton).isVisible())) {
        await page.tap('#navMas'); toques++;
        await expect(page.locator('#navMas')).toHaveAttribute('aria-expanded', 'true');
      }
      await page.tap(boton); toques++;
      await page.waitForSelector(`${vista}:not(.oculto)`);
      expect(toques, vista).toBeLessThanOrEqual(2);
      // al elegir, el menú se cierra y la barra vuelve a sus 5 botones
      await expect(page.locator('#navMas')).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('#navRep')).toBeHidden();
    }
    // desde una sección de "Más", el botón "Más" queda marcado: se sabe dónde se está
    await page.tap('#navMas');
    await page.tap('#navRep');
    await page.waitForSelector('#vRep:not(.oculto)');
    const marcado = await page.evaluate(() => {
      const m = getComputedStyle(document.getElementById('navMas')), h = getComputedStyle(document.getElementById('navHome'));
      return m.backgroundColor !== h.backgroundColor || m.color !== h.color;
    });
    expect(marcado).toBe(true);
    // Despacho y Ajustes, también en 2 toques (Más y el menú)
    for (const [ir, vista] of [['desp', '#vDesp'], ['cfg', '#vCfg']]) {
      await page.tap('#navMas');
      await page.tap(`#menuMas .mit[data-ir="${ir}"]`);
      await page.waitForSelector(`${vista}:not(.oculto)`);
    }
    expect(errores).toEqual([]);
  });

  test('ningún botón de navegación mide menos de 44 px, con "Más" cerrado y abierto', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page, { rol: 'admin' });
    const cerrado = await medidas(page);
    expect(cerrado.length).toBe(5);
    await page.tap('#navMas');
    await expect(page.locator('#menuMas')).toHaveClass(/\bon\b/);
    // el menú entra con una transición (opacidad y escala .98): se mide cuando terminó de entrar
    await expect.poll(() => page.evaluate(() => {
      const c = getComputedStyle(document.getElementById('menuMas'));
      return c.opacity === '1' && c.transform === 'none';
    })).toBe(true);
    expect((await medidas(page)).length).toBeGreaterThan(9);
    const abierto = await medidas(page);
    for (const m of [...cerrado, ...abierto]) {
      expect(m.alto, `alto de ${m.id}`).toBeGreaterThanOrEqual(44);
      expect(m.ancho, `ancho de ${m.id}`).toBeGreaterThanOrEqual(44);
    }
    // el menú abierto cabe en la pantalla, sobre la barra, sin tapar las secciones que despliega
    const menu = await page.locator('#menuMas').boundingBox();
    const rep = await page.locator('#navRep').boundingBox();
    expect(menu.y).toBeGreaterThanOrEqual(0);
    expect(menu.y + menu.height).toBeLessThanOrEqual(rep.y + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(errores).toEqual([]);
  });

  test('la barra no tapa el final de la vista ni los avisos, y los diálogos quedan encima', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page);
    const arribaDeLaBarra = async sel => {
      const [y, barra] = await page.evaluate(s => {
        const e = document.querySelector(s);
        return [e.getBoundingClientRect().bottom, document.querySelector('header nav').getBoundingClientRect().top];
      }, sel);
      expect(y, sel).toBeLessThanOrEqual(barra + 1);
    };
    // el pie del Home, con la página hasta abajo
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await arribaDeLaBarra('#pieHome');
    // un aviso breve
    await enRadar(page, () => avisar('Prueba de la barra', { fijo: true }));
    await expect(page.locator('.aviso-b')).toBeVisible();
    await arribaDeLaBarra('.aviso-b');
    // la paleta (un <dialog> modal) queda por encima de la barra
    await page.tap('#bPaleta');
    await expect(page.locator('#paleta')).toHaveAttribute('open', '');
    const encima = await page.evaluate(() => {
      const r = document.querySelector('#palQ').getBoundingClientRect();
      return document.elementFromPoint(r.left + 10, r.top + r.height / 2)?.closest('#paleta') !== null;
    });
    expect(encima).toBe(true);
    expect(errores).toEqual([]);
  });
});

test('entre 700 y 1100 px la fila de secciones se desliza con scroll-snap y un degradado en el borde', async ({ page }) => {
  await enB(page);
  await page.setViewportSize({ width: 820, height: 900 });
  const errores = await abrirRadar(page, { rol: 'admin' });
  const nav = await page.evaluate(() => {
    const n = document.querySelector('header nav'), c = getComputedStyle(n), b = getComputedStyle(n.querySelector('button'));
    return { pos: c.position, snap: c.scrollSnapType, mascara: c.maskImage || c.webkitMaskImage, alinea: b.scrollSnapAlign,
      sobra: n.scrollWidth > n.clientWidth };
  });
  expect(nav.pos).not.toBe('fixed');
  expect(nav.snap).toContain('x');
  expect(nav.alinea).not.toBe('none');
  expect(nav.sobra).toBe(true);
  expect(nav.mascara).toContain('gradient');
  // al final de la fila, "Más" queda fuera del degradado: entero y a la vista
  await page.evaluate(() => { const n = document.querySelector('header nav'); n.scrollLeft = n.scrollWidth; });
  await expect.poll(() => page.evaluate(() => {
    const n = document.querySelector('header nav').getBoundingClientRect(), m = document.getElementById('navMas').getBoundingClientRect();
    return n.right - m.right;
  })).toBeGreaterThanOrEqual(24);
  // Reportes y Más se alcanzan
  await page.click('#navRep');
  await page.waitForSelector('#vRep:not(.oculto)');
  expect(errores).toEqual([]);
});

test('sobre 1100 px y en A la barra no cambia', async ({ page }) => {
  await enB(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errores = await abrirRadar(page, { rol: 'admin' });
  const b = await page.evaluate(() => {
    const n = document.querySelector('header nav');
    return { pos: getComputedStyle(n).position, dir: getComputedStyle(n).flexDirection,
      alto: document.getElementById('navHome').getBoundingClientRect().height, rep: n.querySelector('#navRep').offsetParent !== null };
  });
  expect(b).toEqual({ pos: 'static', dir: 'column', alto: 36, rep: true });
  expect(errores).toEqual([]);
});

test.describe('en A, en el celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('la barra sigue arriba, como siempre', async ({ page }) => {
    const errores = await abrirRadar(page);
    await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
    const n = await page.evaluate(() => {
      const nav = document.querySelector('header nav');
      return { pos: getComputedStyle(nav).position, arriba: nav.getBoundingClientRect().top < 200, rep: nav.querySelector('#navRep').offsetParent !== null };
    });
    expect(n).toEqual({ pos: 'static', arriba: true, rep: true });
    expect(errores).toEqual([]);
  });
});
