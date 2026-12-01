// "Deshacer" siempre a la vista (2026-11-17, solo en B). Todo lo que avisa con "Deshacer" entra al historial de la
// sesión: el botón #bDeshacer de la barra y Ctrl/⌘ Z (fuera de un campo de texto) deshacen lo último aunque su aviso
// ya se haya ido. El botón está apagado sin nada que deshacer y su nombre dice qué va a deshacer y el atajo. Si no se
// puede deshacer, el aviso lo dice con el motivo y esa entrada sale del historial. Filtros con nombre único por corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, q, aviso } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36);
const fila = (page, nombre) => page.locator('#fGuardMenu .fgfila', { has: page.locator('.fgaplicar b', { hasText: nombre }) });
const filtrosDe = nombre => leerBase(`filtros_guardados?select=filtros&nombre=eq.${q(nombre)}`).then(l => l.map(f => f.filtros));

/** Borra un filtro guardado desde su menú y espera a que la base lo confirme y a que su aviso se vaya. */
const borrarFiltro = async (page, nombre) => {
  if (!(await page.locator('#fGuardMenu').isVisible())) await page.click('#fGuardBtn');
  await expect(fila(page, nombre)).toBeVisible({ timeout: 15000 });
  await fila(page, nombre).locator('[data-accion="fg-borrar"]').click();
  await page.click('#fGuardMenu [data-accion="fg-borrar-si"]');
  await expect(fila(page, nombre)).toHaveCount(0);
  await expect.poll(() => filtrosDe(nombre)).toEqual([]);
  await expect(aviso(page, 'Filtro borrado')).toHaveCount(0, { timeout: 8000 });
};

test('Deshacer · el botón de la barra y Ctrl/⌘ Z deshacen lo último aunque el aviso ya se haya ido', async ({ page }) => {
  const nombre = `Prueba deshacer ${SUF}`;
  const r = await escribirBase('filtros_guardados', { cuerpo: { nombre, filtros: { orden: 'er' } } });
  expect(r.status).toBe(201);
  try {
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(1500));
    const boton = page.locator('#bDeshacer');

    // sin nada que deshacer: a la vista, apagado y lo dice
    await expect(boton).toBeVisible();
    await expect(boton).toHaveAttribute('aria-disabled', 'true');
    await expect(boton).toHaveAttribute('aria-label', 'Deshacer: nada por ahora');
    await expect(boton).toHaveAttribute('aria-keyshortcuts', /Control\+Z/);
    await page.click('#navBusca');
    await page.waitForSelector('#grid .carta');

    // 1. con el botón de la barra
    await borrarFiltro(page, nombre);
    await expect(boton).toHaveAttribute('aria-disabled', 'false');
    const atajo = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘Z' : 'Ctrl+Z');
    await expect(boton).toHaveAttribute('aria-label', `Deshacer: filtro borrado (${nombre}) · ${atajo}`);
    await expect(boton).toHaveAttribute('title', /^Deshacer: filtro borrado/);
    await boton.click();
    await expect(aviso(page, `Deshecho: filtro borrado (${nombre})`)).toBeVisible();
    await expect.poll(() => filtrosDe(nombre)).toEqual([{ orden: 'er' }]);
    await expect(boton).toHaveAttribute('aria-disabled', 'true');
    await expect(boton).toBeFocused();

    // 2. con Ctrl/⌘ Z: en un campo de texto es el deshacer del navegador y no toca el historial; fuera, sí
    await borrarFiltro(page, nombre);
    await page.locator('#q').focus();
    await page.keyboard.press('ControlOrMeta+z');
    await page.waitForTimeout(500);
    expect(await filtrosDe(nombre)).toEqual([]);
    expect(await enRadar(page, () => entradasDeshacer().length)).toBe(1);
    await page.locator('#q').blur();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(aviso(page, `Deshecho: filtro borrado (${nombre})`)).toBeVisible();
    await expect.poll(() => filtrosDe(nombre)).toEqual([{ orden: 'er' }]);
    expect(await enRadar(page, () => entradasDeshacer().length)).toBe(0);
    expect(errores).toEqual([]);
  } finally {
    await escribirBase(`filtros_guardados?nombre=eq.${q(nombre)}`, { metodo: 'DELETE' });
  }
});

test('Deshacer · si no se puede, el aviso dice "No se pudo deshacer" con el motivo y la entrada sale del historial',
  async ({ page }) => {
  const nombre = `Prueba no deshacer ${SUF}`;
  const r = await escribirBase('filtros_guardados', { cuerpo: { nombre, filtros: { orden: 'seg' } } });
  expect(r.status).toBe(201);
  try {
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(1500));
    await page.click('#navBusca');
    await page.waitForSelector('#grid .carta');
    await borrarFiltro(page, nombre);
    // la base no acepta volver a guardarlo
    await page.route('**/rest/v1/filtros_guardados*', route => route.request().method() === 'POST'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'falla de prueba', code: 'XX000' }) })
      : route.continue());
    await page.click('#bDeshacer');
    const no = aviso(page, `No se pudo deshacer: filtro borrado (${nombre}).`);
    await expect(no).toBeVisible();
    // el aviso está en la caja role="status": el lector de pantalla lo lee
    await expect(page.locator('#avisos')).toHaveAttribute('aria-live', 'polite');
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-disabled', 'true');
    expect(await enRadar(page, () => entradasDeshacer().length)).toBe(0);
    expect(await filtrosDe(nombre)).toEqual([]);
    expect(errores.filter(e => !/500|falla de prueba/.test(String(e)))).toEqual([]);
  } finally {
    await escribirBase(`filtros_guardados?nombre=eq.${q(nombre)}`, { metodo: 'DELETE' });
  }
});

// Lo editado de una persona como está en la base: la última fila de cada campo (null = lo borró).
const vigentes = async id => {
  const v = {};
  for (const f of await leerBase(`ediciones?select=id,campo,valor&persona_id=eq.${q(id)}&order=id`)) {
    if (f.valor === null) delete v[f.campo]; else v[f.campo] = f.valor;
  }
  return v;
};

test('Borrar todo lo editado · pide confirmación con cuántas, no recarga la app y se deshace desde la barra',
  async ({ page }) => {
  // una del seed que ningún otro test toca, con dos correcciones del equipo puestas por la API
  const [{ id }] = await leerBase('personas?select=id&usuario=eq.sintetica_49');
  const EDITADO = { nota: `Nota de prueba ${SUF}`, comuna: 'Comuna Ficticia' };
  for (const [campo, valor] of Object.entries(EDITADO))
    expect((await escribirBase('ediciones', { cuerpo: { persona_id: id, campo, valor } })).status).toBe(201);
  try {
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(1500));
    expect(await enRadar(page, x => EDITS[x], id)).toEqual(EDITADO);
    await page.evaluate(() => { window.__sinRecargar = 'sí'; });
    await enRadar(page, x => abrirEditor(x), id);

    // la confirmación dice cuántas y cuáles; Cancelar no borra nada
    await page.click('#edBorrar');
    const conf = page.locator('#edBorrarConf');
    await expect(conf).toBeVisible();
    await expect(page.locator('#edBorrar')).toHaveAttribute('aria-expanded', 'true');
    await expect(conf).toContainText('¿Borrar las 2 correcciones del equipo sobre @sintetica_49?');
    await expect(conf).toContainText('Nota del equipo y Comuna donde vive vuelven a lo que trae la base. Puedes deshacerlo.');
    await expect(page.locator('#edBorrarSi')).toHaveText('Borrar 2 correcciones');
    await expect(page.locator('#edBorrarSi')).toBeFocused();
    await page.click('#edBorrarNo');
    await expect(conf).toBeHidden();
    expect(await vigentes(id)).toEqual(EDITADO);

    // confirmar: se borra en la base y en pantalla, sin recargar
    await page.click('#edBorrar');
    await page.click('#edBorrarSi');
    await expect(aviso(page, '2 correcciones borradas: @sintetica_49')).toBeVisible();
    await expect.poll(() => vigentes(id)).toEqual({});
    expect(await page.evaluate(() => window.__sinRecargar)).toBe('sí');
    expect(await enRadar(page, x => x in EDITS, id)).toBe(false);
    expect(await enRadar(page, x => PID.get(x).contacto.nota_equipo ?? null, id)).toBeNull();

    // cuando el aviso ya se fue, "Deshacer" de la barra (con la ficha cerrada: su velo tapa la página) lo devuelve
    await expect(aviso(page, 'correcciones borradas')).toHaveCount(0, { timeout: 8000 });
    await page.keyboard.press('Escape');
    const boton = page.locator('#bDeshacer');
    await expect(boton).toHaveAttribute('aria-label', /^Deshacer: 2 correcciones borradas de @sintetica_49 · /);
    await boton.click();
    await expect(aviso(page, 'Deshecho: 2 correcciones borradas de @sintetica_49')).toBeVisible();
    await expect.poll(() => vigentes(id)).toEqual(EDITADO);
    expect(await enRadar(page, x => EDITS[x], id)).toEqual(EDITADO);
    // S86: la nota editada no pisa `nota_equipo` (la "Nota de la planilla"): las notas van al Historial
    expect(await enRadar(page, x => PID.get(x).contacto.nota_equipo ?? null, id)).toBeNull();
    expect(await page.evaluate(() => window.__sinRecargar)).toBe('sí');
    expect(errores).toEqual([]);
  } finally {
    // la deja sin correcciones, como venía en el seed
    for (const campo of Object.keys(EDITADO)) await escribirBase('ediciones', { cuerpo: { persona_id: id, campo, valor: null } });
  }
});

test('Editar un creador · "Deshacer" vuelve los campos, salvo que alguien los haya editado después', async ({ page }) => {
  const [{ id }] = await leerBase('personas?select=id&usuario=eq.sintetica_50');
  // un campo de la plantilla que va a `ediciones`: la nota ya no está en el editor (S86, va al Historial) y RUT,
  // teléfono, correo y dirección van a `contactos` (S112, SEG-1)
  const CAMPO = 'comuna';
  try {
    const errores = await abrirRadar(page);
    await enRadar(page, () => duracionAvisos(1500));
    const editar = async valor => {
      await enRadar(page, x => abrirEditor(x), id);
      await page.fill(`#ed_${CAMPO}`, valor);
      await page.click('#edGuardar');
      await enRadar(page, () => guardadosPendientes());
      await expect.poll(() => vigentes(id).then(v => v[CAMPO] ?? null)).toBe(valor || null);
    };

    // 1. editar y deshacer desde la barra cuando el aviso ya se fue
    await editar(`Primera ${SUF}`);
    await expect(aviso(page, 'Guardado')).toHaveCount(0, { timeout: 8000 });
    await page.keyboard.press('Escape');
    await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', /^Deshacer: edición de @sintetica_50 · /);
    await page.click('#bDeshacer');
    await expect(aviso(page, 'Deshecho: edición de @sintetica_50')).toBeVisible();
    await expect.poll(() => vigentes(id).then(v => v[CAMPO] ?? null)).toBeNull();

    // 2. editar; otra persona edita el mismo campo después; Ctrl/⌘ Z no la pisa y dice por qué
    await editar(`Segunda ${SUF}`);
    await page.keyboard.press('Escape');
    expect((await escribirBase('ediciones', { rol: 'equipo2', cuerpo: { persona_id: id, campo: CAMPO, valor: `De otra ${SUF}` } })).status).toBe(201);
    await page.evaluate(() => /** @type {HTMLElement | null} */ (document.activeElement)?.blur());
    await page.keyboard.press('ControlOrMeta+z');
    await expect(aviso(page, 'No se pudo deshacer: edición de @sintetica_50. La plantilla de @sintetica_50 se volvió a editar después de este cambio.')).toBeVisible();
    expect((await vigentes(id))[CAMPO]).toBe(`De otra ${SUF}`);
    expect(await enRadar(page, () => entradasDeshacer().length)).toBe(0);
    expect(errores).toEqual([]);
  } finally {
    await escribirBase('ediciones', { cuerpo: { persona_id: id, campo: CAMPO, valor: null } });
  }
});

test('Personalidad · poner una etiqueta también se deshace, desde la barra, cuando el aviso ya se fue', async ({ page }) => {
  // una del seed que ningún otro test toca
  const [{ id }] = await leerBase('personas?select=id&usuario=eq.sintetica_38');
  const etiquetas = async () => (await leerBase(`personas?select=personalidad&id=eq.${q(id)}`))[0].personalidad || [];
  const antes = await etiquetas();
  const v = ['Carismático', 'Serio', 'Gracioso', 'Elegante'].find(x => !antes.includes(x));
  const errores = await abrirRadar(page);
  await enRadar(page, () => duracionAvisos(1500));
  await enRadar(page, x => abrir(x), id);
  await page.click(`#ficha .pchip2[data-v="${v}"]`);
  await expect.poll(etiquetas).toContain(v);
  await expect(aviso(page, `Etiqueta puesta: ${v}`)).toBeVisible();
  await expect(aviso(page, 'Etiqueta puesta')).toHaveCount(0, { timeout: 8000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#bDeshacer')).toHaveAttribute('aria-label', new RegExp(`^Deshacer: etiqueta «${v}» puesta a @sintetica_38 · `));
  await page.click('#bDeshacer');
  await expect(aviso(page, `Deshecho: etiqueta «${v}» puesta a @sintetica_38`)).toBeVisible();
  await expect.poll(etiquetas).toEqual(antes);
  expect(errores).toEqual([]);
});
