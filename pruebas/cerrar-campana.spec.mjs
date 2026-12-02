// Cerrar campaña (2026-11-18, solo en B). Una campaña armada en el Radar se cierra a mano (`campanas.extra.cerrada`):
// las del export de Lefty se cierran solas con sus resultados. Cerrada deja de alertar ("sigue sin cerrar" sale del
// banner del Home), en el calendario se ve "Cerrada" y no en rojo, y sigue en el Home (Tus campañas), a diferencia de
// archivar. Se cierra desde la alerta del Home y desde la vista de la campaña, con "Deshacer"; "Reabrir" la vuelve a
// abrir. El permiso es el de editarla (S81): quien no la creó ni está a cargo no la ve ni la cierra. Todo sintético,
// con un nombre único por corrida, y se borra al final.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, recargarAlDia } from './radar.mjs';
import { leerBase, escribirBase, asignar } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;
// fechas locales (el Radar compara AAAA-MM-DD en la fecha local, hoyISO)
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' });
const cerradaEnBase = async cod => (await leerBase(`campanas?select=extra&id=eq.${q(cod)}`))[0]?.extra?.cerrada ?? null;

// Crea en B una campaña con las fechas dadas (como s32) y devuelve su código, con su vista abierta.
const crearCampana = async (page, nom, desde, hasta) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  const libre = '#sug [data-add]:not([aria-disabled="true"])';
  await page.waitForSelector(`#vCamp:not(.oculto) ${libre}`);
  await page.click(libre);
  await page.fill('#cNom', nom);
  await page.fill('#cCli', `Cliente cerrar ${SUF}`);
  await page.fill('#cDesde', desde);
  await page.fill('#cHasta', hasta);
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  return (await page.textContent('#cvCod')).trim();
};

test('cerrar desde la alerta "sigue sin cerrar" del Home: la alerta se va, el calendario la muestra cerrada y Deshacer la reabre',
  async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await enB(page);
  const errores = await abrirRadar(page);
  const nom = `Vencida cerrar ${SUF}`;
  const cod = await crearCampana(page, nom, iso(-20), iso(-2));
  try {
    await page.click('#navHome');
    const banner = page.locator('#hAlertas');
    const alerta = banner.locator(`.hal-it[data-camp="${cod}"]`);
    await expect(alerta).toHaveClass(/\bal-vencida\b/);
    await expect(alerta).toContainText('sigue sin cerrar');
    await banner.locator('[data-accion="alertas-abrir"]').click();
    await alerta.locator('[data-accion="alerta-cerrar"]').click();

    await expect(page.locator('#avisos')).toContainText(`Campaña cerrada: ${nom}`);
    await expect(alerta).toHaveCount(0);
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', new RegExp(`^Deshacer: cerrar «${nom}» · `));
    await enRadar(page, () => guardadosPendientes());
    expect(await cerradaEnBase(cod)).toBe(true);
    // sigue en "Tus campañas" (cerrar no es archivar), con su estado
    await expect(page.locator(`#hMias .hmia[data-id="${cod}"] .est`)).toHaveText('Cerrada');

    // en el calendario: "Cerrada", no en rojo
    await page.click('#navCamps');
    await page.click('#cpsPestanas [data-modo="calendario"]');
    const barra = page.locator(`#cpsCalendario .cal-barra[data-id="${cod}"]`);
    if (iso(-2).slice(0, 7) === iso(0).slice(0, 7)) {
      await expect(barra).toHaveClass(/\bcerrada\b/);
      await expect(barra).not.toHaveClass(/\balerta\b/);
      await expect(barra).toHaveAttribute('title', `${nom} · Cerrada`);
    }
    // y en la lista cuenta como finalizada
    await page.click('#cpsPestanas [data-modo="lista"]');
    await page.click('#cpsFiltros [data-f="fin"]');
    await expect(page.locator(`#cpsLista [data-camp="${cod}"]`)).toHaveCount(1);

    // Deshacer (el del aviso): reabierta, la alerta vuelve
    await page.locator('#avisos .aviso-b', { hasText: 'Campaña cerrada' }).locator('.aviso-deshacer').click();
    await expect(page.locator('#avisos')).toContainText(`Deshecho: cerrar «${nom}»`);
    await enRadar(page, () => guardadosPendientes());
    await expect.poll(() => cerradaEnBase(cod)).toBe(false);
    await page.click('#navHome');
    await expect(page.locator(`#hAlertas .hal-it[data-camp="${cod}"]`)).toHaveCount(1);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('cerrar y reabrir desde la vista de la campaña; sigue cerrada después de recargar; una importada no se cierra a mano',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const nom = `Vista cerrar ${SUF}`;
  const cod = await crearCampana(page, nom, iso(-10), iso(2));
  try {
    // termina en 2 días: el Home avisa "termina"
    await page.click('#navHome');
    await expect(page.locator(`#hAlertas .hal-it[data-camp="${cod}"]`)).toHaveClass(/\bal-termina\b/);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await expect(page.locator('#vCampana .cv-est')).toHaveText('En curso');
    await page.click('#cvCerrar');
    await expect(page.locator('#vCampana .cv-est')).toHaveText('Cerrada');
    await expect(page.locator('#cvCerradaNota')).toContainText('ya no avisa');
    await expect(page.locator('#cvReabrir')).toBeFocused();
    await expect(page.locator('#cvCerrar')).toHaveCount(0);
    await expect(page.locator('#avisos')).toContainText(`Campaña cerrada: ${nom}`);
    await enRadar(page, () => guardadosPendientes());
    expect(await cerradaEnBase(cod)).toBe(true);
    // cerrada antes de su término: tampoco avisa "termina" en el Home
    await page.click('#navHome');
    await expect(page.locator(`#hAlertas .hal-it[data-camp="${cod}"]`)).toHaveCount(0);

    await recargarAlDia(page);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await expect(page.locator('#vCampana .cv-est')).toHaveText('Cerrada');

    // Reabrir: vuelve a su estado por fechas, con su propio Deshacer
    await page.click('#cvReabrir');
    await expect(page.locator('#vCampana .cv-est')).toHaveText('En curso');
    await expect(page.locator('#cvCerrar')).toBeFocused();
    await expect(page.locator('#avisos')).toContainText(`Campaña reabierta: ${nom}`);
    await enRadar(page, () => guardadosPendientes());
    expect(await cerradaEnBase(cod)).toBe(false);

    // una del export de Lefty no trae el botón (se cierra sola con sus resultados)
    const importada = await enRadar(page, () => todasCampanas().find(c => c.origen !== 'radar' && c.tipo !== 'pool_scouting')?.id);
    expect(importada, 'el fixture sintético trae campañas importadas').toBeTruthy();
    await enRadar(page, id => abrirCampanaVista(id), importada);
    await expect(page.locator('#cvImportada')).toBeVisible();
    await expect(page.locator('#cvCerrar')).toHaveCount(0);
    await expect(page.locator('#cvReabrir')).toHaveCount(0);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});

test('el permiso de cerrar es el de editarla (S81): un miembro que no la creó ni está a cargo no la cierra; asignado, sí',
  async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const cod = await crearCampana(page, `Permiso cerrar ${SUF}`, iso(-10), iso(-1));
  try {
    const [{ version }] = await leerBase(`campanas?select=version&id=eq.${q(cod)}`);
    const cerrarComo = rol => escribirBase(`campanas?id=eq.${q(cod)}&version=eq.${version}`,
      { rol, metodo: 'PATCH', cuerpo: { extra: { cerrada: true } } });
    const ajeno = await cerrarComo('equipo2');
    expect(ajeno.filas, 'la RLS no le deja ver ni editar la campaña ajena').toEqual([]);
    expect(await cerradaEnBase(cod)).toBeNull();
    await asignar({ campana_id: cod }, 'equipo2', { por: 'equipo' });
    const aCargo = await cerrarComo('equipo2');
    expect(aCargo.filas?.[0]?.extra?.cerrada).toBe(true);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(cod); }
});
