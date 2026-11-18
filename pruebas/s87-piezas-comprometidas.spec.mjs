// S87 · Piezas comprometidas con fecha (solo en B). En la vista de la campaña, "Piezas comprometidas": sin piezas
// todavía, "Armar las piezas comprometidas" muestra lo que va a crear desde la invitación (piezas_por_formato de cada
// creador, con las fechas repartidas en el período) y "Crear N piezas" las crea con un solo Deshacer. Cada pieza tiene
// su fecha en la fila; cambiarla se guarda y se deshace. Al registrar el link de un reel en "Publicaciones", la base
// deja Publicada la pieza comprometida que corresponde; al borrarlo, vuelve a Pendiente. En A no aparece nada nuevo.
// Todo sintético, con un sufijo por corrida; la campaña se borra al final (sus piezas se van con ella).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, recargarAlDia, cambiarDiseno } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
// fechas locales (el Radar compara AAAA-MM-DD en la fecha local, hoyISO)
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' });
const planEnBase = cod => leerBase(`piezas_plan?select=id,persona_id,formato,red,fecha,estado,pieza_id&campana_id=eq.${q(cod)}&order=persona_id,orden,id`);
const cifra = (page, etiqueta) => page.locator('#cvCifras .cv-cifra', { has: page.locator('span', { hasText: new RegExp(`^${etiqueta}$`) }) });

/**
 * Crea en B una campaña con 3 creadores y les pone lo pedido en la invitación (uno con 2 reels y 1 story, otro con
 * 1 reel y otro con 1 post), como lo deja el paso de Crear campaña. Devuelve el código y los ids, con la vista abierta.
 */
const crearCampana = async page => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  const botones = page.locator('#sug [data-add]:not([aria-disabled="true"])');
  for (let i = 0; i < 3; i++) await botones.first().click();
  await page.fill('#cNom', `Piezas ${SUF}`);
  await page.fill('#cCli', 'Cliente S87');
  await page.fill('#cDesde', iso(-10));
  await page.fill('#cHasta', iso(20));
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const pids = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  const pedidos = [{ Reel: 2, Story: 1 }, { Reel: 1 }, { Post: 1 }];
  const filas = await leerBase(`campana_creadores?select=persona_id,extra&campana_id=eq.${q(cod)}`);
  for (const [i, pid] of pids.entries()) {
    const extra = { ...(filas.find(f => f.persona_id === pid)?.extra || {}), piezas_por_formato: pedidos[i], estado: 'acepto' };
    const r = await escribirBase(`campana_creadores?campana_id=eq.${q(cod)}&persona_id=eq.${q(pid)}`, { metodo: 'PATCH', cuerpo: { extra } });
    expect(r.status).toBe(200);
  }
  await recargarAlDia(page);
  await enRadar(page, id => abrirCampanaVista(id), cod);
  await page.waitForSelector('#cvPlan');
  return { cod, pids };
};

test('armar las piezas de una campaña con 3 creadores (uno con 2 reels y 1 story), cambiar una fecha y deshacer',
  async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await enB(page);
  const errores = await abrirRadar(page);
  const { cod, pids } = await crearCampana(page);
  try {
    const plan = page.locator('#cvPlan');
    await expect(plan.locator('h2')).toHaveText('Piezas comprometidas');
    await expect(plan).toContainText('5 piezas');
    await page.click('#plArmar');
    await expect(page.locator('#plPrevia')).toContainText('Se van a crear 5 piezas de 3 creadores');
    await expect(page.locator('#plCrear')).toHaveText('Crear 5 piezas');
    await page.click('#plCrear');

    await expect(page.locator('#avisos')).toContainText('Piezas comprometidas creadas: 5');
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: armar 5 piezas comprometidas · /);
    await expect(plan.locator('.pl-pieza')).toHaveCount(5);
    await expect(page.locator('#cvPlanN')).toHaveText('5 piezas · 0 publicadas');
    await expect(cifra(page, 'Piezas').locator('small')).toHaveText(' de 5');
    await enRadar(page, () => guardadosPendientes());
    const enBase = await planEnBase(cod);
    expect(enBase).toHaveLength(5);
    const delPrimero = enBase.filter(f => f.persona_id === pids[0]);
    expect(delPrimero.map(f => f.formato)).toEqual(['Reel', 'Reel', 'Story']);
    expect(delPrimero.every(f => f.red === 'INSTA' && f.estado === 'pendiente' && f.fecha >= iso(-10) && f.fecha <= iso(20))).toBe(true);
    expect(enBase.find(f => f.persona_id === pids[2])?.formato).toBe('Post');

    // cambiar la fecha del primer Reel: se guarda; Deshacer (el de la barra) la deja como estaba
    const primero = delPrimero[0];
    const fecha = page.locator(`#cvPlan input[data-plan-fecha="${primero.id}"]`);
    await expect(fecha).toHaveValue(primero.fecha);
    await fecha.fill(iso(-3));
    await fecha.blur();
    await expect(page.locator('#avisos')).toContainText('Fecha cambiada');
    await expect(page.locator(`#cvPlan .pl-pieza[data-plan="${primero.id}"] .pl-estado`)).toHaveText('Vencida hace 3 días');
    await enRadar(page, () => guardadosPendientes());
    expect((await leerBase(`piezas_plan?select=fecha&id=eq.${primero.id}`))[0].fecha).toBe(iso(-3));
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: fecha del Reel de @/);
    await page.click('#bDeshacer');
    await expect(page.locator('#avisos')).toContainText('Deshecho: fecha del Reel de @');
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await leerBase(`piezas_plan?select=fecha&id=eq.${primero.id}`))[0].fecha).toBe(primero.fecha);
    await expect(fecha).toHaveValue(primero.fecha);

    // Deshacer "armar": las cinco se van en un solo paso
    await page.click('#bDeshacer');
    await expect(page.locator('#avisos')).toContainText('Deshecho: armar 5 piezas comprometidas');
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await planEnBase(cod)).length).toBe(0);
    await expect(page.locator('#plArmar')).toBeVisible();
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('registrar el link de un reel deja Publicada la pieza comprometida correcta y borrarlo la deja Pendiente; en A no hay sección',
  async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await enB(page);
  const errores = await abrirRadar(page);
  const { cod, pids } = await crearCampana(page);
  try {
    await page.click('#plArmar');
    await page.click('#plCrear');
    await expect(page.locator('#cvPlan .pl-pieza')).toHaveCount(5);
    await enRadar(page, () => guardadosPendientes());

    // un reel del primer creador, registrado en Publicaciones
    await page.fill('#cvLinks', `https://www.instagram.com/reel/S87${SUF}/`);
    await expect(page.locator('#cvPrev .cv-pz-prev li')).toHaveCount(1);
    await page.selectOption('#cvPrev select[data-prev-i="0"]', pids[0]);
    await page.click('#cvPzGuardar');
    await expect(page.locator('#cvPiezas tbody tr')).toHaveCount(1);
    await enRadar(page, () => guardadosPendientes());

    const creador = page.locator(`#cvPlan .pl-creador[data-pid="${pids[0]}"]`);
    await expect(creador.locator('.pl-estado.publicada')).toHaveCount(1);
    await expect(creador.locator('.pl-pieza.publicada .pl-formato')).toHaveText('Reel');
    await expect(creador.locator('.pl-ccab span')).toHaveText('1 de 3 publicadas');
    const [pieza] = await leerBase(`piezas?select=id&campana_id=eq.${q(cod)}`);
    const enBase = await planEnBase(cod);
    const publicada = enBase.filter(f => f.estado === 'publicada');
    expect(publicada).toHaveLength(1);
    expect(publicada[0]).toMatchObject({ persona_id: pids[0], formato: 'Reel', pieza_id: pieza.id });
    // el Story y lo de los otros creadores siguen pendientes
    expect(enBase.filter(f => f.estado === 'pendiente')).toHaveLength(4);

    // borrar la publicación: la pieza comprometida vuelve a Pendiente
    await page.locator('#cvPiezas [data-accion="cv-pz-borrar"]').first().click();
    await expect(page.locator('#avisos')).toContainText('Publicación borrada');
    await enRadar(page, () => guardadosPendientes());
    await expect(creador.locator('.pl-estado.publicada')).toHaveCount(0);
    await expect.poll(async () => (await planEnBase(cod)).filter(f => f.estado === 'publicada').length).toBe(0);

    // en A no hay vista de campaña ni piezas comprometidas
    await cambiarDiseno(page, 'a');
    await page.waitForSelector('#vCamps:not(.oculto)');
    await expect(page.locator('#cvPlan')).toHaveCount(0);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('las cifras de una campaña sin piezas comprometidas no cambian; con ellas, las comprometidas son las del plan; mover fechas en lote',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const { cod } = await crearCampana(page);
  try {
    // sin plan: lo de la invitación (2 + 1 + 1 + 1); las demás cifras, las de siempre
    const antes = await page.locator('#cvCifras').innerText();
    await expect(cifra(page, 'Piezas').locator('small')).toHaveText(' de 5');
    // armar desde la invitación compromete lo mismo: las cifras no se mueven
    await page.click('#plArmar');
    await page.click('#plCrear');
    await expect(page.locator('#cvPlan .pl-pieza')).toHaveCount(5);
    expect(await page.locator('#cvCifras').innerText()).toBe(antes);
    // con plan: quitar una pieza deja 4 comprometidas
    await page.locator('#cvPlan [data-accion="pl-quitar"]').first().click();
    await expect(page.locator('#avisos')).toContainText('Pieza quitada');
    await expect(cifra(page, 'Piezas').locator('small')).toHaveText(' de 4');
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await planEnBase(cod)).length).toBe(4);

    // "Mover fechas…" con la selección (S83): dos piezas, 2 días después, un solo Deshacer
    const antes2 = await planEnBase(cod);
    const casillas = page.locator('#cvPlan input[data-plan-sel]');
    await casillas.nth(0).check();
    await casillas.nth(1).check({ modifiers: ['Shift'] });
    await expect(page.locator('#plSelBar')).toContainText('2 piezas elegidas');
    await page.fill('#plDias', '2');
    await page.click('#plMover');
    await expect(page.locator('#avisos')).toContainText('Fechas movidas: 2 piezas');
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: mover 2 fechas 2 días después · /);
    await enRadar(page, () => guardadosPendientes());
    const ids = await casillas.evaluateAll(l => l.slice(0, 2).map(x => Number(x.dataset.planSel)));
    const mas2 = f => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 2); return d.toISOString().slice(0, 10); };
    const despues = await planEnBase(cod);
    for (const id of ids) expect(despues.find(f => f.id === id)?.fecha).toBe(mas2(antes2.find(f => f.id === id)?.fecha));
    await page.click('#bDeshacer');
    await expect(page.locator('#avisos')).toContainText('Deshecho: mover 2 fechas');
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await planEnBase(cod)).map(f => f.fecha)).toEqual(antes2.map(f => f.fecha));
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});
