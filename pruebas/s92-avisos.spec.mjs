// S92 · Avisos: la bandeja (solo en B; migración avisos).
//
//   * La base: equipo2 asigna a equipo en una campaña → equipo tiene 1 aviso; equipo menciona a equipo2 en una nota →
//     equipo2 tiene 1; ninguno recibe aviso por lo propio. Otro no ve los avisos de uno.
//   * El cliente responde 5 creadores por la lista pública → la dueña tiene UN aviso "respondió 5".
//   * El creador responde el formulario → aviso al responsable del creador (S84) o, si no tiene, a los de la campaña.
//   * El Radar: la campana con el número, el panel (G luego B, Esc devuelve el foco), abrir un aviso lleva a su destino
//     y lo deja leído; "Marcar todo como leído" y "Archivar" con Deshacer; en vivo, una mención sube el número y
//     muestra "Ver". 390 px: la campana en la fila de arriba. En A no hay campana.
// La base es compartida y otros tests asignan cosas a `equipo`: aquí se mira cada aviso por su campaña, propuesta o
// nota (únicas por corrida), nunca la cuenta total. Todo sintético; lo creado se borra al final (los avisos caen en
// cascada con su campaña o propuesta).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase, asignar, idDe, sesionDe, supabaseLocal } from './sesiones.mjs';

// En orden, uno tras otro: 92.4 marca todo como leído (y lo deshace), y 92.2 mira un aviso sin leer de la misma persona.
test.describe.configure({ mode: 'serial' });

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const q = s => encodeURIComponent(s);
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const COLS = 'id,para,tipo,de,persona_id,campana_id,propuesta_id,nota_id,detalle,leido_en,archivado_en';
const avisosDe = (rol, filtro) => leerBase(`avisos?select=${COLS}&${filtro}&order=id`, { rol });
const creadores = async (n, offset = 0) =>
  leerBase(`personas?select=id,usuario&id=like.*sintetica_*&order=id&limit=${n}&offset=${offset}`);
const crearCampana = async (rol, cod, nombre) =>
  expect((await escribirBase('campanas', { rol, cuerpo: { id: cod, nombre, tipo: 'campana', origen: 'radar' } })).status).toBe(201);
const borrarCampana = cod => escribirBase(`campanas?id=eq.${q(cod)}`, { rol: 'admin', metodo: 'DELETE' });
const rpc = async (nombre, cuerpo, rol = null) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/rest/v1/rpc/${nombre}`, { method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json',
      ...(rol ? { Authorization: `Bearer ${sesionDe(rol).access_token}` } : {}) },
    body: JSON.stringify(cuerpo) });
};
const campana = page => page.locator('#bAvisos');
const panel = page => page.locator('#bandeja');
const item = (page, texto) => panel(page).locator('.bd-it', { hasText: texto });

test('92.1 · La base: asignar y mencionar avisan a la otra persona, nunca a quien lo hizo; otro no los ve', async () => {
  const suf = SUF();
  const cod = `e2e92a-${suf}`;
  await crearCampana('equipo2', cod, `Campaña S92 ${suf}`);
  try {
    await asignar({ campana_id: cod }, 'equipo', { por: 'equipo2' });
    const deEquipo = await avisosDe('equipo', `campana_id=eq.${q(cod)}`);
    expect(deEquipo.map(a => [a.tipo, a.detalle.que, a.de])).toEqual([['asignacion', 'campana', idDe('equipo2')]]);
    expect(await avisosDe('equipo2', `campana_id=eq.${q(cod)}`)).toEqual([]);

    // equipo menciona a equipo2 (y a sí misma) en una nota de la campaña
    const r = await escribirBase('notas', { rol: 'equipo', cuerpo: { campana_id: cod, texto: `Revisar brief ${suf}`,
      menciones: [idDe('equipo2'), idDe('equipo')] } });
    expect(r.status).toBe(201);
    const nota = r.filas[0].id;
    const de2 = await avisosDe('equipo2', `nota_id=eq.${nota}`);
    expect(de2.map(a => [a.tipo, a.de, a.campana_id])).toEqual([['mencion', idDe('equipo'), cod]]);
    expect(JSON.stringify(de2[0].detalle)).not.toContain('brief');
    expect(await avisosDe('equipo', `nota_id=eq.${nota}`)).toEqual([]);

    // cada uno ve solo los suyos (ni un admin ve los de otro)
    expect(await avisosDe('equipo2', `id=eq.${deEquipo[0].id}`)).toEqual([]);
    expect(await avisosDe('admin', `id=eq.${deEquipo[0].id}`)).toEqual([]);
    // y nadie los crea por la API
    const intento = await escribirBase('avisos', { rol: 'equipo', cuerpo: { para: idDe('equipo'), tipo: 'mencion', campana_id: cod } });
    expect([401, 403]).toContain(intento.status);
  } finally {
    await borrarCampana(cod);
  }
});

test('92.2 · El cliente responde 5 creadores: la dueña tiene UN aviso "respondió 5" y lo ve en la bandeja', async ({ page }) => {
  const suf = SUF();
  const ps = await creadores(5, 10);
  const nombre = `Propuesta S92 ${suf}`;
  const { status, filas } = await escribirBase('propuestas', { cuerpo: { nombre, estado: 'enviada',
    seleccion: ps.map(p => p.id), brief: { cli: 'Cliente Ficticio' } } });
  expect(status).toBe(201);
  const pid = filas[0].id;
  try {
    const e = await rpc('crear_enlace_publico', { p_tipo: 'lista', p_propuesta_id: pid }, 'equipo');
    expect(e.status).toBe(200);
    const { token } = await e.json();
    for (const p of ps) {
      expect((await rpc('responder_lista', { p_token: token, p_persona_id: p.id, p_decision: 'si',
        p_comentario: 'Comentario ficticio del cliente' })).status).toBe(200);
    }
    const avisos = await avisosDe('equipo', `propuesta_id=eq.${pid}`);
    expect(avisos.map(a => [a.tipo, a.detalle.n, a.de])).toEqual([['cliente_respondio', 5, null]]);
    expect(JSON.stringify(avisos[0].detalle)).not.toContain('Comentario');

    // en el Radar: la campana cuenta y la bandeja lo dice; abrirlo lleva a la propuesta y lo deja leído
    await page.setViewportSize({ width: 1280, height: 860 });
    await enB(page);
    const errores = await abrirRadar(page);
    await expect(campana(page)).toBeVisible();
    await expect(campana(page)).toHaveAttribute('aria-label', /^Avisos: \d+ avisos? sin leer$/);
    await campana(page).click();
    await expect(panel(page)).toHaveAttribute('open', '');
    const it = item(page, `El cliente respondió 5 creadores de «${nombre}»`);
    await expect(it).toBeVisible();
    await expect(it).toHaveClass(/sin-leer/);
    await it.locator('[data-accion="bandeja-ir"]').click();
    await expect(panel(page)).not.toHaveAttribute('open', '');
    await expect.poll(() => enRadar(page, () => scActual()?.id ?? null)).toBe(pid);
    await expect.poll(async () => (await avisosDe('equipo', `propuesta_id=eq.${pid}`))[0]?.leido_en ?? null).not.toBeNull();
    expect(errores).toEqual([]);
  } finally {
    await escribirBase(`propuestas?id=eq.${pid}`, { metodo: 'DELETE' });
  }
});

test('92.3 · El formulario: al responsable del creador (S84) o, si no tiene, a los de la campaña', async () => {
  const suf = SUF();
  const cod = `e2e92f-${suf}`;
  const [p1, p2] = await creadores(2, 20);
  await crearCampana('equipo', cod, `Formulario S92 ${suf}`);
  try {
    await asignar({ campana_id: cod }, 'equipo2', { por: 'equipo' });
    for (const p of [p1, p2]) {
      expect((await escribirBase('campana_creadores', { cuerpo: { campana_id: cod, persona_id: p.id,
        extra: { estado: 'invitado' } } })).status).toBe(201);
    }
    // p1 queda a cargo de admin; p2 sin responsable
    expect((await escribirBase(`campana_creadores?campana_id=eq.${q(cod)}&persona_id=eq.${q(p1.id)}`, { metodo: 'PATCH',
      cuerpo: { responsable: idDe('admin') } })).status).toBe(200);
    const token = async pid => {
      const r = await rpc('crear_enlace_publico', { p_tipo: 'formulario', p_campana_id: cod, p_persona_id: pid }, 'equipo');
      expect(r.status).toBe(200);
      return (await r.json()).token;
    };
    const enviar = async (tk, acepta) => expect((await rpc('enviar_formulario', { p_token: tk, p_acepta: acepta,
      p_datos: acepta ? { nombre: 'Persona Ficticia', region: '13', comuna: '13123', calle: 'Calle Ficticia', numero: '92',
        telefono: '+56 9 0000 0092', consiente: true } : {} })).status).toBe(200);   // S95: la dirección por partes
    await enviar(await token(p1.id), true);
    const deAdmin = await avisosDe('admin', `campana_id=eq.${q(cod)}&tipo=eq.creador_respondio`);
    expect(deAdmin.map(a => [a.persona_id, a.detalle])).toEqual([[p1.id, { n: 1, acepta: true, aceptan: 1 }]]);
    expect(await avisosDe('equipo', `campana_id=eq.${q(cod)}&tipo=eq.creador_respondio`)).toEqual([]);

    await enviar(await token(p2.id), false);
    for (const rol of ['equipo', 'equipo2']) {
      const l = await avisosDe(rol, `campana_id=eq.${q(cod)}&tipo=eq.creador_respondio`);
      expect(l.map(a => [a.persona_id, a.detalle])).toEqual([[p2.id, { n: 1, acepta: false, aceptan: 0 }]]);
    }
    const todo = JSON.stringify(await avisosDe('admin', `campana_id=eq.${q(cod)}`));
    expect(todo).not.toMatch(/Ficticia|0000 0092/);
  } finally {
    await borrarCampana(cod);
  }
});

test('92.4 · En vivo: una mención sube el número y avisa con "Ver"; G luego B, Marcar todo y Archivar con Deshacer', async ({ page }) => {
  const suf = SUF();
  const cod = `e2e92v-${suf}`;
  const [p] = await creadores(1, 30);
  await crearCampana('equipo2', cod, `En vivo S92 ${suf}`);
  /** @type {number[]} */ const notas = [];
  try {
    await page.setViewportSize({ width: 1280, height: 860 });
    await enB(page);
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(60000));
    await expect.poll(() => enRadar(page, () => suscripcionVivo())).toBe('suscrito');
    const antes = Number(await campana(page).getAttribute('data-sin-leer'));

    // equipo2 menciona a equipo en una nota del creador: el número sube y llega un aviso breve con "Ver"
    const r = await escribirBase('notas', { rol: 'equipo2', cuerpo: { persona_id: p.id, texto: `Mírala ${suf}`,
      menciones: [idDe('equipo')] } });
    expect(r.status).toBe(201);
    notas.push(r.filas[0].id);
    await expect.poll(async () => Number(await campana(page).getAttribute('data-sin-leer'))).toBeGreaterThan(antes);
    await expect.poll(() => enRadar(page, () => avisosDeBandeja())).toContainEqual(expect.stringMatching(/ te mencionó en @/));
    const breve = page.locator('#avisos .aviso-b', { hasText: 'te mencionó en' });
    await expect(breve.getByRole('button', { name: 'Ver' })).toBeVisible();
    await breve.getByRole('button', { name: 'Ver' }).click();
    await expect(page.locator('#ficha.on')).toBeVisible();
    await expect(page.locator(`#ficha [data-nota="${notas[0]}"]`)).toBeVisible();
    await expect.poll(async () => (await avisosDe('equipo', `nota_id=eq.${notas[0]}`))[0]?.leido_en ?? null).not.toBeNull();
    await page.keyboard.press('Escape');

    // equipo2 asigna a equipo en su campaña: G luego B abre la bandeja con el aviso
    await asignar({ campana_id: cod }, 'equipo', { por: 'equipo2' });
    await expect.poll(async () => (await avisosDe('equipo', `campana_id=eq.${q(cod)}`)).length).toBe(1);
    await page.evaluate(() => /** @type {HTMLElement | null} */ (document.activeElement)?.blur());
    await page.keyboard.press('g');
    await page.keyboard.press('b');
    await expect(panel(page)).toHaveAttribute('open', '');
    const it = item(page, `te asignó la campaña «En vivo S92 ${suf}»`);
    await expect(it).toBeVisible();

    // Archivar: sale de la bandeja; Deshacer lo devuelve sin leer
    await it.locator('[data-accion="bandeja-archivar"]').click();
    await expect(it).toHaveCount(0);
    await expect.poll(async () => (await avisosDe('equipo', `campana_id=eq.${q(cod)}`))[0]?.archivado_en ?? null).not.toBeNull();
    await page.keyboard.press('Escape');
    await expect(campana(page)).toBeFocused();
    await page.locator('#avisos .aviso-b', { hasText: 'Aviso archivado' }).getByRole('button', { name: /Deshacer/ }).click();
    await expect.poll(async () => {
      const [a] = await avisosDe('equipo', `campana_id=eq.${q(cod)}`);
      return [a?.archivado_en ?? null, a?.leido_en ?? null];
    }).toEqual([null, null]);

    // Marcar todo como leído y Deshacer
    await campana(page).click();
    await panel(page).getByRole('button', { name: 'Marcar todo como leído' }).click();
    await expect(campana(page)).toHaveAttribute('aria-label', 'Avisos: ninguno sin leer');
    await expect.poll(async () => (await avisosDe('equipo', `campana_id=eq.${q(cod)}`))[0]?.leido_en ?? null).not.toBeNull();
    await page.keyboard.press('Escape');
    await page.locator('#avisos .aviso-b', { hasText: 'Avisos marcados como leídos' }).getByRole('button', { name: /Deshacer/ }).click();
    await expect.poll(async () => (await avisosDe('equipo', `campana_id=eq.${q(cod)}`))[0]?.leido_en ?? null).toBeNull();
    expect(errores).toEqual([]);
  } finally {
    for (const n of notas) await escribirBase(`notas?id=eq.${n}`, { rol: 'equipo2', metodo: 'PATCH', cuerpo: { borrada_en: new Date().toISOString() } });
    await escribirBase(`avisos?nota_id=in.(${notas.join(',')})`, { rol: 'equipo', metodo: 'DELETE' });
    await borrarCampana(cod);
  }
});

test('92.5 · Mi día dice cuántos sin leer; 390 px: la campana en la fila de arriba; en A no hay campana', async ({ page }) => {
  const suf = SUF();
  const cod = `e2e92m-${suf}`;
  await crearCampana('equipo2', cod, `Mi día S92 ${suf}`);
  try {
    await asignar({ campana_id: cod }, 'equipo', { por: 'equipo2' });
    await page.setViewportSize({ width: 390, height: 844 });
    await enB(page);
    const errores = await abrirRadar(page);
    await expect(campana(page)).toBeVisible();
    const caja = await campana(page).boundingBox();
    expect(caja && caja.y).toBeLessThan(80);
    await enRadar(page, () => irA('midia'));
    const linea = page.locator('#mdAvisos [data-accion="bandeja-abrir"]');
    await expect(linea).toHaveText(/^\d+ avisos? sin leer →$/);
    await linea.click();
    await expect(panel(page)).toHaveAttribute('open', '');
    await expect(item(page, `«Mi día S92 ${suf}»`)).toBeVisible();
    // el panel cabe en el celular, sin scroll de lado
    const ancho = await panel(page).evaluate(d => d.getBoundingClientRect().width);
    expect(ancho).toBeLessThanOrEqual(390);
    await page.keyboard.press('Escape');
    expect(errores).toEqual([]);

    // A: sin campana ni bandeja
    await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '1'));
    await page.reload();
    await page.waitForSelector('#hKpis .hk');
    await expect(campana(page)).toBeHidden();
  } finally {
    await borrarCampana(cod);
  }
});
