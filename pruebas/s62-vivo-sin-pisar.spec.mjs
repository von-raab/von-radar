// S62, cambios en vivo y copia local sin pisar lo propio (solo en B).
// - H-bug 2: un cambio en vivo de otra persona rearma el estado desde las filas en memoria; lo que uno acaba de
//   guardar (acá, el teléfono de un creador) tiene que seguir ahí, no volver al valor viejo.
// - H-bug 8: una campaña que otra persona borró mientras el Radar estaba cerrado no vuelve con la copia local: al
//   llegar la carga real ("actualizando…") sale de la lista.
// Contra el Supabase local de la CI (con Realtime). Lo que se crea lleva un nombre único por corrida y se borra al
// final; la persona que se edita (sintetica_27) no la toca ningún otro test. El teléfono es un texto inventado.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';
import { escribirBase, leerBase, asignar } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const unico = () => `S62 ${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const q = encodeURIComponent;

const abrirComo = async (browser, rol) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await enB(page);
  const errores = await abrirRadar(page, { rol });
  return { contexto, page, errores };
};
const suscrita = page => expect.poll(() => enRadar(page, () => suscripcionVivo()), { timeout: 15000 }).toBe('suscrito');
const tieneCampana = (page, nombre) => enRadar(page, n => todasCampanas().some(c => c.nombre === n), nombre);
// Los ids de las campañas que hay en la copia local (IndexedDB) de esta página; [] si no hay copia.
const campanasDeLaCopia = page => page.evaluate(() => new Promise(ok => {
  const pedido = indexedDB.open('radar-copia');
  pedido.onerror = () => ok([]);
  pedido.onsuccess = () => {
    const bd = pedido.result;
    if (!bd.objectStoreNames.contains('copia')) { bd.close(); return ok([]); }
    const g = bd.transaction('copia').objectStore('copia').get('ultima');
    g.onsuccess = () => { bd.close(); ok((g.result?.filas?.campanas || []).map(c => c.id)); };
    g.onerror = () => { bd.close(); ok([]); };
  };
}));

test('en B, un cambio en vivo de otra persona no deshace el teléfono que uno acaba de guardar', async ({ browser }) => {
  const [{ id }] = await leerBase('personas?select=id&usuario=eq.sintetica_27');
  const nombre = unico();
  const r = await escribirBase('campanas', { rol: 'admin', cuerpo: { nombre, tipo: 'campana', origen: 'radar' } });
  expect(r.status).toBe(201);
  const cid = r.filas[0].id;
  await asignar({ campana_id: cid }, 'equipo');   // S81: el equipo solo ve la campaña del admin si está a cargo

  const { contexto, page, errores } = await abrirComo(browser, 'equipo');
  await suscrita(page);

  // El equipo edita el teléfono del creador y queda guardado.
  const tel = `S62-${Date.now()}`;
  await enRadar(page, i => abrirEditor(i), id);
  await page.fill('#ed_telefono', tel);
  await page.click('#edGuardar');
  await enRadar(page, () => guardadosPendientes());
  expect(await enRadar(page, i => PID.get(i).contacto.telefono, id)).toBe(tel);

  // El admin cambia el nombre de una campaña: la página del equipo lo recibe en vivo y rearma su estado.
  const nuevo = `${nombre} bis`;
  const u = await escribirBase(`campanas?id=eq.${q(cid)}`, { rol: 'admin', metodo: 'PATCH', cuerpo: { nombre: nuevo } });
  expect(u.status).toBe(200);
  await expect.poll(() => tieneCampana(page, nuevo), { timeout: 15000 }).toBe(true);
  await expect.poll(() => enRadar(page, () => avisosRecientes()), { timeout: 15000 })
    .toContain(`Alguien del equipo cambió la campaña «${nuevo}»`);

  // El teléfono sigue siendo el nuevo: en memoria y en la ficha.
  expect(await enRadar(page, i => (EDITS[i] || {}).telefono, id)).toBe(tel);
  expect(await enRadar(page, i => PID.get(i).contacto.telefono, id)).toBe(tel);
  await enRadar(page, i => abrir(i), id);
  await expect(page.locator('#ficha')).toContainText(tel);

  await escribirBase(`campanas?id=eq.${q(cid)}`, { rol: 'admin', metodo: 'DELETE' });
  // La edición vuelve a "lo que trae la base" (valor null) para no dejar el texto inventado como vigente.
  await escribirBase('ediciones', { rol: 'equipo', cuerpo: { persona_id: id, campo: 'telefono', valor: null } });
  expect(errores).toEqual([]);
  await contexto.close();
});

test('en B, una campaña que otro borró con el Radar cerrado no vuelve con la copia local', async ({ browser }) => {
  const nombre = unico();
  const r = await escribirBase('campanas', { rol: 'admin', cuerpo: { nombre, tipo: 'campana', origen: 'radar' } });
  expect(r.status).toBe(201);
  const cid = r.filas[0].id;
  await asignar({ campana_id: cid }, 'equipo');   // S81: el equipo solo ve la campaña del admin si está a cargo

  // Primera entrada: la carga de siempre, que deja la copia local con la campaña.
  const { contexto, page, errores } = await abrirComo(browser, 'equipo');
  expect(await tieneCampana(page, nombre)).toBe(true);
  await expect.poll(() => campanasDeLaCopia(page), { timeout: 15000 }).toContain(cid);
  await page.close();   // sin Radar abierto: el borrado no llega en vivo

  // Otra persona la borra.
  const b = await escribirBase(`campanas?id=eq.${q(cid)}`, { rol: 'admin', metodo: 'DELETE' });
  expect(b.status).toBe(200);

  // Segunda entrada, en el mismo navegador: abre con la copia (la campaña todavía está) y la carga real se queda
  // esperando en `contactos` hasta que el test la suelta. Desde el bug #17, al quedar suscrita la página relee las
  // tablas en vivo (campanas entre ellas) sin esperar la carga real: esa lectura también se retiene, o la campaña
  // borrada saldría antes de poder ver que la copia la trajo.
  const otra = await contexto.newPage();
  await enB(otra);
  let soltar;
  const suelta = new Promise(ok => { soltar = ok; });
  await otra.route(/\/rest\/v1\/(contactos|campanas)\b/, async route => { await suelta; await route.continue(); });
  const errores2 = await abrirRadar(otra);
  await expect(otra.locator('#copiaAvisoTxt')).toHaveText(/actualizando…$/);
  await otra.click('#navCamps');
  await expect(otra.locator(`#cpsLista [data-camp="${cid}"]`)).toBeVisible();

  // Llega la carga real: la campaña borrada sale de la lista.
  soltar();
  await expect(otra.locator('#copiaAviso')).toBeHidden({ timeout: 20000 });
  await expect(otra.locator(`#cpsLista [data-camp="${cid}"]`)).toHaveCount(0);
  expect(await tieneCampana(otra, nombre)).toBe(false);

  expect(errores).toEqual([]);
  expect(errores2).toEqual([]);
  await contexto.close();
});
