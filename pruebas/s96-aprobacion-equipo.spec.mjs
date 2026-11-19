// S96 · Aprobación de contenido: el flujo del equipo (solo en B). En una campaña que pide aprobación
// (campanas.extra.aprobacion), cada pieza comprometida trae su estado como un chip que abre el panel de la pieza:
// pegar el borrador → Enviar a revisión → Pedir cambios (sin comentario no deja; con comentario sí) → Enviar el borrador
// nuevo → Aprobar → registrar el link en Publicaciones → Publicada. Los comentarios internos no salen en "Con el
// cliente". Una pieza publicada sin aprobar dice "Publicada sin aprobación". Mi día muestra "Para revisar".
// Todo sintético, con un sufijo por corrida; la campaña se borra al final (sus piezas y comentarios se van con ella).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, recargarAlDia, cambiarDiseno } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' });
const piezaEnBase = id => leerBase(`piezas_plan?select=id,estado,borrador_link,revisado_por,estado_previo,extra&id=eq.${id}`).then(l => l[0]);
const comentariosEnBase = id => leerBase(`pieza_comentarios?select=id,texto,interno,accion,origen&pieza_plan_id=eq.${id}&order=id`);

/**
 * Crea en B una campaña con 2 creadores (1 Reel cada uno), le pide aprobación (el interruptor del brief, S95) y arma
 * sus piezas comprometidas.
 * Devuelve el código, los ids de los creadores y las piezas, con la vista de la campaña abierta.
 */
const campanaConAprobacion = async (page, { aprobacion = true } = {}) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  const botones = page.locator('#sug [data-add]:not([aria-disabled="true"])');
  for (let i = 0; i < 2; i++) await botones.first().click();
  await page.fill('#cNom', `Aprobación ${SUF}`);
  await page.fill('#cCli', 'Cliente S96');
  await page.fill('#cDesde', iso(-5));
  await page.fill('#cHasta', iso(25));
  // S95: "Requiere aprobación antes de publicar" del brief (campanas.extra.aprobacion)
  if (aprobacion) await page.check('#cAprob');
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const pids = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  const filas = await leerBase(`campana_creadores?select=persona_id,extra&campana_id=eq.${q(cod)}`);
  for (const pid of pids) {
    const extra = { ...(filas.find(f => f.persona_id === pid)?.extra || {}), piezas_por_formato: { Reel: 1 }, estado: 'acepto' };
    expect((await escribirBase(`campana_creadores?campana_id=eq.${q(cod)}&persona_id=eq.${q(pid)}`, { metodo: 'PATCH', cuerpo: { extra } })).status).toBe(200);
  }
  const [c] = await leerBase(`campanas?select=extra&id=eq.${q(cod)}`);
  expect(c.extra.aprobacion).toBe(aprobacion);
  await recargarAlDia(page);
  await enRadar(page, id => abrirCampanaVista(id), cod);
  await page.waitForSelector('#cvPlan');
  await page.click('#plArmar');
  await page.click('#plCrear');
  await expect(page.locator('#cvPlan .pl-pieza')).toHaveCount(2);
  await enRadar(page, () => guardadosPendientes());
  const plan = await leerBase(`piezas_plan?select=id,persona_id&campana_id=eq.${q(cod)}&order=id`);
  return { cod, pids, plan };
};

test('el flujo entero: borrador, revisión, pedir cambios (con comentario obligatorio), aprobar y publicar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await enB(page);
  const errores = await abrirRadar(page);
  const { cod, pids, plan } = await campanaConAprobacion(page);
  try {
    const id = plan.find(f => f.persona_id === pids[0]).id;
    const chip = page.locator(`#cvPlan button.pl-aprob[data-id="${id}"]`);
    await expect(chip).toHaveText('Pendiente');
    await chip.click();
    const panel = page.locator('#piezaPanel');
    await expect(panel).toBeVisible();
    await expect(panel.locator('#piezaTit')).toBeFocused();
    await expect(panel.locator('[role="tab"][aria-selected="true"]')).toContainText('Internos');

    // sin borrador, "Enviar a revisión" no avanza y lo dice
    const enviar = panel.locator('[data-accion="pieza-pasar"][data-estado="por_revisar"]');
    await expect(enviar).toHaveAttribute('aria-disabled', 'true');
    await expect(panel.locator('#pzPorQue-por_revisar')).toHaveText('Pega el link del borrador para enviarla a revisión.');
    await enviar.click();
    expect((await piezaEnBase(id)).estado).toBe('pendiente');

    // el borrador: se guarda y se abre en otra pestaña, sin mandar quién lo abre
    await panel.locator('#pzBorrador').fill(`https://example.com/s96/${SUF}/borrador-1`);
    await panel.locator('[data-pieza-borrador] button[type="submit"]').click();
    await expect(page.locator('#avisos')).toContainText('Borrador guardado');
    await expect(panel.locator('a.pz-abrir')).toHaveAttribute('rel', 'noopener noreferrer');
    await enRadar(page, () => guardadosPendientes());
    expect((await piezaEnBase(id)).borrador_link).toBe(`https://example.com/s96/${SUF}/borrador-1`);

    // Enviar a revisión
    await panel.locator('[data-accion="pieza-pasar"][data-estado="por_revisar"]').click();
    await expect(page.locator('#avisos')).toContainText('Enviada a revisión');
    await expect(panel.locator('.pz-chip')).toHaveText('Por revisar');
    await enRadar(page, () => guardadosPendientes());
    expect((await piezaEnBase(id)).estado).toBe('por_revisar');

    // Pedir cambios sin comentario: no deja y dice por qué
    const pedir = panel.locator('[data-accion="pieza-pasar"][data-estado="cambios"]');
    await expect(pedir).toHaveAttribute('aria-disabled', 'true');
    await expect(panel.locator('#pzPorQue-cambios')).toHaveText('Escribe qué hay que cambiar para pedir cambios.');
    await pedir.click();
    await expect(panel.locator('#pzTextoErr')).toHaveText('Escribe qué hay que cambiar para pedir cambios.');
    await expect(panel.locator('#pzTexto')).toBeFocused();
    expect((await piezaEnBase(id)).estado).toBe('por_revisar');

    // con comentario (en la pestaña "Con el cliente"), sí; Deshacer vuelve a Por revisar y se lleva el comentario
    await panel.locator('#pzTab-cliente').click();
    await panel.locator('#pzTexto').fill('Sube el logo al primer segundo');
    await expect(pedir).not.toHaveAttribute('aria-disabled', 'true');
    await pedir.click();
    await expect(page.locator('#avisos')).toContainText('Cambios pedidos');
    await expect(panel.locator('.pz-chip')).toHaveText('Cambios pedidos');
    await expect(panel.locator('#pzLista')).toContainText('Sube el logo al primer segundo');
    await expect(panel.locator('#pzLista')).toContainText('Lo ve el cliente');
    await enRadar(page, () => guardadosPendientes());
    expect(await comentariosEnBase(id)).toEqual([expect.objectContaining({ texto: 'Sube el logo al primer segundo', interno: false, accion: 'cambios', origen: 'equipo' })]);
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: Reel de @.+ a Cambios pedidos · /);
    // el panel es modal: se cierra para llegar a la barra
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await page.click('#bDeshacer');
    await expect(page.locator('#avisos')).toContainText('Deshecho: Reel de @');
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await piezaEnBase(id)).estado).toBe('por_revisar');
    await expect.poll(async () => (await comentariosEnBase(id)).length).toBe(0);

    // otra vez, ahora queda; "Copiar para el creador" aparece
    if (!(await panel.isVisible())) await chip.click();
    await panel.locator('#pzTab-cliente').click();
    await panel.locator('#pzTexto').fill('Sube el logo al primer segundo');
    await panel.locator('[data-accion="pieza-pasar"][data-estado="cambios"]').click();
    await expect(panel.locator('.pz-chip')).toHaveText('Cambios pedidos');
    await expect(panel.locator('[data-accion="pieza-copiar"]')).toBeVisible();

    // un comentario interno no aparece en "Con el cliente"
    await panel.locator('#pzTab-internos').click();
    await panel.locator('#pzTexto').fill(`Nota interna ${SUF}`);
    await panel.locator('[data-pieza-comentar]').click();
    await expect(panel.locator('#pzLista')).toContainText(`Nota interna ${SUF}`);
    await panel.locator('#pzTab-cliente').click();
    await expect(panel.locator('#pzLista')).not.toContainText(`Nota interna ${SUF}`);

    // el borrador nuevo vuelve a revisión, y se aprueba
    await panel.locator('#pzBorrador').fill(`https://example.com/s96/${SUF}/borrador-2`);
    await panel.locator('[data-pieza-borrador] button[type="submit"]').click();
    await expect(page.locator('#avisos')).toContainText('Borrador guardado');
    await panel.locator('[data-accion="pieza-pasar"][data-estado="por_revisar"]').click();
    await expect(panel.locator('.pz-chip')).toHaveText('Por revisar');
    await panel.locator('[data-accion="pieza-pasar"][data-estado="aprobada"]').click();
    await expect(page.locator('#avisos')).toContainText('Pieza aprobada');
    await expect(panel.locator('.pz-chip')).toHaveText('Aprobada');
    await enRadar(page, () => guardadosPendientes());
    expect((await piezaEnBase(id)).estado).toBe('aprobada');

    // Esc cierra el panel y el foco vuelve al chip
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(chip).toBeFocused();

    // registrar la publicación (S56): queda Publicada, sin la marca de sin aprobar
    await page.fill('#cvLinks', `https://www.instagram.com/reel/S96${SUF}/`);
    await expect(page.locator('#cvPrev .cv-pz-prev li')).toHaveCount(1);
    await page.selectOption('#cvPrev select[data-prev-i="0"]', pids[0]);
    await page.click('#cvPzGuardar');
    await expect(page.locator('#cvPiezas tbody tr')).toHaveCount(1);
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await piezaEnBase(id)).estado).toBe('publicada');
    const final = await piezaEnBase(id);
    expect(final.estado_previo).toBe('aprobada');
    expect(final.extra?.sin_aprobar).toBeUndefined();
    await expect(page.locator(`#cvPlan .pl-pieza[data-plan="${id}"] .pl-estado.publicada`)).toHaveCount(1);
    await expect(page.locator(`#cvPlan .pl-pieza[data-plan="${id}"] .pl-aprob`)).toHaveCount(0);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('publicar lo que no se aprobó dice "Publicada sin aprobación"; Mi día muestra "Para revisar"; en A no hay chips',
  async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await enB(page);
  const errores = await abrirRadar(page);
  const { cod, pids, plan } = await campanaConAprobacion(page);
  try {
    const [p0, p1] = [plan.find(f => f.persona_id === pids[0]).id, plan.find(f => f.persona_id === pids[1]).id];
    // la del segundo creador, por revisar (desde el panel)
    await page.locator(`#cvPlan button.pl-aprob[data-id="${p1}"]`).click();
    const panel = page.locator('#piezaPanel');
    await panel.locator('#pzBorrador').fill(`https://example.com/s96/${SUF}/b`);
    await panel.locator('[data-pieza-borrador] button[type="submit"]').click();
    await expect(page.locator('#avisos')).toContainText('Borrador guardado');
    await panel.locator('[data-accion="pieza-pasar"][data-estado="por_revisar"]').click();
    await expect(panel.locator('.pz-chip')).toHaveText('Por revisar');
    await page.keyboard.press('Escape');

    // la del primero se publica sin pasar por revisión
    await page.fill('#cvLinks', `https://www.instagram.com/reel/S96b${SUF}/`);
    await expect(page.locator('#cvPrev .cv-pz-prev li')).toHaveCount(1);
    await page.selectOption('#cvPrev select[data-prev-i="0"]', pids[0]);
    await page.click('#cvPzGuardar');
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await piezaEnBase(p0)).extra?.sin_aprobar).toBe(true);
    await expect(page.locator(`#cvPlan .pl-pieza[data-plan="${p0}"] .pl-aprob.sin_aprobar`)).toHaveText('Publicada sin aprobación');

    // Mi día: "Para revisar" (quien creó la campaña la tiene a cargo)
    await page.click('#navMiDia');
    await page.waitForSelector('#vMiDia:not(.oculto) #mdCuerpo');
    const grupo = page.locator('.md-g-revisar');
    await expect(grupo.locator('h2')).toHaveText('Para revisar');
    await expect(grupo.locator(`[data-md-item="revisar-pieza:${p1}"]`)).toBeVisible();
    await grupo.locator(`[data-accion="md-pieza"][data-plan="${p1}"]`).click();
    await expect(page.locator('#piezaPanel .pz-chip')).toHaveText('Por revisar');
    await page.keyboard.press('Escape');

    // en A no hay chips ni panel
    await cambiarDiseno(page, 'a');
    await expect(page.locator('#cvPlan .pl-aprob')).toHaveCount(0);
    await expect(page.locator('#piezaPanel')).toBeHidden();
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('en una campaña que no pide aprobación, las piezas no tienen chips de aprobación', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const { cod } = await campanaConAprobacion(page, { aprobacion: false });
  try {
    await expect(page.locator('#cvPlan .pl-aprob')).toHaveCount(0);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});
