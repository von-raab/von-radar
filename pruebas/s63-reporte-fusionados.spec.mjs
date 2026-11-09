// S63 (H-bug 6) · Una persona con una fila por red en la campaña (dos `personas` con el mismo usuario normalizado)
// es un solo creador en el reporte final, en el Radar y en /p/reporte/<token>, y los dos dicen las mismas cifras.
// Datos sintéticos con un sufijo de esta corrida; se borran al final.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna } from './radar.mjs';
import { escribirBase } from './sesiones.mjs';

const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const q = encodeURIComponent;

const leerReporte = scope => scope.locator('.rf').evaluate(rf => ({
  kpis: [...rf.querySelectorAll('.rf-kpi')].map(k => [k.dataset.kpi, k.querySelector('.rf-kpi-val').textContent.trim(),
    k.querySelector('.rf-kpi-nota').textContent.trim()]),
  mejores: [...rf.querySelectorAll('.rf-pieza')].map(p => [p.dataset.link, p.querySelector('.rf-pieza-quien b').textContent.trim(),
    p.querySelector('.rf-pieza-cifras').textContent.replace(/\s+/g, ' ').trim()]),
  creadores: [...rf.querySelectorAll('#rfCreadores tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim())),
  total: [...rf.querySelectorAll('#rfCreadores tfoot td.r')].map(td => td.textContent.trim()),
}));

test('63.6 · la persona con una fila por red es un solo creador, y el reporte del Radar y el público coinciden',
  async ({ page, browser }) => {
  test.setTimeout(120000);
  const cod = `s63-camp-${SUF}`;
  const ig = `manual-s63-${SUF}-ig`, tt = `manual-s63-${SUF}-tt`;
  const usuario = `S63Fus${SUF}`, norm = usuario.toLowerCase();
  const link = `https://www.tiktok.com/@${norm}/video/63${SUF}`;
  try {
    // dos plantillas del mismo usuario (como las deja una campaña importada: una por red)
    expect((await escribirBase('personas', { cuerpo: [
      { id: ig, usuario, usuario_norm: norm, seg: 8000, origen: 'manual' },
      { id: tt, usuario: '@' + norm, usuario_norm: norm, seg: 2000, origen: 'manual' },
    ] })).status).toBe(201);
    expect((await escribirBase('cuentas', { cuerpo: [
      { persona_id: ig, red: 'INSTA', usuario: norm, usuario_norm: norm, seg: 8000 },
      { persona_id: tt, red: 'TIK_TOK', usuario: norm, usuario_norm: norm, seg: 2000 },
    ] })).status).toBe(201);
    expect((await escribirBase('campanas', { cuerpo: { id: cod, nombre: `Campaña S63 ${SUF}`, tipo: 'campana',
      cliente: 'Cliente S63', desde: '2026-10-01', hasta: '2026-12-20', origen: 'radar' } })).status).toBe(201);
    expect((await escribirBase('campana_creadores', { cuerpo: [
      { campana_id: cod, persona_id: ig, piezas: 2, activado: true, impresiones: 3000, emv: 40000 },
      { campana_id: cod, persona_id: tt, piezas: 1, activado: false, impresiones: 500, emv: 6000 },
    ] })).status).toBe(201);
    expect((await escribirBase('piezas', { cuerpo: { persona_id: tt, campana_id: cod, link, red: 'TIK_TOK', tipo: 'video',
      fecha: '2026-11-01', impresiones: 900, alcance: 700, er: 0.04, emv: 9000, extra: { origen: 'radar' } } })).status).toBe(201);

    await page.addInitScript(() => localStorage.setItem('radar_diseno_clasico', '0'));
    const errores = await abrirRadar(page);
    // el Radar las funde: una persona, un creador de la campaña
    expect(await enRadar(page, (cod) => {
      const c = todasCampanas().find(x => x.id === cod);
      return cifrasDeCampana(P, c).invitados;
    }, cod)).toBe(1);
    await enRadar(page, id => abrirCampanaVista(id), cod);
    await page.click('#cvReporte');
    await expect(page.locator('#vRepFinal')).toBeVisible();
    await expect(page.locator('#rfCreadores tbody tr')).toHaveCount(1);
    await expect(page.locator('#rfKpis [data-kpi="creadores"] .rf-kpi-nota')).toHaveText('de 1 invitado');
    const radar = await leerReporte(page.locator('#vRepFinal'));

    await page.click('#rfCompartirBtn');
    const comp = page.locator('#rfCompartir');
    await comp.locator('[data-accion="enlace-crear"]').click();
    const url = await comp.locator('[data-enlace-url]').inputValue();
    const ruta = new URL(url).pathname;
    expect(errores).toEqual([]);

    // sin sesión: lo mismo, un solo creador
    const ctx = await browser.newContext();
    const anon = await ctx.newPage();
    const e2 = [];
    await bloquearRedExterna(anon, e2);
    anon.on('console', m => { if (m.type() === 'error') e2.push(m.text()); });
    anon.on('pageerror', e => e2.push(String(e)));
    await anon.goto(ruta);
    await expect(anon.locator('#pub')).toHaveAttribute('data-estado', 'valido');
    await expect(anon.locator('#pubContenido .rf')).toBeVisible();
    await expect(anon.locator('#pubContenido #rfCreadores tbody tr')).toHaveCount(1);
    expect(await leerReporte(anon.locator('#pubContenido'))).toEqual(radar);
    expect(e2).toEqual([]);
    await ctx.close();
  } finally {
    await escribirBase(`piezas?campana_id=eq.${q(cod)}`, { metodo: 'DELETE' });
    await escribirBase(`campanas?id=eq.${q(cod)}`, { metodo: 'DELETE' });
    await escribirBase(`personas?id=in.(${q(ig)},${q(tt)})`, { metodo: 'DELETE' });
  }
});
