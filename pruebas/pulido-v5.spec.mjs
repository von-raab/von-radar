// Pulido de la v5 (revisión de S83–S91 y de mejoras, 2026-11-19), en B, lo que hay que medir en un navegador:
//   * Scouting a 390 px: "¿Por qué…?" de cada creador no queda encima de "EMV · costo · envío".
//   * La barra del celular de un usuario equipo (7 entradas): a 390 px ningún nombre sale cortado con «…».
//   * "Elegir todos" con algunos elegidos (estado intermedio) no se ve como una casilla vacía.
// Lo que se revisa en el CSS está en src/estilos/pulido-v5.test.js. Personas sintéticas, solo en memoria (no se guarda
// ninguna propuesta: sin una abierta, Scouting no guarda solo).
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const sumarCreadores = page => enRadar(page, () => {
  for (let i = 0; i < 3; i++) agregarPersona(prepararPersona(manAPersona({ u: `pulido_ficticio_${i}`, red: 'INSTA', seg: 9000 + i * 1000 })));
});
const scoutingCon = async page => {
  await page.click('#navScout');
  await expect(page.locator('#vScout')).toBeVisible();
  await enRadar(page, () => { P.filter(p => p.u.startsWith('pulido_ficticio_')).forEach(p => SC_SEL.push(p.id)); scPintar(); });
  await expect(page.locator('#vScout table.lst tr.scpq').first()).toBeVisible();
};

test('Scouting a 390 px: el porqué va debajo de "EMV · costo · envío", sin montarse', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrirRadar(page);
  await sumarCreadores(page);
  await scoutingCon(page);
  const cajas = await page.$$eval('#vScout table.lst tr.conpq', filas => filas.map(f => {
    const datos = Math.max(...[...f.children].filter(td => getComputedStyle(td).position !== 'absolute')
      .map(td => td.getBoundingClientRect().bottom));
    const pq = f.nextElementSibling?.querySelector('.scpq-l')?.getBoundingClientRect();
    return { datos, pq: pq?.top ?? null };
  }));
  expect(cajas.length).toBeGreaterThan(0);
  for (const c of cajas) {
    expect(c.pq).not.toBeNull();
    expect(c.pq).toBeGreaterThanOrEqual(c.datos);
  }
});

test('la barra del celular de un usuario equipo: a 390 px los siete nombres se leen enteros', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrirRadar(page);
  const entradas = await page.$$eval('header nav button', bs => bs.filter(b => b.offsetParent).map(b => {
    const l = b.querySelector('.lbl'), r = b.getBoundingClientRect();
    return { nombre: l?.textContent.trim(), cortado: !!l && l.scrollWidth > l.clientWidth, derecha: r.right, arriba: r.top };
  }));
  expect(entradas.map(e => e.nombre)).toEqual(['Home', 'Mi día', 'Creadores', 'Campañas', 'Clientes', 'Scouting', 'Mi cuenta']);
  for (const e of entradas) {
    expect(e.cortado, e.nombre).toBe(false);
    expect(e.derecha, e.nombre).toBeLessThanOrEqual(390);
    expect(e.arriba, e.nombre).toBe(entradas[0].arriba);   // una sola fila
  }
});

test('"Elegir todos" con algunos elegidos se ve distinto de una casilla vacía', async ({ page }) => {
  await abrirRadar(page);
  await sumarCreadores(page);
  await scoutingCon(page);
  const todos = page.locator('#vScout table.lst th input.selcas').first();
  const vacia = await todos.evaluate(e => getComputedStyle(e).backgroundColor);
  await page.locator('#vScout table.lst tbody input.selcas').first().check();
  await expect.poll(() => todos.evaluate(e => e.indeterminate)).toBe(true);
  // el relleno entra con una transición (0,12 s): recién marcada todavía se ve blanca. Se lee el estilo (para que la
  // transición arranque) y se espera a que termine
  await todos.evaluate(e => { getComputedStyle(e).backgroundColor; return Promise.all(e.getAnimations().map(a => a.finished)); });
  const [fondo, raya] = await todos.evaluate(e => [getComputedStyle(e).backgroundColor, getComputedStyle(e, '::after').backgroundColor]);
  expect(fondo).not.toBe(vacia);
  expect(raya).toBe('rgb(20, 20, 19)');
});
