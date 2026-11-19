// S91 · Favoritos y recientes (solo en B; migración favoritos).
//
//   * Marcar una campaña (con la estrella) y un creador (con la tecla S): aparecen en la barra y primero en ⌘K con la
//     consulta vacía; quitar uno y Deshacer lo devuelve. Siguen a la persona: están en la base a su nombre.
//   * Abrir tres fichas: ⌘K vacío las muestra en Recientes, la última primero; otra persona en el mismo navegador no
//     las ve (los recientes son del aparato y de quien entró).
//   * Son de cada uno: otra persona no ve en la base los favoritos de la primera.
//   * 390 px: los favoritos van dentro del menú. En A no hay estrella ni sección.
// Todo sintético: la campaña tiene un nombre único por corrida y se borra al final, con los favoritos que se crean. En
// la base se miran tipos y refs, nunca datos de contacto.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, esperarGuardados } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const q = s => encodeURIComponent(s);
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const aviso = (page, texto) => page.locator('#avisos .aviso-b', { hasText: texto });
const misFavoritos = (filtro, rol = 'equipo') => leerBase(`favoritos?select=tipo,ref,orden&${filtro}`, { rol });
const borrarFavoritos = (filtro, rol = 'equipo') => escribirBase(`favoritos?${filtro}`, { rol, metodo: 'DELETE' });
const creadores = async (n, offset) => leerBase(`personas?select=id,usuario&id=like.*sintetica_*&order=id&limit=${n}&offset=${offset}`);
const barra = page => page.locator('#bFavs');
const paleta = page => page.locator('#paleta');
const grupoPaleta = (page, titulo) => page.locator('#palLista [role="group"]', { has: page.locator('.pal-gtit', { hasText: titulo }) });

test('91.1 · Marcar una campaña y un creador: en la barra y primero en ⌘K vacío; quitar y Deshacer', async ({ page }) => {
  const suf = SUF();
  const cod = `e2e91-${suf}`;
  const nombre = `Favorita S91 ${suf}`;
  const [p] = await creadores(1, 5);
  expect((await escribirBase('campanas', { cuerpo: { id: cod, nombre, tipo: 'campana', origen: 'radar' } })).status).toBe(201);
  try {
    await page.setViewportSize({ width: 1280, height: 860 });
    await enB(page);
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(60000));

    // la campaña, con la estrella de su cabecera
    await enRadar(page, id => abrirCampanaVista(id), cod);
    const estrellaC = page.locator('#vCampana [data-accion="fav-alternar"]');
    await expect(estrellaC).toHaveAttribute('aria-pressed', 'false');
    await expect(estrellaC).toHaveAttribute('title', 'Agregar a favoritos (S)');
    await estrellaC.click();
    await expect(estrellaC).toHaveAttribute('aria-pressed', 'true');
    await expect(estrellaC).toHaveAttribute('title', 'Quitar de favoritos (S)');
    await expect(aviso(page, `Agregado a favoritos: ${nombre}`)).toBeVisible();
    await expect.poll(async () => (await misFavoritos(`tipo=eq.campana&ref=eq.${q(cod)}`)).length).toBe(1);

    // el creador, con la tecla S y su ficha abierta
    await enRadar(page, id => abrir(id), p.id);
    await expect(page.locator('#ficha.on')).toBeVisible();
    await page.locator('#ficha h2').click();
    await page.keyboard.press('s');
    await expect(page.locator('#ficha [data-accion="fav-alternar"]')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await misFavoritos(`tipo=eq.persona&ref=eq.${q(p.id)}`)).length).toBe(1);
    await page.keyboard.press('Escape');

    // en la barra, bajo la navegación
    await expect(barra(page)).toBeVisible();
    await expect(barra(page).locator('[data-accion="fav-ir"]', { hasText: nombre })).toBeVisible();
    await expect(barra(page).locator('[data-accion="fav-ir"]', { hasText: p.usuario })).toBeVisible();
    // y primero en ⌘K con la consulta vacía
    await page.keyboard.press('ControlOrMeta+k');
    await expect(paleta(page)).toHaveAttribute('open', '');
    await expect(page.locator('#palLista .pal-gtit').first()).toHaveText(/^Favoritos/);
    await expect(grupoPaleta(page, 'Favoritos').locator('[role="option"]', { hasText: nombre })).toBeVisible();
    await expect(grupoPaleta(page, 'Favoritos').locator('[role="option"]', { hasText: p.usuario })).toBeVisible();
    // elegirlo abre la campaña
    await grupoPaleta(page, 'Favoritos').locator('[role="option"]', { hasText: nombre }).click();
    await expect.poll(() => enRadar(page, () => campanaVista())).toBe(cod);

    // quitar la campaña desde la barra… y Deshacer la devuelve a su lugar
    await barra(page).locator('[data-accion="fav-ir"]', { hasText: nombre }).click();
    await estrellaC.click();
    await expect(estrellaC).toHaveAttribute('aria-pressed', 'false');
    await expect(barra(page).locator('[data-accion="fav-ir"]', { hasText: nombre })).toHaveCount(0);
    await expect.poll(async () => (await misFavoritos(`tipo=eq.campana&ref=eq.${q(cod)}`)).length).toBe(0);
    await aviso(page, `Quitado de favoritos: ${nombre}`).getByRole('button', { name: 'Deshacer' }).click();
    await expect(aviso(page, 'Deshecho:')).toBeVisible();
    await expect(estrellaC).toHaveAttribute('aria-pressed', 'true');
    await expect(barra(page).locator('[data-accion="fav-ir"]', { hasText: nombre })).toBeVisible();
    await esperarGuardados(page);
    await expect.poll(async () => (await misFavoritos(`tipo=eq.campana&ref=eq.${q(cod)}`)).length).toBe(1);

    // son de cada uno: otra persona no los ve
    expect(await misFavoritos(`ref=in.(${q(cod)},${q(p.id)})`, 'equipo2')).toEqual([]);
    expect(errores).toEqual([]);
  } finally {
    await borrarFavoritos(`ref=in.(${q(cod)},${q(p.id)})`);
    await escribirBase(`campanas?id=eq.${q(cod)}`, { rol: 'admin', metodo: 'DELETE' });
  }
});

test('91.2 · Abrir tres fichas: ⌘K vacío las muestra en Recientes, la última primero; otra persona no las ve',
  async ({ browser }) => {
  const tres = await creadores(3, 8);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    for (const p of tres) {
      await enRadar(page, id => abrir(id), p.id);
      await expect(page.locator('#ficha.on')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('#ficha.on')).toHaveCount(0);
    }
    await page.keyboard.press('ControlOrMeta+k');
    await expect(paleta(page)).toHaveAttribute('open', '');
    const recientes = grupoPaleta(page, 'Recientes').locator('[role="option"] b');
    const textos = (await recientes.allInnerTexts()).map(t => t.replace(/^@/, ''));
    expect(textos.slice(0, 3)).toEqual([tres[2].usuario, tres[1].usuario, tres[0].usuario]);
    await page.keyboard.press('Escape');
    // la misma pestaña, otra persona: el aparato guarda los recientes de quien entró, y para equipo2 no hay
    const guardado = await page.evaluate(() => JSON.parse(localStorage.getItem('radar_recientes') || 'null'));
    expect(guardado?.lista?.length).toBeGreaterThanOrEqual(3);
    expect(errores).toEqual([]);

    const otra = await ctx.newPage();
    await enB(otra);
    const errores2 = await abrirRadar(otra, { rol: 'equipo2' });
    await otra.keyboard.press('ControlOrMeta+k');
    await expect(paleta(otra)).toHaveAttribute('open', '');
    await expect(otra.locator('#palLista .pal-gtit', { hasText: 'Recientes' })).toHaveCount(0);
    expect(errores2).toEqual([]);
  } finally { await ctx.close(); }
});

test('91.3 · A 390 px los favoritos van dentro del menú y abren su ficha', async ({ page }) => {
  const [p] = await creadores(1, 12);
  expect((await escribirBase('favoritos', { cuerpo: { tipo: 'persona', ref: p.id, orden: 0 } })).status).toBe(201);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await enB(page);
    const errores = await abrirRadar(page);
    await expect(barra(page)).toBeHidden();
    await page.click('#navMas');
    const enMenu = page.locator('#mFavs [data-accion="fav-ir"]', { hasText: p.usuario });
    await expect(enMenu).toBeVisible();
    await enMenu.click();
    await expect(page.locator('#ficha.on h2')).toContainText(p.usuario);
    expect(errores).toEqual([]);
  } finally { await borrarFavoritos(`tipo=eq.persona&ref=eq.${q(p.id)}`); }
});

test('91.4 · En A no hay estrella ni sección de favoritos, aunque la persona tenga', async ({ page }) => {
  const [p] = await creadores(1, 13);
  expect((await escribirBase('favoritos', { cuerpo: { tipo: 'persona', ref: p.id, orden: 0 } })).status).toBe(201);
  try {
    const errores = await abrirRadar(page);   // A (el build de pruebas)
    await expect(barra(page)).toBeHidden();
    await expect(page.locator('#mFavs')).toBeHidden();
    await enRadar(page, id => abrir(id), p.id);
    await expect(page.locator('#ficha.on')).toBeVisible();
    await expect(page.locator('#ficha [data-accion="fav-alternar"]')).toHaveCount(0);
    expect(errores).toEqual([]);
  } finally { await borrarFavoritos(`tipo=eq.persona&ref=eq.${q(p.id)}`); }
});
