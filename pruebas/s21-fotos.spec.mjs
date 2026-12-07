// S21 · Fotos de los creadores en Supabase Storage. Todo con imágenes sintéticas (un cuadrado de color armado
// acá mismo) y con creadores del seed que ningún otro test toca (sintetica_30 a sintetica_36).
import { test, expect } from '@playwright/test';
import { deflateSync } from 'node:zlib';
import { abrirRadar, enRadar, recargarAlDia, q, abrirComo } from './radar.mjs';
import { rutaFoto } from '../src/calculo/fotos.js';
import { leerBase, sesionDe, supabaseLocal } from './sesiones.mjs';

/* ---------- imágenes sintéticas ---------- */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const trozo = (tipo, datos) => {
  const t = Buffer.concat([Buffer.from(tipo), datos]);
  const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(t));
  return Buffer.concat([largo, t, crc]);
};
/** Un PNG de un solo color, de lado x lado. */
const png = (lado = 64, [r, g, b] = [200, 40, 90]) => {
  const fila = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: lado }, () => [r, g, b]).flat())]);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(lado, 0); ihdr.writeUInt32BE(lado, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', ihdr),
    trozo('IDAT', deflateSync(Buffer.concat(Array.from({ length: lado }, () => fila)))), trozo('IEND', Buffer.alloc(0))]);
};

/* ---------- Storage por la API, sin pasar por la app ---------- */
const storage = async (ruta, { rol = 'equipo', metodo = 'GET', cuerpo, tipo, extra = {} } = {}) => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/storage/v1/${ruta}`, {
    method: metodo,
    headers: { apikey: clave, Authorization: `Bearer ${sesionDe(rol).access_token}`, ...(tipo ? { 'Content-Type': tipo } : {}), ...extra },
    body: cuerpo,
  });
  const texto = await r.text();
  let json = null; try { json = JSON.parse(texto); } catch { /* no es JSON */ }
  return { status: r.status, ok: r.ok, json };
};
const subirPorApi = (ruta, cuerpo, tipo, rol) =>
  storage(`object/fotos/${ruta}`, { rol, metodo: 'POST', cuerpo, tipo, extra: { 'x-upsert': 'true' } });
const firmarPorApi = (rutas, rol) =>
  storage('object/sign/fotos', { rol, metodo: 'POST', tipo: 'application/json', cuerpo: JSON.stringify({ expiresIn: 60, paths: rutas }) });
const listarPorApi = (busqueda, rol = 'equipo') =>
  storage('object/list/fotos', { rol, metodo: 'POST', tipo: 'application/json', cuerpo: JSON.stringify({ prefix: 'personas', search: nombre(busqueda).replace('.webp', ''), limit: 10 }) });

const nombre = (id) => rutaFoto(id).split('/')[1];
const idDePersona = async (usuario) => (await leerBase(`personas?select=id&usuario=eq.${usuario}`))[0].id;
const fotoEnBase = async (id) => (await leerBase(`personas?select=foto&id=eq.${q(id)}`))[0].foto;

const subirPorEditor = async (page, id, archivo) => {
  await enRadar(page, (id) => abrirEditor(id), id);
  await page.setInputFiles('#edFoto', archivo);
  await expect(page.locator('#edFotoMsg')).toContainText('Lista');
  await page.click('#edGuardar');
  await page.waitForSelector('#cmpw:not(.on)');
  await enRadar(page, () => guardadosPendientes());
  // al guardar, el editor abre la ficha de la persona a los 200 ms: se espera y se cierra, para que no se abra encima
  // de lo que el test abra después (el editor otra vez, en 21.6)
  await expect(page.locator('#ficha.on')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#ovl.on')).toHaveCount(0);
};
const buscarCarta = async (page, usuario) => {
  // el editor abre la ficha de la persona al guardar: se cierra
  await page.waitForTimeout(600);   // abre a los 200 ms de guardar
  if (await page.locator('#ovl.on').count()) await page.keyboard.press('Escape');
  await expect(page.locator('#ovl.on')).toHaveCount(0);
  await page.click('#navBusca');
  await enRadar(page, (u) => { F.q = u; $('q').value = u; primeraPagina(); render(); }, usuario);
  return page.locator('#grid .carta .ranura');
};

test('21.1 · un miembro sube una foto y la carta la muestra tras recargar, en otra sesión', async ({ browser }) => {
  const id = await idDePersona('sintetica_31');
  const A = await abrirComo(browser, 'equipo');
  await subirPorEditor(A.page, id, { name: 'foto.png', mimeType: 'image/png', buffer: png(300) });

  // la ruta quedó en la fila y el objeto en el bucket, ya achicado a webp
  expect(await fotoEnBase(id)).toBe(rutaFoto(id));
  const objetos = await listarPorApi(id);
  expect(objetos.json.map(o => o.name)).toContain(nombre(id));
  expect(objetos.json.find(o => o.name === nombre(id)).metadata.mimetype).toBe('image/webp');
  expect(await enRadar(A.page, (id) => PID.get(id).foto, id)).toBe(rutaFoto(id));

  // otra sesión, otro usuario: la ve
  const B = await abrirComo(browser, 'admin');
  const ranura = await buscarCarta(B.page, 'sintetica_31');
  const img = ranura.locator('img');
  await expect(img).toHaveCount(1);
  await expect(img).toHaveAttribute('src', /\/storage\/v1\/object\/sign\/fotos\/personas\//);
  await expect.poll(() => img.evaluate(el => el.complete && el.naturalWidth)).toBe(256);
  await expect(img).toHaveAttribute('loading', 'lazy');
  await expect(img).toHaveAttribute('decoding', 'async');
  expect(A.errores).toEqual([]);
  expect(B.errores).toEqual([]);
  await A.contexto.close(); await B.contexto.close();
});

test('21.2 · quien no es miembro no puede subir ni ver fotos', async () => {
  const id = await idDePersona('sintetica_32');
  const ruta = rutaFoto(id);
  expect((await subirPorApi(ruta, png(), 'image/webp', 'equipo')).ok).toBe(true);   // control: un miembro sí puede

  const subida = await subirPorApi('personas/' + nombre(id).replace('.webp', '-intruso.webp'), png(), 'image/webp', 'sinacceso');
  expect(subida.ok).toBe(false);
  expect((await listarPorApi(id, 'equipo')).json.map(o => o.name)).not.toContain(nombre(id).replace('.webp', '-intruso.webp'));

  const reemplazo = await subirPorApi(ruta, png(32), 'image/webp', 'sinacceso');   // upsert sobre la de otro
  expect(reemplazo.ok).toBe(false);

  const firmadas = await firmarPorApi([ruta], 'sinacceso');
  expect((firmadas.json || []).filter(x => x.signedURL || x.signedUrl)).toEqual([]);
  expect((await listarPorApi(id, 'sinacceso')).json ?? []).toEqual([]);
  const borrar = await storage('object/fotos', { rol: 'sinacceso', metodo: 'DELETE', tipo: 'application/json', cuerpo: JSON.stringify({ prefixes: [ruta] }) });
  expect(Array.isArray(borrar.json) ? borrar.json : []).toEqual([]);
  expect((await listarPorApi(id, 'equipo')).json.map(o => o.name)).toContain(nombre(id));   // sigue ahí

  // control: el miembro sí la firma
  expect((await firmarPorApi([ruta], 'equipo')).json.filter(x => x.signedURL || x.signedUrl)).toHaveLength(1);
});

test('21.3 · un archivo de otro tipo o demasiado grande se rechaza con un mensaje', async ({ page }) => {
  const errores = await abrirRadar(page);
  const id = await idDePersona('sintetica_33');
  const subidas = [];
  page.on('request', r => { if (r.method() !== 'GET' && r.url().includes('/storage/v1/object/fotos/')) subidas.push(r.url()); });
  await enRadar(page, (id) => abrirEditor(id), id);

  await page.setInputFiles('#edFoto', { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('no soy una foto') });
  await expect(page.locator('#edFotoMsg')).toContainText('no es una imagen');

  await page.setInputFiles('#edFoto', { name: 'enorme.png', mimeType: 'image/png', buffer: Buffer.alloc(21 * 1048576) });
  await expect(page.locator('#edFotoMsg')).toContainText('el máximo es 20 MB');

  await page.click('#edGuardar');
  await page.waitForSelector('#cmpw:not(.on)');
  await enRadar(page, () => guardadosPendientes());
  expect(subidas).toEqual([]);
  expect(await fotoEnBase(id)).toBeNull();
  expect(errores).toEqual([]);
});

test('21.4 · el bucket también rechaza el tipo y el tamaño', async () => {
  const id = await idDePersona('sintetica_34');
  const tipo = await subirPorApi(rutaFoto(id), Buffer.from('texto'), 'text/plain');
  expect(tipo.ok).toBe(false);
  expect([400, 415]).toContain(tipo.status);
  const grande = await subirPorApi(rutaFoto(id), Buffer.alloc(600 * 1024), 'image/webp');
  expect(grande.ok).toBe(false);
  expect([400, 413]).toContain(grande.status);
  expect((await listarPorApi(id)).json.map(o => o.name)).not.toContain(nombre(id));
  // fuera de personas/ tampoco se sube
  expect((await subirPorApi('otra/' + nombre(id), png(), 'image/webp')).ok).toBe(false);
});

test('21.5 · la grilla de 40 cartas pide las URLs en una sola petición por página', async ({ page }) => {
  const errores = await abrirRadar(page);
  const real = await idDePersona('sintetica_30');
  expect((await subirPorApi(rutaFoto(real), png(), 'image/webp')).ok).toBe(true);

  const firmas = [];
  page.on('request', r => { if (r.url().includes('/storage/v1/object/sign/fotos')) firmas.push(r.postDataJSON()); });

  await page.click('#navBusca');
  // A todos les damos una ruta distinta (casi todas sin objeto: quedan con iniciales) y se vuelve a pintar.
  await enRadar(page, (real, rutaReal) => {
    P.forEach(p => { p.foto = p.id === real ? rutaReal : 'personas/' + p.id.replace(/[^A-Za-z0-9._-]/g, '_') + '.webp'; });
    primeraPagina(); F.q = ''; $('q').value = ''; render();
  }, real, rutaFoto(real));
  await expect(page.locator('#grid .carta')).toHaveCount(40);
  await expect.poll(() => firmas.length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(firmas).toHaveLength(1);
  expect(new Set(firmas[0].paths).size).toBeGreaterThanOrEqual(40);

  // las que no tienen objeto se quedan con las iniciales; la real, con su imagen
  await expect(page.locator('#grid .carta .ranura .ini').first()).toBeVisible();
  await expect(page.locator('#grid .carta .ranura img[src*="/object/sign/fotos/"]')).toHaveCount(
    await page.locator('#grid .carta[data-id="' + real + '"]').count());

  // volver a pintar la misma página no pide nada: está en memoria
  await enRadar(page, () => render());
  await page.waitForTimeout(400);
  expect(firmas).toHaveLength(1);
  expect(errores).toEqual([]);
});

test('21.6 · borrar la foto elimina el objeto y vuelve a las iniciales', async ({ page }) => {
  const errores = await abrirRadar(page);
  const id = await idDePersona('sintetica_35');
  await subirPorEditor(page, id, { name: 'foto.png', mimeType: 'image/png', buffer: png() });
  expect(await fotoEnBase(id)).toBe(rutaFoto(id));

  await enRadar(page, (id) => abrirEditor(id), id);
  await page.click('#edQuitarFoto');
  await expect(page.locator('#edPrev .ini')).toBeVisible();
  await page.click('#edGuardar');
  await page.waitForSelector('#cmpw:not(.on)');
  await enRadar(page, () => guardadosPendientes());

  expect(await fotoEnBase(id)).toBeNull();
  expect((await listarPorApi(id)).json.map(o => o.name)).not.toContain(nombre(id));
  const ranura = await buscarCarta(page, 'sintetica_35');
  await expect(ranura.locator('.ini')).toBeVisible();
  await expect(ranura.locator('img')).toHaveCount(0);
  await recargarAlDia(page);
  expect(await enRadar(page, (id) => PID.get(id).foto ?? null, id)).toBeNull();
  expect(errores).toEqual([]);
});

test('21.7 · las fotos en base64 de "Importar mis datos" suben a Storage y no quedan en las ediciones', async ({ page }) => {
  const errores = await abrirRadar(page);
  const id = await idDePersona('sintetica_36');
  const dataUrl = 'data:image/webp;base64,' + png(48).toString('base64');
  const plan = { altas: [], campanas: [], propuestas: [], pers: [], aud: [],
    ediciones: [{ persona_id: id, campo: 'foto', valor: dataUrl }, { persona_id: id, campo: 'nota', valor: 'Nota S21 importada' }] };

  const r = await enRadar(page, (plan) => importarTrabajo(plan).then(x => ({ hecho: x.hecho, falla: x.falla || null })), plan);
  expect(r).toEqual({ hecho: ['altas', 'fotos', 'ediciones', 'campañas', 'propuestas', 'personalidad', 'audiencias'], falla: null });
  expect(await fotoEnBase(id)).toBe(rutaFoto(id));
  expect((await listarPorApi(id)).json.map(o => o.name)).toContain(nombre(id));
  const campos = (await leerBase(`ediciones?select=campo&persona_id=eq.${q(id)}`)).map(e => e.campo);
  expect(campos).toContain('nota');
  expect(campos).not.toContain('foto');

  // importar de nuevo no pisa la foto que ya está
  const antes = (await listarPorApi(id)).json.find(o => o.name === nombre(id)).updated_at;
  await enRadar(page, (plan) => importarTrabajo(plan), { ...plan, ediciones: [plan.ediciones[0]] });
  expect((await listarPorApi(id)).json.find(o => o.name === nombre(id)).updated_at).toBe(antes);

  // una que no es webp ni jpeg se rechaza y no entra
  const otra = await idDePersona('sintetica_37');
  const mala = await enRadar(page, (plan) => importarTrabajo(plan).then(x => ({ falla: x.falla, hecho: x.hecho })), {
    ...plan, ediciones: [{ persona_id: otra, campo: 'foto', valor: 'data:image/png;base64,' + png(8).toString('base64') }] });
  expect(mala).toEqual({ falla: 'fotos', hecho: ['altas'] });
  expect(await fotoEnBase(otra)).toBeNull();
  expect(errores).toEqual([]);
});
