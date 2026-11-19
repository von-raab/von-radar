// S6 — Detalles de UI, auditoría de uso y fechas.
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

// Desde S19 las campañas creadas quedan en el Supabase local que comparten todos los tests: cada una
// lleva un nombre único, o la de otro test haría saltar el aviso de código repetido.
const unico = (base) => `${base} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
// Crear campaña con lo que pide el brief (S36: la fecha de término) y dos creadores elegidos.
const enDias = n => { const d = new Date(Date.now() + n * 864e5); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const armarCampana = async (page, nombre) => {
  await enRadar(page, () => irA('camp'));
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', 'Cliente de prueba');
  await page.fill('#cHasta', enDias(30));
  await enRadar(page, () => { SEL.set(P[0].id, 1); SEL.set(P[1].id, 1); });
};

// "Dónde rinde mejor cada seguidor" vive en Estadística → Rendimiento (S31): se mira lo que pinta rendimientoHTML.
test('6.1 Rendimiento no compara contra un EMV por seguidor de 0', async ({ page }) => {
  const errores = await abrirRadar(page);
  // Una categoría con EMV 0 deja el denominador de la comparación en 0: antes salía "∞×".
  const dist = await enRadar(page, () => {
    M.eficiencia = [
      {tramo: 'Micro', emv: 1000000, seguidores: 10000},
      {tramo: 'Macro', emv: 0, seguidores: 500000},
    ];
    return rendimientoHTML();
  });
  expect(dist).not.toContain('∞');
  expect(dist).not.toContain('Infinity');
  expect(errores).toEqual([]);
});

test('6.1 Rendimiento tampoco compara contra un EMV por seguidor negativo', async ({ page }) => {
  const errores = await abrirRadar(page);
  // Con EMV negativo el cociente es negativo y la nota decía que rendía "-50×" más: eso no es
  // una comparación que se pueda leer.
  const nota = await enRadar(page, () => {
    M.eficiencia = [
      {tramo: 'Micro', emv: 1000000, seguidores: 10000},
      {tramo: 'Macro', emv: -1000000, seguidores: 500000},
    ];
    const caja = document.createElement('div');
    caja.innerHTML = rendimientoHTML();
    const p = [...caja.querySelectorAll('p.nota')]
      .find(n => n.textContent.includes('más EMV por seguidor'));
    return p ? p.textContent.replace(/\s+/g, ' ').trim() : null;
  });
  expect(nota).toBeNull();
  expect(errores).toEqual([]);
});

test('6.1 con datos sanos Rendimiento sí compara las categorías', async ({ page }) => {
  const errores = await abrirRadar(page);
  const dist = await enRadar(page, () => {
    M.eficiencia = [
      {tramo: 'Micro', emv: 1000000, seguidores: 10000},
      {tramo: 'Macro', emv: 1000000, seguidores: 500000},
    ];
    return rendimientoHTML();
  });
  expect(dist).toContain('más EMV por seguidor que');
  expect(errores).toEqual([]);
});

test('6.2 la nota de Audiencia explica de dónde salen los campos a mano', async ({ page }) => {
  const errores = await abrirRadar(page);
  const nota = await enRadar(page, () => {
    A_ID = P.find(p => p.cuentas.length).id;
    aInforme();
    return $('aInf').textContent.replace(/\s+/g, ' ');
  });
  expect(nota).not.toContain('las trae se completan');
  expect(nota).toContain('se completan más abajo y quedan guardadas en la ficha');
  expect(errores).toEqual([]);
});

test('6.3 el pie de Configuración incluye la nota del sonido', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Ajustes es de admin
  const pie = await enRadar(page, () => { irA('cfg'); return $('pieCfg').textContent; });
  expect(pie).toContain('El sonido');
  expect(pie).toContain('valor de referencia');
  expect(errores).toEqual([]);
});

test('6.4 la base del eje del gráfico queda con el grosor que le corresponde', async ({ page }) => {
  const errores = await abrirRadar(page);
  // La primera línea de la rejilla es la de v = 0, la base del eje: va más gruesa que el resto.
  // Con el stroke-width duplicado el navegador se quedaba con el primero y salía igual de fina.
  const grosores = await enRadar(page, () => {
    const datos = [100, 200, 300, 400, 500, 600, 700, 800];
    const S = logStats(datos);
    const cont = document.createElement('div');
    cont.innerHTML = grafico({series: [{...S, lbl: 'centro', color: 'var(--ink)'}],
      x0: Math.log(50), x1: Math.log(1000), fmt: v => String(v), histo: datos});
    const rejilla = [...cont.querySelectorAll('line')].filter(l => l.getAttribute('stroke') === 'var(--line)');
    return rejilla.map(l => l.getAttribute('stroke-width'));
  });
  expect(grosores[0]).toBe('1.2');
  expect(grosores.slice(1)).toEqual(grosores.slice(1).map(() => '1'));
  expect(errores).toEqual([]);
});

test('6.5 al limpiar el filtro de despachos vuelve el encabezado original', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });   // S79: Despacho (y sus filas) es de admin
  await enRadar(page, () => irA('desp'));
  const original = (await page.locator('#despDe').textContent()).trim();
  // El encabezado trae negritas, y si se guardara solo el texto se perderían sin que el
  // textContent cambie. Por eso se mira también el HTML: que traiga el <b> antes de filtrar
  // (despTabla ya corrió una vez al pintar) y que vuelva igual al limpiar el filtro.
  const originalHtml = await page.locator('#despDe').innerHTML();
  expect(original).toContain('planillas');
  expect(originalHtml).toContain('<b>');

  await page.fill('#despQ', 'santiago');
  expect((await page.locator('#despDe').textContent()).trim()).toContain('con este filtro');

  await page.fill('#despQ', '');
  expect((await page.locator('#despDe').textContent()).trim()).toBe(original);
  expect(await page.locator('#despDe').innerHTML()).toBe(originalHtml);
  expect(errores).toEqual([]);
});

test('6.6 abrir un duelo de 2 creadores lo registra en la actividad', async ({ page }) => {
  const errores = await abrirRadar(page);
  const [antes, despues] = await enRadar(page, () => {
    CMP = P.slice(0, 2).map(p => p.id);
    const antes = actividadDeSesion().duelo || 0;
    abrirDuelo();
    return [antes, actividadDeSesion().duelo];
  });
  expect(despues).toBe(antes + 1);
  expect(errores).toEqual([]);
});

test('6.6 un duelo con un solo creador no sube el contador', async ({ page }) => {
  const errores = await abrirRadar(page);
  const [antes, despues] = await enRadar(page, () => {
    CMP = P.slice(0, 1).map(p => p.id);
    const antes = actividadDeSesion().duelo || 0;
    abrirDuelo();
    return [antes, actividadDeSesion().duelo || 0];
  });
  expect(despues).toBe(antes);
  expect(errores).toEqual([]);
});

test('6.6 la búsqueda cuenta una vez por consulta, no por tecla', async ({ page }) => {
  const errores = await abrirRadar(page);
  await enRadar(page, () => irA('busca'));
  await page.locator('#q').pressSequentially('maria', { delay: 30 });
  // se confirma al segundo sin escribir
  await expect.poll(() => enRadar(page, () => actividadDeSesion().busqueda || 0)).toBe(1);
  // y salir de la caja con esa misma consulta, que ya se contó, no la cuenta otra vez
  await page.locator('#q').blur();
  expect(await enRadar(page, () => actividadDeSesion().busqueda)).toBe(1);

  await page.locator('#q').pressSequentially(' jose', { delay: 30 });
  await page.locator('#q').blur();
  expect(await enRadar(page, () => actividadDeSesion().busqueda)).toBe(2);
  expect(errores).toEqual([]);
});

test('6.6 repetir la misma búsqueda después de borrarla cuenta otra vez', async ({ page }) => {
  const errores = await abrirRadar(page);
  await enRadar(page, () => irA('busca'));
  await page.locator('#q').pressSequentially('maria', { delay: 30 });
  await page.locator('#q').blur();
  expect(await enRadar(page, () => actividadDeSesion().busqueda || 0)).toBe(1);
  // Con la caja vacía de por medio, volver a escribir lo mismo es otra consulta.
  await page.locator('#q').fill('');
  await page.locator('#q').pressSequentially('maria', { delay: 30 });
  await page.locator('#q').blur();
  expect(await enRadar(page, () => actividadDeSesion().busqueda || 0)).toBe(2);
  expect(errores).toEqual([]);
});

test('6.6 un texto que el Radar pone solo en la búsqueda no cuenta al salir de la caja', async ({ page }) => {
  const errores = await abrirRadar(page);
  await enRadar(page, () => irA('busca'));
  // Así deja la caja el alta manual: con el usuario nuevo escrito, sin que nadie tecleara.
  await enRadar(page, () => { $('q').value = 'texto puesto por el radar'; });
  await page.locator('#q').focus();
  await page.locator('#q').blur();
  expect(await enRadar(page, () => actividadDeSesion().busqueda || 0)).toBe(0);
  expect(errores).toEqual([]);
});

test('6.6 tampoco cuenta si antes alguien escribió algo y lo borró', async ({ page }) => {
  const errores = await abrirRadar(page);
  await enRadar(page, () => irA('busca'));
  // Escribir y borrar no es una búsqueda, y no puede dejar pendiente la siguiente salida de la
  // caja: lo que después ponga el Radar tampoco la es.
  await page.locator('#q').pressSequentially('a', { delay: 30 });
  await page.locator('#q').fill('');
  await page.locator('#q').blur();
  await enRadar(page, () => { $('q').value = 'texto puesto por el radar'; });
  await page.locator('#q').focus();
  await page.locator('#q').blur();
  expect(await enRadar(page, () => actividadDeSesion().busqueda || 0)).toBe(0);
  expect(errores).toEqual([]);
});

test('6.6 una búsqueda vacía no cuenta', async ({ page }) => {
  const errores = await abrirRadar(page);
  await enRadar(page, () => irA('busca'));
  await page.locator('#q').pressSequentially('a', { delay: 30 });
  await page.locator('#q').fill('');
  await page.locator('#q').blur();
  await page.waitForTimeout(1300);
  expect(await enRadar(page, () => actividadDeSesion().busqueda || 0)).toBe(0);
  expect(errores).toEqual([]);
});

test('6.6 crear una campaña la registra en la actividad', async ({ page }) => {
  const errores = await abrirRadar(page);
  await armarCampana(page, unico('Campaña de prueba'));
  const antes = await enRadar(page, () => actividadDeSesion().campana || 0);
  await page.click('#bCrear');
  await expect.poll(() => enRadar(page, () => actividadDeSesion().campana || 0)).toBe(antes + 1);
  expect(errores).toEqual([]);
});

test('6.6 una campaña con código repetido no registra otra', async ({ page }) => {
  const errores = await abrirRadar(page);
  const nombre = unico('Campaña de prueba');
  await armarCampana(page, nombre);
  const antes = await enRadar(page, () => actividadDeSesion().campana || 0);
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');   // S38: se abre la vista de la campaña
  expect(await enRadar(page, () => actividadDeSesion().campana)).toBe(antes + 1);
  await enRadar(page, () => guardadosPendientes());

  // Mismo nombre y cliente: el handler avisa y corta antes de guardar, así que no se cuenta.
  await armarCampana(page, nombre);
  await page.click('#bCrear');
  await expect(page.locator('#flujo')).toContainText('Ya existe una campaña');
  expect(await enRadar(page, () => actividadDeSesion().campana)).toBe(antes + 1);
  expect(errores).toEqual([]);
});

// 6.6 «Auditoría muestra las campañas creadas» pasó a S20 (20.1): desde que la actividad es por persona, se cuenta
// con un usuario propio y se lee como admin.

test('6.6 las cifras de uso de Auditoría no dejan huecos en la grilla', async ({ page }) => {
  const errores = await abrirRadar(page, { rol: 'admin' });    // Auditoría es solo para admin (S20)
  await enRadar(page, () => irA('audit'));
  const grilla = page.locator('#audCifras .cifras3');
  await expect(grilla).toBeVisible();
  // Eran 7 cifras (desde S20, 8): a estos anchos caben 6, 5, 4, 3 y 2 por fila, y la última fila quedaba con
  // un hueco gris al lado (el fondo de la grilla es el color de las líneas). Por cada fila se
  // mide cuánto falta entre la última cifra y el borde derecho de la grilla.
  for (const ancho of [1100, 950, 760, 600, 450]) {
    await page.setViewportSize({ width: ancho, height: 900 });
    const huecos = await grilla.evaluate(g => {
      const borde = g.getBoundingClientRect().left + g.clientLeft + g.clientWidth;
      const filas = {};
      for (const c of g.children) {
        const r = c.getBoundingClientRect(), y = Math.round(r.top);
        filas[y] = Math.max(filas[y] || 0, r.right);
      }
      return Object.values(filas).map(der => Math.round(borde - der));
    });
    expect(huecos, `a ${ancho} px de ancho`).toEqual(huecos.map(() => 0));
  }
  expect(errores).toEqual([]);
});

test('6.7 el tiempo de uso no corre con la pestaña en segundo plano', async ({ page }) => {
  // El reloj falso va antes de abrir el Radar: así el setInterval de 30 s que suma el tiempo de
  // uso queda en manos del test, que hace pasar el tiempo sin esperarlo de verdad.
  await page.clock.install();
  const errores = await abrirRadar(page);
  const fingir = estado => enRadar(page, v => {
    Object.defineProperty(document, 'visibilityState', {value: v, configurable: true});
  }, estado);
  const seg = () => enRadar(page, () => actividadTiempo());
  const antes = await seg();

  await fingir('hidden');
  await page.clock.runFor(31000);
  expect(await seg()).toBe(antes);

  await fingir('visible');
  await page.clock.runFor(31000);
  expect(await seg()).toBe(antes + 30);
  expect(errores).toEqual([]);
});

// 6.8 — Con toISOString() el día cambiaba a las 20–21 h en Chile, porque es UTC. A esta hora
// fija (22:00 en Santiago) el día local y el día UTC son distintos: 1 y 2 de enero.
test.describe('6.8 fechas locales y no UTC', () => {
  test.use({ timezoneId: 'America/Santiago' });
  const INSTANTE = new Date('2026-01-02T01:00:00Z');

  // «el registro de uso se fecha con el día local» se fue con radar_uso (S20): la fecha de cada evento la pone la base.

  test('la intro se marca como vista con el día local', async ({ page }) => {
    await page.clock.setFixedTime(INSTANTE);
    // con 'dia' la intro se muestra una vez al día y deja la fecha guardada
    await page.addInitScript(() => localStorage.setItem('radar_intro_modo', 'dia'));
    const errores = await abrirRadar(page);
    expect(await page.evaluate(() => localStorage.getItem('radar_intro'))).toBe('2026-01-01');
    expect(errores).toEqual([]);
  });
});
