// S47, cambios en vivo (solo en B): con Supabase Realtime, lo que cambia otro miembro en campañas, participaciones,
// tareas y propuestas aparece sin recargar, con un aviso discreto ("Alguien cambió la campaña X"). Si toca la
// propuesta que la persona tiene abierta, no se pisa: "Hay cambios nuevos de otra persona · Actualizar". En A no se
// abre ninguna suscripción.
// Desde S81 un miembro equipo solo recibe lo que ve: lo que creó o donde es responsable. Por eso acá el admin deja
// al equipo a cargo de lo que crea (y eso también llega en vivo: "Te asignaron a «X»").
// Dos páginas a la vez, con dos sesiones (equipo y admin), contra el Supabase local de la CI (con Realtime).
// Todo lo que se crea lleva un nombre único por corrida y se borra al final. Sin datos de creadores.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { escribirBase, leerBase, asignar } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const unico = () => `S47 ${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

// Una página por rol, cada una en su propio contexto (su propia sesión y su propio localStorage).
const abrirComo = async (browser, rol, { b = true } = {}) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  const sockets = [];
  page.on('websocket', ws => sockets.push(ws.url()));
  if (b) await enB(page);
  const errores = await abrirRadar(page, { rol });
  return { contexto, page, errores, sockets };
};
const suscrita = page => expect.poll(() => enRadar(page, () => suscripcionVivo()), { timeout: 15000 }).toBe('suscrito');
// Otros tests cambian la base al mismo tiempo: se mira la lista de avisos de esta página, no solo el último.
const avisoLlega = (page, texto) => expect.poll(() => enRadar(page, () => avisosRecientes()), { timeout: 15000 }).toContain(texto);
const tieneCampana = (page, nombre) => enRadar(page, n => todasCampanas().some(c => c.nombre === n), nombre);

test.describe.configure({ mode: 'serial' });

test('en B, lo que cambia una persona aparece en la otra sin recargar, con el aviso', async ({ browser }) => {
  const equipo = await abrirComo(browser, 'equipo');
  const admin = await abrirComo(browser, 'admin');
  await Promise.all([suscrita(equipo.page), suscrita(admin.page)]);
  // Una marca en la página: si sigue al final, no se recargó.
  await equipo.page.evaluate(() => { window.__s47 = 'sin recargar'; });
  await admin.page.evaluate(() => { window.__s47 = 'sin recargar'; });
  await enRadar(equipo.page, () => irA('camps'));

  // El admin crea una campaña: el equipo no la ve (S81) hasta que lo dejan a cargo; ahí aparece y lo dice.
  const nombre = unico();
  const r = await escribirBase('campanas', { rol: 'admin', cuerpo: { nombre, tipo: 'campana', origen: 'radar' } });
  expect(r.status).toBe(201);
  const id = r.filas[0].id;
  await asignar({ campana_id: id }, 'equipo');
  await expect.poll(() => tieneCampana(equipo.page, nombre), { timeout: 15000 }).toBe(true);
  await avisoLlega(equipo.page, `Te asignaron a «${nombre}»`);
  expect(await enRadar(equipo.page, () => document.querySelector('#vCamps:not(.oculto)') !== null)).toBe(true);

  // El equipo la cambia: el admin, que sí lee los nombres, ve quién fue.
  const nuevo = `${nombre} bis`;
  const u = await escribirBase(`campanas?id=eq.${encodeURIComponent(id)}`, { rol: 'equipo', metodo: 'PATCH', cuerpo: { nombre: nuevo } });
  expect(u.status).toBe(200);
  await expect.poll(() => tieneCampana(admin.page, nuevo), { timeout: 15000 }).toBe(true);
  await avisoLlega(admin.page, `Equipo Ficticio cambió la campaña «${nuevo}»`);
  // Lo propio no se avisa: ni el admin de la campaña que creó, ni el equipo del cambio que hizo.
  expect((await enRadar(admin.page, () => avisosRecientes())).some(t => t.includes(`la campaña «${nombre}»`))).toBe(false);
  expect((await enRadar(equipo.page, () => avisosRecientes())).some(t => t.includes(`cambió la campaña «${nuevo}»`))).toBe(false);

  // La participación de un creador (campana_creadores) también llega, sin nombrar al creador.
  const [{ id: persona }] = await leerBase('personas?select=id&origen=eq.import&order=id&limit=1');
  const cc = await escribirBase('campana_creadores', { rol: 'admin', cuerpo: { campana_id: id, persona_id: persona } });
  expect(cc.status).toBe(201);
  // El equipo no puede leer los nombres de los demás (RLS de miembros): dice "Alguien del equipo".
  await avisoLlega(equipo.page, `Alguien del equipo cambió los creadores de la campaña «${nuevo}»`);
  await expect(equipo.page.locator('#avisos [data-aviso-clave="vivo"]')).toBeVisible();
  await expect(equipo.page.locator('#avisos [data-aviso-clave="vivo"] .aviso-txt')).not.toBeEmpty();
  await expect(equipo.page.locator('#avisos [data-aviso-clave="vivo"] .aviso-accion')).toBeHidden();

  expect(await equipo.page.evaluate(() => window.__s47)).toBe('sin recargar');
  expect(await admin.page.evaluate(() => window.__s47)).toBe('sin recargar');

  // Al borrarla, sale de la otra página.
  await escribirBase(`campanas?id=eq.${encodeURIComponent(id)}`, { rol: 'admin', metodo: 'DELETE' });
  await expect.poll(() => tieneCampana(equipo.page, nuevo), { timeout: 15000 }).toBe(false);

  expect(equipo.errores).toEqual([]);
  expect(admin.errores).toEqual([]);
  await equipo.contexto.close();
  await admin.contexto.close();
});

test('en B, la propuesta abierta no se pisa: "Hay cambios nuevos de otra persona · Actualizar"', async ({ browser }) => {
  const equipo = await abrirComo(browser, 'equipo');
  await suscrita(equipo.page);
  const t0 = Date.now();
  equipo.page.on('request', rq => { if (/\/rest\/v1\/propuestas/.test(rq.url()) && rq.method() !== 'GET') console.log('DIAG req', Date.now() - t0, rq.method(), rq.url().replace(/^.*\/rest/, ''), rq.postData()); });
  equipo.page.on('response', rs => { if (/\/rest\/v1\/propuestas/.test(rs.url()) && rs.request().method() !== 'GET') rs.text().then(t => console.log('DIAG res', Date.now() - t0, rs.status(), t.slice(0, 400))); });
  equipo.page.on('console', m => console.log('DIAG console', m.type(), m.text().slice(0, 300)));
  const estado = async (et) => console.log('DIAG estado', et, Date.now() - t0, JSON.stringify(await enRadar(equipo.page, () => {
    const x = scActual();
    return { cli: $('scCli').value, x: x && { version: x.version, brief: x.brief, nombre: x.nombre, conf: x._conflicto },
      pend: vivoPendiente(), conflicto: $('scConflicto').textContent.trim().slice(0, 80), avisos: avisosRecientes().slice(-4),
      av: [...document.querySelectorAll('#avisos .aviso-b')].map(e => e.textContent.trim().slice(0, 60)) };
  })));

  const nombre = unico();
  const r = await escribirBase('propuestas', { rol: 'admin', cuerpo: { nombre, brief: { cli: 'Cliente uno', camp: nombre }, seleccion: [] } });
  expect(r.status).toBe(201);
  const id = r.filas[0].id;
  await asignar({ propuesta_id: id }, 'equipo');   // S81: sin estar a cargo, el equipo no la vería
  await expect.poll(() => enRadar(equipo.page, i => scPropuestas().some(x => x.id === i), id), { timeout: 15000 }).toBe(true);

  // El equipo la abre en Scouting.
  await enRadar(equipo.page, async i => { await irA('scout'); scAbrirPropuesta(scPropuestas().find(x => x.id === i)); }, id);
  await expect(equipo.page.locator('#scCli')).toHaveValue('Cliente uno');
  await estado('abierta');

  // El admin la cambia mientras está abierta: el formulario no cambia y se ofrece "Actualizar".
  const u = await escribirBase(`propuestas?id=eq.${id}`, { rol: 'admin', metodo: 'PATCH', cuerpo: { brief: { cli: 'Cliente dos', camp: nombre } } });
  expect(u.status).toBe(200);
  await expect(equipo.page.locator('#avisos [data-aviso-clave="vivo"] .aviso-txt')).toHaveText('Hay cambios nuevos de otra persona');
  await expect(equipo.page.locator('#avisos [data-aviso-clave="vivo"] .aviso-accion')).toBeVisible();
  expect(await enRadar(equipo.page, () => vivoPendiente())).toBe(true);
  await expect(equipo.page.locator('#scCli')).toHaveValue('Cliente uno');
  await estado('pisada');

  // "Actualizar" trae lo de la otra persona.
  await equipo.page.locator('#avisos [data-aviso-clave="vivo"] .aviso-accion').click();
  for (const ms of [0, 300, 1500, 4000]) { await equipo.page.waitForTimeout(ms); await estado('tras-actualizar+' + ms); }
  console.log('DIAG base', JSON.stringify(await leerBase(`propuestas?select=version,brief,nombre,updated_by&id=eq.${id}`, { rol: 'admin' })));
  await expect(equipo.page.locator('#scCli')).toHaveValue('Cliente dos');
  await expect(equipo.page.locator('#avisos [data-aviso-clave="vivo"]')).toBeHidden();
  expect(await enRadar(equipo.page, () => vivoPendiente())).toBe(false);

  await escribirBase(`propuestas?id=eq.${id}`, { rol: 'admin', metodo: 'DELETE' });
  expect(equipo.errores).toEqual([]);
  await equipo.contexto.close();
});

// 2026-11-17: un cambio ajeno ya no rearma las personas ni repinta lo que no lo muestra. Creadores no muestra
// participaciones: la grilla se queda con los mismos nodos (y el lugar). La vista de la campaña sí: se repinta con lo
// nuevo. Los datos quedan al día igual.
test('en B, un cambio ajeno solo repinta la vista que lo muestra', async ({ browser }) => {
  const admin = await abrirComo(browser, 'admin');
  await suscrita(admin.page);
  const nombre = unico();
  const r = await escribirBase('campanas', { rol: 'admin', cuerpo: { nombre, tipo: 'campana', origen: 'radar' } });
  expect(r.status).toBe(201);
  const id = r.filas[0].id;
  await asignar({ campana_id: id }, 'equipo');
  const [{ id: persona }] = await leerBase('personas?select=id&origen=eq.import&order=id&limit=1');
  const enHist = () => enRadar(admin.page, (pid, cid) => P.some(p => (p.ids || [p.id]).includes(pid)
    && (p.hist || []).some(h => h.cid === cid && (h.estado || 'invitado') === (window.__s47estado || 'invitado'))), persona, id);

  // Creadores a la vista, un poco más abajo: cada carta lleva una marca que se perdería si se reemplazara.
  await enRadar(admin.page, () => irA('busca'));
  await expect(admin.page.locator('#grid .item').first()).toBeVisible();
  await admin.page.evaluate(() => {
    document.querySelectorAll('#grid .item').forEach(n => { n.__s47 = 'mismo nodo'; });
    window.scrollTo({ top: 300, behavior: 'instant' });
  });
  const lugar = await admin.page.evaluate(() => window.scrollY);

  // El equipo suma un creador a la campaña: llega el aviso, los datos quedan al día y la grilla no se toca.
  const cc = await escribirBase('campana_creadores', { rol: 'equipo', cuerpo: { campana_id: id, persona_id: persona } });
  expect(cc.status).toBe(201);
  await avisoLlega(admin.page, `Equipo Ficticio cambió los creadores de la campaña «${nombre}»`);
  await expect.poll(enHist, { timeout: 15000 }).toBe(true);
  expect(await admin.page.evaluate(() => [...document.querySelectorAll('#grid .item')].every(n => n.__s47 === 'mismo nodo')))
    .toBe(true);
  expect(await admin.page.evaluate(() => window.scrollY)).toBe(lugar);

  // La campaña a la vista sí se repinta con el estado nuevo.
  await enRadar(admin.page, i => abrirCampanaVista(i), id);
  const estado = admin.page.locator(`#vCampana select[data-estado="${persona}"]`);
  await expect(estado).toHaveValue('invitado');
  const e = await escribirBase('rpc/guardar_estado_creador', { rol: 'equipo',
    cuerpo: { p_campana_id: id, p_persona_ids: [persona], p_estado: 'acepto' } });
  expect(e.status).toBe(200);
  await expect(estado).toHaveValue('acepto', { timeout: 15000 });
  await admin.page.evaluate(() => { window.__s47estado = 'acepto'; });
  expect(await enHist()).toBe(true);

  await escribirBase(`campanas?id=eq.${encodeURIComponent(id)}`, { rol: 'admin', metodo: 'DELETE' });
  expect(admin.errores).toEqual([]);
  await admin.contexto.close();
});

test('en A no se abre ninguna suscripción ni llega nada', async ({ browser }) => {
  const equipo = await abrirComo(browser, 'equipo', { b: false });
  const nombre = unico();
  const r = await escribirBase('campanas', { rol: 'admin', cuerpo: { nombre, tipo: 'campana', origen: 'radar' } });
  expect(r.status).toBe(201);
  await equipo.page.waitForTimeout(2000);
  expect(await enRadar(equipo.page, () => suscripcionVivo())).toBe('cerrado');
  expect(equipo.sockets.filter(u => /realtime/.test(u))).toEqual([]);
  expect(await tieneCampana(equipo.page, nombre)).toBe(false);
  await expect(equipo.page.locator('#avisos [data-aviso-clave="vivo"]')).toBeHidden();

  await escribirBase(`campanas?id=eq.${encodeURIComponent(r.filas[0].id)}`, { rol: 'admin', metodo: 'DELETE' });
  expect(equipo.errores).toEqual([]);
  await equipo.contexto.close();
});
