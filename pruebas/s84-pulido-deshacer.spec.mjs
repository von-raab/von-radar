// Pulido de la base v5 (migración pulido_base_v5) · Deshacer en la vista de una campaña, solo en B.
//
//   * Cambiar estado a… en lote y Deshacer: un creador que no tenía estado guardado (Invitado porque no ha publicado)
//     vuelve a no tenerlo; antes quedaba con `extra.estado = 'invitado'` y un import posterior ya no lo pasaba a Publicó.
//   * Quitar de la campaña se lleva sus piezas comprometidas (piezas_plan) y Deshacer las vuelve a crear con él.
// Rol equipo (crea la campaña). Todo sintético: campañas con un nombre único por corrida que se borran al final; en la
// base se miran ids, estados y conteos, nunca contactos.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, esperarGuardados } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const q = s => encodeURIComponent(s);
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const barra = page => page.locator('#cvLoteBarra');
const aviso = (page, texto) => page.locator('#avisos .aviso-b', { hasText: texto });
const filas = page => page.locator('#vCampana .cvt tbody tr[data-pid]');

/** Una campaña del Radar de `equipo` con 3 creadores del seed: el primero SIN estado guardado. */
const crearCampana = async () => {
  const suf = SUF();
  const cod = `e2epb-${suf}`;
  const c = await escribirBase('campanas', { cuerpo: { id: cod, nombre: `Pulido v5 ${suf}`, tipo: 'campana', origen: 'radar',
    cliente: `Marca PB ${suf}`, desde: '2026-11-01', hasta: '2026-12-20', extra: { plataformas: ['INSTA'], formatos: ['Reel'] } } });
  expect(c.status).toBe(201);
  const gente = (await leerBase('personas?select=id&id=like.*sintetica_*&order=id&limit=3')).map(p => p.id);
  expect(gente).toHaveLength(3);
  const r = await escribirBase('campana_creadores', { cuerpo: gente.map((pid, i) => ({ campana_id: cod, persona_id: pid,
    piezas: 1, activado: false, publico: false,
    extra: i === 0 ? { piezas_por_formato: { Reel: 1 }, redes_seguir: ['INSTA'] }
      : { estado: 'invitado', piezas_por_formato: { Reel: 1 }, redes_seguir: ['INSTA'] } })) });
  expect(r.status).toBe(201);
  return { cod, gente };
};
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { rol: 'admin', metodo: 'DELETE' });
const filaEnBase = async (cod, pid) =>
  (await leerBase(`campana_creadores?select=persona_id,extra&campana_id=eq.${q(cod)}&persona_id=eq.${q(pid)}`))[0];
const planEnBase = (cod, pid) =>
  leerBase(`piezas_plan?select=id,formato,fecha&campana_id=eq.${q(cod)}&persona_id=eq.${q(pid)}&order=fecha`);

const abrirCampana = async (page, cod) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'equipo' });
  await enRadar(page, () => duracionAvisos(60000));
  await enRadar(page, id => abrirCampanaVista(id), cod);
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  return errores;
};
const elegir = (page, pid) => page.locator(`#vCampana tr[data-pid="${pid}"] input[data-sel]`).check();

test('PB.1 · Deshacer "Cambiar estado a…" deja sin estado guardado a quien no lo tenía', async ({ page }) => {
  const { cod, gente } = await crearCampana();
  try {
    const errores = await abrirCampana(page, cod);
    await expect(filas(page)).toHaveCount(3);
    await elegir(page, gente[0]);
    await elegir(page, gente[1]);
    await barra(page).locator('[data-panel="estado"]').click();
    await barra(page).locator('[data-accion="lote-opcion"]', { hasText: /^Aceptó$/ }).click();
    await expect(aviso(page, '2 pasaron a «Aceptó»')).toBeVisible();
    await esperarGuardados(page);
    expect((await filaEnBase(cod, gente[0])).extra.estado).toBe('acepto');

    await page.click('#bDeshacer');
    await expect(aviso(page, 'Deshecho: 2 pasaron a «Aceptó»')).toBeVisible();
    await esperarGuardados(page);
    expect('estado' in (await filaEnBase(cod, gente[0])).extra).toBe(false);
    expect((await filaEnBase(cod, gente[1])).extra.estado).toBe('invitado');
    await expect(page.locator(`#vCampana tr[data-pid="${gente[0]}"] select[data-estado]`)).toHaveValue('invitado');
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('PB.2 · Quitar de la campaña se lleva sus piezas comprometidas y Deshacer las devuelve', async ({ page }) => {
  const { cod, gente } = await crearCampana();
  try {
    const plan = await escribirBase('piezas_plan', { cuerpo: [
      { campana_id: cod, persona_id: gente[2], red: 'INSTA', formato: 'Reel', fecha: '2026-12-01', orden: 0 },
      { campana_id: cod, persona_id: gente[2], red: 'INSTA', formato: 'Story', fecha: '2026-12-05', orden: 1 }] });
    expect(plan.status).toBe(201);
    const errores = await abrirCampana(page, cod);
    await elegir(page, gente[2]);
    await barra(page).locator('[data-propia="quitar"]').click();
    await expect(aviso(page, /quitado/)).toBeVisible();
    await expect(filas(page)).toHaveCount(2);
    await esperarGuardados(page);
    expect(await planEnBase(cod, gente[2])).toEqual([]);

    await page.click('#bDeshacer');
    await expect(aviso(page, /^Deshecho: /)).toBeVisible();
    await expect(filas(page)).toHaveCount(3);
    await esperarGuardados(page);
    expect((await planEnBase(cod, gente[2])).map(f => [f.formato, f.fecha]))
      .toEqual([['Reel', '2026-12-01'], ['Story', '2026-12-05']]);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});
