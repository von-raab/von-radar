// 2026-11-17 · "No aceptó" y "Quitar de la campaña" en una campaña ya creada (solo en B; migración no_acepto_y_quitar).
//
//   * "No aceptó" en el selector de estado: quien no aceptó queda en la tabla (en gris) pero sale de Invitados y de las
//     piezas comprometidas; las cifras dicen "1 no aceptó". Se guarda en campana_creadores.extra.estado = 'rechazo' y
//     "Deshacer" devuelve las cifras y el estado.
//   * "Quitar" (para quien se agregó por error): confirmación debajo de la fila, sale de la tabla, de las cifras y de la
//     base; "Deshacer" vuelve a crear la fila tal como estaba (estado, piezas por formato, redes, fecha de creación).
//   * Con publicaciones en la campaña no se puede quitar: la confirmación dice por qué y ofrece "Cambiar a «No aceptó»".
//   * El botón Deshacer de la barra nombra cada cosa ("Deshacer: estado de @ana a No aceptó", "quitar a @ana de la
//     campaña") y marcar una tarea como hecha en la vista de la campaña también se deshace (si nadie la cambió).
// Todo sintético: campañas con un nombre único por corrida, que se borran al final.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, recargarAlDia } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' });
// la cifra de la franja por su etiqueta ("Invitados", "Piezas"…)
const cifra = (page, etiqueta) => page.locator('#cvCifras .cv-cifra', { has: page.locator('span', { hasText: new RegExp(`^${etiqueta}$`) }) }).locator('b');

/** Crea en B una campaña con tres creadores (1 Reel cada uno) y abre su vista: su código y los ids de los creadores. */
const crearCampana = async (page, nombre) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  await page.click('#cFmt [data-chip="Reel"]');
  await page.fill('#cHasta', '2026-12-20');
  const botones = page.locator('#sug [data-add]:not([aria-disabled="true"])');
  for (let i = 0; i < 3; i++) await botones.first().click();
  await expect(page.locator('#selC')).toHaveText('3 creadores');
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', `Marca rechazo ${SUF}`);
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  const pids = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  return { cod, pids };
};
const filasEnBase = cod => leerBase(`campana_creadores?select=persona_id,piezas,extra,created_at&campana_id=eq.${q(cod)}&order=persona_id`);

test('"No aceptó": sale de Invitados y de las comprometidas, se dice aparte y Deshacer devuelve las cifras', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await enRadar(page, () => duracionAvisos(60000));
  const { cod, pids } = await crearCampana(page, `No acepto ${SUF}`);
  try {
    await expect(cifra(page, 'Invitados')).toHaveText('3');
    await expect(cifra(page, 'Piezas')).toHaveText('— de 3');
    await expect(page.locator('#cvCreN')).toHaveText('3 invitados');
    const fila = page.locator(`#vCampana tr[data-pid="${pids[0]}"]`);
    const sel = fila.locator('select[data-estado]');
    // el selector trae los cuatro estados
    await expect(sel.locator('option')).toHaveText(['Invitado', 'Aceptó', 'Publicó', 'No aceptó']);

    await sel.selectOption('rechazo');
    await expect(cifra(page, 'Invitados')).toHaveText('2');
    await expect(page.locator('#cvCifras .cv-rech')).toHaveText('1 no aceptó');
    await expect(cifra(page, 'Piezas')).toHaveText('— de 2');
    await expect(page.locator('#cvCreN')).toHaveText('2 invitados · 1 no aceptó');
    await expect(fila).toHaveClass(/\brechazo\b/);          // sigue en la tabla, en gris
    await expect(sel).toHaveClass(/\brechazo\b/);
    await expect(page.locator('#vCampana .cvt tbody tr[data-pid]')).toHaveCount(3);
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: estado de @.+ a No aceptó · /);
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await filasEnBase(cod)).find(f => f.persona_id === pids[0]).extra.estado).toBe('rechazo');

    // Deshacer: vuelve a "Invitado" y las cifras a como estaban
    const aviso = page.locator('#avisos .aviso-b', { hasText: 'Estado cambiado' });
    await aviso.locator('.aviso-deshacer').click();
    await expect(page.locator('#avisos .aviso-b', { hasText: /Deshecho: estado de @.+ a No aceptó/ })).toBeVisible();
    await expect(sel).toHaveValue('invitado');
    await expect(cifra(page, 'Invitados')).toHaveText('3');
    await expect(page.locator('#cvCifras .cv-rech')).toHaveCount(0);
    await expect(cifra(page, 'Piezas')).toHaveText('— de 3');
    await expect(fila).not.toHaveClass(/\brechazo\b/);
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await filasEnBase(cod)).find(f => f.persona_id === pids[0]).extra.estado).toBe('invitado');

    // marcado otra vez y recargado: la lista de Campañas cuenta 2 invitados, igual que la vista
    await sel.selectOption('rechazo');
    await enRadar(page, () => guardadosPendientes());
    await recargarAlDia(page);
    await page.click('#navCamps');
    await expect(page.locator(`#cpsLista [data-camp="${cod}"] .cpnums div`, { hasText: 'invitados' }).locator('b')).toHaveText('2');
    await page.click(`#cpsLista [data-camp="${cod}"]`);
    await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
    await expect(page.locator(`#vCampana tr[data-pid="${pids[0]}"] select[data-estado]`)).toHaveValue('rechazo');
    await expect(cifra(page, 'Invitados')).toHaveText('2');
    await expect(page.locator('#cvCifras .cv-rech')).toHaveText('1 no aceptó');
    expect(errores).toEqual([]);
  } finally {
    await borrarCampana(cod);
  }
});

test('"Quitar" a un creador sin publicaciones: confirmación, sale de la tabla, las cifras y la base; Deshacer lo vuelve a poner igual',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await enRadar(page, () => duracionAvisos(60000));
  const { cod, pids } = await crearCampana(page, `Quitar ${SUF}`);
  try {
    const antes = await filasEnBase(cod);
    expect(antes).toHaveLength(3);
    const quien = pids[1];
    const fila = page.locator(`#vCampana tr[data-pid="${quien}"]`);

    // la confirmación se abre debajo de la fila; Cancelar (o Escape) no quita nada
    await fila.locator('[data-accion="cv-quitar"]').click();
    const conf = page.locator('#cvQuitar');
    await expect(conf).toBeVisible();
    await expect(conf).toHaveAttribute('role', 'alertdialog');
    await expect(conf).toContainText('¿Quitar a');
    await expect(conf.locator('[data-accion="cv-quitar-si"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(conf).toHaveCount(0);
    await expect(page.locator('#vCampana .cvt tbody tr[data-pid]')).toHaveCount(3);

    await fila.locator('[data-accion="cv-quitar"]').click();
    await page.locator('#cvQuitar [data-accion="cv-quitar-si"]').click();
    await expect(page.locator(`#vCampana tr[data-pid="${quien}"]`)).toHaveCount(0);
    await expect(cifra(page, 'Invitados')).toHaveText('2');
    await expect(cifra(page, 'Piezas')).toHaveText('— de 2');
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: quitar a @.+ de la campaña · /);
    await expect.poll(async () => (await filasEnBase(cod)).map(f => f.persona_id)).toEqual(antes.map(f => f.persona_id).filter(id => id !== quien));

    // Deshacer: la fila vuelve, a la tabla, a las cifras y a la base, tal como estaba
    const aviso = page.locator('#avisos .aviso-b', { hasText: 'Quitado de la campaña' });
    await aviso.locator('.aviso-deshacer').click();
    await expect(page.locator('#avisos .aviso-b', { hasText: 'Deshecho' })).toBeVisible();
    await expect(page.locator(`#vCampana tr[data-pid="${quien}"]`)).toHaveCount(1);
    await expect(cifra(page, 'Invitados')).toHaveText('3');
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(() => filasEnBase(cod)).toEqual(antes);

    // y sigue igual después de recargar
    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await expect(page.locator('#vCampana .cvt tbody tr[data-pid]')).toHaveCount(3);
    await expect(cifra(page, 'Invitados')).toHaveText('3');
    expect(errores).toEqual([]);
  } finally {
    await borrarCampana(cod);
  }
});

test('con publicaciones en la campaña no se puede quitar: lo dice y ofrece "No aceptó"; una campaña del export no trae "Quitar"',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await enRadar(page, () => duracionAvisos(60000));
  const { cod, pids } = await crearCampana(page, `Quitar con piezas ${SUF}`);
  const link = `https://example.com/rechazo/${SUF}`;
  try {
    const quien = pids[2];
    const pz = await escribirBase('piezas', { cuerpo: { persona_id: quien, campana_id: cod, link, red: 'INSTA', extra: { origen: 'radar' } } });
    expect(pz.status).toBe(201);
    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    const fila = page.locator(`#vCampana tr[data-pid="${quien}"]`);
    await fila.locator('[data-accion="cv-quitar"]').click();
    const conf = page.locator('#cvQuitar');
    await expect(conf).toContainText('tiene publicaciones en esta campaña: no se puede quitar');
    await expect(conf.locator('[data-accion="cv-quitar-si"]')).toHaveCount(0);
    await conf.locator('[data-accion="cv-quitar-rechazo"]').click();
    await expect(conf).toHaveCount(0);
    await expect(fila.locator('select[data-estado]')).toHaveValue('rechazo');
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(async () => (await filasEnBase(cod)).length).toBe(3);   // no se quitó nadie

    // la base lo vuelve a revisar: quitar_creador no deja (VR002)
    const r = await escribirBase('rpc/quitar_creador', { cuerpo: { p_campana_id: cod, p_persona_ids: [quien] } });
    expect(r.status).not.toBe(200);
    expect((await filasEnBase(cod)).map(f => f.persona_id)).toContain(quien);

    // una campaña del export no trae "Quitar" (la próxima importación lo volvería a poner)
    const [imp] = await leerBase('campanas?select=id&tipo=eq.campana&origen=eq.import&order=id&limit=1');
    await enRadar(page, id => abrirCampanaVista(id), imp.id);
    await expect(page.locator('#vCampana .cvt tbody tr[data-pid]').first()).toBeVisible();
    await expect(page.locator('#vCampana [data-accion="cv-quitar"]')).toHaveCount(0);
    expect(errores).toEqual([]);
  } finally {
    // la pieza no cae con la campaña (queda sin campaña): se borra antes
    await escribirBase(`piezas?link=eq.${q(link)}`, { metodo: 'DELETE' });
    await borrarCampana(cod);
  }
});

test('marcar una tarea como hecha en la vista de la campaña se deshace con el botón de la barra; desmarcarla no trae Deshacer',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await enRadar(page, () => duracionAvisos(60000));
  const { cod } = await crearCampana(page, `Tarea deshacer ${SUF}`);
  try {
    const caja = page.locator('#vCampana [data-paso-cv]').first();
    const id = Number(await caja.getAttribute('data-paso-cv'));
    const hecho = async () => (await leerBase(`campana_pasos?select=hecho_at&id=eq.${id}`))[0].hecho_at;
    await caja.check();
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(hecho).not.toBeNull();
    const boton = page.locator('#bDeshacer');
    await expect(boton).toHaveAttribute('aria-label', /^Deshacer: tarea «.+» marcada como hecha · /);
    await boton.click();
    await expect(page.locator('#avisos .aviso-b', { hasText: /Deshecho: tarea «.+» marcada como hecha/ })).toBeVisible();
    await expect.poll(hecho).toBeNull();
    await expect(page.locator('#vCampana [data-paso-cv]').first()).not.toBeChecked();

    // desmarcar no se deshace (volver a marcarla la firmaría otra persona a otra hora): no entra al historial
    await page.locator('#vCampana [data-paso-cv]').first().check();
    await enRadar(page, () => guardadosPendientes());
    await page.locator('#vCampana [data-paso-cv]').first().uncheck();
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(hecho).toBeNull();
    await expect(boton).toHaveAttribute('aria-label', /^Deshacer: tarea «.+» marcada como hecha · /);   // lo último deshacible sigue siendo marcarla
    expect(errores).toEqual([]);
  } finally {
    await borrarCampana(cod);
  }
});
