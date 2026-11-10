// S75 · Remates de la verificación del 2026-11-10 (docs/slices/S75-remates-de-la-verificacion.md).
//
//   * Home: los KPI "Campañas activas" y "Campañas finalizadas" no cuentan las archivadas en B (A no cambia).
// Todo sintético: lo que se crea lleva un nombre único por corrida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const enB = page => page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));

// Suma a la memoria (no a la base) una campaña activa y una finalizada, archivadas, y repinta el Home. Todo en una
// sola evaluación, sin esperas: un cambio en vivo de otro test no se cuela entre el antes y el después.
const kpisAntesYDespues = page => enRadar(page, () => {
  const leer = () => ['Campañas activas', 'Campañas finalizadas'].map(l => Number([...document.querySelectorAll('#hKpis .hk')]
    .find(el => el.textContent.includes(l)).querySelector('b').textContent.replace(/\D/g, '')));
  pintarHome();
  const antes = leer();
  M.campanas.push(
    { nombre: 'S75 archivada activa', tipo: 'campana', desde: '2026-01-01', hasta: '2099-01-01',
      archivada_en: '2026-11-01T00:00:00Z' },
    { nombre: 'S75 archivada terminada', tipo: 'campana', desde: '2020-01-01', hasta: '2020-02-01',
      archivada_en: '2026-11-01T00:00:00Z' });
  pintarHome();
  const despues = leer();
  M.campanas.splice(-2);
  pintarHome();
  return { antes, despues };
});

test('75.3 · en B, los KPI de campañas del Home no cuentan las archivadas', async ({ page }) => {
  await enB(page);
  const errores = await abrirRadar(page);
  const { antes, despues } = await kpisAntesYDespues(page);
  expect(despues).toEqual(antes);
  expect(errores).toEqual([]);
});

test('75.3 · en A, los KPI siguen contando todas (A no cambia)', async ({ page }) => {
  const errores = await abrirRadar(page);
  const { antes, despues } = await kpisAntesYDespues(page);
  expect(despues).toEqual(antes.map(n => n + 1));
  expect(errores).toEqual([]);
});
