// S89 · Recordatorios (solo en B; migración recordatorios).
//
//   * Crear uno para "mañana 9:00" sobre un creador: aparece en su ficha y en Mi día → Recordatorios; con el día
//     siguiente (la lógica con "hoy" = mañana) va a Hoy, y con un `para` de ayer, a Vencido (y cuenta en la barra).
//   * Posponer dos veces: el chip dice "1 pospuesto" y el ítem "pospuesto 2 veces"; filtrar por el chip; Hecho y
//     Deshacer.
//   * Son de cada uno: otra persona y un admin no los ven (en la base ni en la ficha).
//   * La tecla H con una campaña abierta y "Recordarme sobre…" en ⌘K con una propuesta abierta; Deshacer borra lo creado.
//   * 390 px (el diálogo abajo, sin salirse) y A (sin "Recordarme").
// Todo sintético: campañas y propuestas con nombre único por corrida que se borran al final; los recordatorios que se
// crean se borran también. En la base se miran ids, fechas y marcas, nunca datos de contacto.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase, idDe } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const q = s => encodeURIComponent(s);
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const aviso = (page, texto) => page.locator('#avisos .aviso-b', { hasText: texto });
const grupo = (page, g) => page.locator(`#mdCuerpo .md-g-${g}`);
const item = (page, id) => page.locator(`#mdCuerpo [data-md-item="recordatorio:${id}"]`);

// La fecha de Chile (AAAA-MM-DD) de hoy + n días, y el instante de las 9:00 de Chile de ese día
const FECHA_CL = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });
const diaCL = n => { const [y, m, d] = FECHA_CL.format(new Date()).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const nueveCL = n => {
  const fecha = diaCL(n);
  for (const off of [3, 4]) {   // UTC−3 (verano) o UTC−4 (invierno)
    const t = new Date(`${fecha}T${String(9 + off).padStart(2, '0')}:00:00Z`);
    if (new Intl.DateTimeFormat('en-US', { timeZone: 'America/Santiago', hourCycle: 'h23', hour: '2-digit' }).format(t) === '09') return t;
  }
  throw new Error('sin 9:00 en Chile');
};

const unCreador = async () => (await leerBase('personas?select=id,usuario&id=like.*sintetica_*&order=id&limit=1&offset=3'))[0];
const misRecordatorios = (filtro, rol = 'equipo') =>
  leerBase(`recordatorios?select=id,owner,persona_id,campana_id,propuesta_id,texto,para,pospuesto,hecho_en&${filtro}`, { rol });
const borrarRecordatorios = filtro => escribirBase(`recordatorios?${filtro}`, { metodo: 'DELETE' });

const abrirFicha = async (page, pid) => {
  await enRadar(page, id => abrir(id), pid);
  await expect(page.locator('#ficha.on')).toBeVisible();
};

test('89.1 · "Mañana a las 9:00" sobre un creador: en su ficha y en Mi día (Recordatorios); mañana, en Hoy; ayer, en Vencido',
  async ({ page }) => {
  const p = await unCreador();
  const texto = `Escribirle por el brief ${SUF()}`;
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(60000));
    await abrirFicha(page, p.id);
    await page.locator('#ficha [data-accion="rec-abrir"]').click();
    const dlg = page.locator('#recDlg');
    await expect(dlg).toHaveAttribute('open', '');
    await expect(dlg.locator('input[name="texto"]')).toBeFocused();
    await dlg.locator('input[name="texto"]').fill(texto);
    await dlg.locator('[data-rec-op="manana"]').click();
    await expect(dlg).not.toHaveAttribute('open', '');
    await expect(aviso(page, 'Recordatorio creado: mañana 9:00')).toBeVisible();
    // en la base: a mi nombre, sobre ese creador, para mañana a las 9:00 de Chile
    await expect.poll(async () => (await misRecordatorios(`texto=eq.${q(texto)}`)).length).toBe(1);
    const [r] = await misRecordatorios(`texto=eq.${q(texto)}`);
    expect(r).toMatchObject({ owner: idDe('equipo'), persona_id: p.id, pospuesto: 0, hecho_en: null });
    expect(Date.parse(r.para)).toBe(nueveCL(1).getTime());
    // en la ficha
    const linea = page.locator(`#ficha [data-rec-linea="${r.id}"]`);
    await expect(linea).toContainText('Recordatorio: mañana 9:00');
    await expect(linea).toContainText(texto);
    // en Mi día, en Recordatorios (los que vienen)
    await page.keyboard.press('Escape');
    await page.locator('#navMiDia').click();
    await expect(grupo(page, 'recordatorios').locator(`[data-md-item="recordatorio:${r.id}"]`)).toBeVisible();
    await expect(item(page, r.id)).toContainText('Mañana, 9:00');
    // con el día siguiente: Hoy (la misma lógica de la vista, con "hoy" = mañana)
    const grupos = await enRadar(page, (hoy, id) => {
      const x = itemsMiDia({ yo: YO.id, hoy, recordatorios: recordatoriosParaMiDia() });
      return Object.entries(x).filter(([, l]) => l.some(it => it.recordatorioId === id)).map(([g]) => g);
    }, diaCL(1), r.id);
    expect(grupos).toEqual(['hoy']);
    // si era para ayer: Vencido, y cuenta en el número de la barra
    const antes = await page.locator('#navMiDia .cuenta').isVisible()
      ? Number(await page.locator('#navMiDia .cuenta [aria-hidden]').textContent()) : 0;
    expect((await escribirBase(`recordatorios?id=eq.${r.id}`, { metodo: 'PATCH', cuerpo: { para: nueveCL(-1).toISOString() } })).status).toBe(200);
    await page.reload();
    await expect(page.locator('#hKpis .hk').first()).toBeVisible();
    await page.locator('#navMiDia').click();
    await expect(grupo(page, 'vencido').locator(`[data-md-item="recordatorio:${r.id}"]`)).toBeVisible();
    await expect(page.locator('#navMiDia .cuenta [aria-hidden]')).toHaveText(String(antes + 1));
    expect(errores).toEqual([]);
  } finally { await borrarRecordatorios(`persona_id=eq.${q(p.id)}&texto=eq.${q(texto)}`); }
});

test('89.2 · Posponer dos veces: el chip dice "1 pospuesto" y el ítem "pospuesto 2 veces"; Hecho y Deshacer', async ({ page }) => {
  const p = await unCreador();
  const texto = `Llamar ${SUF()}`;
  const c = await escribirBase('recordatorios', { cuerpo: { persona_id: p.id, texto, para: nueveCL(0).toISOString() } });
  expect(c.status).toBe(201);
  const id = c.filas[0].id;
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(60000));
    await page.locator('#navMiDia').click();
    await expect(grupo(page, 'hoy').locator(`[data-md-item="recordatorio:${id}"]`)).toBeVisible();
    await expect(page.locator('#mdPospuestos')).toHaveCount(0);
    for (const vez of [1, 2]) {
      await item(page, id).locator('[data-accion="rec-posponer"]').click();
      await expect(page.locator('#recDlg')).toHaveAttribute('open', '');
      await expect(page.locator('#recDlg [data-rec-op="hora"]')).toBeFocused();
      await page.locator('#recDlg [data-rec-op="hora"]').click();
      await expect.poll(async () => (await misRecordatorios(`id=eq.${id}`))[0]?.pospuesto).toBe(vez);
    }
    await expect(page.locator('#mdPospuestos')).toHaveText('1 pospuesto');
    await expect(item(page, id)).toContainText('pospuesto 2 veces');
    // el chip filtra: solo los pospuestos
    await page.locator('#mdPospuestos').click();
    await expect(page.locator('#mdPospuestos')).toHaveAttribute('aria-pressed', 'true');
    await expect(grupo(page, 'pospuestos').locator(`[data-md-item="recordatorio:${id}"]`)).toBeVisible();
    await expect(page.locator('#mdCuerpo .md-g-vencido, #mdCuerpo .md-g-proximos')).toHaveCount(0);
    await page.locator('#mdPospuestos').click();
    // Hecho: sale de Mi día y queda marcado en la base; Deshacer lo vuelve
    await item(page, id).locator('[data-accion="rec-hecho"]').click();
    await expect(item(page, id)).toHaveCount(0);
    await expect.poll(async () => (await misRecordatorios(`id=eq.${id}`))[0]?.hecho_en).not.toBeNull();
    expect(await enRadar(page, () => entradasDeshacer().map(e => e.que))).toContain(`recordatorio «${texto}» marcado como hecho`);
    await aviso(page, 'Recordatorio hecho').getByRole('button', { name: 'Deshacer' }).click();
    await expect.poll(async () => (await misRecordatorios(`id=eq.${id}`))[0]?.hecho_en).toBeNull();
    await expect(item(page, id)).toBeVisible();
    expect(errores).toEqual([]);
  } finally { await borrarRecordatorios(`id=eq.${id}`); }
});

test('89.3 · Son de cada uno: otra persona y un admin no ven mis recordatorios', async ({ browser }) => {
  const p = await unCreador();
  const texto = `Solo mío ${SUF()}`;
  const c = await escribirBase('recordatorios', { cuerpo: { persona_id: p.id, texto, para: nueveCL(1).toISOString() } });
  expect(c.status).toBe(201);
  const id = c.filas[0].id;
  const otra = await browser.newPage();
  try {
    expect(await misRecordatorios(`id=eq.${id}`, 'equipo2')).toEqual([]);
    expect(await misRecordatorios(`id=eq.${id}`, 'admin')).toEqual([]);
    // un admin no lo borra (la RLS no lo deja ver)
    await escribirBase(`recordatorios?id=eq.${id}`, { rol: 'admin', metodo: 'DELETE' });
    expect(await misRecordatorios(`id=eq.${id}`)).toHaveLength(1);
    // en la ficha de equipo2, sin la línea
    await enB(otra);
    const errores = await abrirRadar(otra, { rol: 'equipo2' });
    await abrirFicha(otra, p.id);
    await expect(otra.locator('#ficha [data-accion="rec-abrir"]')).toBeVisible();
    await expect(otra.locator(`#ficha [data-rec-linea="${id}"]`)).toHaveCount(0);
    expect(await enRadar(otra, rid => T.recordatorios.some(x => x.id === rid), id)).toBe(false);
    expect(errores).toEqual([]);
  } finally { await otra.close(); await borrarRecordatorios(`id=eq.${id}`); }
});

test('89.4 · La tecla H en una campaña y "Recordarme sobre…" en ⌘K con una propuesta; Deshacer borra lo creado',
  async ({ page }) => {
  const suf = SUF();
  const cod = `e2e89-${suf}`;
  const camp = await escribirBase('campanas', { cuerpo: { id: cod, nombre: `Recordatorios S89 ${suf}`, tipo: 'campana', origen: 'radar' } });
  expect(camp.status).toBe(201);
  const prop = await escribirBase('propuestas', { cuerpo: { nombre: `Propuesta S89 ${suf}`, brief: { cli: `Marca S89 ${suf}` } } });
  expect(prop.status).toBe(201);
  const pid = prop.filas[0].id;
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(60000));
    // H con la campaña abierta (fuera de un campo)
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await expect(page.locator('#cvTit')).toBeFocused();
    await page.keyboard.press('h');
    const dlg = page.locator('#recDlg');
    await expect(dlg).toHaveAttribute('open', '');
    await expect(dlg.locator('#recDlgTit')).toContainText(`Recordatorios S89 ${suf}`);
    // "Elegir fecha y hora…": en 10 días, a las 15:30
    await dlg.locator('[data-rec-op="elegir"]').click();
    await expect(dlg.locator('input[name="fecha"]')).toBeFocused();
    await dlg.locator('input[name="fecha"]').fill(diaCL(10));
    await dlg.locator('input[name="hora"]').fill('15:30');
    await dlg.locator('.rec-elegir button[type="submit"]').click();
    await expect.poll(async () => (await misRecordatorios(`campana_id=eq.${q(cod)}`)).length).toBe(1);
    const [rc] = await misRecordatorios(`campana_id=eq.${q(cod)}`);
    await expect(page.locator(`#vCampana [data-rec-linea="${rc.id}"]`)).toContainText('15:30');
    // ⌘K con la propuesta abierta: "Recordarme sobre…"
    await enRadar(page, async id => { await irA('scout'); scAbrirPropuesta(scPropuestas().find(x => x.id === id)); }, pid);
    await expect(page.locator('#scRec [data-accion="rec-abrir"]')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.keyboard.type('recordarme');
    await page.locator('#palLista [role="option"]', { hasText: 'Recordarme sobre…' }).first().click();
    await expect(dlg).toHaveAttribute('open', '');
    await dlg.locator('[data-rec-op="tres"]').click();
    await expect.poll(async () => (await misRecordatorios(`propuesta_id=eq.${pid}`)).length).toBe(1);
    const [rp] = await misRecordatorios(`propuesta_id=eq.${pid}`);
    expect(Date.parse(rp.para)).toBe(nueveCL(3).getTime());
    // Deshacer (una entrada): lo borra
    await aviso(page, 'Recordatorio creado').last().getByRole('button', { name: 'Deshacer' }).click();
    await expect.poll(async () => (await misRecordatorios(`propuesta_id=eq.${pid}`)).length).toBe(0);
    await expect(page.locator(`#scRec [data-rec-linea="${rp.id}"]`)).toHaveCount(0);
    expect(errores).toEqual([]);
  } finally {
    await escribirBase(`campanas?id=eq.${q(cod)}`, { rol: 'admin', metodo: 'DELETE' });
    await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' });
  }
});

test('89.5 · A 390 px el diálogo sale abajo y no se sale de la pantalla; en A no hay "Recordarme"', async ({ page }) => {
  const p = await unCreador();
  await page.setViewportSize({ width: 390, height: 844 });
  await enB(page);
  const errores = await abrirRadar(page);
  await abrirFicha(page, p.id);
  await page.locator('#ficha [data-accion="rec-abrir"]').click();
  const dlg = page.locator('#recDlg');
  await expect(dlg).toHaveAttribute('open', '');
  const caja = await dlg.boundingBox();
  expect(caja.x).toBeGreaterThanOrEqual(0);
  expect(caja.x + caja.width).toBeLessThanOrEqual(390);
  expect(caja.y + caja.height).toBeGreaterThan(700);
  const op = await dlg.locator('[data-rec-op="manana"]').boundingBox();
  expect(op.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await expect(dlg).not.toHaveAttribute('open', '');
  await expect(page.locator('#ficha [data-accion="rec-abrir"]')).toBeFocused();
  expect(errores).toEqual([]);
});

test('89.5b · En A (build de pruebas) la ficha no tiene "Recordarme" y la H no hace nada', async ({ page }) => {
  const p = await unCreador();
  const errores = await abrirRadar(page);
  await abrirFicha(page, p.id);
  await expect(page.locator('#ficha [data-accion="rec-abrir"]')).toHaveCount(0);
  await page.keyboard.press('h');
  await expect(page.locator('#recDlg[open]')).toHaveCount(0);
  expect(errores).toEqual([]);
});
