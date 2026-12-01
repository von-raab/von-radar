// S103 · Deshacer que restaura (C1). Una pieza comprometida en "Por revisar", con su link y un comentario:
// "Quitar" la saca y "Deshacer" la devuelve idéntica desde la papelera de la base (mismo id, estado, link y
// comentario), no "Pendiente" y vacía como antes. Todo sintético, con un sufijo por corrida; la campaña se borra al
// final (sus piezas y comentarios se van con ella).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, recargarAlDia, q, crearCampanaPorPantalla, isoEnDias as iso, SUF } from './radar.mjs';
import { leerBase, escribirBase, borrarCampana } from './sesiones.mjs';

const piezaEnBase = id => leerBase(`piezas_plan?select=id,estado,borrador_link&id=eq.${id}`).then(l => l[0]);
const comentariosEnBase = id => leerBase(`pieza_comentarios?select=id,texto,interno&pieza_plan_id=eq.${id}&order=id`);

test('quitar una pieza por revisar con comentario y deshacer la devuelve igual', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errores = await abrirRadar(page);
  // S95: "Requiere aprobación antes de publicar" del brief; un creador con un Reel
  const { cod, pids } = await crearCampanaPorPantalla(page, { nombre: `Deshacer ${SUF}`, cliente: 'Cliente S103', creadores: 1,
    desde: iso(-5), hasta: iso(25), antes: p => p.check('#cAprob') });
  try {
    const [fila] = await leerBase(`campana_creadores?select=extra&campana_id=eq.${q(cod)}&persona_id=eq.${q(pids[0])}`);
    const extra = { ...(fila?.extra || {}), piezas_por_formato: { Reel: 1 }, estado: 'acepto' };
    expect((await escribirBase(`campana_creadores?campana_id=eq.${q(cod)}&persona_id=eq.${q(pids[0])}`,
      { metodo: 'PATCH', cuerpo: { extra } })).status).toBe(200);
    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await page.waitForSelector('#cvPlan');
    await page.click('#plArmar');
    await page.click('#plCrear');
    await expect(page.locator('#cvPlan .pl-pieza')).toHaveCount(1);
    await enRadar(page, () => guardadosPendientes());
    const [{ id }] = await leerBase(`piezas_plan?select=id&campana_id=eq.${q(cod)}`);

    // la pieza: link del borrador, a revisión y un comentario interno
    const link = `https://example.com/s103/${SUF}/borrador`;
    await page.locator(`#cvPlan button.pl-aprob[data-id="${id}"]`).click();
    const panel = page.locator('#piezaPanel');
    await panel.locator('#pzBorrador').fill(link);
    await panel.locator('[data-pieza-borrador] button[type="submit"]').click();
    await expect(panel.locator('a.pz-abrir')).toBeVisible();
    await panel.locator('[data-accion="pieza-pasar"][data-estado="por_revisar"]').click();
    await expect(panel.locator('.pz-chip')).toHaveText('Por revisar');
    await panel.locator('#pzTexto').fill('Ojo con el audio del final');
    await panel.locator('[data-pieza-comentar]').click();
    await expect(panel.locator('.pz-com-txt')).toHaveText('Ojo con el audio del final');
    await enRadar(page, () => guardadosPendientes());
    const comentarios = await comentariosEnBase(id);
    expect(comentarios).toHaveLength(1);
    await panel.locator('[data-accion="pieza-cerrar"]').click();

    // Quitar → Deshacer
    await page.locator(`#cvPlan [data-accion="pl-quitar"][data-id="${id}"]`).click();
    await expect(page.locator('#cvPlan .pl-pieza')).toHaveCount(0);
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: quitar el Reel de @/);
    await enRadar(page, () => guardadosPendientes());
    expect(await piezaEnBase(id)).toBeUndefined();
    await page.click('#bDeshacer');
    await expect(page.locator('#cvPlan .pl-pieza')).toHaveCount(1);
    await enRadar(page, () => guardadosPendientes());

    // vuelve la misma pieza: mismo id, Por revisar, con su link y su comentario
    expect(await piezaEnBase(id)).toEqual({ id, estado: 'por_revisar', borrador_link: link });
    expect(await comentariosEnBase(id)).toEqual(comentarios);
    const chip = page.locator(`#cvPlan button.pl-aprob[data-id="${id}"]`);
    await expect(chip).toHaveText('Por revisar');
    await chip.click();
    await expect(panel.locator('.pz-chip')).toHaveText('Por revisar');
    await expect(panel.locator('#pzBorrador')).toHaveValue(link);
    await expect(panel.locator('.pz-com-txt')).toHaveText('Ojo con el audio del final');
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});
