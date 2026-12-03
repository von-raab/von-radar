// S93 · El tablero de la campaña (solo en B; sin migración).
//
//   * En la vista de una campaña, el selector Tabla | Tablero (un radiogroup; se recuerda en el aparato) cambia la tabla
//     por cuatro columnas: Invitado, Aceptó, Publicó y No aceptó, con una tarjeta por creador.
//   * Arrastrar una tarjeta (con el mouse o con el dedo, desde su asa) le cambia el estado con el mismo guardado que el
//     selector de la tabla, con su aviso y Deshacer.
//   * Con el teclado: flechas para recorrer, Espacio levanta, ← → cambia de columna, Espacio suelta, Esc cancela; el
//     lector de pantalla oye #tbVivo y el aviso (role=status).
//   * En lote: la selección de S83/S84 en las tarjetas y "Mover a…" en la barra (una entrada de Deshacer); las cifras
//     de la v4 ("No aceptó" no cuenta en Invitados ni en las comprometidas).
// Roles: equipo (crea la campaña). Todo sintético: una campaña con un nombre único por corrida que se borra al final; en
// la base se miran ids y estados, nunca contactos.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, esperarGuardados, recargarAlDia, q, aviso, isoEnDias } from './radar.mjs';
import { leerBase, escribirBase, borrarCampana } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const barra = page => page.locator('#cvLoteBarra');
const tarjeta = (page, pid) => page.locator(`#cvTablero .tb-tarj[data-pid="${pid}"]`);
const columna = (page, estado) => page.locator(`#cvTablero .tb-col[data-col="${estado}"]`);
/** El tablero arriba de la pantalla: el mouse y elementFromPoint trabajan con lo que se ve. */
const tableroALaVista = page => page.locator('#cvCreTit').evaluate(h => h.scrollIntoView({ block: 'start' }));
const columnaDe = (page, pid) => tarjeta(page, pid).evaluate(t => t.closest('.tb-col')?.getAttribute('data-col'));

/** Una campaña del Radar creada por `equipo` con 8 creadores del seed, todos invitados con 1 Reel comprometido. */
const crearCampana = async () => {
  const suf = SUF();
  const cod = `e2e93-${suf}`, nombre = `Tablero S93 ${suf}`;
  const c = await escribirBase('campanas', { cuerpo: { id: cod, nombre, tipo: 'campana', origen: 'radar',
    cliente: `Marca S93 ${suf}`, desde: isoEnDias(-30), hasta: isoEnDias(60), extra: { plataformas: ['INSTA'], formatos: ['Reel'] } } });
  expect(c.status).toBe(201);
  // los textos (aviso, #tbVivo) nombran al creador por su usuario (@sintetica_01), no por su id (ig:sintetica_01)
  const filas = await leerBase('personas?select=id,usuario&id=like.*sintetica_*&order=id&limit=8');
  const gente = filas.map(p => p.id);
  expect(gente).toHaveLength(8);
  const usuarios = new Map(filas.map(p => [p.id, p.usuario]));
  const arroba = pid => `@${usuarios.get(pid)}`;
  const r = await escribirBase('campana_creadores', { cuerpo: gente.map(pid => ({ campana_id: cod, persona_id: pid,
    piezas: 1, activado: false, publico: false,
    extra: { estado: 'invitado', piezas_por_formato: { Reel: 1 }, redes_seguir: ['INSTA'] } })) });
  expect(r.status).toBe(201);
  return { cod, nombre, gente, arroba };
};
const estadoEnBase = async (cod, pid) => (await leerBase(
  `campana_creadores?select=extra&campana_id=eq.${q(cod)}&persona_id=eq.${q(pid)}`))[0]?.extra?.estado;
const estados = async cod => (await leerBase(`campana_creadores?select=persona_id,extra&campana_id=eq.${q(cod)}&order=persona_id`))
  .map(f => f.extra.estado);

/** Abre la campaña en B con el tablero puesto (la preferencia del aparato). */
const abrirTablero = async (page, cod) => {
  await page.addInitScript(() => { if (localStorage.getItem('radar_campana_vista') === null) localStorage.setItem('radar_campana_vista', 'tablero'); });
  const errores = await abrirRadar(page);
  await enRadar(page, () => duracionAvisos(60000));
  await enRadar(page, id => abrirCampanaVista(id), cod);
  await page.waitForSelector('#vCampana:not(.oculto) #cvTablero');
  return errores;
};

/**
 * Aprieta con el mouse la tarjeta de `pid` y la lleva sobre la columna `estado`, sin soltar (quien llama suelta con
 * `page.mouse.up()`). Sin coordenadas medidas antes: otro test escribe en la misma base y el Radar repinta el tablero
 * entero con lo que llega, así que un nodo medido puede estar suelto al apretar. `hover()` busca el nodo otra vez, lo
 * trae a la vista y reintenta en cada intento; entre apretar y soltar el Radar posterga esos repintados. Un solo
 * movimiento pasa el umbral de 6 px: el fantasma y el destino salen en el mismo evento.
 */
const arrastrarConMouse = async (page, pid, estado) => {
  await tarjeta(page, pid).locator('.tb-datos').hover({ position: { x: 10, y: 4 } });
  await page.mouse.down();
  await columna(page, estado).locator('.tb-ccab').hover();
};

/** La caja de un nodo, esperando a que exista: si un repintado en vivo lo reemplaza justo entonces, boundingBox da null. */
const caja = async loc => {
  let b = null;
  await expect.poll(async () => (b = await loc.boundingBox()), { message: 'el nodo a medir' }).not.toBeNull();
  return b;
};

/** Arrastra con eventos de puntero sintéticos (`pointerType`), como lo haría un dedo desde el asa. */
const arrastrarConPuntero = async (page, desde, hasta, pointerType) => {
  const a = await caja(desde), b = await caja(hasta);
  const x0 = a.x + a.width / 2, y0 = a.y + a.height / 2, x1 = b.x + b.width / 2, y1 = b.y + Math.min(60, b.height / 2);
  const asa = await desde.evaluate(el => `#cvTablero .tb-tarj[data-pid="${el.closest('.tb-tarj').dataset.pid}"] .tb-asa`);
  const evento = (tipo, x, y) => page.evaluate(([tipo, x, y, pointerType, sel]) => {
    const el = tipo === 'pointerdown' ? document.querySelector(sel) : document;
    el.dispatchEvent(new PointerEvent(tipo, { bubbles: true, cancelable: true, pointerId: 93, pointerType, isPrimary: true,
      button: tipo === 'pointermove' ? -1 : 0, buttons: tipo === 'pointerup' ? 0 : 1, clientX: x, clientY: y }));
  }, [tipo, x, y, pointerType, asa]);
  await evento('pointerdown', x0, y0);
  for (let i = 1; i <= 8; i++) await evento('pointermove', x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8);
  await evento('pointerup', x1, y1);
};

test('93.1 · Arrastrar una tarjeta de Invitado a Aceptó, con el mouse y con el dedo, y deshacer', async ({ page }) => {
  const { cod, gente, arroba } = await crearCampana();
  try {
    const errores = await abrirTablero(page, cod);
    await expect(page.locator('#vCampana .tb-modo [role="radio"][aria-checked="true"]')).toHaveText('Tablero');
    await expect(columna(page, 'invitado').locator('.tb-tarj')).toHaveCount(8);
    await expect(columna(page, 'invitado').locator('.tb-n')).toHaveText('8');

    // con el mouse: la tarjeta se levanta y la columna de destino se marca
    await arrastrarConMouse(page, gente[0], 'acepto');
    await expect(columna(page, 'acepto')).toHaveClass(/destino/);
    await expect(page.locator('.tb-fantasma')).toHaveCount(1);
    await page.mouse.up();
    await expect(page.locator('.tb-fantasma')).toHaveCount(0);
    await expect.poll(() => columnaDe(page, gente[0])).toBe('acepto');
    const a = aviso(page, `Moviste a ${arroba(gente[0])} a «Aceptó»`);
    await expect(a).toBeVisible();
    await esperarGuardados(page);
    expect(await estadoEnBase(cod, gente[0])).toBe('acepto');
    // la cifra de la v4 se mueve con ella
    await expect(page.locator('#cvCifras')).toContainText('Aceptaron1');

    // Deshacer (el botón del aviso): vuelve a Invitado
    await a.locator('.aviso-deshacer').click();
    await expect.poll(() => columnaDe(page, gente[0])).toBe('invitado');
    await esperarGuardados(page);
    await expect.poll(() => estadoEnBase(cod, gente[0])).toBe('invitado');

    // con el dedo (puntero táctil simulado, desde el asa), y deshacer con ⌘Z
    await tableroALaVista(page);
    await arrastrarConPuntero(page, tarjeta(page, gente[1]).locator('.tb-asa'), columna(page, 'acepto'), 'touch');
    await expect.poll(() => columnaDe(page, gente[1])).toBe('acepto');
    await expect(aviso(page, `Moviste a ${arroba(gente[1])} a «Aceptó»`)).toBeVisible();
    await esperarGuardados(page);
    expect(await estadoEnBase(cod, gente[1])).toBe('acepto');
    await page.locator('#cvTit').focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(aviso(page, `Deshecho: estado de ${arroba(gente[1])} a Aceptó`)).toBeVisible();
    await expect.poll(() => columnaDe(page, gente[1])).toBe('invitado');
    await esperarGuardados(page);
    await expect.poll(() => estadoEnBase(cod, gente[1])).toBe('invitado');
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod, 'admin'); }
});

test('93.2 · Solo con el teclado: mover una tarjeta dos columnas y soltar; el lector de pantalla oye el resultado',
  async ({ page }) => {
  const { cod, gente, arroba } = await crearCampana();
  try {
    const errores = await abrirTablero(page, cod);
    // Tab entra a la primera tarjeta de Invitado (una sola por columna entra con Tab); ↓ baja a la segunda
    const orden = await columna(page, 'invitado').locator('.tb-tarj').evaluateAll(l => l.map(t => t.dataset.pid));
    await page.locator('#vCampana .tb-modo [role="radio"][aria-checked="true"]').focus();
    await page.keyboard.press('Tab');   // Elegir todos
    await page.keyboard.press('Tab');   // Solo los míos
    await page.keyboard.press('Tab');
    await expect(tarjeta(page, orden[0])).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(tarjeta(page, orden[1])).toBeFocused();
    // la tarjeta con foco es la que entra con Tab; sus controles, solo los de ella
    await expect(tarjeta(page, orden[1])).toHaveAttribute('tabindex', '0');
    await expect(tarjeta(page, orden[0])).toHaveAttribute('tabindex', '-1');
    await expect(tarjeta(page, orden[0]).locator('input[data-sel]')).toHaveAttribute('tabindex', '-1');
    gente[1] = orden[1];

    const vivo = page.locator('#tbVivo');
    await expect(vivo).toHaveAttribute('aria-live', 'assertive');
    await page.keyboard.press('Space');
    await expect(vivo).toHaveText(`Levantaste la tarjeta de ${arroba(gente[1])}, en «Invitado». Muévela con ← → y suéltala con Espacio. Esc cancela.`);
    await page.keyboard.press('ArrowRight');
    await expect(vivo).toHaveText('Sobre «Aceptó», columna 2 de 4');
    await page.keyboard.press('ArrowRight');
    await expect(vivo).toHaveText('Sobre «Publicó», columna 3 de 4');
    await expect(columna(page, 'publico')).toHaveClass(/destino/);
    await expect(tarjeta(page, gente[1])).toBeFocused();
    await page.keyboard.press('Space');

    // el aviso es role=status: el lector de pantalla lo lee
    await expect(page.locator('#avisos')).toHaveAttribute('role', 'status');
    await expect(aviso(page, `Moviste a ${arroba(gente[1])} a «Publicó»`)).toBeVisible();
    await expect.poll(() => columnaDe(page, gente[1])).toBe('publico');
    await expect(tarjeta(page, gente[1])).toBeFocused();
    await esperarGuardados(page);
    expect(await estadoEnBase(cod, gente[1])).toBe('publico');

    // Esc cancela: queda donde estaba
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Escape');
    await expect(vivo).toHaveText(`${arroba(gente[1])} sigue en «Publicó»`);
    await expect.poll(() => columnaDe(page, gente[1])).toBe('publico');

    // "Mover a…" de la tarjeta: el menú con las otras tres columnas, con flechas y Enter
    await tarjeta(page, gente[2]).locator('[data-accion="tb-menu"]').click();
    await expect(tarjeta(page, gente[2]).locator('[role="menuitem"]').first()).toBeFocused();
    await page.keyboard.press('End');
    await expect(tarjeta(page, gente[2]).locator('[role="menuitem"]', { hasText: 'No aceptó' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => columnaDe(page, gente[2])).toBe('rechazo');
    await expect(tarjeta(page, gente[2])).toHaveClass(/rechazo/);
    await esperarGuardados(page);
    expect(await estadoEnBase(cod, gente[2])).toBe('rechazo');
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod, 'admin'); }
});

test('93.3 · Elegir 4 tarjetas y "Mover a… No aceptó": salen de Invitados y de las comprometidas; un solo Deshacer',
  async ({ page }) => {
  const { cod, gente } = await crearCampana();
  try {
    const errores = await abrirTablero(page, cod);
    await expect(page.locator('#cvCifras')).toContainText('Invitados8');
    await expect(page.locator('#cvCifras')).toContainText('de 8');
    // X con el foco en la tarjeta y las casillas de las otras tres
    await tarjeta(page, gente[0]).focus();
    await page.keyboard.press('x');
    for (const pid of gente.slice(1, 4)) await tarjeta(page, pid).locator('input[data-sel]').check();
    await expect(barra(page).locator('.n')).toContainText('4');
    await expect(page.locator('#cvTablero .tb-tarj.elegida')).toHaveCount(4);

    await expect(barra(page).locator('[data-panel="estado"]')).toHaveText('Mover a…');
    await barra(page).locator('[data-panel="estado"]').click();
    await barra(page).locator('[data-accion="lote-opcion"]', { hasText: /^No aceptó$/ }).click();
    await expect(aviso(page, '4 pasaron a «No aceptó»')).toBeVisible();
    await expect(columna(page, 'rechazo').locator('.tb-tarj')).toHaveCount(4);
    await expect(columna(page, 'invitado').locator('.tb-n')).toHaveText('4');
    // las cifras de la v4: quien no aceptó no cuenta en Invitados ni en las piezas comprometidas
    await expect(page.locator('#cvCifras')).toContainText('Invitados4');
    await expect(page.locator('#cvCifras')).toContainText('4 no aceptaron');
    await expect(page.locator('#cvCifras')).toContainText('de 4');
    await esperarGuardados(page);
    expect((await estados(cod)).filter(e => e === 'rechazo')).toHaveLength(4);
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: 4 pasaron a «No aceptó» · /);

    // arrastrar una de las elegidas mueve a todas las elegidas, en lote (Esc en el tablero quita la selección de antes)
    await tarjeta(page, gente[0]).focus();
    await page.keyboard.press('Escape');
    await expect(barra(page)).toBeHidden();
    for (const pid of gente.slice(0, 2)) await tarjeta(page, pid).locator('input[data-sel]').check();
    await arrastrarConMouse(page, gente[0], 'acepto');
    await page.mouse.up();
    await expect(aviso(page, '2 pasaron a «Aceptó»')).toBeVisible();
    await expect.poll(() => columnaDe(page, gente[1])).toBe('acepto');

    // Deshacer dos veces: el arrastre y después el lote
    await page.click('#bDeshacer');
    await expect(aviso(page, 'Deshecho: 2 pasaron a «Aceptó»')).toBeVisible();
    await page.click('#bDeshacer');
    await expect(aviso(page, 'Deshecho: 4 pasaron a «No aceptó»')).toBeVisible();
    await esperarGuardados(page);
    await expect.poll(() => estados(cod)).toEqual(Array(8).fill('invitado'));
    await expect(page.locator('#cvCifras')).toContainText('Invitados8');
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod, 'admin'); }
});

test('93.4 · El aparato recuerda Tabla | Tablero, y el radiogroup se maneja con flechas', async ({ page }) => {
  const { cod } = await crearCampana();
  try {
    const errores = await abrirTablero(page, cod);
    const tabla = page.locator('#vCampana .tb-modo [data-modo="tabla"]');
    await page.locator('#vCampana .tb-modo [aria-checked="true"]').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(tabla).toHaveAttribute('aria-checked', 'true');
    await expect(tabla).toBeFocused();
    await expect(page.locator('#vCampana .cvt')).toBeVisible();
    await expect(page.locator('#cvTablero')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('radar_campana_vista'))).toBe('tabla');

    await page.locator('#vCampana .tb-modo [data-modo="tablero"]').click();
    await expect(page.locator('#cvTablero')).toBeVisible();
    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await expect(page.locator('#vCampana:not(.oculto) #cvTablero')).toBeVisible();
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod, 'admin'); }
});
