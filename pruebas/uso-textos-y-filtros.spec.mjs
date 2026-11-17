// 2026-11-17 · Mejoras de uso aprobadas por el usuario (solo B): una sola fila de categoría en Creadores, "Compartir con
// el cliente" visible desde antes de guardar, textos viejos fuera, "Vista lista" solo en Creadores, una palabra por
// concepto en el acceso (contraseña, usuario, aparato) y nombre para los filtros sin etiqueta. Lo puro está en
// src/calculo/personas.test.js (rangoDeTramos), filtros.test.js (categoriaComoRango), listas.test.js (estadoCompartir)
// y src/textos.test.js. Fixture y seed sintéticos.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna } from './radar.mjs';
import { escribirBase } from './sesiones.mjs';

const enB = page => page.addInitScript(() => {
  if (localStorage.getItem('radar_diseno_clasico') === null) localStorage.setItem('radar_diseno_clasico', '0');
});
const irACreadores = async page => {
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await page.waitForSelector('#grid .carta');
};

test('Creadores (B): una sola fila de categoría, y "Macro" da lo mismo que el tramo Macro', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await irACreadores(page);
  // las etiquetas de tramo ya no están: la categoría son los atajos del rango (Nano, Micro, Macro, Celebrity, Cualquiera)
  await expect(page.locator('#tags .tag[data-t="tramo"]')).toHaveCount(0);
  await expect(page.locator('#tags .tag[data-t="red"]').first()).toBeVisible();
  await expect(page.locator('#fSeg [data-tramo]')).toHaveText(['Nano', 'Micro', 'Macro', 'Celebrity']);
  // la nota de abajo nombra las mismas categorías
  await expect(page.locator('#vBusca .pie')).toContainText('(Nano, Micro, Macro o Celebrity)');
  await expect(page.locator('#vBusca .pie')).not.toContainText('mega');

  for (const t of ['Nano', 'Micro', 'Macro']) {
    await page.click(`#fSeg [data-tramo="${t}"]`);
    await expect(page.locator(`#fSeg [data-tramo="${t}"]`)).toHaveAttribute('aria-pressed', 'true');
    const r = await enRadar(page, x => ({ n: filtrar().length, tramo: P.filter(p => p.tramo === x).length }), t);
    expect(r.n, t).toBe(r.tramo);
  }
  await page.click('#fSeg [data-accion="segLimpiar"]');
  await expect.poll(() => enRadar(page, () => filtrar().length === P.length)).toBe(true);
  expect(errores).toEqual([]);
});

test('Creadores (B): una categoría que llega por otro lado (el inventario de Estadística) queda como rango, con su atajo', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await enRadar(page, () => irA('est'));
  await page.waitForSelector('#vEst:not(.oculto) .invfila[data-invtramo="Micro"]');
  await page.click('.invfila[data-invtramo="Micro"]');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await expect(page.locator('#fSeg [data-tramo="Micro"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#fSegDesde')).toHaveValue('10000');
  await expect(page.locator('#fSegHasta')).toHaveValue('99999');
  expect(await enRadar(page, () => ({ tramos: F.tramo.size, todos: filtrar().every(p => p.tramo === 'Micro') })))
    .toEqual({ tramos: 0, todos: true });
  expect(errores).toEqual([]);
});

test('Scouting (B): "Compartir con el cliente" se ve antes de guardar, desactivado y con la razón; al guardar se activa', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const cli = `Cliente uso ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await enRadar(page, (cli) => {
    irA('scout');
    $('scLimpiar').click();
    $('scCli').value = cli; $('scCamp').value = '';
    $('scMin').value = '0'; $('scPres').value = '0'; $('scPz').value = '1';
    $('scComuna').value = ''; $('scNicho').value = ''; $('scRed').value = '';
    $('scSoloDesp').checked = false;
    SC_TRAMOS.clear();
    scProponer();
  }, cli);
  const panel = page.locator('#scCliente');
  const compartir = panel.getByRole('button', { name: 'Compartir con el cliente' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('.lc-estado')).toHaveText('Sin guardar');
  await expect(compartir).toBeDisabled();
  await expect(panel.locator('#scClienteFalta')).toHaveText('Guarda la propuesta para compartirla con el cliente.');
  await expect(compartir).toHaveAttribute('aria-describedby', 'scClienteFalta');
  await expect(panel.locator('[data-lc="actualizar"]')).toBeHidden();

  await page.click('#scSalvar');
  await enRadar(page, () => guardadosPendientes());
  const id = await enRadar(page, () => scActual().id);
  try {
    expect(id).toBeTruthy();
    await expect(compartir).toBeEnabled();
    await expect(panel.locator('#scClienteFalta')).toBeHidden();
    await expect(panel.locator('.lc-estado')).toHaveText('Borrador');
    // "Actualizar" dice qué actualiza
    await expect(panel.getByRole('button', { name: 'Actualizar respuestas' })).toBeVisible();
    await compartir.click();
    await expect(compartir).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.locator('#scClienteEnlace [data-accion="enlace-crear"]')).toBeVisible();

    // Limpiar vuelve al recuadro sin guardar, con el botón desactivado
    await page.click('#scLimpiar');
    await expect(compartir).toBeDisabled();
    await expect(panel.locator('#scClienteEnlace')).toBeHidden();
    expect(errores).toEqual([]);
  } finally {
    if (id) await escribirBase(`propuestas?id=eq.${id}`, { metodo: 'DELETE' });
  }
});

// Sin noticias publicadas (la lectura de config_equipo vuelve sin ninguna) y sin creadores (sin las tres automáticas).
const sinNoticias = page => page.route(/\/rest\/v1\/config_equipo/, async route => {
  if (route.request().method() !== 'GET') return route.fallback();
  const r = await route.fetch();
  const d = await r.json();
  return route.fulfill({ response: r, json: Array.isArray(d) ? d.map(f => ({ ...f, noticias: [] })) : { ...d, noticias: [] } });
});
for (const rol of ['equipo', 'admin']) {
  test(`Textos (B, ${rol}): sin noticias, solo un admin ve "Publica la primera"; Propuestas guardadas dice cuáles trae`, async ({ page }) => {
    await enB(page);
    await sinNoticias(page);
    const errores = await abrirRadar(page, { rol });
    await enRadar(page, () => { P.splice(0); pintarHome(); });
    await expect(page.locator('#hNoti')).toHaveText(rol === 'admin' ? 'Todavía no hay noticias. Publica la primera.'
      : 'Todavía no hay noticias.', { useInnerText: true });

    await enRadar(page, () => irA('scout'));
    await page.click('#scGuardadas');
    await expect(page.locator('#cmpbox')).toContainText(rol === 'admin' ? 'Todas las del equipo, la más nueva primero'
      : 'Las tuyas y las que te asignaron, la más nueva primero');
    await expect(page.locator('#cmpbox')).not.toContainText('todo el equipo');
    expect(errores).toEqual([]);
  });
}

test('Textos (B): Crear campaña y Scouting sin frases de prototipo', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await enRadar(page, () => irA('camp'));
  await expect(page.locator('#pieCamp')).toContainText('Los creadores que sugiere salen de la base.');
  for (const viejo of ['ejemplo funcional', 'maqueta', 'undefined']) await expect(page.locator('#pieCamp')).not.toContainText(viejo);
  await enRadar(page, () => irA('scout'));
  for (const sel of ['#scPaso3', '#pieScout']) await expect(page.locator(sel)).not.toContainText('que sigue');
  expect(errores).toEqual([]);
});

test('"Vista lista" (B) no aparece en el Home, sí en Creadores; a 390 px el logo se lee entero', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await expect(page.locator('#bLista')).toBeHidden();
  await irACreadores(page);
  await expect(page.locator('#bLista')).toBeVisible();
  await page.click('#navHome');
  await page.waitForSelector('#vHome:not(.oculto)');
  await expect(page.locator('#bLista')).toBeHidden();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(page.locator('#bLista')).toBeHidden();
  const caben = await page.evaluate(() => {
    const m = document.querySelector('header .marca'), h = document.querySelector('header .hcta');
    return { entera: m.scrollWidth <= m.clientWidth + 1, sinPisar: m.getBoundingClientRect().right <= h.getBoundingClientRect().left + 1 };
  });
  expect(caben).toEqual({ entera: true, sinPisar: true });
  await expect(page.locator('header .marca')).toHaveText(/Radar\s*Von-Raab/);
  expect(errores).toEqual([]);
});

test('Acceso (B): una palabra por concepto: usuario, contraseña y aparato', async ({ page }) => {
  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('pageerror', e => errores.push(String(e)));
  await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
  await page.goto('/');
  const form = page.locator('#accEntrar');
  await expect(form).toBeVisible();
  await expect(form.locator('p').first()).toHaveText('Entra con tu usuario (o tu correo) y tu contraseña.');
  await expect(page.getByLabel('Usuario o correo')).toBeVisible();
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Mantener mi sesión iniciada en este aparato' })).toBeChecked();
  // un usuario que no existe: el error habla del usuario, como el campo
  await page.fill('#accEmail', 'nadie.inventado');
  await page.fill('#accClave', 'no-es-esta-1');
  await page.click('#accEntrarBtn');
  await expect(page.locator('#accEntrarMsg')).toHaveText('El usuario o la contraseña no coinciden.');
  await expect(form).not.toContainText(/\bclave\b|este equipo/i);
  expect(errores).toEqual([]);
});

test('Usuarios (B, admin): "contraseña" en los botones y la ayuda, nunca "clave"', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await page.locator('#bSecciones [data-ir-b="cfg"]').click();
  const sec = page.locator('#cfgUsuarios');
  await expect(sec.locator('tr[data-usuario="ficticio.admin"]')).toBeVisible();
  await expect(sec.locator('tr[data-usuario="ficticio.admin"]').getByRole('button', { name: 'Cambiar contraseña' })).toBeDisabled();
  await page.getByLabel('Sin correo: definir una contraseña ahora').check();
  await expect(page.locator('#usrClaveCaja')).toContainText('Contraseña');
  expect(await sec.innerText()).not.toMatch(/\bclaves?\b/i);
  expect(errores).toEqual([]);
});

test('Creadores y Reportes (B): los selectores sin rótulo ahora tienen nombre', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page, { rol: 'admin' });
  await irACreadores(page);
  // Scouting y Despacho también tienen un "Comuna" (otras vistas): se busca dentro de Creadores
  const vista = page.locator('#vBusca');
  for (const [rotulo, id] of [['Comuna', 'fComuna'], ['Contenido', 'fNicho'], ['Ordenar', 'orden']]) {
    await expect(vista.getByLabel(rotulo, { exact: true }), rotulo).toHaveAttribute('id', id);
    await expect(vista.getByRole('combobox', { name: rotulo, exact: true })).toBeVisible();
  }
  // apretar el rótulo lleva al selector
  await page.locator('label[for="orden"]').click();
  await expect(page.locator('#orden')).toBeFocused();

  await enRadar(page, () => irA('rep'));
  await expect(page.getByRole('combobox', { name: 'Campaña del reporte' })).toBeVisible();
  expect(errores).toEqual([]);
});
