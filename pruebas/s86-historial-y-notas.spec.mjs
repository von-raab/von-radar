// S86 · Historial: la línea de tiempo y las notas en cada ficha (solo en B; docs/slices/S86-historial-y-notas.md).
//
//   * En la ficha de un creador, una campaña y una propuesta: escribir una nota con una @mención, editarla, borrarla
//     y deshacer. La nota de otra persona aparece con su autor y su fecha.
//   * Diez cambios seguidos de la misma persona se ven como un grupo; los del sistema no se ven hasta encender el
//     interruptor, que dice cuántos hay.
//   * El `equipo` no ve, en la ficha de un creador, lo de una campaña que no ve (lo garantiza la RLS de S85).
//   * Lector de pantalla y teclado: la lista es una <ol> con aria-label; el listbox de menciones con flechas, Enter y
//     Esc. A 390 px se lee sin scroll horizontal. El editor de B ya no tiene "Nota del equipo".
// Sesiones `equipo`, `equipo2` y `admin`. Todo sintético, con un texto único por corrida; lo creado se borra al final.
// Las notas en un creador del seed son nuevas y únicas: no tocan nada de otro test.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { leerBase, escribirBase, idDe } from './sesiones.mjs';

const q = encodeURIComponent;
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const unico = () => `S86 ${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const atajo = process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter';

const abrirComo = async (browser, rol, { ancho } = {}) => {
  const contexto = await browser.newContext(ancho ? { viewport: { width: ancho, height: 844 } } : {});
  const page = await contexto.newPage();
  await enB(page);
  const errores = await abrirRadar(page, { rol });
  return { contexto, page, errores };
};
/** Un creador del seed (el último de la lista: los tests de edición usan los primeros). */
const unCreador = page => enRadar(page, () => { const p = P[P.length - 1]; return { id: p.id, u: p.u }; });
/** El nombre con que el equipo ve a alguien (equipo_asignable), para escribir su @mención. */
const nombreDe = async rol => {
  const r = await escribirBase('rpc/equipo_asignable', { rol: 'equipo', cuerpo: {} });
  return r.filas.find(f => f.user_id === idDe(rol)).nombre;
};
const notasDe = (filtro, rol = 'admin') => leerBase(`notas?select=id,autor,texto,menciones,editada_en,borrada_en&${filtro}`, { rol });

test('86.1 · la ficha del creador: escribir con una @mención, editar, borrar y deshacer', async ({ browser }) => {
  const { contexto, page, errores } = await abrirComo(browser, 'equipo');
  const texto = unico();
  const otro = await nombreDe('equipo2');
  const p = await unCreador(page);
  await enRadar(page, id => abrir(id), p.id);
  const hist = page.locator('#fhist');
  await expect(hist.locator('ol.hist-lista, .hist-vacio')).toBeVisible({ timeout: 15000 });
  await expect(hist.locator('.hist-ayuda')).toContainText('Las notas de un creador las ve todo el equipo.');

  // la @ abre la lista de quienes ven la ficha; flechas y Enter dejan "@Nombre "
  const area = hist.getByRole('textbox', { name: 'Nota para el equipo' });
  await area.click();
  await area.type(`${texto} @${otro.slice(0, 2)}`);
  const lista = hist.getByRole('listbox', { name: 'Mencionar a' });
  await expect(lista).toBeVisible();
  const opcion = lista.getByRole('option', { name: otro });
  await expect(opcion).toBeVisible();
  // Esc la cierra sin cerrar la ficha; volver a escribir la abre
  await page.keyboard.press('Escape');
  await expect(lista).toBeHidden();
  await expect(page.locator('#ficha')).toHaveClass(/\bon\b/);
  await area.type(otro.slice(2, 3));
  await expect(lista).toBeVisible();
  for (let i = 0; i < 10 && (await opcion.getAttribute('aria-selected')) !== 'true'; i++) await page.keyboard.press('ArrowDown');
  await expect(opcion).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(area).toHaveValue(`${texto} @${otro} `);
  await page.keyboard.press(atajo);

  const nota = hist.locator('.hist-nota', { hasText: texto });
  await expect(nota).toBeVisible();
  await expect(nota.locator('mark.hist-mencion')).toHaveText(`@${otro}`);
  await expect(area).toHaveValue('');
  await expect.poll(async () => (await notasDe(`persona_id=eq.${q(p.id)}&texto=like.${q(texto + '*')}`)).map(n => [n.autor, n.menciones]))
    .toEqual([[idDe('equipo'), [idDe('equipo2')]]]);

  // editar en el lugar: queda "editada"
  await nota.getByRole('button', { name: 'Editar la nota' }).click();
  const edicion = hist.getByRole('textbox', { name: 'Editar la nota' });
  await edicion.fill(`${texto} corregida`);
  await page.keyboard.press(atajo);
  await expect(hist.locator('.hist-nota', { hasText: `${texto} corregida` }).locator('.hist-editada')).toHaveText('· editada');

  // borrar avisa con Deshacer, que la devuelve
  await hist.locator('.hist-nota', { hasText: texto }).getByRole('button', { name: 'Borrar la nota' }).click();
  await expect(hist.locator('.hist-nota', { hasText: texto })).toHaveCount(0);
  await expect.poll(async () => (await notasDe(`persona_id=eq.${q(p.id)}&texto=like.${q(texto + '*')}`))[0]?.borrada_en).not.toBeNull();
  await page.locator('.aviso-b', { hasText: 'Nota borrada' }).getByRole('button', { name: 'Deshacer' }).click();
  await expect(hist.locator('.hist-nota', { hasText: texto })).toBeVisible();
  await expect.poll(async () => (await notasDe(`persona_id=eq.${q(p.id)}&texto=like.${q(texto + '*')}`))[0]?.borrada_en).toBeNull();

  // la lista es una <ol> con aria-label
  await expect(hist.locator('ol.hist-lista')).toHaveAttribute('aria-label', `Historial de @${p.u}`);

  await escribirBase(`notas?texto=like.${q(texto + '*')}`, { rol: 'equipo', metodo: 'PATCH', cuerpo: { borrada_en: new Date().toISOString() } });
  expect(errores).toEqual([]);
  await contexto.close();
});

test('86.2 · la nota de otra persona aparece con su autor y su fecha, sin "Editar"; un admin puede borrarla', async ({ browser }) => {
  const texto = unico();
  const pagina = await abrirComo(browser, 'equipo');
  const p = await unCreador(pagina.page);
  await pagina.contexto.close();
  const r = await escribirBase('notas', { rol: 'equipo2', cuerpo: { persona_id: p.id, texto } });
  expect(r.status).toBe(201);

  const { contexto, page, errores } = await abrirComo(browser, 'equipo');
  await enRadar(page, id => abrir(id), p.id);
  const nota = page.locator('#fhist .hist-nota', { hasText: texto });
  await expect(nota).toBeVisible({ timeout: 15000 });
  await expect(nota.locator('.hist-meta b')).toHaveText(await nombreDe('equipo2'));
  await expect(nota.locator('time')).toHaveAttribute('title', /\d{1,2} [a-z]{3} \d{4}, \d{2}:\d{2}/);
  await expect(nota.getByRole('button', { name: 'Editar la nota' })).toHaveCount(0);
  await expect(nota.getByRole('button', { name: 'Borrar la nota' })).toHaveCount(0);
  expect(errores).toEqual([]);
  await contexto.close();

  const admin = await abrirComo(browser, 'admin');
  await enRadar(admin.page, id => abrir(id), p.id);
  const delAdmin = admin.page.locator('#fhist .hist-nota', { hasText: texto });
  await expect(delAdmin.getByRole('button', { name: 'Editar la nota' })).toHaveCount(0);
  await delAdmin.getByRole('button', { name: 'Borrar la nota' }).click();
  await expect(delAdmin).toHaveCount(0);
  await expect.poll(async () => (await notasDe(`id=eq.${r.filas[0].id}`))[0]?.borrada_en).not.toBeNull();
  expect(admin.errores).toEqual([]);
  await admin.contexto.close();
});

test('86.3 · la campaña: diez cambios seguidos son un grupo, "Historial (N)" lleva a la nota y el sistema va oculto', async ({ browser }) => {
  const nombre = unico();
  const r = await escribirBase('campanas', { rol: 'equipo', cuerpo: { nombre, tipo: 'campana', origen: 'radar' } });
  expect(r.status).toBe(201);
  const cid = r.filas[0].id;
  for (let i = 1; i <= 10; i++) {
    const x = await escribirBase(`campanas?id=eq.${q(cid)}`, { rol: 'equipo', metodo: 'PATCH', cuerpo: { cliente: `Cliente ${i}` } });
    expect(x.filas).toHaveLength(1);
  }

  const { contexto, page, errores } = await abrirComo(browser, 'equipo');
  const pedidos = [];
  page.on('request', x => { if (/rpc\/linea_de_tiempo/.test(x.url())) pedidos.push(JSON.parse(x.postData() || '{}')); });
  await enRadar(page, id => abrirCampanaVista(id), cid);
  const hist = page.locator('#cvHist');
  const grupo = hist.locator('.hist-grupo').first();
  await expect(grupo).toContainText(/cambió 1[01] cosas/, { timeout: 15000 });
  const abrirGrupo = grupo.getByRole('button', { name: /Ver cuáles/ });
  await expect(abrirGrupo).toHaveAttribute('aria-expanded', 'false');
  await abrirGrupo.click();
  await expect(grupo.getByRole('button', { name: /Ocultar/ })).toHaveAttribute('aria-expanded', 'true');
  await expect(grupo.locator('.hist-sub li', { hasText: 'Cliente 10' })).toBeVisible();

  // el interruptor del sistema: apagado, con su número, y al encenderlo pide también lo del sistema
  const sistema = hist.getByRole('checkbox', { name: /Mostrar cambios del sistema \(\d+\)/ });
  await expect(sistema).not.toBeChecked();
  expect(pedidos.every(x => x.p_sistema === false)).toBe(true);
  await sistema.check();
  await expect.poll(() => pedidos.some(x => x.p_sistema === true)).toBe(true);
  await sistema.uncheck();

  // "Historial (N)" de la cabecera baja a la sección con el foco en la nota
  await expect(page.locator('#cvHistIr')).toHaveText(/^Historial \(\d+\+?\)$/);
  await page.locator('#cvHistIr').click();
  const area = hist.getByRole('textbox', { name: 'Nota para el equipo' });
  await expect(area).toBeFocused();
  await expect(hist.locator('.hist-ayuda')).toContainText('Las ve quien ve esta campaña.');
  const texto = unico();
  await area.fill(texto);
  await hist.getByRole('button', { name: 'Guardar nota' }).click();
  await expect(hist.locator('.hist-nota', { hasText: texto })).toBeVisible();
  expect((await leerBase(`notas?select=campana_id&texto=eq.${q(texto)}`, { rol: 'admin' }))[0].campana_id).toBe(cid);

  // los filtros Todo / Notas / Cambios
  await hist.getByRole('button', { name: 'Notas', exact: true }).click();
  await expect(hist.locator('.hist-grupo')).toHaveCount(0);
  await hist.getByRole('button', { name: 'Cambios', exact: true }).click();
  await expect(hist.locator('.hist-nota')).toHaveCount(0);

  expect(errores).toEqual([]);
  await contexto.close();
  await escribirBase(`campanas?id=eq.${q(cid)}`, { rol: 'equipo', metodo: 'DELETE' });
});

test('86.4 · equipo2 no ve, en la ficha del creador, lo de una campaña que no ve', async ({ browser }) => {
  const nombre = unico();
  const pag = await abrirComo(browser, 'equipo');
  const p = await unCreador(pag.page);
  await pag.contexto.close();
  const r = await escribirBase('campanas', { rol: 'equipo', cuerpo: { nombre, tipo: 'campana', origen: 'radar' } });
  const cid = r.filas[0].id;
  expect((await escribirBase('campana_creadores', { rol: 'equipo', cuerpo: { campana_id: cid, persona_id: p.id } })).status).toBe(201);

  // en la base: la línea de tiempo del creador trae la campaña para quien la ve, y no para equipo2
  const linea = rol => escribirBase('rpc/linea_de_tiempo', { rol, cuerpo: { p_tipo: 'persona', p_id: p.id, p_limite: 200 } });
  expect((await linea('equipo')).filas.some(e => e.campana_id === cid)).toBe(true);
  expect((await linea('equipo2')).filas.some(e => e.campana_id === cid)).toBe(false);

  // en la pantalla: la ficha de equipo2 no nombra la campaña
  const { contexto, page, errores } = await abrirComo(browser, 'equipo2');
  await enRadar(page, id => abrir(id), p.id);
  await expect(page.locator('#fhist ol.hist-lista, #fhist .hist-vacio')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#fhist')).not.toContainText(nombre);
  expect(errores).toEqual([]);
  await contexto.close();
  await escribirBase(`campanas?id=eq.${q(cid)}`, { rol: 'equipo', metodo: 'DELETE' });
});

test('86.5 · Scouting: el Historial de la propuesta abierta, con su nota', async ({ browser }) => {
  const nombre = unico();
  const r = await escribirBase('propuestas', { rol: 'equipo', cuerpo: { nombre, brief: { cli: nombre, camp: 'S86' }, seleccion: [] } });
  expect(r.status).toBe(201);
  const pid = r.filas[0].id;
  const { contexto, page, errores } = await abrirComo(browser, 'equipo');
  await enRadar(page, async i => { await irA('scout'); scAbrirPropuesta(scPropuestas().find(x => x.id === i)); }, pid);
  const hist = page.locator('#scHist');
  await expect(hist.getByRole('heading', { name: /Historial/ })).toBeVisible({ timeout: 15000 });
  await expect(hist.locator('.hist-lista')).toContainText('creó la propuesta');
  const texto = unico();
  await hist.getByRole('textbox', { name: 'Nota para el equipo' }).fill(texto);
  await hist.getByRole('button', { name: 'Guardar nota' }).click();
  await expect(hist.locator('.hist-nota', { hasText: texto })).toBeVisible();
  expect((await leerBase(`notas?select=propuesta_id&texto=eq.${q(texto)}`, { rol: 'admin' }))[0].propuesta_id).toBe(pid);
  expect(errores).toEqual([]);
  await contexto.close();
  await escribirBase(`propuestas?id=eq.${pid}`, { rol: 'equipo', metodo: 'DELETE' });
});

test('86.6 · el editor de B lleva al Historial; a 390 px se lee sin scroll horizontal', async ({ browser }) => {
  const { contexto, page, errores } = await abrirComo(browser, 'equipo', { ancho: 390 });
  const p = await unCreador(page);
  await enRadar(page, id => abrirEditor(id), p.id);
  await expect(page.locator('#ed_nota')).toHaveCount(0);
  await page.getByRole('button', { name: 'Escribe notas en el Historial' }).click();
  await expect(page.locator('#fhist').getByRole('textbox', { name: 'Nota para el equipo' })).toBeFocused();
  await expect(page.locator('#fhist ol.hist-lista, #fhist .hist-vacio')).toBeVisible({ timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  expect(errores).toEqual([]);
  await contexto.close();
});
