// S84 · Acciones en lote en la campaña y responsable por creador (solo en B; migración lote_en_campana).
//
//   * La tabla de creadores de la campaña lleva casillas y la barra de los elegidos: Cambiar estado a…, Asignar a…,
//     Quitar de la campaña y Copiar cuentas. Cada acción avisa cuántos y entra al historial de Deshacer como una sola
//     entrada (el botón del aviso, ⌘Z o el de la barra).
//   * Deshacer no pisa lo que otra persona cambió después: vuelve a los demás y lo dice.
//   * Quitar en lote: los que tienen publicaciones no salen y el aviso ofrece "Cambiar a «No aceptó»".
//   * La columna Responsable (selector por fila) y "Solo los míos"; si otra persona te deja a cargo, el aviso en vivo
//     "Te asignaron N creadores en «X»".
//   * "Agregar creadores" a la campaña oculta por defecto a los que ya están.
// Roles: equipo (crea la campaña), equipo2 (a cargo de la campaña, cambia cosas desde la API) y admin. Todo sintético:
// campañas con un nombre único por corrida que se borran al final; en la base se miran ids y estados, nunca contactos.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, esperarGuardados } from './radar.mjs';
import { leerBase, escribirBase, asignar, idDe } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const q = s => encodeURIComponent(s);
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const barra = page => page.locator('#cvLoteBarra');
const aviso = (page, texto) => page.locator('#avisos .aviso-b', { hasText: texto });
const filas = page => page.locator('#vCampana .cvt tbody tr[data-pid]');

/**
 * Una campaña del Radar creada por `equipo` con 10 creadores del seed (invitados, 1 Reel). `medidos`: cuántos de los
 * últimos traen algo medido (impresiones): tienen publicaciones y no se pueden quitar.
 */
const crearCampana = async ({ medidos = 0 } = {}) => {
  const suf = SUF();
  const cod = `e2e84-${suf}`, nombre = `Lote S84 ${suf}`;
  const c = await escribirBase('campanas', { cuerpo: { id: cod, nombre, tipo: 'campana', origen: 'radar',
    cliente: `Marca S84 ${suf}`, desde: '2026-11-01', hasta: '2026-12-20', extra: { plataformas: ['INSTA'], formatos: ['Reel'] } } });
  expect(c.status).toBe(201);
  const gente = (await leerBase('personas?select=id&id=like.*sintetica_*&order=id&limit=10')).map(p => p.id);
  expect(gente).toHaveLength(10);
  const r = await escribirBase('campana_creadores', { cuerpo: gente.map((pid, i) => ({ campana_id: cod, persona_id: pid,
    piezas: 1, activado: false, publico: false, impresiones: i >= 10 - medidos ? 500 : null,
    extra: { estado: 'invitado', piezas_por_formato: { Reel: 1 }, redes_seguir: ['INSTA'] } })) });
  expect(r.status).toBe(201);
  return { cod, nombre, gente };
};
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { rol: 'admin', metodo: 'DELETE' });
const enBase = cod => leerBase(`campana_creadores?select=persona_id,extra,responsable&campana_id=eq.${q(cod)}&order=persona_id`);
const estados = async cod => (await enBase(cod)).map(f => f.extra.estado);

const abrirCampana = async (page, cod, rol = 'equipo') => {
  await enB(page);
  const errores = await abrirRadar(page, { rol });
  await enRadar(page, () => duracionAvisos(60000));
  await enRadar(page, id => abrirCampanaVista(id), cod);
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  return errores;
};
const elegirTodos = async page => {
  await page.check('#cvSelTodos');
  await expect(barra(page)).toBeVisible();
};
const cambiarEstado = async (page, etiqueta) => {
  await barra(page).locator('[data-panel="estado"]').click();
  await barra(page).locator('[data-accion="lote-opcion"]', { hasText: new RegExp(`^${etiqueta}$`) }).click();
};
const asignarA = async (page, nombre) => {
  await barra(page).locator('[data-panel="asignar"]').click();
  await page.fill('#cvLoteDestino', nombre);
  await page.locator('#cvLoteDestino-lista [role="option"]', { hasText: nombre }).click();
  await barra(page).locator('[data-accion="lote-agregar"]').click();
};

test('84.1 · Elegir 10, pasarlos a Aceptó y asignarlos a una persona; deshacer cada cosa (⌘Z y el botón de la barra)',
  async ({ page }) => {
  const { cod } = await crearCampana();
  try {
    const errores = await abrirCampana(page, cod);
    await expect(filas(page)).toHaveCount(10);
    await elegirTodos(page);
    await expect(barra(page).locator('.n')).toContainText('10');

    await cambiarEstado(page, 'Aceptó');
    await expect(aviso(page, '10 pasaron a «Aceptó»')).toBeVisible();
    expect(await page.locator('#vCampana select[data-estado]').evaluateAll(l => l.map(x => x.value))).toEqual(Array(10).fill('acepto'));
    await esperarGuardados(page);
    expect(await estados(cod)).toEqual(Array(10).fill('acepto'));
    // una sola entrada en el historial de Deshacer, con lo que hizo
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: 10 pasaron a «Aceptó» · /);

    await page.locator('#cvTit').focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(aviso(page, 'Deshecho: 10 pasaron a «Aceptó»')).toBeVisible();
    await esperarGuardados(page);
    await expect.poll(() => estados(cod)).toEqual(Array(10).fill('invitado'));

    // Asignar a…: la otra persona del equipo; la columna lo muestra y Deshacer lo saca
    if (!await barra(page).isVisible()) await elegirTodos(page);
    await asignarA(page, 'Equipo Dos Ficticio');
    await expect(aviso(page, '10 asignados a Equipo Dos Ficticio')).toBeVisible();
    await expect(page.locator('#vCampana .cv-respsel[title="Equipo Dos Ficticio"]')).toHaveCount(10);
    await esperarGuardados(page);
    expect((await enBase(cod)).map(f => f.responsable)).toEqual(Array(10).fill(idDe('equipo2')));
    await page.click('#bDeshacer');
    await expect(aviso(page, 'Deshecho: 10 asignados a Equipo Dos Ficticio')).toBeVisible();
    await esperarGuardados(page);
    await expect.poll(async () => (await enBase(cod)).map(f => f.responsable)).toEqual(Array(10).fill(null));

    // el selector de una fila: un creador a mi cargo, con su aviso y su Deshacer
    const sel = filas(page).first().locator('select[data-resp-cv]');
    await sel.selectOption(idDe('equipo'));
    await expect(aviso(page, /: a cargo de Equipo Ficticio/)).toBeVisible();
    await esperarGuardados(page);
    expect((await enBase(cod)).filter(f => f.responsable === idDe('equipo'))).toHaveLength(1);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('84.2 · Quitar en lote con 2 que tienen publicaciones: salen los demás y el aviso ofrece "Cambiar a «No aceptó»"',
  async ({ page }) => {
  const { cod, gente } = await crearCampana({ medidos: 2 });
  try {
    const errores = await abrirCampana(page, cod);
    // los últimos cinco: tres sin nada medido y los dos con publicaciones
    for (const pid of gente.slice(5)) await page.locator(`#vCampana tr[data-pid="${pid}"] input[data-sel]`).check();
    await expect(barra(page).locator('.n')).toContainText('5');
    await barra(page).locator('[data-propia="quitar"]').click();
    const a = aviso(page, '3 quitados de la campaña. 2 tienen publicaciones: cámbialos a «No aceptó»');
    await expect(a).toBeVisible();
    await expect(filas(page)).toHaveCount(7);
    await esperarGuardados(page);
    expect((await enBase(cod)).map(f => f.persona_id)).toEqual(gente.slice(0, 5).concat(gente.slice(8)));
    // quedan elegidos los dos que no salieron
    await expect(barra(page).locator('.n')).toContainText('2');

    await a.locator('.aviso-accion', { hasText: 'Cambiar a «No aceptó»' }).click();
    await expect(aviso(page, '2 pasaron a «No aceptó»')).toBeVisible();
    await esperarGuardados(page);
    expect((await enBase(cod)).filter(f => f.extra.estado === 'rechazo').map(f => f.persona_id)).toEqual(gente.slice(8));

    // Deshacer dos veces: primero el "No aceptó", después vuelven los tres quitados tal como estaban
    await page.click('#bDeshacer');
    await expect(aviso(page, 'Deshecho: 2 pasaron a «No aceptó»')).toBeVisible();
    await page.click('#bDeshacer');
    await expect(aviso(page, 'Deshecho: 3 quitados de la campaña')).toBeVisible();
    await expect(filas(page)).toHaveCount(10);
    await esperarGuardados(page);
    const fin = await enBase(cod);
    expect(fin).toHaveLength(10);
    expect(fin.every(f => f.extra.estado === 'invitado' && f.extra.piezas_por_formato?.Reel === 1)).toBe(true);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('84.3 · "Solo los míos" muestra los asignados a quien mira, y el aviso en vivo cuando otra persona me asigna',
  async ({ page }) => {
  const { cod, nombre, gente } = await crearCampana();
  try {
    const errores = await abrirCampana(page, cod);
    await expect(page.locator('#cvMios')).not.toBeChecked();
    await page.check('#cvMios');
    await expect(page.locator('#cvSinMios')).toBeVisible();
    await page.uncheck('#cvMios');

    // el admin me deja a cargo de tres: llega "Te asignaron 3 creadores en «X»"
    const r = await escribirBase('rpc/asignar_creadores', { rol: 'admin',
      cuerpo: { p_campana: cod, p_personas: gente.slice(0, 3), p_user: idDe('equipo') } });
    expect(r.status).toBe(200);
    await expect.poll(() => enRadar(page, () => avisosRecientes()), { timeout: 15000 })
      .toContain(`Te asignaron 3 creadores en «${nombre}»`);

    await page.check('#cvMios');
    await expect(filas(page)).toHaveCount(3);
    expect(await filas(page).evaluateAll(l => l.map(tr => tr.dataset.pid))).toEqual(gente.slice(0, 3));
    await page.uncheck('#cvMios');
    await expect(filas(page)).toHaveCount(10);

    // asignar a alguien que no es del equipo: la base no deja (VR004)
    const malo = await escribirBase('rpc/asignar_creadores', { rol: 'admin',
      cuerpo: { p_campana: cod, p_personas: gente.slice(0, 1), p_user: '00000000-0000-4000-8000-000000000084' } });
    expect(malo.status).toBeGreaterThanOrEqual(400);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('84.4 · Deshacer el lote no pisa lo que otra persona cambió después, y lo dice', async ({ page }) => {
  const { cod, gente } = await crearCampana();
  try {
    await asignar({ campana_id: cod }, 'equipo2', { por: 'equipo' });
    const errores = await abrirCampana(page, cod);
    await elegirTodos(page);
    await cambiarEstado(page, 'Aceptó');
    await expect(aviso(page, '10 pasaron a «Aceptó»')).toBeVisible();
    await esperarGuardados(page);

    // equipo2 (a cargo de la campaña) pasa a uno a Publicó
    const r = await escribirBase('rpc/guardar_estado_creadores', { rol: 'equipo2',
      cuerpo: { p_campana: cod, p_grupos: [[gente[4]]], p_estado: 'publico' } });
    expect(r.status).toBe(200);

    await page.click('#bDeshacer');
    await expect(aviso(page, 'Deshecho: 10 pasaron a «Aceptó». 1 lo cambió otra persona después: queda como lo dejó.')).toBeVisible();
    await esperarGuardados(page);
    const fin = await enBase(cod);
    expect(fin.find(f => f.persona_id === gente[4]).extra.estado).toBe('publico');
    expect(fin.filter(f => f.persona_id !== gente[4]).every(f => f.extra.estado === 'invitado')).toBe(true);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('84.5 · "Agregar creadores" oculta por defecto a los que ya están en la campaña; el admin ve la barra en una del equipo',
  async ({ page }) => {
  const { cod, gente } = await crearCampana();
  try {
    const errores = await abrirCampana(page, cod, 'admin');
    await page.click('#cvAgregar');
    await expect(page.locator('#armarBarra')).toBeVisible();
    const ocultar = page.locator('#armarBarra input[data-armar-ocultar]');
    await expect(ocultar).toBeChecked();
    await expect(page.locator('#armarBarra')).toContainText('Ocultar los que ya están en esta campaña');
    await expect(page.locator('#fOcultar')).toBeVisible();
    for (const pid of gente) await expect(page.locator(`#grid .item[data-id="${pid}"]`)).toHaveCount(0);
    await ocultar.uncheck();
    await expect(page.locator('#fOcultar')).toBeHidden();
    await page.click('#armarBarra [data-accion="armarCancelar"]');
    await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
    await elegirTodos(page);
    await expect(barra(page).locator('[data-propia="quitar"]')).toBeVisible();
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});
