// S33 — Eficiencia para el administrador, solo en B. Ver docs/slices/S33-eficiencia-admin.md.
//
// La base es compartida por todos los tests de la corrida (ver "Cómo probar" en CLAUDE.md): las cifras del equipo
// se comparan por rango (lo que había antes ≤ lo pintado ≤ lo que hay después), y las cargas contra la bitácora
// `importaciones`, que en la corrida de la CI tiene la fila que dejó el importador al cargar el fixture.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, cambiarDiseno } from './radar.mjs';
import { leerBase, idDe } from './sesiones.mjs';

const nf = n => n.toLocaleString('es-CL');
const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
const kpi = (page, texto) => page.locator('#efKpis .kpi', { hasText: texto }).locator('b');

test('33.1 · en B, el admin abre Eficiencia desde la barra lateral y las cifras suman lo que hay en la base', async ({ page }) => {
  await enB(page);
  // Las del admin: las del equipo no sirven de piso con la suite en paralelo (mejoras: 2 workers). Otro test elimina a
  // su usuario de prueba y sus sesiones quedan sin autor (actividad.user_id, on delete set null): ya no se cuentan.
  const contarMias = () => leerBase(`actividad?select=id&tipo=eq.sesion&user_id=eq.${idDe('admin')}`, { rol: 'admin', contar: true });
  const misAntes = await contarMias();
  const cargas = await leerBase('importaciones?select=id,fuente,filas,cuentas,ok&order=inicio.desc', { rol: 'admin' });

  const errores = await abrirRadar(page, { rol: 'admin' });
  await expect(page.locator('html')).toHaveAttribute('data-diseno', 'b');
  await expect(page.locator('[data-ir-b="efic"]')).toBeVisible();
  await page.click('[data-ir-b="efic"]');
  await page.waitForSelector('#vEfic:not(.oculto)');
  await page.selectOption('#efPeriodo', 'todo');
  await expect(page.locator('#vEfic')).toHaveAttribute('data-estado', 'listo');
  await expect(page.locator('#vEfic')).toHaveAttribute('data-periodo', 'todo');

  // Las cargas: una fila por corrida del importador, con el total del período al pie.
  const filas = page.locator('#efCargasTabla tbody tr');
  expect(cargas.length).toBeGreaterThanOrEqual(1);
  await expect(filas).toHaveCount(cargas.length);
  await expect(page.locator('#efCargasFilas')).toHaveText(nf(cargas.reduce((a, c) => a + c.filas, 0)));
  await expect(page.locator('#efCargasCuentas')).toHaveText(nf(cargas.reduce((a, c) => a + c.cuentas, 0)));
  await expect(kpi(page, /cargas? hechas?/)).toHaveText(nf(cargas.length));
  for (const c of cargas) {
    const fila = page.locator(`#efCargasTabla tbody tr[data-id="${c.id}"]`);
    await expect(fila).toHaveAttribute('data-ok', c.ok ? '1' : '0');
    await expect(fila).toContainText(nf(c.filas));
  }

  // El uso: la sesión del admin que acaba de entrar ya cuenta (la cola se vació antes de leer), en su fila y en el
  // total del equipo.
  const miFila = page.locator(`#efUsoTabla tbody tr[data-uid="${idDe('admin')}"]`);
  await expect(miFila).toHaveCount(1);
  const misPintadas = Number((await miFila.locator('td.total').textContent()).replace(/\./g, ''));
  expect(misPintadas).toBeGreaterThanOrEqual(misAntes + 1);
  expect(misPintadas).toBeLessThanOrEqual(await contarMias());
  const sesionesPintadas = Number((await kpi(page, 'sesiones del equipo').textContent()).replace(/\./g, ''));
  expect(sesionesPintadas).toBeGreaterThanOrEqual(misPintadas);

  // Cambiar la cifra no vuelve a leer: la tabla pasa a vistas al tiro.
  await page.selectOption('#efMetrica', 'vistas');
  await expect(page.locator('#vEfic')).toHaveAttribute('data-estado', 'listo');
  expect(Number((await miFila.locator('td.total').textContent()).replace(/\./g, ''))).toBeGreaterThanOrEqual(1);

  // El lugar del costo de scraping existe y no inventa cifras.
  await expect(page.locator('#efRecursos .cf.pendiente b')).toHaveText('—');
  await expect(page.locator('#efRecursos .cf.pendiente')).toContainText('Apify');
  expect(errores).toEqual([]);
});

test('33.2 · un miembro equipo no ve la pestaña ni puede leer importaciones', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  await expect(page.locator('[data-ir-b="efic"]')).toBeHidden();
  // La RLS: a equipo le devuelve 0 filas (el admin ve al menos la carga del fixture).
  expect(await leerBase('importaciones?select=id&limit=1')).toEqual([]);
  expect((await leerBase('importaciones?select=id&limit=1', { rol: 'admin' })).length).toBe(1);
  expect(errores).toEqual([]);
});

test('33.3 · en A nada cambia: el atajo no existe y la vista solo avisa; al pasar a B se pinta sin recargar', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });
  await expect(page.locator('[data-ir-b="efic"]')).toBeHidden();
  // S40 sumó Eficiencia al menú Más de B: en A ese botón queda oculto
  await expect(page.locator('[data-ir="efic"]')).toBeHidden();
  await enRadar(page, () => irA('efic'));
  await page.waitForSelector('#vEfic:not(.oculto)');
  await expect(page.locator('#efKpis .nota')).toContainText('versión B');
  await expect(page.locator('#efSecciones')).toBeHidden();
  await expect(page.locator('#vEfic')).not.toHaveAttribute('data-estado', /./);

  await cambiarDiseno(page, 'b');
  await expect(page.locator('html')).toHaveAttribute('data-diseno', 'b');
  await expect(page.locator('#vEfic')).toHaveAttribute('data-estado', 'listo');
  await expect(page.locator('#efSecciones')).toBeVisible();
  await expect(page.locator('#efKpis .kpi')).toHaveCount(4);

  await cambiarDiseno(page, 'a');
  await expect(page.locator('html')).not.toHaveAttribute('data-diseno', /./);
  await expect(page.locator('#efKpis .nota')).toContainText('versión B');
  expect(errores).toEqual([]);
});
