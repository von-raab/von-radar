// S97 · Aprobación de contenido: el enlace del cliente (docs/slices/S97-aprobacion-enlace-cliente.md, decisión U11).
//
//   * En B, en una campaña que pide aprobación, "Piezas comprometidas" trae "Compartir revisión con el cliente" con
//     "Copiar enlace" (tipo revision). El cliente, sin cuenta y en el celular, abre /p/revision/<token>: ve las piezas
//     por revisar, cambios pedidos y aprobadas, con los comentarios "Con el cliente" firmados "Von Raab" y nunca los
//     internos; aprueba una y pide cambios en otra (sin comentario no deja; con comentario sí).
//   * El equipo lo ve en la campaña al instante (en vivo) y con un aviso en la campana.
//   * La respuesta de revision_publica no trae comentarios internos, contactos, tarifas ni nombres del equipo, y
//     revisar_pieza no acepta una pieza de otra campaña.
// Todo sintético: lo que se crea lleva un nombre único por corrida y se borra al final (piezas, comentarios y enlaces
// se van en cascada con la campaña).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna } from './radar.mjs';
import { escribirBase, leerBase, sesionDe, supabaseLocal } from './sesiones.mjs';

const SUF = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const q = s => encodeURIComponent(s);
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const INTERNO = 'Nota interna S97: no mostrar al cliente';
const PARA_CLIENTE = 'Te dejamos el borrador con el logo al inicio';

// Una RPC por la Data API: con la sesión de un rol o sin sesión (anon, como la página pública).
const rpc = async (nombre, cuerpo, { rol = null } = {}) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/rest/v1/rpc/${nombre}`, { method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json',
      ...(rol ? { Authorization: `Bearer ${sesionDe(rol).access_token}` } : {}) },
    body: JSON.stringify(cuerpo) });
};

/**
 * Una campaña del equipo que pide aprobación, con dos creadores del seed y una pieza de cada uno ya Por revisar (con
 * borrador), un comentario para el cliente y uno interno. Devuelve el id de la campaña y de las dos piezas.
 */
const campanaPorRevisar = async ({ aprobacion = true } = {}) => {
  const id = `s97-${SUF()}`;
  expect((await escribirBase('campanas', { cuerpo: { id, nombre: `Revisión S97 ${id}`, cliente: 'Cliente Ficticio S97',
    tipo: 'campana', origen: 'radar', extra: aprobacion ? { aprobacion: true } : {} } })).status).toBe(201);
  for (const persona_id of ['ig:sintetica_01', 'ig:sintetica_02']) {
    expect((await escribirBase('campana_creadores', { cuerpo: { campana_id: id, persona_id,
      extra: { estado: 'acepto', piezas_por_formato: { Reel: 1 } } } })).status).toBe(201);
  }
  const { status, filas } = await escribirBase('piezas_plan', { cuerpo: [
    { campana_id: id, persona_id: 'ig:sintetica_01', red: 'INSTA', formato: 'Reel', fecha: '2027-05-10', orden: 0,
      borrador_link: 'https://example.com/s97/borrador-1' },
    { campana_id: id, persona_id: 'ig:sintetica_02', red: 'INSTA', formato: 'Reel', fecha: '2027-05-12', orden: 0,
      borrador_link: 'https://example.com/s97/borrador-2' },
  ] });
  expect(status).toBe(201);
  const [a, b] = filas.map(f => f.id).sort((x, y) => x - y);
  for (const pieza of [a, b]) expect((await rpc('cambiar_estado_pieza', { p_id: pieza, p_estado: 'por_revisar' }, { rol: 'equipo' })).status).toBe(200);
  expect((await escribirBase('pieza_comentarios', { cuerpo: [
    { pieza_plan_id: a, texto: PARA_CLIENTE, interno: false },
    { pieza_plan_id: a, texto: INTERNO, interno: true },
  ] })).status).toBe(201);
  return { id, a, b };
};
const borrarCampana = id => escribirBase(`campanas?id=eq.${q(id)}`, { metodo: 'DELETE' });

test('97.1 · el cliente, sin cuenta y en el celular, aprueba una pieza y pide cambios en otra; el equipo lo ve al instante', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await enB(page);
  const errores = await abrirRadar(page);
  const { id, a, b } = await campanaPorRevisar();
  try {
    await page.reload();
    await page.waitForSelector('#hKpis .hk');
    await enRadar(page, cid => abrirCampanaVista(cid), id);
    const compartir = page.locator('#cvPlan [data-accion="pl-revision"]');
    await expect(compartir).toHaveText('Compartir revisión con el cliente');
    await expect(compartir).toHaveAttribute('aria-expanded', 'false');
    await compartir.click();
    await expect(compartir).toHaveAttribute('aria-expanded', 'true');
    const panel = page.locator('#plRevision');
    await expect(panel.locator('[data-enlace-dias]')).toHaveValue('14');
    await panel.locator('[data-accion="enlace-crear"]').click();
    const url = await panel.locator('[data-enlace-url]').inputValue();
    expect(url).toMatch(/\/p\/revision\/[A-Za-z0-9_-]{43}$/);

    // El cliente: otra ventana, sin sesión, del tamaño de un celular
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const cliente = await ctx.newPage();
    const errCliente = [];
    await bloquearRedExterna(cliente, errCliente);
    cliente.on('pageerror', e => errCliente.push(String(e)));
    await cliente.goto(new URL(url).pathname);
    await expect(cliente.locator('.pub-tit')).toHaveText('Revisión de contenido');
    await expect(cliente.locator('#rvResumen')).toHaveText('2 por revisar');
    const ta = cliente.locator(`[data-pieza="${a}"]`);
    const tb = cliente.locator(`[data-pieza="${b}"]`);
    await expect(ta.locator('.rv-borrador')).toHaveAttribute('href', 'https://example.com/s97/borrador-1');
    await expect(ta.locator('.rv-borrador')).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(ta.locator('.rv-borrador')).toHaveAttribute('target', '_blank');
    await expect(ta.locator('.rv-coms')).toContainText('Von Raab');
    await expect(ta.locator('.rv-coms')).toContainText(PARA_CLIENTE);
    expect(await cliente.content()).not.toContain(INTERNO);

    await ta.locator('[data-rv="aprobar"]').click();
    await expect(ta).toHaveAttribute('data-estado', 'aprobada');
    await expect(ta.locator('.rv-estado')).toHaveText('Guardado');

    await tb.locator('[data-rv="cambios"]').click();
    await expect(tb.locator('textarea')).toBeFocused();
    await tb.locator('button[type="submit"]').click();
    await expect(tb.locator('.rv-falta')).toHaveText('Escribe qué hay que cambiar para pedir cambios.');
    await tb.locator('textarea').fill('Que se vea el producto en los primeros 3 segundos');
    await tb.locator('button[type="submit"]').click();
    await expect(tb).toHaveAttribute('data-estado', 'cambios');
    await expect(tb.locator('.rv-coms')).toContainText('Tú');
    await expect(cliente.locator('#rvResumen')).toHaveText('1 con cambios pedidos · 1 aprobada');
    expect(errCliente).toEqual([]);
    await ctx.close();

    // La base: el comentario es del cliente, no interno y sin autor
    const coms = await leerBase(`pieza_comentarios?select=texto,origen,interno,autor,accion&pieza_plan_id=eq.${b}&origen=eq.cliente`);
    expect(coms).toEqual([{ texto: 'Que se vea el producto en los primeros 3 segundos', origen: 'cliente', interno: false,
      autor: null, accion: 'cambios' }]);

    // El equipo lo ve en la campaña al instante (en vivo) y con un aviso
    await expect(page.locator(`#cvPlan button.pl-aprob[data-id="${a}"]`)).toHaveText('Aprobada', { timeout: 15_000 });
    await expect(page.locator(`#cvPlan button.pl-aprob[data-id="${b}"]`)).toHaveText('Cambios pedidos', { timeout: 15_000 });
    await expect.poll(async () => (await enRadar(page, () => avisosDeBandeja()))
      .filter(x => x.tipo === 'cliente_reviso' && x.campana_id === id).map(x => x.detalle?.n), { timeout: 15_000 }).toEqual([2]);
    expect(errores).toEqual([]);
  } finally {
    await borrarCampana(id);
  }
});

test('97.2 · revision_publica no trae comentarios internos, contactos, tarifas ni nombres del equipo', async () => {
  const { id, a } = await campanaPorRevisar();
  try {
    const { token } = await (await rpc('crear_enlace_publico', { p_tipo: 'revision', p_campana_id: id }, { rol: 'equipo' })).json();
    const r = await rpc('revision_publica', { p_token: token });
    expect(r.status).toBe(200);
    const texto = await r.text();
    expect(texto).not.toContain(INTERNO);
    expect(texto).toContain(PARA_CLIENTE);
    const llaves = new Set();
    const recorrer = v => { if (Array.isArray(v)) v.forEach(recorrer); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { llaves.add(k); recorrer(x); }); };
    recorrer(JSON.parse(texto));
    expect([...llaves].sort()).toEqual(['borrador_link', 'campana', 'cliente', 'comentarios', 'creado', 'creador', 'disponible',
      'estado', 'fecha', 'formato', 'id', 'nombre', 'origen', 'piezas', 'red', 'texto', 'usuario']);
    expect(texto).not.toMatch(/@vonraab|tarifa|telefono|email/i);
    const p = JSON.parse(texto).piezas.find(x => x.id === a);
    expect(p.comentarios.map(c => c.origen)).toEqual(['equipo']);
  } finally {
    await borrarCampana(id);
  }
});

test('97.3 · revisar_pieza: solo una pieza por revisar de la campaña del enlace, y pedir cambios pide comentario', async () => {
  const una = await campanaPorRevisar();
  const otra = await campanaPorRevisar();
  try {
    const { token } = await (await rpc('crear_enlace_publico', { p_tipo: 'revision', p_campana_id: una.id }, { rol: 'equipo' })).json();
    const mensaje = async cuerpo => (await (await rpc('revisar_pieza', { p_token: token, ...cuerpo })).json())?.message;
    expect(await mensaje({ p_pieza: otra.a, p_decision: 'aprobada', p_comentario: null })).toBe('pieza_ajena');
    expect(await mensaje({ p_pieza: una.a, p_decision: 'cambios', p_comentario: '  ' })).toBe('falta_comentario');
    expect((await rpc('revisar_pieza', { p_token: token, p_pieza: una.a, p_decision: 'aprobada', p_comentario: null })).status).toBe(200);
    expect(await mensaje({ p_pieza: una.a, p_decision: 'aprobada', p_comentario: null })).toBe('pieza_no_por_revisar');
    expect((await leerBase(`piezas_plan?select=estado&id=eq.${otra.a}`))[0].estado).toBe('por_revisar');
  } finally {
    await borrarCampana(una.id);
    await borrarCampana(otra.id);
  }
});
