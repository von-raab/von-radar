// S79 · Vistas por rol (solo en B). Ver docs/slices/S79-vistas-por-rol.md.
//
// Estadística, Reportes y lo que cuelga de Más (Ajustes, Despacho, Auditoría, Eficiencia, las preferencias y la
// migración) son solo de admin: un miembro `equipo` no las ve en la barra, ni en ⌘K, ni en los atajos de la barra, ni
// llega con irA (queda en el Home). Lo que sigue siendo de todos (Tutorial guiado, Atajos y ayuda, el manual, Código y
// sesiones —la entrada de S76, hasta el 2026-11-16 "Mi cuenta"—, Cambiar mi contraseña y Salir; y desde el 2026-11-16,
// Tema) está en su menú de sesión: el mismo botón, rotulado "Mi cuenta".
// 2026-11-16 (decisión del usuario): Audiencia también la usa el equipo. La abre desde la plantilla de un creador
// ("Analizar audiencia"), desde ⌘K y desde Kal.AI; en su barra no está (la barra sigue con lo de todos los días).
// La regla es de pantalla (src/calculo/permisos.js); la precarga se prueba contra dist/ en s46-cargar-por-vista.
// En A (Diseño clásico) nada cambia.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, cambiarDiseno } from './radar.mjs';
import { leerBase } from './sesiones.mjs';

const abrirEnB = async (page, opciones) => {
  await page.addInitScript(() => { if (localStorage.getItem('radar_diseno_clasico') === null) localStorage.setItem('radar_diseno_clasico', '0'); });
  return abrirRadar(page, opciones);
};

// S81: la vista Equipo también es de admin (calculo/permisos.js). Audiencia dejó de serlo el 2026-11-16.
const SOLO_ADMIN = ['est', 'rep', 'cfg', 'desp', 'audit', 'efic', 'equipo'];
const VISTA = { est: '#vEst', rep: '#vRep', aud: '#vAud', cfg: '#vCfg', desp: '#vDesp', audit: '#vAudit', efic: '#vEfic', equipo: '#vEquipo' };
// 2026-11-16: el equipo también elige el tema (Tema, en su menú); sonido y entrada siguen siendo del admin.
const SESION = ['bTema', 'bTutM', 'bAyudaM', 'bManualM', 'bCuenta', 'bClave', 'bSalir'];
const DE_ADMIN = ['bSon', 'bIntroModo', 'bIntro', 'bImportar', 'bExportar'];

// Los ids de lo que se ve de verdad (con caja y sin visibility:hidden) entre lo que calza con el selector.
const aLaVista = (page, selector) => page.evaluate(s => [...document.querySelectorAll(s)]
  .filter(e => e.checkVisibility({ visibilityProperty: true }))
  .map(e => e.id || e.dataset.ir || e.dataset.irB || ''), selector);
const desborde = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const abrirMenu = async page => {
  await page.click('#navMas');
  await expect(page.locator('#menuMas')).toHaveClass(/\bon\b/);
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.getElementById('menuMas')).opacity)).toBe('1');
};
const abrirPaleta = async page => {
  await page.click('#bPaleta');
  await expect(page.locator('#paleta')).toHaveAttribute('open', '');
};
const vistaVisible = page => page.evaluate(() => [...document.querySelectorAll('body > [id^="v"]')]
  .filter(e => /^v[A-Z]/.test(e.id) && !e.classList.contains('oculto')).map(e => '#' + e.id));

test.describe('equipo, en escritorio (1440 px)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('la barra trae solo lo suyo y el botón del menú se llama "Mi cuenta"', async ({ page }) => {
    const errores = await abrirEnB(page);
    expect(await aLaVista(page, '#navPrincipal button')).toEqual(['navHome', 'navBusca', 'navCamps', 'navClientes', 'navScout', 'navMas']);
    await expect(page.locator('#navMas .lbl')).toHaveText('Mi cuenta');
    await expect(page.locator('#navMas .ico-sesion')).toBeVisible();
    await expect(page.locator('#navMas .ico-mas')).toBeHidden();
    // los atajos de Más en la barra (Despacho, Auditoría, Eficiencia, Equipo, Ajustes): ninguno
    expect(await aLaVista(page, '#bSecciones button')).toEqual([]);
    for (const b of ['#navAud', '#navEst', '#navRep']) await expect(page.locator(b)).toBeHidden();
    expect(await desborde(page)).toBeLessThanOrEqual(1);
    expect(errores).toEqual([]);
  });

  test('su menú de sesión trae el tema, el tutorial, la ayuda, el manual, Código y sesiones, la contraseña y Salir, y nada más', async ({ page }) => {
    const errores = await abrirEnB(page);
    await abrirMenu(page);
    expect(await aLaVista(page, '#menuMas .mit')).toEqual(SESION);
    // el tema cambia de verdad: Automático → Claro → Oscuro, y se recuerda en el aparato
    await expect(page.locator('#temaVal')).toHaveText('Automático');
    await page.click('#bTema');
    await expect(page.locator('#temaVal')).toHaveText('Claro');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.click('#bTema');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('radar_tema'))).toBe('dark');
    await expect(page.locator('#menuMas')).toHaveClass(/\bon\b/);   // el menú sigue abierto para seguir cambiando
    await expect(page.locator('#menuMas')).toHaveAttribute('aria-label', 'Mi cuenta');
    for (const id of DE_ADMIN) await expect(page.locator('#' + id)).toBeHidden();
    await expect(page.locator('#menuMas')).not.toContainText('Preferencias', { useInnerText: true });
    await expect(page.locator('#menuMas')).toContainText('Tu sesión', { useInnerText: true });
    // el manual es un enlace que se abre aparte
    await expect(page.locator('#bManualM')).toHaveAttribute('href', '/manual.html');
    await expect(page.locator('#bManualM')).toHaveAttribute('target', '_blank');
    // cada entrada abre lo suyo y cierra el menú
    await page.click('#bAyudaM');
    await expect(page.locator('#ayuda')).toHaveAttribute('open', '');
    await expect(page.locator('#menuMas')).not.toHaveClass(/\bon\b/);
    await page.keyboard.press('Escape');
    await abrirMenu(page);
    // 2026-11-16: la entrada de S76 ya no se llama como el botón del menú ("Mi cuenta"): es "Código y sesiones"
    await expect(page.locator('#bCuenta b')).toHaveText('Código y sesiones');
    await page.click('#bCuenta');
    await expect(page.getByRole('dialog', { name: 'Código y sesiones' })).toBeVisible();
    await expect(page.locator('#dCuenta')).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    await abrirMenu(page);
    await page.click('#bClave');
    await expect(page.locator('#dClave')).toHaveAttribute('open', '');
    await page.keyboard.press('Escape');
    // la insignia de la sesión abre el mismo menú
    await page.click('#quien');
    await expect(page.locator('#menuMas')).toHaveClass(/\bon\b/);
    await expect(page.locator('#bSalir')).toBeVisible();
    expect(errores).toEqual([]);
  });

  test('irA a una vista de admin lo deja en el Home', async ({ page }) => {
    const errores = await abrirEnB(page);
    for (const v of SOLO_ADMIN) {
      await enRadar(page, () => irA('scout'));
      await expect(page.locator('#vScout')).toBeVisible();
      await enRadar(page, vista => irA(vista), v);
      expect(await vistaVisible(page), v).toEqual(['#vHome']);
      await expect(page.locator(VISTA[v])).toBeHidden();
    }
    // y lo suyo abre como siempre, también Audiencia (2026-11-16)
    await enRadar(page, () => irA('clientes', 'lista'));
    await expect(page.locator('#vClientes')).toBeVisible();
    await enRadar(page, () => irA('aud'));
    expect(await vistaVisible(page)).toEqual(['#vAud']);
    expect(errores).toEqual([]);
  });

  test('⌘K no ofrece las vistas de admin y sí las demás, Audiencia incluida', async ({ page }) => {
    const errores = await abrirEnB(page);
    await abrirPaleta(page);
    const opciones = page.locator('#palLista [role="option"]');
    for (const [texto, titulo] of [['estadistica', 'Estadística'], ['reportes', 'Reportes'], ['configuracion', 'Ajustes y fórmulas'],
      ['despacho', 'Seguimiento de despacho'], ['auditoria', 'Auditoría'], ['eficiencia', 'Eficiencia'],
      ['responsables', 'Equipo']]) {
      await page.locator('#palQ').fill(texto);
      await expect(page.locator('#palEstado')).toHaveText(/resultado/);
      await expect(opciones.filter({ has: page.locator('b', { hasText: new RegExp(`^${titulo}$`) }) }), titulo).toHaveCount(0);
    }
    await page.locator('#palQ').fill('clientes');
    await expect(opciones.filter({ has: page.locator('b', { hasText: /^Clientes$/ }) })).toHaveCount(1);
    await page.locator('#palQ').fill('scouting');
    await opciones.filter({ has: page.locator('b', { hasText: /^Scouting$/ }) }).click();
    await expect(page.locator('#vScout')).toBeVisible();
    // 2026-11-16: Audiencia no está en su barra, pero ⌘K (que ofrece todo lo que puede abrir) la trae y la abre
    await abrirPaleta(page);
    await page.locator('#palQ').fill('audiencia');
    await opciones.filter({ has: page.locator('b', { hasText: /^Audiencia$/ }) }).click();
    await expect(page.locator('#vAud')).toBeVisible();
    expect(errores).toEqual([]);
  });

  test('la ficha ofrece "Analizar audiencia" y abre ese informe; Kal.AI no lo manda adonde no puede ir', async ({ page }) => {
    const errores = await abrirEnB(page);
    await page.click('#navBusca');
    await page.click('#grid .carta >> nth=0');
    await page.waitForSelector('#ficha.on');
    await expect(page.locator('#fedit')).toBeVisible();
    // 2026-11-16: el equipo también analiza audiencias, desde la plantilla del creador
    const usuario = (await page.locator('#ficha h2').textContent()).trim();
    await expect(page.locator('#fanal')).toBeVisible();
    await page.click('#fanal');
    await expect(page.locator('#ficha')).not.toHaveClass(/\bon\b/);
    expect(await vistaVisible(page)).toEqual(['#vAud']);
    await expect(page.locator('#aPkLbl')).toContainText(usuario);
    await expect(page.locator('#aInf')).not.toBeEmpty();
    await expect(page.locator('#navAud')).toBeHidden();   // en su barra sigue sin estar

    // Pregúntame: sin las preguntas sobre pantallas de admin; vuelven la de la audiencia (lleva a Audiencia) y la del
    // tema (lo manda a su menú, "Mi cuenta")
    await page.click('#bTut');
    await expect(page.locator('#tutw.on #pregQ')).toBeVisible();
    const preguntas = await page.locator('#tutw .pregq').allTextContents();
    for (const q of ['¿Cómo saco un reporte para el cliente?', '¿Dónde está el seguimiento de los despachos?',
      '¿Dónde veo qué datos nos faltan?', '¿Puedo cambiar las fórmulas?']) expect(preguntas, q).not.toContain(q);
    expect(preguntas).toContain('¿Cómo creo una campaña?');
    await page.locator('#tutw .pregq', { hasText: '¿Cómo cambio a modo claro u oscuro?' }).click();
    await expect(page.locator('#tutCard .pregr')).toContainText('Mi cuenta');
    await expect(page.locator('#tutCard .pregr')).not.toContainText('sonido');
    await page.click('#pregVolver');
    await page.locator('#tutw .pregq', { hasText: '¿Cómo veo la audiencia de alguien?' }).click();
    await expect(page.locator('#tutCard .pregr')).toContainText('Analizar audiencia');
    await expect(page.locator('#pregIr')).toBeVisible();
    await page.click('#pregVolver');
    // una que sirve igual se responde, sin "Llévame ahí" (llevaría a Ajustes)
    await page.locator('#tutw .pregq', { hasText: '¿Qué es exactamente el EMV?' }).click();
    await expect(page.locator('#tutCard .pregr')).toContainText('Earned Media Value');
    await expect(page.locator('#pregIr')).toHaveCount(0);
    await page.click('#pregVolver');
    await page.locator('#tutw .pregq', { hasText: '¿Cómo creo una campaña?' }).click();
    await expect(page.locator('#pregIr')).toBeVisible();

    // el recorrido: ningún paso abre una vista de admin
    await page.click('#tutw [data-tutmodo="recorrido"]');
    const total = await page.locator('#tutCard .tutpts .pt').count();
    expect(total).toBe(8);
    for (let i = 0; i < total; i++) {
      await expect(page.locator('#tutCard .eyebrow')).toHaveText(`Paso ${i + 1} de ${total}`);
      await expect(page.locator('#tutw')).not.toHaveClass(/esperando/);
      for (const v of SOLO_ADMIN.map(x => VISTA[x])) expect(await vistaVisible(page), `paso ${i + 1}`).not.toContain(v);
      await page.click('#tutSig');
    }
    await expect(page.locator('#tutw')).not.toHaveClass(/\bon\b/);
    expect(errores).toEqual([]);
  });

  test('la regla es de pantalla: los datos se le cargan igual, y lo de admin en la base sigue cerrado por la RLS', async ({ page }) => {
    const errores = await abrirEnB(page);
    expect(await enRadar(page, () => P.length)).toBeGreaterThan(0);
    expect(await enRadar(page, () => esAdmin())).toBe(false);
    expect(await page.evaluate(() => document.body.dataset.rol)).toBe('equipo');
    // por la Data API, sin pasar por la app: lee los creadores (los datos de Estadística) y no la bitácora de admin
    expect((await leerBase('personas?select=id&limit=1')).length).toBe(1);
    expect(await leerBase('importaciones?select=id&limit=1')).toEqual([]);
    expect(errores).toEqual([]);
  });
});

test.describe('equipo, en el celular (390 px, táctil)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  // S88 sumó Mi día después de Home: son siete (pulido v5, 2026-11-19: con sus nombres enteros a 390 px)
  test('la barra de abajo trae siete botones, todo a un toque, y "Mi cuenta" abre el menú de sesión', async ({ page }) => {
    const errores = await abrirEnB(page);
    const barra = ['navHome', 'navMiDia', 'navBusca', 'navCamps', 'navClientes', 'navScout', 'navMas'];
    expect(await aLaVista(page, '#navPrincipal button')).toEqual(barra);
    await expect(page.locator('#navMas .lbl')).toHaveText('Mi cuenta');
    // fija abajo, a todo el ancho, en una sola fila, y nada mide menos de 44 px
    const nav = await page.locator('header nav').boundingBox();
    expect(Math.round(nav.y + nav.height)).toBe(844);
    expect(Math.round(nav.width)).toBe(390);
    const cajas = await page.evaluate(ids => ids.map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { id, y: Math.round(r.top), alto: r.height, ancho: r.width, izq: r.left, der: r.right }; }), barra);
    expect(new Set(cajas.map(c => c.y)).size).toBe(1);
    for (const c of cajas) {
      expect(c.alto, c.id).toBeGreaterThanOrEqual(44);
      expect(c.ancho, c.id).toBeGreaterThanOrEqual(44);
      expect(c.izq, c.id).toBeGreaterThanOrEqual(0);
      expect(c.der, c.id).toBeLessThanOrEqual(390);
    }
    // los rótulos caben enteros
    const cortados = await page.evaluate(() => [...document.querySelectorAll('#navPrincipal button .lbl')]
      .filter(l => l.checkVisibility() && l.scrollWidth > l.clientWidth + 1).map(l => l.textContent));
    expect(cortados).toEqual([]);
    // Clientes, a un toque
    await page.tap('#navClientes');
    await page.waitForSelector('#vClientes:not(.oculto)');
    await expect(page.locator('#navClientes')).toHaveAttribute('aria-current', 'page');   // 2026-11-17

    // "Mi cuenta": el menú sube desde la barra, sin la fila de secciones, con sus siete entradas de 44 px o más
    await page.tap('#navMas');
    await expect(page.locator('#menuMas')).toHaveClass(/\bon\b/);
    await expect.poll(() => page.evaluate(() => { const c = getComputedStyle(document.getElementById('menuMas')); return c.opacity === '1' && c.transform === 'none'; })).toBe(true);
    expect(await aLaVista(page, '#navPrincipal button')).toEqual(barra);
    expect(await aLaVista(page, '#menuMas .mit')).toEqual(SESION);
    const menu = await page.locator('#menuMas').boundingBox();
    const barraArriba = (await page.locator('header nav').boundingBox()).y;
    expect(menu.y).toBeGreaterThanOrEqual(0);
    expect(menu.y + menu.height).toBeLessThanOrEqual(barraArriba + 1);
    expect(barraArriba - (menu.y + menu.height)).toBeLessThanOrEqual(24);
    for (const id of SESION) expect((await page.locator('#' + id).boundingBox()).height, id).toBeGreaterThanOrEqual(44);
    expect(await desborde(page)).toBeLessThanOrEqual(1);
    await page.tap('#bAyudaM');
    await expect(page.locator('#ayuda')).toHaveAttribute('open', '');
    expect(errores).toEqual([]);
  });

  test('irA a una vista de admin también lo deja en el Home', async ({ page }) => {
    const errores = await abrirEnB(page);
    for (const v of SOLO_ADMIN) {
      await enRadar(page, vista => irA(vista), v);
      expect(await vistaVisible(page), v).toEqual(['#vHome']);
    }
    expect(errores).toEqual([]);
  });
});

test.describe('admin, en escritorio (1440 px)', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('ve todo como antes: la barra completa, los atajos, "Más" con sus preferencias, ⌘K y cada vista', async ({ page }) => {
    const errores = await abrirEnB(page, { rol: 'admin' });
    expect(await aLaVista(page, '#navPrincipal button')).toEqual(
      ['navHome', 'navBusca', 'navCamps', 'navClientes', 'navScout', 'navAud', 'navEst', 'navRep', 'navMas']);
    await expect(page.locator('#navMas .lbl')).toHaveText('Más');
    await expect(page.locator('#navMas .ico-mas')).toBeVisible();
    await expect(page.locator('#navMas .ico-sesion')).toBeHidden();
    expect(await aLaVista(page, '#bSecciones button')).toEqual(['desp', 'audit', 'efic', 'equipo', 'cfg']);
    await abrirMenu(page);
    await expect(page.locator('#menuMas')).toHaveAttribute('aria-label', 'Más secciones');
    const menu = await aLaVista(page, '#menuMas .mit');
    for (const id of [...SESION, ...DE_ADMIN]) expect(menu, id).toContain(id);
    await expect(page.locator('#menuMas')).toContainText('Preferencias', { useInnerText: true });
    await page.keyboard.press('Escape');
    for (const v of SOLO_ADMIN) {
      await enRadar(page, vista => irA(vista), v);
      expect(await vistaVisible(page), v).toEqual([VISTA[v]]);
    }
    await page.click('#navHome');
    await abrirPaleta(page);
    await page.locator('#palQ').fill('estadistica');
    await page.locator('#palLista [role="option"]', { hasText: 'Estadística' }).click();
    await expect(page.locator('#vEst')).toBeVisible();
    // y la ficha le sigue ofreciendo la audiencia
    await page.click('#navBusca');
    await page.click('#grid .carta >> nth=0');
    await page.waitForSelector('#ficha.on');
    await expect(page.locator('#fanal')).toBeVisible();
    expect(errores).toEqual([]);
  });
});

test.describe('admin, en el celular (390 px, táctil)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('la barra sigue de cinco, y "Más" despliega las secciones y el menú completo', async ({ page }) => {
    const errores = await abrirEnB(page, { rol: 'admin' });
    expect(await aLaVista(page, '#navPrincipal button')).toEqual(['navHome', 'navBusca', 'navCamps', 'navScout', 'navMas']);
    await expect(page.locator('#navMas .lbl')).toHaveText('Más');
    await page.tap('#navMas');
    await expect(page.locator('#menuMas')).toHaveClass(/\bon\b/);
    for (const b of ['#navClientes', '#navAud', '#navEst', '#navRep']) await expect(page.locator(b)).toBeVisible();
    const menu = await aLaVista(page, '#menuMas .mit');
    for (const id of ['desp', 'audit', 'efic', 'equipo', 'cfg', ...SESION, ...DE_ADMIN]) expect(menu, id).toContain(id);
    await page.tap('#navEst');
    await page.waitForSelector('#vEst:not(.oculto)');
    expect(await desborde(page)).toBeLessThanOrEqual(1);
    expect(errores).toEqual([]);
  });
});

test.describe('A (Diseño clásico) no cambia', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('en A el equipo ve y abre todo como siempre; al pasar a B desde Estadística queda en el Home', async ({ page }) => {
    const errores = await abrirRadar(page);
    await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
    expect(await aLaVista(page, '#navPrincipal button')).toEqual(['navHome', 'navBusca', 'navCamps', 'navScout', 'navAud', 'navEst', 'navRep', 'navMas']);
    await expect(page.locator('#navMas .lbl')).toHaveText('Más');
    await expect(page.locator('#navMas .ico-sesion')).toBeHidden();
    await abrirMenu(page);
    const menu = await aLaVista(page, '#menuMas .mit');
    for (const id of ['desp', 'cfg', 'bTema', 'bSon', 'bTutM', 'bIntroModo', 'bIntro', 'bCuenta', 'bClave', 'bSalir']) expect(menu, id).toContain(id);
    expect(menu).not.toContain('bManualM');
    await expect(page.locator('#menuMas')).toHaveAttribute('aria-label', 'Más secciones');
    await page.keyboard.press('Escape');
    for (const v of ['est', 'rep', 'aud', 'cfg', 'desp']) {
      await enRadar(page, vista => irA(vista), v);
      expect(await vistaVisible(page), v).toEqual([VISTA[v]]);
    }
    // con Estadística abierta, pasar a B: la vista ya no es suya y el botón pasa a "Mi cuenta"
    await enRadar(page, () => irA('est'));
    await cambiarDiseno(page, 'b');
    await expect(page.locator('html')).toHaveAttribute('data-diseno', 'b');
    await expect(page.locator('#vHome')).toBeVisible();
    await expect(page.locator('#vEst')).toBeHidden();
    await expect(page.locator('#navMas .lbl')).toHaveText('Mi cuenta');
    // y de vuelta en A, "Más" y Estadística otra vez
    await cambiarDiseno(page, 'a');
    await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
    await expect(page.locator('#navMas .lbl')).toHaveText('Más');
    await page.click('#navEst');
    await page.waitForSelector('#vEst:not(.oculto)');
    expect(errores).toEqual([]);
  });
});
