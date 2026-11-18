// S88 · Mi día (solo en B; migración esperando_cliente).
//
//   * Lo de cada persona: con equipo y equipo2 a cargo de la misma campaña y un creador asignado a equipo2, la pieza
//     vencida de ese creador sale solo en el día de equipo2; un paso sin responsable, en los dos.
//   * Hecho desde Mi día (con Deshacer) y "¿Qué sigue?" (crea el próximo paso con fecha; Deshacer lo borra); mover la
//     fecha de una pieza la saca de Vencido.
//   * Un admin ve el día de otra persona ("Ver el día de").
//   * La entrada de la barra con el número de vencidos, la línea del Home, ⌘K, el celular (390 px), Ajustes (los tres
//     días, solo en B) y esperando_cliente (las propuestas enviadas sin respuesta). A no cambia.
// Todo sintético: campañas y propuestas con un nombre único por corrida que se borran al final; en la base se miran ids,
// fechas y marcas, nunca datos de contacto.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase, asignar, idDe } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const q = s => encodeURIComponent(s);
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const item = (page, id) => page.locator(`#mdCuerpo [data-md-item="${id}"]`);
const grupo = (page, g) => page.locator(`#mdCuerpo .md-g-${g}`);
const aviso = (page, texto) => page.locator('#avisos .aviso-b', { hasText: texto });

/**
 * Una campaña del Radar creada por `equipo` (y equipo2 a cargo) con 2 creadores del seed que aceptaron: el primero sin
 * responsable y el segundo asignado a `asignadoA` (si se pide). Cada uno con un Reel comprometido vencido hace 2 días,
 * y la campaña con un paso sin responsable vencido hace 3.
 */
const crearCampana = async ({ asignadoA = null, conEquipo2 = true } = {}) => {
  const suf = SUF();
  const cod = `e2e88-${suf}`, nombre = `Mi día S88 ${suf}`;
  const c = await escribirBase('campanas', { cuerpo: { id: cod, nombre, tipo: 'campana', origen: 'radar',
    cliente: `Marca S88 ${suf}`, desde: iso(-20), hasta: iso(20), extra: { plataformas: ['INSTA'], formatos: ['Reel'] } } });
  expect(c.status).toBe(201);
  if (conEquipo2) await asignar({ campana_id: cod }, 'equipo2', { por: 'equipo' });
  const gente = (await leerBase('personas?select=id&id=like.*sintetica_*&order=id&limit=2')).map(p => p.id);
  expect(gente).toHaveLength(2);
  const r = await escribirBase('campana_creadores', { cuerpo: gente.map((pid, i) => ({ campana_id: cod, persona_id: pid,
    piezas: 1, activado: false, publico: false, extra: { estado: 'acepto', piezas_por_formato: { Reel: 1 } },
    ...(i === 1 && asignadoA ? { responsable: idDe(asignadoA) } : {}) })) });
  expect(r.status).toBe(201);
  const plan = await escribirBase('piezas_plan', { cuerpo: gente.map((pid, i) => ({ campana_id: cod, persona_id: pid, red: 'INSTA',
    formato: 'Reel', fecha: iso(-2), orden: i })) });
  expect(plan.status).toBe(201);
  const paso = await escribirBase('campana_pasos', { cuerpo: { campana_id: cod, paso: `Mandar el brief ${suf}`, vence: iso(-3) } });
  expect(paso.status).toBe(201);
  const piezaDe = pid => plan.filas.find(f => f.persona_id === pid).id;
  return { cod, nombre, suf, gente, paso: paso.filas[0], piezas: gente.map(piezaDe) };
};
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { rol: 'admin', metodo: 'DELETE' });

const abrirMiDia = async (page, rol = 'equipo') => {
  await enB(page);
  const errores = await abrirRadar(page, { rol });
  await enRadar(page, () => duracionAvisos(60000));
  await page.locator('#navMiDia').click();
  await expect(page.locator('#vMiDia')).toBeVisible();
  await expect(page.locator('#mdCuerpo .md-grupo').first()).toBeVisible();
  return errores;
};

test('88.1 · La pieza vencida de un creador asignado a equipo2 sale solo en su día; el paso sin responsable, en los dos',
  async ({ browser }) => {
  const c = await crearCampana({ asignadoA: 'equipo2' });
  const p1 = await browser.newPage(), p2 = await browser.newPage();
  try {
    const e1 = await abrirMiDia(p1, 'equipo');
    const e2 = await abrirMiDia(p2, 'equipo2');
    // equipo: el paso y la pieza del creador sin responsable; no la del asignado a equipo2
    await expect(grupo(p1, 'vencido').locator(`[data-md-item="paso:${c.paso.id}"]`)).toBeVisible();
    await expect(grupo(p1, 'vencido').locator(`[data-md-item="pieza:${c.piezas[0]}"]`)).toBeVisible();
    await expect(item(p1, `pieza:${c.piezas[1]}`)).toHaveCount(0);
    // equipo2: el paso, la pieza del creador sin responsable (la campaña también es suya) y la de su creador
    await expect(grupo(p2, 'vencido').locator(`[data-md-item="paso:${c.paso.id}"]`)).toBeVisible();
    await expect(grupo(p2, 'vencido').locator(`[data-md-item="pieza:${c.piezas[1]}"]`)).toBeVisible();
    await expect(grupo(p2, 'vencido').locator(`[data-md-item="pieza:${c.piezas[0]}"]`)).toBeVisible();
    // lo mismo dice la lógica (itemsDe), sin la pantalla
    const ids = await enRadar(p1, () => itemsDe().vencido.map(x => x.id));
    expect(ids).toContain(`paso:${c.paso.id}`);
    expect(ids).not.toContain(`pieza:${c.piezas[1]}`);
    expect([...e1, ...e2]).toEqual([]);
  } finally { await p1.close(); await p2.close(); await borrarCampana(c.cod); }
});

test('88.2 · Hecho desde Mi día con Deshacer, "¿Qué sigue?" con Deshacer y mover la fecha de una pieza la saca de Vencido',
  async ({ page }) => {
  const c = await crearCampana({ conEquipo2: false });
  try {
    const errores = await abrirMiDia(page);
    const pasoId = c.paso.id;
    // Hecho: sale de Vencido, se guarda con su firma y ofrece "¿Qué sigue?" con el foco en el campo
    await item(page, `paso:${pasoId}`).locator('[data-accion="md-hecho"]').click();
    await expect(item(page, `paso:${pasoId}`)).toHaveCount(0);
    await expect(page.locator('#mdSigue')).toBeVisible();
    await expect(page.locator('#mdSiguePaso')).toBeFocused();
    await expect.poll(async () => (await leerBase(`campana_pasos?select=hecho_at&id=eq.${pasoId}`))[0].hecho_at).not.toBeNull();
    // Deshacer (el del aviso): vuelve a pendiente y a Vencido
    await aviso(page, 'Tarea marcada').getByRole('button', { name: 'Deshacer' }).click();
    await expect.poll(async () => (await leerBase(`campana_pasos?select=hecho_at&id=eq.${pasoId}`))[0].hecho_at).toBeNull();
    await expect(grupo(page, 'vencido').locator(`[data-md-item="paso:${pasoId}"]`)).toBeVisible();

    // otra vez Hecho, y ahora sí el próximo paso, para mañana (la fecha que propone)
    await item(page, `paso:${pasoId}`).locator('[data-accion="md-hecho"]').click();
    await expect(page.locator('#mdSiguePaso')).toBeFocused();
    const proximo = `Revisar el borrador ${c.suf}`;
    await page.fill('#mdSiguePaso', proximo);
    await page.locator('#mdSigue button[type="submit"]').click();
    await expect(page.locator('#mdSigue')).toHaveCount(0);
    await expect.poll(async () => (await leerBase(`campana_pasos?select=id,vence&campana_id=eq.${q(c.cod)}&paso=eq.${q(proximo)}`)).length).toBe(1);
    const [nuevo] = await leerBase(`campana_pasos?select=id,vence&campana_id=eq.${q(c.cod)}&paso=eq.${q(proximo)}`);
    expect(nuevo.vence).toBe(iso(1));
    await expect(grupo(page, 'proximos').locator(`[data-md-item="paso:${nuevo.id}"]`)).toBeVisible();
    // Deshacer lo borra (una sola entrada del historial)
    expect(await enRadar(page, () => entradasDeshacer().map(e => e.que))).toContain(`paso «${proximo}» agregado`);
    await aviso(page, 'Paso agregado').getByRole('button', { name: 'Deshacer' }).click();
    await expect.poll(async () => (await leerBase(`campana_pasos?select=id&id=eq.${nuevo.id}`)).length).toBe(0);
    await expect(item(page, `paso:${nuevo.id}`)).toHaveCount(0);

    // Mover la fecha de la pieza: pasa de Vencido a Próximos y el número de la barra baja
    const pieza = c.piezas[0];
    const antes = Number(await page.locator('#navMiDia .cuenta [aria-hidden]').textContent());
    await item(page, `pieza:${pieza}`).locator('[data-accion="md-mover"]').click();
    await expect(page.locator(`[data-md-fecha="${pieza}"]`)).toBeFocused();
    await page.locator(`[data-md-fecha="${pieza}"]`).fill(iso(3));
    await expect(grupo(page, 'proximos').locator(`[data-md-item="pieza:${pieza}"]`)).toBeVisible();
    await expect.poll(async () => (await leerBase(`piezas_plan?select=fecha&id=eq.${pieza}`))[0].fecha).toBe(iso(3));
    const despues = await page.locator('#navMiDia .cuenta').isVisible()
      ? Number(await page.locator('#navMiDia .cuenta [aria-hidden]').textContent()) : 0;
    expect(despues).toBe(antes - 1);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(c.cod); }
});

test('88.3 · Un admin ve el día de otra persona con "Ver el día de"', async ({ page }) => {
  const c = await crearCampana({ asignadoA: 'equipo2' });
  try {
    const errores = await abrirMiDia(page, 'admin');
    // el admin no está a cargo: su propio día no trae la pieza de equipo2
    await expect(item(page, `pieza:${c.piezas[1]}`)).toHaveCount(0);
    await expect(page.locator('#mdQuienSel option')).not.toHaveCount(1);
    await page.selectOption('#mdQuienSel', idDe('equipo2'));
    await expect(grupo(page, 'vencido').locator(`[data-md-item="pieza:${c.piezas[1]}"]`)).toBeVisible();
    await expect(grupo(page, 'vencido').locator(`[data-md-item="paso:${c.paso.id}"]`)).toBeVisible();
    await expect(page.locator('#mdSub')).toContainText('Lo que le toca a');
    // vuelve a su propio día
    await page.selectOption('#mdQuienSel', '');
    await expect(item(page, `pieza:${c.piezas[1]}`)).toHaveCount(0);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(c.cod); }
});

test('88.4 · A 390 px: Mi día está en la barra de abajo con su número y se usa sin salirse de la pantalla', async ({ page }) => {
  const c = await crearCampana({ conEquipo2: false });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    const errores = await abrirMiDia(page);
    await expect(page.locator('#navMiDia .cuenta')).toBeVisible();
    await expect(page.locator('#navMiDia')).toHaveAttribute('aria-current', 'page');
    const hecho = item(page, `paso:${c.paso.id}`).locator('[data-accion="md-hecho"]');
    await expect(hecho).toBeVisible();
    const caja = await hecho.boundingBox();
    expect(caja.height).toBeGreaterThanOrEqual(30);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(errores).toEqual([]);
  } finally { await borrarCampana(c.cod); }
});

test('88.5 · La línea del Home y ⌘K llevan a Mi día; el lector de pantalla oye "N vencidos"; en A no existe', async ({ page }) => {
  const c = await crearCampana({ conEquipo2: false });
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    const linea = page.locator('#hAlertas .hal-midia');
    await expect(linea).toContainText(/^Mi día: \d+ vencidos?/);
    await expect(page.locator('#navMiDia .cuenta .md-sr')).toHaveText(/^\d+ vencidos?$/);
    await linea.click();
    await expect(page.locator('#vMiDia')).toBeVisible();
    await enRadar(page, () => irA('home'));
    await page.keyboard.press('Control+k');
    await expect(page.locator('#paleta')).toHaveAttribute('open', '');
    await page.keyboard.type('mi dia');
    await expect(page.locator('#palLista [role="option"]', { hasText: 'Mi día' }).first()).toBeVisible();
    await page.locator('#palLista [role="option"]', { hasText: 'Mi día' }).first().click();
    await expect(page.locator('#vMiDia')).toBeVisible();
    expect(errores).toEqual([]);
  } finally { await borrarCampana(c.cod); }
});

test('88.5b · En A (build de pruebas) no hay Mi día: ni en la barra ni en Ajustes, y irA lo manda al Home', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });
  await expect(page.locator('#navMiDia')).toBeHidden();
  await enRadar(page, () => irA('midia'));
  await expect(page.locator('#vHome')).toBeVisible();
  await expect(page.locator('#vMiDia')).toBeHidden();
  await enRadar(page, () => irA('cfg'));
  await expect(page.locator('#cfgSalida [data-cfg="er_tope"]')).toBeVisible();
  await expect(page.locator('#cfgSalida [data-cfg^="dias_"]')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('88.6 · En B, Ajustes trae los tres días de Mi día (sin guardar: config_equipo es compartida)', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, () => irA('cfg'));
  for (const [k, v] of [['dias_sin_respuesta', '3'], ['dias_entrega', '5'], ['dias_publicar', '7']]) {
    await expect(page.locator(`#cfg_${k}`)).toBeVisible();
    expect(await enRadar(page, x => CFG_DEF[x], k)).toBe(Number(v));
  }
  await expect(page.locator('label[for="cfg_dias_entrega"]')).toContainText('Mi día');
  expect(errores).toEqual([]);
});

test('88.7 · Esperando a otros: una propuesta enviada con su lista y sin respuesta (esperando_cliente al abrir)', async ({ page }) => {
  const suf = SUF();
  const prop = await escribirBase('propuestas', { cuerpo: { nombre: `Espera S88 ${suf}`, estado: 'enviada' } });
  expect(prop.status).toBe(201);
  const id = prop.filas[0].id;
  try {
    const enlace = await escribirBase('rpc/crear_enlace_publico', { cuerpo: { p_tipo: 'lista', p_propuesta_id: id } });
    expect(enlace.status).toBe(200);
    const pedidos = [];
    page.on('request', r => { if (r.url().includes('/rest/v1/rpc/esperando_cliente')) pedidos.push(r.method()); });
    const errores = await abrirMiDia(page);
    await expect.poll(() => pedidos.length).toBeGreaterThan(0);
    const filas = await enRadar(page, () => leerEsperando());
    expect(filas.find(f => String(f.propuesta_id) === String(id))).toMatchObject({ ultima_respuesta: null, confirmada: false });
    // recién enviada: con 3 días de espera todavía no sale; con 0 (solo en memoria, sin guardar Ajustes), sí
    await expect(item(page, `propuesta:${id}`)).toHaveCount(0);
    await enRadar(page, () => { CFG.dias_sin_respuesta = 0; document.dispatchEvent(new CustomEvent('radar:plan')); });
    await expect(grupo(page, 'esperando').locator(`[data-md-item="propuesta:${id}"]`)).toContainText('Enviada hoy, sin respuesta');
    await expect(item(page, `propuesta:${id}`).locator('[data-accion="md-prop"]')).toBeVisible();
    expect(errores).toEqual([]);
  } finally {
    await escribirBase(`propuestas?id=eq.${id}`, { rol: 'admin', metodo: 'DELETE' });
  }
});
