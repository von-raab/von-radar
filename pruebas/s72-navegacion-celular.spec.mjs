// S72 (U15): la navegación de B en el celular y la tablet. Bajo 700 px las secciones van en una barra fija abajo
// (Home, Creadores, Campañas, Scouting y "Más", que despliega el resto); entre 700 y 1100 px siguen en una fila que
// se desliza de lado, con un degradado en el borde que avisa que sigue y scroll-snap; en pantallas táctiles, ningún
// botón de navegación mide menos de 44 px. En A y sobre 1100 px nada cambia.
// S79: esa barra completa es la del admin (Estadística, Reportes y lo de Más son solo suyos; Audiencia la abre también
// el equipo, pero desde la plantilla de un creador, no desde su barra). La del equipo, de seis botones y sin la fila de
// "Más", está en s79-vistas-por-rol.spec.mjs.
// Mejoras (celular-tactil-y-tablas): en pantallas táctiles la regla de 44 px llega también a los controles de la vista
// de una campaña (el nombre del creador, "Estado", "Enviar formulario", los botones chicos y "← Campañas"), al período
// de Clientes, al rango de seguidores de Creadores y a "abrir ↗" de la ficha; la tabla de Clientes, bajo 700 px, se
// desliza con el nombre fijo a la izquierda y un degradado que avisa que sigue. En escritorio nada cambia. Solo lee.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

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

/* ---------- Mejoras: los controles de cada pantalla, no solo la navegación ---------- */

// Los controles que se tocan dentro de `sel` (una casilla se toca por su etiqueta), con su caja.
const controlesDe = (page, sel) => page.evaluate(s => [...document.querySelectorAll(
  `${s} :is(button,select,a[href],[role="button"],input:not([type="checkbox"])), ${s} label:has(> input[type="checkbox"])`)]
  .filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
  // lo escondido para la vista que solo lee el lector de pantalla (1×1 px, como el <input type="file"> de "Importar
  // cifras", que se toca por su etiqueta) no es un control que se toque
  .filter(e => { const r = e.getBoundingClientRect(); return r.width > 1 || r.height > 1; })
  .map(e => { const r = e.getBoundingClientRect();
    return { id: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 40),
      alto: Math.round(r.height * 10) / 10, x: r.left, y: r.top, d: r.right, b: r.bottom, fila: e.closest('tr')?.dataset.pid || null }; }), sel);

// Una campaña del export (solo se lee): sus creadores traen Estado, "Enviar formulario" y el nombre que abre la ficha.
const abrirCampanaImportada = async page => {
  const [c] = await leerBase('campanas?select=id&tipo=eq.campana&origen=eq.import&order=id&limit=1', { rol: 'admin' });
  await enRadar(page, id => abrirCampanaVista(id), c.id);
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await expect(page.locator('#vCampana .cvt tbody tr[data-pid]').first()).toBeVisible();
};

const separacion = (a, b) => Math.max(Math.max(a.x, b.x) - Math.min(a.d, b.d), Math.max(a.y, b.y) - Math.min(a.b, b.b));

test.describe('mejoras: en el celular (390 px, táctil), los controles de cada pantalla', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('en la vista de una campaña todo control mide 44 px o más, y en la tarjeta de un creador quedan a más de 8 px',
    async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page, { rol: 'admin' });
    await abrirCampanaImportada(page);
    const cs = await controlesDe(page, '#vCampana');
    // los de la cabecera, la gestión y, por creador, el nombre, el estado y el formulario
    for (const sel of ['#vCampana .cv-volver', '#cvBrief', '#cvAgregar', '#vCampana .cvt .abrir', '#vCampana .cv-estado',
      '#vCampana [data-accion="cv-form"]']) await expect(page.locator(sel).first(), sel).toBeVisible();
    expect(cs.length).toBeGreaterThan(8);
    expect(cs.filter(c => c.alto < 44)).toEqual([]);
    // en la tarjeta de cada creador, ningún control queda a menos de 8 px de otro
    const porFila = Object.groupBy(cs.filter(c => c.fila), c => c.fila);
    for (const [pid, l] of Object.entries(porFila)) {
      for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
        expect(separacion(l[i], l[j]), `${pid}: ${l[i].id} y ${l[j].id}`).toBeGreaterThan(8);
      }
    }
    // la página no se desborda hacia el costado
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    // la ficha: "abrir ↗" de cada cuenta (si el creador de la prueba trae el link de su perfil)
    // con un clic de DOM: la campaña importada la tocan otros tests en paralelo y cada cambio en vivo la repinta, y el
    // tap (que apunta por coordenadas) caía en otro control mientras se repintaba. Lo que se mide es la ficha.
    await page.locator('#vCampana .cvt .abrir').first().dispatchEvent('click');
    await page.waitForSelector('#ficha.on');
    for (const a of await controlesDe(page, '#ficha .htab')) expect(a.alto, a.id).toBeGreaterThanOrEqual(44);
    expect(errores).toEqual([]);
  });

  test('el período de Clientes y el rango de seguidores de Creadores miden 44 px o más', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page, { rol: 'admin' });
    await enRadar(page, () => irA('clientes', 'lista'));
    await expect(page.locator('#vClientes .cl-per [data-accion="cl-periodo"]').first()).toBeVisible();
    const per = await controlesDe(page, '#vClientes .cl-per');
    expect(per.length).toBeGreaterThan(1);
    expect(per.filter(c => c.alto < 44)).toEqual([]);
    await page.tap('#navBusca');
    await page.waitForSelector('#vBusca:not(.oculto)');
    await expect(page.locator('#fSeg [data-tramo="Nano"]')).toBeVisible();
    const seg = await controlesDe(page, '#fSeg');
    expect(seg.length).toBe(7);   // desde, hasta, los cuatro tramos y "Cualquiera"
    expect(seg.filter(c => c.alto < 44)).toEqual([]);
    expect(errores).toEqual([]);
  });

  test('la tabla de Clientes se desliza con el nombre del cliente fijo y un degradado que avisa que sigue', async ({ page }) => {
    await enB(page);
    const errores = await abrirRadar(page, { rol: 'admin' });
    await enRadar(page, () => irA('clientes', 'lista'));
    await page.locator('#vClientes .cl-per [data-per="todo"]').tap();
    await expect(page.locator('#clLista tbody tr').first()).toBeVisible();
    const deslizada = await page.locator('#vClientes .cl-tabla').first().evaluate(t => {
      t.scrollLeft = t.scrollWidth;
      const caja = t.getBoundingClientRect();
      const celda = t.querySelector('tbody tr td').getBoundingClientRect(), cab = t.querySelector('thead th').getBoundingClientRect();
      const r = { desliza: t.scrollWidth > t.clientWidth, nombre: Math.abs(celda.left - caja.left) <= 1.5,
        cabecera: Math.abs(cab.left - caja.left) <= 1.5, aviso: /gradient/.test(getComputedStyle(t).backgroundImage) };
      t.scrollLeft = 0;
      return r;
    });
    expect(deslizada).toEqual({ desliza: true, nombre: true, cabecera: true, aviso: true });
    // la celda fija tapa lo que pasa por debajo: fondo de la tabla, sin transparencia
    const fondo = await page.locator('#clLista tbody td').first().evaluate(td => getComputedStyle(td).backgroundColor);
    expect(fondo).not.toBe('rgba(0, 0, 0, 0)');
    // al imprimir la tabla va entera, sin columna fija
    await page.emulateMedia({ media: 'print' });
    expect(await page.locator('#clLista tbody td').first().evaluate(td => getComputedStyle(td).position)).toBe('static');
    await page.emulateMedia({ media: 'screen' });
    expect(errores).toEqual([]);
  });
});

test('mejoras: con el mouse, la fila de Clientes que se señala se pinta entera, también la celda fija (600 px)', async ({ page }) => {
  await enB(page);
  await page.setViewportSize({ width: 600, height: 900 });
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, () => irA('clientes', 'lista'));
  await page.locator('#vClientes .cl-per [data-per="todo"]').click();
  const fila = page.locator('#clLista tbody tr').first();
  await fila.locator('td').nth(2).hover();
  const leer = () => fila.evaluate(tr => ({ pos: getComputedStyle(tr.cells[0]).position, fila: getComputedStyle(tr).backgroundColor,
    celda: getComputedStyle(tr.cells[0]).backgroundColor }));
  // la fila cambia de color con una transición corta: se compara cuando terminó; la celda fija, del mismo color
  await expect.poll(async () => { const c = await leer(); return c.fila !== 'rgba(0, 0, 0, 0)' && c.celda === c.fila; }).toBe(true);
  expect((await leer()).pos).toBe('sticky');
  expect(errores).toEqual([]);
});

test('mejoras: en escritorio los controles de la campaña, Clientes y Creadores no cambian', async ({ page }) => {
  await enB(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errores = await abrirRadar(page, { rol: 'admin' });
  await abrirCampanaImportada(page);
  const alto = sel => page.locator(sel).first().evaluate(e => Math.round(e.getBoundingClientRect().height));
  expect(await alto('#cvAgregar')).toBe(28);
  expect(await alto('#cvBrief')).toBe(34);
  expect(await alto('#vCampana .cv-estado')).toBe(30);
  expect(await alto('#vCampana .cv-volver')).toBe(32);
  expect(await page.locator('#vCampana .cvt .abrir').first().evaluate(e => getComputedStyle(e).display)).toBe('inline');
  await enRadar(page, () => irA('clientes', 'lista'));
  expect(await alto('#vClientes .cl-per [data-accion="cl-periodo"]')).toBe(30);
  await page.locator('#vClientes .cl-per [data-per="todo"]').click();
  await expect(page.locator('#clLista tbody tr').first()).toBeVisible();
  expect(await page.locator('#clLista tbody td').first().evaluate(td => getComputedStyle(td).position)).toBe('static');
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  expect(await alto('#fSeg [data-tramo="Nano"]')).toBe(30);
  expect(await alto('#fSegDesde')).toBe(30);
  expect(errores).toEqual([]);
});
