// S77 · Páginas públicas más acotadas (docs/slices/S77-paginas-publicas-acotadas.md, PRD v4 §6, H-seg 7).
//
//   * "Copiar enlace" (B): la lista y el reporte eligen 7, 14, 30 o 90 días (14 marcado); el reporte nace con 200
//     usos; el formulario no tiene selector (vence con la campaña).
//   * "Vence pronto": un enlace activo de lista o reporte con menos de 3 días lo dice, con "Renovar", que corre la
//     fecha del mismo enlace (renovar_enlace): el link sigue sirviendo y el cliente conserva sus respuestas. El
//     formulario no lo muestra (vence con la campaña) y solo quien lo creó o un admin renueva.
//   * La base: recargar el reporte dentro de 30 s no cuenta otra visita; la lista acepta 60 respuestas por minuto y
//     la 61 lanza demasiadas_respuestas, y la página dice "Vas muy rápido: espera un momento".
// Todo sintético: lo que se crea lleva un nombre único por corrida y se borra al final (los enlaces caen en cascada).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna } from './radar.mjs';
import { escribirBase, leerBase, sesionDe, supabaseLocal } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DIA = 86400000;

const crearPropuesta = async () => {
  const { status, filas } = await escribirBase('propuestas', { cuerpo: {
    nombre: `Prueba S77 ${SUF()}`, estado: 'enviada', seleccion: ['ig:sintetica_01', 'ig:sintetica_02'],
    brief: { cli: 'Cliente Ficticio S77' } } });
  expect(status).toBe(201);
  return filas[0].id;
};
const crearCampana = async () => {
  const id = `s77-${SUF()}`;
  const r = await escribirBase('campanas', { cuerpo: { id, nombre: `Campaña S77 ${id}`, tipo: 'campana', origen: 'radar' } });
  expect(r.status).toBe(201);
  return id;
};
const q = s => encodeURIComponent(s);

// Una RPC por la Data API: con la sesión del equipo (crear) o sin sesión (anon, como la página pública).
const rpc = async (nombre, cuerpo, { rol = null } = {}) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/rest/v1/rpc/${nombre}`, { method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json',
      ...(rol ? { Authorization: `Bearer ${sesionDe(rol).access_token}` } : {}) },
    body: JSON.stringify(cuerpo) });
};
const crearEnlaceApi = async (cuerpo, rol = 'equipo') => {
  const r = await rpc('crear_enlace_publico', cuerpo, { rol });
  expect(r.status).toBe(200);
  return r.json();
};

// Monta "Copiar enlace" en un contenedor de prueba dentro del Radar (como s53).
const montarComponente = (page, recurso) => enRadar(page, (r) => {
  document.querySelector('#pruebaEnlace')?.remove();
  const d = document.createElement('div');
  d.id = 'pruebaEnlace';
  d.style.cssText = 'position:fixed;top:12px;left:12px;width:440px;z-index:9999';
  document.body.append(d);
  return montarEnlacePublico(d, r);
}, recurso);

const diasHasta = iso => Math.round((Date.parse(iso) - Date.now()) / DIA);

test('77.2 · lista: el selector trae 7, 14, 30 y 90 días con 14 marcado, y el enlace dura lo elegido', async ({ page }) => {
  const pid = await crearPropuesta();
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await montarComponente(page, { tipo: 'lista', propuestaId: pid });
    const comp = page.locator('#pruebaEnlace');
    const sel = comp.locator('[data-enlace-dias]');
    await expect(sel).toHaveValue('14');
    expect(await sel.locator('option').evaluateAll(os => os.map(o => o.value))).toEqual(['7', '14', '30', '90']);
    await expect(comp.locator('.ep-nota')).toContainText('Vence a los 14 días');

    // antes de crear, cambiar los días cambia la nota y el selector no pierde el foco (con teclado, la flecha sigue
    // cambiando los días); se vuelve a 14
    await sel.selectOption('30');
    await expect(comp.locator('.ep-nota')).toContainText('Vence a los 30 días');
    await expect(sel).toBeFocused();
    await sel.selectOption('14');
    await expect(comp.locator('.ep-nota')).toContainText('Vence a los 14 días');

    // 14 días, el que viene marcado
    await comp.locator('[data-accion="enlace-crear"]').click();
    await expect(comp.locator('[data-enlace-nuevo]')).toContainText('Vence en 14 días');

    // eligiendo 7 con el link recién creado a la vista: el componente no se repinta (el link se muestra una sola vez),
    // así que la nota sigue diciendo cuándo vence ESE link, y el selector conserva el foco. "Crear otro" usa los 7.
    await sel.focus();
    await sel.selectOption('7');
    await expect(comp.locator('[data-enlace-nuevo] .ep-nota')).toContainText('Vence en 14 días');
    await expect(sel).toBeFocused();
    await comp.locator('[data-accion="enlace-crear"]').click();
    await expect(comp.locator('[data-enlace-nuevo]')).toContainText('Vence en 7 días');
    await expect(comp.locator('.ep-item')).toHaveCount(2);

    const filas = await leerBase(`enlaces_publicos?select=expira_en,max_usos&propuesta_id=eq.${pid}&order=id`);
    expect(filas.map(f => diasHasta(f.expira_en))).toEqual([14, 7]);
    expect(filas.map(f => f.max_usos)).toEqual([null, null]);
    expect(errores).toEqual([]);
  } finally { await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' }); }
});

test('77.2 · reporte: 90 días si se eligen y nace con 200 usos', async ({ page }) => {
  const cod = await crearCampana();
  try {
    await enB(page);
    const errores = await abrirRadar(page);
    await montarComponente(page, { tipo: 'reporte', campanaId: cod });
    const comp = page.locator('#pruebaEnlace');
    await comp.locator('[data-enlace-dias]').selectOption('90');
    await comp.locator('[data-accion="enlace-crear"]').click();
    await expect(comp.locator('[data-enlace-nuevo]')).toContainText('Vence en 90 días');
    const [fila] = await leerBase(`enlaces_publicos?select=expira_en,max_usos&campana_id=eq.${q(cod)}`);
    expect(diasHasta(fila.expira_en)).toBe(90);
    expect(fila.max_usos).toBe(200);
    expect(errores).toEqual([]);
  } finally { await escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' }); }
});

test('77.2 · el formulario no tiene selector: vence con la campaña', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const vence = new Date(Date.now() + 20 * DIA).toISOString();
  await montarComponente(page, { tipo: 'formulario', campanaId: 'x', personaId: 'y', expiraEn: vence, maxUsos: 3 });
  const comp = page.locator('#pruebaEnlace');
  await expect(comp.locator('.ep-tit')).toHaveText('Enlace para compartir');
  await expect(comp.locator('[data-enlace-dias]')).toHaveCount(0);
  await expect(comp.locator('.ep-nota')).toContainText('Vence el');
  expect(errores).toEqual([]);
});

test('77.3 · un enlace con menos de 3 días dice "Vence pronto"; "Renovar" corre la fecha del mismo enlace y el cliente conserva sus respuestas', async ({ page }) => {
  const pid = await crearPropuesta();
  try {
    const viejo = await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid,
      p_expira_en: new Date(Date.now() + 2 * DIA).toISOString() });
    await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid });   // uno de 14 días: no está "pronto"
    // el cliente ya respondió por el enlace que vence pronto
    const resp = await rpc('responder_lista', { p_token: viejo.token, p_persona_id: 'ig:sintetica_01', p_decision: 'si', p_comentario: 'antes de renovar' });
    expect(resp.status).toBe(200);

    await enB(page);
    const errores = await abrirRadar(page);
    await montarComponente(page, { tipo: 'lista', propuestaId: pid });
    const comp = page.locator('#pruebaEnlace');
    await expect(comp.locator('.ep-item')).toHaveCount(2);
    const item = comp.locator(`.ep-item[data-enlace-id="${viejo.id}"]`);
    await expect(item.locator('[data-vence-pronto]')).toHaveText('Vence pronto');
    await expect(comp.locator('[data-vence-pronto]')).toHaveCount(1);

    // Renovar con 30 días elegidos: el mismo enlace, ahora a 30 días; no se crea otro ni se muestra link nuevo
    await comp.locator('[data-enlace-dias]').selectOption('30');
    await item.locator('[data-accion="enlace-renovar"]').click();
    await expect(item.locator('.ep-estado')).toHaveText('Vence en 30 días');
    await expect(comp.locator('.ep-item')).toHaveCount(2);
    await expect(comp.locator('[data-enlace-nuevo]')).toHaveCount(0);
    await expect(comp.locator('[data-vence-pronto]')).toHaveCount(0);
    await expect(comp.locator('.ep-error')).toHaveCount(0);
    await enRadar(page, () => guardadosPendientes());

    const [fila] = await leerBase(`enlaces_publicos?select=expira_en,revocado_en&id=eq.${viejo.id}`);
    expect(fila.revocado_en).toBeNull();
    expect(diasHasta(fila.expira_en)).toBe(30);
    expect(await leerBase(`enlaces_publicos?select=id&propuesta_id=eq.${pid}`)).toHaveLength(2);
    // el link que tiene el cliente sigue abriendo, con su respuesta
    const estado = await (await rpc('enlace_publico_estado', { p_token: viejo.token, p_tipo: 'lista' })).json();
    expect(estado.valido).toBe(true);
    const lista = await (await rpc('lista_publica', { p_token: viejo.token })).json();
    expect(lista.creadores.find(c => c.id === 'ig:sintetica_01')).toMatchObject({ decision: 'si', comentario: 'antes de renovar' });
    expect(errores).toEqual([]);
  } finally { await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' }); }
});

test('77.3 · el formulario no dice "Vence pronto" ni ofrece "Renovar": vence con la campaña', async ({ page }) => {
  const cod = await crearCampana();
  try {
    const vence = new Date(Date.now() + 2 * DIA).toISOString();
    const { id } = await crearEnlaceApi({ p_tipo: 'formulario', p_campana_id: cod, p_persona_id: 'ig:sintetica_01',
      p_expira_en: vence, p_max_usos: 3 });
    await enB(page);
    const errores = await abrirRadar(page);
    await montarComponente(page, { tipo: 'formulario', campanaId: cod, personaId: 'ig:sintetica_01', expiraEn: vence, maxUsos: 3 });
    const comp = page.locator('#pruebaEnlace');
    const item = comp.locator(`.ep-item[data-enlace-id="${id}"]`);
    await expect(item.locator('.ep-estado')).toHaveText('Vence en 2 días');
    await expect(item.locator('[data-accion="enlace-revocar"]')).toBeVisible();
    await expect(comp.locator('[data-vence-pronto]')).toHaveCount(0);
    await expect(comp.locator('[data-accion="enlace-renovar"]')).toHaveCount(0);
    expect(errores).toEqual([]);
  } finally { await escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' }); }
});

test('77.3 · equipo no renueva el enlace que creó un admin: el panel lo dice y la fecha no cambia', async ({ page }) => {
  const pid = await crearPropuesta();
  try {
    const ajeno = await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid,
      p_expira_en: new Date(Date.now() + 2 * DIA).toISOString() }, 'admin');
    await enB(page);
    const errores = await abrirRadar(page);
    await montarComponente(page, { tipo: 'lista', propuestaId: pid });
    const comp = page.locator('#pruebaEnlace');
    const item = comp.locator(`.ep-item[data-enlace-id="${ajeno.id}"]`);
    // desde mejoras (2026-11-18) "Renovar" ni se ofrece: en su lugar, quién lo creó y quién puede renovarlo
    await expect(item.locator('[data-vence-pronto]')).toHaveText('Vence pronto');
    await expect(item.locator('[data-enlace-otro]'))
      .toHaveText(/^Lo creó .+: solo .+ o un admin puede renovarlo o desactivarlo\.$/);
    await expect(item.locator('[data-accion="enlace-renovar"]')).toHaveCount(0);
    await expect(comp.locator('.ep-item')).toHaveCount(1);
    // y la base tampoco lo deja: la RPC que llamaba "Renovar", con la sesión del equipo
    expect((await rpc('renovar_enlace', { p_id: ajeno.id, p_dias: 14 }, { rol: 'equipo' })).ok).toBe(false);
    const [fila] = await leerBase(`enlaces_publicos?select=expira_en,revocado_en&id=eq.${ajeno.id}`);
    expect(fila.revocado_en).toBeNull();
    expect(diasHasta(fila.expira_en)).toBe(2);
    expect(errores).toEqual([]);
  } finally { await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' }); }
});

test('77.1 · recargar el reporte dentro de 30 s no cuenta otra visita', async () => {
  const cod = await crearCampana();
  try {
    const { id, token } = await crearEnlaceApi({ p_tipo: 'reporte', p_campana_id: cod });
    for (let i = 0; i < 3; i++) expect((await rpc('reporte_publico', { p_token: token })).status).toBe(200);
    const [fila] = await leerBase(`enlaces_publicos?select=usos,max_usos&id=eq.${id}`);
    expect(fila).toEqual({ usos: 1, max_usos: 200 });
  } finally { await escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' }); }
});

test('77.1 · un reporte agotado dice que ya no está disponible y que pidan otro (no "ya recibimos lo que había que mandar")', async ({ page }) => {
  const cod = await crearCampana();
  try {
    const { token } = await crearEnlaceApi({ p_tipo: 'reporte', p_campana_id: cod, p_max_usos: 1 });
    expect((await rpc('reporte_publico', { p_token: token })).status).toBe(200);   // la única visita
    const errores = [];
    await bloquearRedExterna(page, errores);
    page.on('pageerror', e => errores.push(String(e)));
    await page.goto(`/p/reporte/${token}`);
    await expect(page.locator('#pub')).toHaveAttribute('data-estado', 'agotado');
    await expect(page.locator('.pub-tit')).toHaveText('Este reporte ya no está disponible');
    await expect(page.locator('.pub-txt')).toHaveText('Se abrió el máximo de veces. Pídele uno nuevo a tu contacto en Von Raab.');
    expect(errores).toEqual([]);
  } finally { await escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' }); }
});

test.describe('77.1 · la lista frena más de 60 respuestas por minuto (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('la 61 no se guarda y la página dice "Vas muy rápido: espera un momento"', async ({ page }) => {
    const pid = await crearPropuesta();
    try {
      const { token } = await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid });
      const errores = [];
      await bloquearRedExterna(page, errores);
      page.on('pageerror', e => errores.push(String(e)));
      await page.goto(`/p/lista/${token}`);
      await expect(page.locator('.pl-tarjeta')).toHaveCount(2);

      // 60 respuestas en el minuto (como alguien que toca sin parar): todas entran
      for (let i = 0; i < 60; i++) {
        const r = await rpc('responder_lista', { p_token: token, p_persona_id: 'ig:sintetica_02',
          p_decision: ['si', 'no', 'duda'][i % 3], p_comentario: null });
        expect(r.status).toBe(200);
      }
      const r61 = await rpc('responder_lista', { p_token: token, p_persona_id: 'ig:sintetica_02', p_decision: 'si',
        p_comentario: null });
      expect(r61.status).toBe(400);
      expect((await r61.json()).message).toBe('demasiadas_respuestas');

      // en la página: el toque no se guarda y la tarjeta lo dice; la página no se bloquea
      await page.locator('.pl-tarjeta[data-creador="ig:sintetica_01"] [data-decision="si"]').click();
      const estado = page.locator('.pl-tarjeta[data-creador="ig:sintetica_01"] .pl-estado');
      await expect(estado).toHaveAttribute('data-estado', 'rapido');
      await expect(estado).toContainText('Vas muy rápido: espera un momento');
      await expect(estado.locator('[data-pl="reintentar"]')).toBeVisible();
      await expect(page.locator('#plBloqueo')).toBeHidden();
      await expect(page.locator('.pl-tarjeta[data-creador="ig:sintetica_01"] [data-decision="no"]')).toBeEnabled();
      expect(await leerBase(`respuestas_cliente?select=id&propuesta_id=eq.${pid}&persona_id=eq.ig:sintetica_01`)).toEqual([]);
      // el 400 de demasiadas_respuestas lo anota la consola como recurso fallido: es lo que se prueba
      expect(errores.filter(e => !/Failed to load resource/.test(e))).toEqual([]);
    } finally { await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' }); }
  });

  test('una respuesta que no entró vuelve a lo guardado y no se puede confirmar con respuestas sin guardar', async ({ page }) => {
    const pid = await crearPropuesta();
    try {
      const { token } = await crearEnlaceApi({ p_tipo: 'lista', p_propuesta_id: pid });
      const errores = [];
      await bloquearRedExterna(page, errores);
      page.on('pageerror', e => errores.push(String(e)));
      await page.goto(`/p/lista/${token}`);
      const t1 = page.locator('.pl-tarjeta[data-creador="ig:sintetica_01"]');
      const t2 = page.locator('.pl-tarjeta[data-creador="ig:sintetica_02"]');
      await expect(page.locator('.pl-tarjeta')).toHaveCount(2);

      // con calma: las dos respuestas entran y se puede confirmar
      await t1.locator('[data-decision="si"]').click();
      await expect(t1.locator('.pl-estado')).toHaveAttribute('data-estado', 'guardado');
      await t2.locator('[data-decision="no"]').click();
      await expect(t2.locator('.pl-estado')).toHaveAttribute('data-estado', 'guardado');
      await expect(page.locator('[data-pl="confirmar"]')).toBeEnabled();

      // se agota el minuto por la API (como otra persona con el mismo enlace): las 2 de la página ya cuentan
      for (let i = 0; i < 58; i++) {
        const r = await rpc('responder_lista', { p_token: token, p_persona_id: 'ig:sintetica_02', p_decision: 'no', p_comentario: null });
        expect(r.status).toBe(200);
      }
      expect((await rpc('responder_lista', { p_token: token, p_persona_id: 'ig:sintetica_02', p_decision: 'no', p_comentario: null })).status).toBe(400);

      // el cambio de "sí" a "no" no entra: la tarjeta vuelve a "sí" (lo guardado) y lo dice
      await t1.locator('[data-decision="no"]').click();
      await expect(t1.locator('.pl-estado')).toHaveAttribute('data-estado', 'rapido');
      await expect(t1).toHaveAttribute('data-decision', 'si');
      await expect(t1.locator('[data-decision="si"]')).toHaveAttribute('aria-pressed', 'true');
      await expect(t1.locator('[data-decision="no"]')).toHaveAttribute('aria-pressed', 'false');

      // confirmar no pasa mientras haya una respuesta sin guardar: el botón queda desactivado y el pie dice por qué
      // (que "Sí, confirmar" tampoco llame a confirmar_lista si la pregunta ya estaba abierta lo prueba
      // src/publico/lista.test.js)
      await expect(page.locator('[data-pl="confirmar"]')).toBeVisible();
      await expect(page.locator('[data-pl="confirmar"]')).toBeDisabled();
      await expect(page.locator('#plPie .pl-nota')).toContainText('Hay respuestas sin guardar');
      await expect(page.locator('.pl-confirmada')).toHaveCount(0);
      await expect(t1.locator('.pl-estado')).toHaveAttribute('data-estado', 'rapido');
      expect(await leerBase(`confirmaciones_cliente?select=enlace_id&propuesta_id=eq.${pid}`)).toEqual([]);
      const [r1] = await leerBase(`respuestas_cliente?select=decision&propuesta_id=eq.${pid}&persona_id=eq.ig:sintetica_01`);
      expect(r1.decision).toBe('si');

      // "Reintentar" vuelve a mandar lo que se tocó ("no"): sigue dentro del minuto, así que vuelve a "sí"
      await t1.locator('[data-pl="reintentar"]').click();
      await expect(t1.locator('.pl-estado')).toHaveAttribute('data-estado', 'rapido');
      await expect(t1).toHaveAttribute('data-decision', 'si');
      expect(errores.filter(e => !/Failed to load resource/.test(e))).toEqual([]);
    } finally { await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' }); }
  });
});
