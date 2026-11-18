// S43 · Acciones en lote en la vista de lista de Creadores (solo en B): una casilla por fila y "toda la página"
// en la cabecera; con alguien elegido, una barra con "N elegidos", Agregar a campaña…, Agregar a propuesta…,
// Exportar a Excel y Quitar selección. La selección sobrevive al cambiar de página y, desde S83, también a los filtros
// (la barra dice cuántos no se ven). En A no hay casillas. La campaña y la propuesta son sintéticas, con nombre único por
// corrida, y se borran al final. En la base y en el Excel se miran conteos e ids, nunca datos de contacto.
import { test, expect } from '@playwright/test';
import readXlsxFile from 'read-excel-file/node';
import { abrirRadar } from './radar.mjs';
import { leerBase, escribirBase } from './sesiones.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const q = s => encodeURIComponent(s);
const irALista = async page => {
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await page.waitForSelector('#grid .carta');
  await page.click('#bLista');
  await page.waitForSelector('#lbody tr');
};
const casillas = page => page.locator('#lbody input[data-sel]');
const barra = page => page.locator('#loteBarra');
const elegirDestino = async (page, panel, nombre) => {
  await page.click(`#loteBarra [data-panel="${panel}"]`);
  await expect(page.locator('#lotePanel')).toBeVisible();
  await page.fill('#loteDestino', nombre);
  await page.locator('#loteDestino-lista [role="option"]', { hasText: nombre }).click();
  await page.click('#loteBarra [data-accion="lote-agregar"]');
};

test('43.1 · en B: elegir 3, agregarlos a una campaña (repetir no duplica), a una propuesta y exportar a Excel',
  async ({ page }) => {
    const suf = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const campId = `s43-${suf}`, campNom = `Prueba S43 ${suf}`, propNom = `Propuesta S43 ${suf}`;
    const c = await escribirBase('campanas', { cuerpo: { id: campId, nombre: campNom, tipo: 'campana', origen: 'radar' } });
    expect(c.status).toBe(201);
    const pr = await escribirBase('propuestas', { cuerpo: { nombre: propNom, brief: {}, seleccion: [] } });
    expect(pr.status).toBe(201);
    try {
      await enB(page);
      const errores = await abrirRadar(page);
      await irALista(page);
      await expect(page.locator('#vBusca th.lsel')).toBeVisible();
      await expect(barra(page)).toBeHidden();

      // elegir 3: la barra dice cuántos y la cabecera queda a medias
      for (let i = 0; i < 3; i++) await casillas(page).nth(i).check();
      await expect(barra(page)).toBeVisible();
      await expect(barra(page).locator('.n')).toContainText('3 elegidos');
      expect(await page.locator('#loteTodos').evaluate(el => el.indeterminate)).toBe(true);
      const ids = await casillas(page).evaluateAll(els => els.slice(0, 3).map(el => el.dataset.id));
      // un clic en la casilla no abre la ficha
      await expect(page.locator('#ovl.on, .ovl.on')).toHaveCount(0);

      // la selección sobrevive al cambiar de página
      await page.click('#masw [data-pg="2"]');
      await expect(page.locator('#masw [aria-current="page"]')).toHaveText('2');
      await expect(barra(page).locator('.n')).toContainText('3 elegidos');
      await page.click('#masw [data-pg="1"]');
      await expect(casillas(page).nth(0)).toBeChecked();
      await expect(casillas(page).nth(2)).toBeChecked();

      // a la campaña: entran los 3
      await elegirDestino(page, 'campana', campNom);
      await expect(barra(page).locator('.lotemsg')).toContainText(`3 agregados a «${campNom}»`);
      const ruta = `campana_creadores?select=persona_id&campana_id=eq.${q(campId)}`;
      expect((await leerBase(ruta)).map(f => f.persona_id).sort()).toEqual([...ids].sort());
      // otra vez la misma: nadie se repite
      await elegirDestino(page, 'campana', campNom);
      await expect(barra(page).locator('.lotemsg')).toContainText(`Ninguno nuevo: los 3 ya estaban en «${campNom}»`);
      expect(await leerBase(ruta)).toHaveLength(3);

      // a la propuesta: su selección suma los 3 y sube de versión
      await elegirDestino(page, 'propuesta', propNom);
      await expect(barra(page).locator('.lotemsg')).toContainText(`3 agregados a «${propNom}»`);
      const [prop] = await leerBase(`propuestas?select=seleccion,version&nombre=eq.${q(propNom)}`);
      expect([...prop.seleccion].sort()).toEqual([...ids].sort());
      expect(prop.version).toBe(2);

      // Exportar a Excel: un .xlsx con la cabecera de la lista y una fila por elegido, sin columnas de contacto
      const [descarga] = await Promise.all([
        page.waitForEvent('download'),
        page.click('#loteBarra [data-accion="lote-excel"]'),
      ]);
      expect(descarga.suggestedFilename()).toMatch(/^Creadores elegidos \d{4}-\d{2}-\d{2}\.xlsx$/);
      const filas = (await readXlsxFile(await descarga.path()))[0].data;
      expect(filas).toHaveLength(4);
      const cab = filas[0].map(x => String(x).toLowerCase());
      expect(cab).toContain('usuario');
      expect(cab).toContain('seguidores');
      for (const no of ['rut', 'teléfono', 'telefono', 'dirección', 'direccion', 'correo', 'email', 'contacto'])
        expect(cab.some(x => x.includes(no))).toBe(false);

      // S83: cambiar los filtros ya no limpia la selección (la barra dice cuántos no se ven, si alguno)
      await page.locator('#tags .tag[data-t="red"]').first().click();
      await expect(barra(page).locator('.n')).toContainText('3 elegidos');
      await page.locator('#tags .tag[data-t="red"]').first().click();
      await page.click('#loteBarra [data-accion="lote-quitar"]');
      await expect(barra(page)).toBeHidden();

      // "toda la página" y "Quitar selección"
      await page.locator('#loteTodos').check();
      const n = await casillas(page).count();
      await expect(barra(page).locator('.n b')).toHaveText(String(n));
      await page.click('#loteBarra [data-accion="lote-quitar"]');
      await expect(barra(page)).toBeHidden();
      expect(errores).toEqual([]);
    } finally {
      await escribirBase(`campanas?id=eq.${q(campId)}`, { metodo: 'DELETE' });
      await escribirBase(`propuestas?nombre=eq.${q(propNom)}`, { metodo: 'DELETE' });
    }
  });

test('43.2 · en A la lista no tiene casillas ni barra', async ({ page }) => {
  const errores = await abrirRadar(page);
  await irALista(page);
  await expect(casillas(page)).toHaveCount(0);
  await expect(page.locator('#vBusca th.lsel')).toBeHidden();
  await expect(barra(page)).toBeHidden();
  expect(errores).toEqual([]);
});
