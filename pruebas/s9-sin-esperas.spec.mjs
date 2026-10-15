// S9 — Sin esperas falsas y búsqueda fluida.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, bloquearRedExterna, verificarPuente, ponerSesion } from './radar.mjs';

// Abre el Radar SIN tocar radar_intro_modo, para poder mirar el valor por defecto.
// abrirRadar siempre deja una preferencia guardada, así que acá se repite a mano el resto de
// lo que hace: cortar la red externa y comprobar el puente de pruebas.
const abrirSinPreferencia = async (page) => {
  await ponerSesion(page);
  await bloquearRedExterna(page, []);
  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');
  await verificarPuente(page);
};

// Deja la vista de Crear campaña con n creadores elegidos, como en los tests de S5.
// Desde S19 las campañas creadas quedan en el Supabase local que comparten todos los tests: cada una
// lleva un nombre único, o la de otro test haría saltar el aviso de código repetido.
const unico = (base) => `${base} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const armarSeleccion = async (page, {n = 1, nom = 'Prueba S9', cli = 'Cliente S9'} = {}) => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
  for (let i = 0; i < n; i++) await page.click('#sug [data-add]');
  await page.fill('#cNom', unico(nom));
  await page.fill('#cCli', cli);
};

// Cuenta cuántas veces se busca un elemento por id: es la forma de espiar desde afuera
// cuántas veces corrió una función que lo usa (render mira #rtit, pintarEst mira #estSalida).
const espiarId = (page, id) => enRadar(page, (id) => {
  window.__vistas = 0;
  const orig = document.getElementById.bind(document);
  document.getElementById = (x) => { if (x === id) window.__vistas++; return orig(x); };
}, id);
const vistas = (page) => page.evaluate(() => window.__vistas);

/* ---------- 9.1 cargar ejecuta el trabajo, no espera ---------- */

test('cargar devuelve lo que devuelve el trabajo y no muestra el loader si es instantáneo',
  async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, async () => {
    let asomo = false;
    const mirar = setInterval(() => {
      if ($('loader').classList.contains('on')) asomo = true; }, 10);
    const valor = await cargar([['Probando', 'nada que esperar']], () => 6504);
    clearInterval(mirar);
    return {valor, asomo, encendido: $('loader').classList.contains('on')};
  });
  expect(r).toEqual({valor: 6504, asomo: false, encendido: false});
  expect(errores).toEqual([]);
});

test('el loader aparece solo si el trabajo pasa de 150 ms, y después se apaga', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, async () => {
    let asomo = false;
    const mirar = setInterval(() => {
      if ($('loader').classList.contains('on')) asomo = true; }, 10);
    await cargar([['Probando', 'esto demora']], () => new Promise(res => setTimeout(res, 400)));
    clearInterval(mirar);
    return {asomo, encendido: $('loader').classList.contains('on')};
  });
  expect(r).toEqual({asomo: true, encendido: false});
  expect(errores).toEqual([]);
});

test('armar la proyección termina en menos de 500 ms', async ({ page }) => {
  const errores = await abrirRadar(page);
  await armarSeleccion(page, {n: 2});

  // Se mide adentro de la página: el ida y vuelta de Playwright hasta el clic y la espera del
  // selector no son tiempo del Radar, y con varios workers en paralelo pesan cientos de ms.
  const ms = await enRadar(page, async () => {
    const t = performance.now();
    await $('bArmar').onclick();
    return performance.now() - t;
  });

  await expect(page.locator('#proyKpis')).toBeVisible();
  expect(ms).toBeLessThan(500);
  expect(errores).toEqual([]);
});

test('crear la campaña termina en menos de 500 ms', async ({ page }) => {
  const errores = await abrirRadar(page);
  await armarSeleccion(page, {n: 2, nom: 'Rápida', cli: 'Cliente S9'});

  const ms = await enRadar(page, async () => {
    const t = performance.now();
    await $('bCrear').onclick();
    return performance.now() - t;
  });

  await expect(page.locator('#flujo .fcab')).toBeVisible();
  expect(ms).toBeLessThan(500);
  expect(errores).toEqual([]);
});

/* ---------- 9.2 la intro no bloquea ---------- */

test('el Home queda pintado detrás de la intro en menos de 1,5 s', async ({ page }) => {
  // El cronómetro es el de la página: performance.now() cuenta desde que arrancó la navegación,
  // así que mide lo que tarda el Radar en estar listo y no el ida y vuelta de Playwright.
  await page.addInitScript(() => {
    localStorage.setItem('radar_intro_modo', 'siempre');
    new MutationObserver((recs, ob) => {
      if (document.querySelector('#hKpis .hk')) { window.__homeMs = performance.now(); ob.disconnect(); }
    }).observe(document, {childList: true, subtree: true});
  });
  const errores = await abrirRadar(page);          // espera a #hKpis .hk

  await expect(page.locator('#intro')).toBeVisible();
  expect(await page.evaluate(() => window.__homeMs)).toBeLessThan(1500);
  expect(errores).toEqual([]);
});

test('un clic cierra la intro', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'siempre'));
  const errores = await abrirRadar(page);

  await expect(page.locator('#intro')).toBeVisible();
  await page.click('#intro');
  await expect(page.locator('#intro')).toHaveCount(0);
  expect(await enRadar(page, () => INTRO_MODO)).toBe('siempre');
  expect(errores).toEqual([]);
});

test('sin preferencia guardada la intro sale una vez al día', async ({ page }) => {
  await abrirSinPreferencia(page);

  expect(await enRadar(page, () => INTRO_MODO)).toBe('dia');
  await expect(page.locator('#intro')).toBeVisible();

  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await expect(page.locator('#intro')).toHaveCount(0);
});

/* ---------- 9.3 búsqueda sin recálculo por tecla ---------- */

test('escribir rápido en el buscador pinta los resultados una sola vez', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navBusca');
  await espiarId(page, 'rtit');                    // render() es la única que mira #rtit al escribir

  await page.locator('#q').pressSequentially('maria', {delay: 20});
  await page.waitForTimeout(600);

  expect(await vistas(page)).toBe(1);
  expect(await enRadar(page, () => F.q)).toBe('maria');
  expect(errores).toEqual([]);
});

test('el texto normalizado de cada persona se arma una sola vez', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    F.q = 'maria'; filtrar();
    const p = P[0], txt = p._txt;
    F.q = 'jose'; filtrar();
    return {hay: typeof txt === 'string' && txt.length > 0, mismo: p._txt === txt};
  });
  expect(r).toEqual({hay: true, mismo: true});
  expect(errores).toEqual([]);
});

/* ---------- 9.4 índice por id y debounce en Estadística ---------- */

test('PID indexa a todas las personas por id', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => ({
    tamano: PID.size, personas: P.length,
    primera: PID.get(P[0].id) === P[0],
    ultima: PID.get(P[P.length-1].id) === P[P.length-1],
  }));
  expect(r.tamano).toBe(r.personas);
  expect(r.primera).toBe(true);
  expect(r.ultima).toBe(true);
  expect(errores).toEqual([]);
});

test('el alta manual deja a la persona nueva en el índice', async ({ page }) => {
  const errores = await abrirRadar(page);
  const u = unico('nuevo_s9').replace(' ', '');
  const r = await enRadar(page, (u) => {
    abrirAlta();
    $('ma_u').value = u; $('ma_seg').value = '12345';
    $('maGuardar').onclick();
    const p = P[P.length-1];
    return {id: p.id, indexada: PID.get(p.id) === p, tamano: PID.size === P.length};
  }, u);
  expect(r.id).toBe('man:' + u);
  expect(r.indexada).toBe(true);
  expect(r.tamano).toBe(true);
  expect(errores).toEqual([]);
});

test('escribir rápido en Estadística repinta una sola vez', async ({ page }) => {
  const errores = await abrirRadar(page);
  await page.click('#navEst');
  await page.waitForSelector('#estSalida svg');

  await espiarId(page, 'estSalida');
  await enRadar(page, () => pintarEst());
  const unaPintada = await vistas(page);
  expect(unaPintada).toBeGreaterThan(0);

  // tres cambios seguidos del campo, como quien corrige el número que acaba de escribir
  await enRadar(page, () => {
    window.__vistas = 0;
    ['60000', '70000', '80000'].forEach(v => {
      $('eSeg').value = v;
      $('eSeg').dispatchEvent(new Event('input', {bubbles: true}));
    });
  });
  await page.waitForTimeout(500);

  expect(await vistas(page)).toBe(unaPintada);
  expect(errores).toEqual([]);
});

test('cualquier tecla cierra la intro', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'siempre'));
  const errores = await abrirRadar(page);

  await expect(page.locator('#intro')).toBeVisible();
  await page.keyboard.press('Tab');                // no solo Escape, Enter o espacio
  await expect(page.locator('#intro')).toHaveCount(0);
  expect(errores).toEqual([]);
});
