// S81 · Responsables de campañas y propuestas (solo en B; docs/slices/S81-responsables.md).
//
//   * Quién ve qué, en la base: lo que crea un miembro equipo no lo ve ni lo edita otro equipo, hasta que quien lo
//     creó (o un admin) lo deja como responsable. El admin ve todo. Las importadas las siguen viendo todos.
//   * El selector "Responsables" de la vista de campaña y de Scouting: quien la creó agrega y quita; el asignado solo
//     ve la lista.
//   * Para el asignado: aviso en vivo "Te asignaron a «X»" y la marca "Te asignaron" en Tus campañas (Home).
//   * La vista Equipo, solo admin: por persona, lo que tiene a cargo.
//   * El enlace público que creó otra persona: el responsable no ve "Renovar" ni "Revocar" (81.7).
// Tres sesiones: `equipo` (crea), `equipo2` (ajeno / asignado) y `admin`. Todo sintético, con nombre único por
// corrida, y se borra al final. Sin datos de creadores.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase, asignar, idDe } from './sesiones.mjs';

const q = encodeURIComponent;
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const unico = () => `S81 ${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

const abrirComo = async (browser, rol) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await enB(page);
  const errores = await abrirRadar(page, { rol });
  return { contexto, page, errores };
};
const suscrita = page => expect.poll(() => enRadar(page, () => suscripcionVivo()), { timeout: 15000 }).toBe('suscrito');
const tieneCampana = (page, nombre) => enRadar(page, n => todasCampanas().some(c => c.nombre === n), nombre);

/** Una campaña del Radar creada por un rol, por la Data API. */
const crearCampana = async (nombre, { rol = 'equipo', extra = {} } = {}) => {
  const r = await escribirBase('campanas', { rol, cuerpo: { nombre, tipo: 'campana', origen: 'radar', ...extra } });
  expect(r.status).toBe(201);
  return r.filas[0].id;
};
const crearPropuesta = async (nombre, { rol = 'equipo' } = {}) => {
  const r = await escribirBase('propuestas', { rol, cuerpo: { nombre, brief: { cli: nombre, camp: 'S81' }, seleccion: [] } });
  expect(r.status).toBe(201);
  return r.filas[0].id;
};
const borrarCampana = (id, rol = 'equipo') => escribirBase(`campanas?id=eq.${q(id)}`, { rol, metodo: 'DELETE' });
const borrarPropuesta = (id, rol = 'equipo') => escribirBase(`propuestas?id=eq.${id}`, { rol, metodo: 'DELETE' });
const responsablesDe = (filtro, rol = 'admin') => leerBase(`responsables?select=id,user_id,agregado_por&${filtro}`, { rol });

test('81.1 · en la base: lo de un equipo no lo ve ni lo edita otro equipo hasta que lo asignan; el admin ve todo', async () => {
  const nombre = unico();
  const cid = await crearCampana(nombre);
  const pid = await crearPropuesta(nombre);
  const yo = idDe('equipo'), otro = idDe('equipo2');

  // quien crea queda como responsable (lo pone la base)
  expect(await responsablesDe(`campana_id=eq.${q(cid)}`)).toEqual([expect.objectContaining({ user_id: yo, agregado_por: yo })]);
  expect(await responsablesDe(`propuesta_id=eq.${pid}`)).toEqual([expect.objectContaining({ user_id: yo })]);

  // el otro equipo: no las ve, no las edita, no les cuelga nada, no se asigna solo
  expect(await leerBase(`campanas?select=id&id=eq.${q(cid)}`, { rol: 'equipo2' })).toEqual([]);
  expect(await leerBase(`propuestas?select=id&id=eq.${pid}`, { rol: 'equipo2' })).toEqual([]);
  expect((await escribirBase(`campanas?id=eq.${q(cid)}`, { rol: 'equipo2', metodo: 'PATCH', cuerpo: { cliente: 'Pisada' } })).filas).toEqual([]);
  expect((await escribirBase(`propuestas?id=eq.${pid}`, { rol: 'equipo2', metodo: 'PATCH', cuerpo: { nombre: 'Pisada' } })).filas).toEqual([]);
  expect((await escribirBase('campana_pasos', { rol: 'equipo2', cuerpo: { campana_id: cid, paso: 'Paso ajeno' } })).status).toBe(403);
  expect((await escribirBase('responsables', { rol: 'equipo2', cuerpo: { campana_id: cid, user_id: otro } })).status).toBe(403);
  expect(await leerBase(`responsables?select=id&campana_id=eq.${q(cid)}`, { rol: 'equipo2' })).toEqual([]);
  // las importadas (el historial de los creadores) las sigue viendo
  expect(await leerBase('campanas?origen=eq.import', { rol: 'equipo2', contar: true })).toBeGreaterThan(0);

  // el admin ve todo
  expect(await leerBase(`campanas?select=id&id=eq.${q(cid)}`, { rol: 'admin' })).toHaveLength(1);
  expect(await leerBase(`propuestas?select=id&id=eq.${pid}`, { rol: 'admin' })).toHaveLength(1);

  // quien la creó lo asigna: ahora la ve y la edita; un responsable no cambia los responsables
  const fila = await asignar({ campana_id: cid }, 'equipo2', { por: 'equipo' });
  expect(fila.agregado_por).toBe(yo);
  expect(await leerBase(`campanas?select=id&id=eq.${q(cid)}`, { rol: 'equipo2' })).toHaveLength(1);
  expect((await escribirBase(`campanas?id=eq.${q(cid)}`, { rol: 'equipo2', metodo: 'PATCH', cuerpo: { cliente: 'Cliente S81' } })).filas).toHaveLength(1);
  expect((await escribirBase('campana_pasos', { rol: 'equipo2', cuerpo: { campana_id: cid, paso: 'Paso del asignado' } })).status).toBe(201);
  expect((await escribirBase(`responsables?id=eq.${fila.id}`, { rol: 'equipo2', metodo: 'DELETE' })).filas).toEqual([]);
  // …y la propuesta, donde no está, sigue sin verla
  expect(await leerBase(`propuestas?select=id&id=eq.${pid}`, { rol: 'equipo2' })).toEqual([]);

  // se lo quitan: deja de verla
  expect((await escribirBase(`responsables?id=eq.${fila.id}`, { rol: 'equipo', metodo: 'DELETE' })).filas).toHaveLength(1);
  expect(await leerBase(`campanas?select=id&id=eq.${q(cid)}`, { rol: 'equipo2' })).toEqual([]);

  await borrarCampana(cid);
  await borrarPropuesta(pid);
});

test('81.2 · en la vista de la campaña, quien la creó agrega y quita responsables con el selector', async ({ page }) => {
  const nombre = unico();
  const cid = await crearCampana(nombre);
  await enB(page);
  const errores = await abrirRadar(page);
  await enRadar(page, id => abrirCampanaVista(id), cid);

  const bloque = page.locator('#cvResp');
  await expect(bloque.locator('.resp-tit')).toHaveText('Responsables');
  const yo = bloque.locator(`.resp-chip[data-resp-user="${idDe('equipo')}"]`);
  await expect(yo).toContainText('Equipo Ficticio');
  await expect(yo.locator('.resp-creo')).toHaveText('la creó');

  // agregar: el selector trae al resto del equipo por su nombre
  await bloque.locator('[data-resp-agregar]').selectOption({ label: 'Equipo Dos Ficticio' });
  const otro = bloque.locator(`.resp-chip[data-resp-user="${idDe('equipo2')}"]`);
  await expect(otro).toContainText('Equipo Dos Ficticio');
  await enRadar(page, () => guardadosPendientes());
  expect((await responsablesDe(`campana_id=eq.${q(cid)}`)).map(f => f.user_id).sort()).toEqual([idDe('equipo'), idDe('equipo2')].sort());
  // ya no se ofrece a quien ya está
  await expect(bloque.locator('[data-resp-agregar] option', { hasText: 'Equipo Dos Ficticio' })).toHaveCount(0);

  // quitar: con aviso y Deshacer
  await otro.getByRole('button', { name: 'Quitar a Equipo Dos Ficticio de responsables' }).click();
  await expect(otro).toHaveCount(0);
  await expect(page.locator('#avisos')).toContainText('Equipo Dos Ficticio ya no es responsable');
  await enRadar(page, () => guardadosPendientes());
  expect((await responsablesDe(`campana_id=eq.${q(cid)}`)).map(f => f.user_id)).toEqual([idDe('equipo')]);

  expect(errores).toEqual([]);
  await borrarCampana(cid);
});

test('81.3 · al asignado le llega "Te asignaron a «X»", la ve en Tus campañas con su marca y no puede cambiar los responsables',
  async ({ browser }) => {
    const nombre = unico();
    const cid = await crearCampana(nombre, { extra: { desde: '2026-11-01', hasta: '2027-01-31' } });
    const asignado = await abrirComo(browser, 'equipo2');
    await suscrita(asignado.page);
    expect(await tieneCampana(asignado.page, nombre)).toBe(false);
    await asignado.page.evaluate(() => { window.__s81 = 'sin recargar'; });

    const fila = await asignar({ campana_id: cid }, 'equipo2', { por: 'equipo' });
    await expect.poll(() => enRadar(asignado.page, () => avisosRecientes()), { timeout: 15000 }).toContain(`Te asignaron a «${nombre}»`);
    await expect(asignado.page.locator('#avisos [data-aviso-clave="asignacion"]')).toContainText(`Te asignaron a «${nombre}»`);
    expect(await tieneCampana(asignado.page, nombre)).toBe(true);

    // Home: está en Tus campañas, con la marca
    const mia = asignado.page.locator('#hMias .hmia', { hasText: nombre });
    await expect(mia).toBeVisible();
    await expect(mia.locator('.asig')).toHaveText('Te asignaron');

    // su vista: ve quiénes están a cargo, sin selector ni botones de quitar
    await enRadar(asignado.page, id => abrirCampanaVista(id), cid);
    await expect(asignado.page.locator('#cvResp .resp-chip')).toHaveCount(2);
    await expect(asignado.page.locator('#cvResp [data-resp-agregar]')).toHaveCount(0);
    await expect(asignado.page.locator('#cvResp .resp-quitar')).toHaveCount(0);

    // se lo quitan: la campaña sale de su Radar, sin recargar
    await escribirBase(`responsables?id=eq.${fila.id}`, { rol: 'equipo', metodo: 'DELETE' });
    await expect.poll(() => tieneCampana(asignado.page, nombre), { timeout: 15000 }).toBe(false);
    expect(await asignado.page.evaluate(() => window.__s81)).toBe('sin recargar');

    expect(asignado.errores).toEqual([]);
    await asignado.contexto.close();
    await borrarCampana(cid);
  });

test('81.4 · en Scouting, la propuesta abierta muestra sus responsables y quien la creó agrega a otra persona', async ({ page }) => {
  const nombre = unico();
  const pid = await crearPropuesta(nombre);
  await enB(page);
  const errores = await abrirRadar(page);
  await enRadar(page, async id => { await irA('scout'); scAbrirPropuesta(scPropuestas().find(x => x.id === id)); }, pid);

  const bloque = page.locator('#scResp');
  await expect(bloque).toBeVisible();
  await expect(bloque.locator(`.resp-chip[data-resp-user="${idDe('equipo')}"]`)).toContainText('Equipo Ficticio');
  await bloque.locator('[data-resp-agregar]').selectOption({ label: 'Equipo Dos Ficticio' });
  await expect(bloque.locator(`.resp-chip[data-resp-user="${idDe('equipo2')}"]`)).toBeVisible();
  await enRadar(page, () => guardadosPendientes());
  expect(await leerBase(`propuestas?select=id&id=eq.${pid}`, { rol: 'equipo2' })).toHaveLength(1);

  // al limpiar (sin propuesta abierta) el bloque se va
  await page.click('#scLimpiar');
  await expect(bloque).toBeHidden();

  expect(errores).toEqual([]);
  await enRadar(page, () => scGuardarYa());
  await borrarPropuesta(pid);
});

test('81.5 · la vista Equipo es solo del admin: por persona, sus campañas activas, propuestas abiertas y tareas pendientes',
  async ({ browser }) => {
    const nombre = unico();
    const cid = await crearCampana(nombre, { extra: { desde: '2026-11-01', hasta: '2027-01-31' } });
    const pid = await crearPropuesta(nombre);
    const paso = `Tarea ${nombre}`;
    expect((await escribirBase('campana_pasos', { cuerpo: { campana_id: cid, paso, vence: '2026-01-15' } })).status).toBe(201);
    await asignar({ campana_id: cid }, 'equipo2', { por: 'equipo' });

    const admin = await abrirComo(browser, 'admin');
    await expect(admin.page.locator('#bSecciones [data-ir-b="equipo"]')).toBeVisible();
    await admin.page.click('#bSecciones [data-ir-b="equipo"]');
    await expect(admin.page.locator('#vEquipo')).toBeVisible();
    const creador = admin.page.locator(`#vEquipo [data-eq-persona="${idDe('equipo')}"]`);
    const asignado = admin.page.locator(`#vEquipo [data-eq-persona="${idDe('equipo2')}"]`);
    await expect(creador.locator('h2')).toHaveText('Equipo Ficticio');
    await expect(creador).toContainText(nombre);
    await expect(creador.locator('.eq-col', { hasText: 'Propuestas abiertas' })).toContainText(nombre);
    await expect(creador.locator('li.vencida')).toContainText(paso);
    await expect(asignado.locator('.eq-col', { hasText: 'Campañas activas' })).toContainText(nombre);
    await expect(asignado.locator('.eq-col', { hasText: 'Campañas activas' })).toContainText('asignada');
    // la propuesta no es del asignado
    await expect(asignado.locator('.eq-col', { hasText: 'Propuestas abiertas' })).not.toContainText(nombre);

    // cada cosa abre lo suyo
    await asignado.getByRole('button', { name: nombre }).first().click();
    await expect(admin.page.locator('#vCampana #cvTit')).toHaveText(nombre);
    // el admin, sin haberla creado, también cambia los responsables
    await expect(admin.page.locator('#cvResp [data-resp-agregar]')).toBeVisible();
    expect(admin.errores).toEqual([]);
    await admin.contexto.close();

    // un equipo no la tiene en la barra ni llega por irA: queda en el Home
    const equipo = await abrirComo(browser, 'equipo');
    await expect(equipo.page.locator('#bSecciones [data-ir-b="equipo"]')).toBeHidden();
    await enRadar(equipo.page, () => irA('equipo'));
    await expect(equipo.page.locator('#vEquipo')).toBeHidden();
    await expect(equipo.page.locator('#vHome')).toBeVisible();
    expect(equipo.errores).toEqual([]);
    await equipo.contexto.close();

    await borrarCampana(cid);
    await borrarPropuesta(pid);
  });

test('81.6 · en A no hay bloque de responsables ni vista Equipo', async ({ page }) => {
  const nombre = unico();
  const pid = await crearPropuesta(nombre, { rol: 'admin' });
  const errores = await abrirRadar(page, { rol: 'admin' });   // abrirRadar deja A si el test no pidió B
  await enRadar(page, async id => { await irA('scout'); scAbrirPropuesta(scPropuestas().find(x => x.id === id)); }, pid);
  await expect(page.locator('#scResp')).toBeHidden();
  await enRadar(page, () => irA('equipo'));
  await expect(page.locator('#vEquipo')).toBeHidden();
  expect(errores).toEqual([]);
  await enRadar(page, () => scGuardarYa());
  await borrarPropuesta(pid, 'admin');
});

// 2026-11-18: la base deja renovar y revocar un enlace público solo a quien lo creó o a un admin. El responsable
// asignado ve el enlace de la lista que creó otra persona, sin "Renovar" ni "Revocar" (la base se lo rechazaría), y
// una nota dice quién lo creó y quién puede.
test('81.7 · el responsable ve el enlace de la lista que creó otra persona sin "Renovar" ni "Revocar", y quién puede',
  async ({ browser }) => {
    const nombre = unico();
    const pid = await crearPropuesta(nombre);
    // un enlace de la lista que vence en 2 días (se ofrecería "Renovar"), creado por `equipo`
    const r = await escribirBase('rpc/crear_enlace_publico', { cuerpo: { p_tipo: 'lista', p_propuesta_id: pid,
      p_expira_en: new Date(Date.now() + 2 * 86400000).toISOString() } });
    expect(r.status).toBe(200);
    const [enlace] = await leerBase(`enlaces_publicos?select=id,created_by&propuesta_id=eq.${pid}`);
    expect(enlace.created_by).toBe(idDe('equipo'));
    await asignar({ propuesta_id: pid }, 'equipo2', { por: 'equipo' });

    const asignado = await abrirComo(browser, 'equipo2');
    const page = asignado.page;
    await enRadar(page, async id => { await irA('scout'); scAbrirPropuesta(scPropuestas().find(x => x.id === id)); }, pid);
    // con la lista del equipo ya leída (el bloque Responsables dice los nombres), la nota puede decir quién lo creó
    await expect(page.locator(`#scResp .resp-chip[data-resp-user="${idDe('equipo')}"]`)).toContainText('Equipo Ficticio');

    const panel = page.locator('#scCliente');
    await panel.locator('[data-lc="compartir"]').click();
    const item = panel.locator(`#scClienteEnlace .ep-item[data-enlace-id="${enlace.id}"]`);
    await expect(item.locator('[data-vence-pronto]')).toHaveText('Vence pronto');
    await expect(item.locator('[data-enlace-otro]'))
      .toHaveText('Lo creó Equipo Ficticio: solo Equipo Ficticio o un admin puede renovarlo o desactivarlo.');
    await expect(item.locator('[data-accion="enlace-renovar"]')).toHaveCount(0);
    await expect(item.locator('[data-accion="enlace-revocar"]')).toHaveCount(0);
    await expect(panel.locator('.ep-error')).toHaveCount(0);

    expect(asignado.errores).toEqual([]);
    await asignado.contexto.close();
    await borrarPropuesta(pid);
  });
