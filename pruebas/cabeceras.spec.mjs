// S22 -- Las cabeceras de seguridad, probadas contra dist/ servido con el vercel.json real.
//
// Corre en el proyecto "cabeceras" de Playwright, que tiene su propio servidor
// (pruebas/servidor-cabeceras.mjs). El resto de los tests sigue en el servidor de siempre,
// sin cabeceras, para que esto no les cambie el ambiente.

import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { cabeceras, csp, GUION_ACTUAL, GUION_ESTRICTO, estrictaYaEsLaActual } from '../seguridad/politica.mjs';
import { vercelJson, RUTA_VERCEL_JSON } from '../scripts/generar-vercel.mjs';

// Las mismas 8 vistas del menú que recorre humo.spec.mjs.
const VISTAS = [
  { boton: '#navHome', visible: '#vHome:not(.oculto)' },
  { boton: '#navBusca', visible: '#vBusca:not(.oculto)' },
  { boton: '#navCamps', visible: '#vCamps:not(.oculto)' },
  { boton: '#navScout', visible: '#vScout:not(.oculto)' },
  { boton: '#navAud', visible: '#vAud:not(.oculto)' },
  { boton: '#navEst', visible: '#vEst:not(.oculto)' },
  { boton: '#navRep', visible: '#vRep:not(.oculto)' },
  { boton: '#navMas', visible: '#menuMas.on' },
];

// Lo único que todavía puede violar la política estricta: el JS en línea, los 4 onclick= y
// el new Function() de las fórmulas. Lo pagan S12-S14. Esta lista es un trinquete: si
// aparece una violación de OTRA directiva (por ejemplo connect-src, o sea una llamada a un
// tercero que nadie revisó), el test falla.
const DEUDA_CONOCIDA = ['script-src', 'script-src-elem', 'script-src-attr'];

// Abre el Radar sin la intro y anotando toda violación de CSP. No usa abrirRadar(): ese
// helper inyecta un puente con eval() en la página, y acá lo que se prueba es justamente
// qué permite la CSP, así que la página tiene que ir tal cual se despliega.
const abrirConCabeceras = async (page) => {
  const errores = [];

  await page.addInitScript(() => {
    if (localStorage.getItem('radar_intro_modo') === null) {
      localStorage.setItem('radar_intro_modo', 'nunca');
    }
    window.__violacionesCSP = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      window.__violacionesCSP.push({
        directiva: e.effectiveDirective,
        modo: e.disposition, // 'enforce' o 'report'
        recurso: e.blockedURI,
      });
    });
  });

  page.on('pageerror', (err) => errores.push(String(err)));
  page.on('console', (msg) => {
    // Las violaciones en modo "solo informar" salen por consola como error; no son fallas
    // de la app, se cuentan aparte con el evento securitypolicyviolation.
    if (msg.type() === 'error' && !/Content Security Policy/i.test(msg.text())) {
      errores.push(msg.text());
    }
  });

  const respuesta = await page.goto('/');
  await page.waitForSelector('#hKpis .hk');

  const leer = () => page.evaluate(() => window.__violacionesCSP);
  return { respuesta, errores, leer };
};

test('la respuesta trae todas las cabeceras de seguridad', async ({ page }) => {
  const { respuesta } = await abrirConCabeceras(page);
  const recibidas = respuesta.headers();

  for (const { key, value } of cabeceras()) {
    expect(recibidas[key.toLowerCase()], `falta o cambió ${key}`).toBe(value);
  }
});

test('robots.txt cierra el Radar a los buscadores', async ({ request }) => {
  const r = await request.get('/robots.txt');
  expect(r.status()).toBe(200);
  expect(await r.text()).toContain('Disallow: /');
  expect(r.headers()['x-robots-tag']).toBe('noindex, nofollow, noarchive');
});

test('recorrer las 8 vistas no viola la CSP que se aplica', async ({ page }) => {
  const { errores, leer } = await abrirConCabeceras(page);

  for (const { boton, visible } of VISTAS) {
    await page.click(boton);
    await page.waitForSelector(visible);
  }

  const aplicadas = (await leer()).filter((v) => v.modo === 'enforce');
  expect(aplicadas).toEqual([]);
  expect(errores).toEqual([]);
});

test('lo que falta para la CSP estricta es solo el script en línea', async ({ page }) => {
  // Mientras GUION_ACTUAL tenga excepciones, la política estricta viaja en modo "solo
  // informar" y este test vigila que la deuda no crezca. El día que S12-S14 la dejen en
  // cero, GUION_ACTUAL pasa a ser GUION_ESTRICTO y este test exige 0 violaciones de nada.
  const { leer } = await abrirConCabeceras(page);

  for (const { boton, visible } of VISTAS) {
    await page.click(boton);
    await page.waitForSelector(visible);
  }

  const informadas = (await leer()).filter((v) => v.modo === 'report');
  const inesperadas = informadas.filter((v) => !DEUDA_CONOCIDA.includes(v.directiva));
  expect(inesperadas, 'apareció una violación de CSP que nadie previó').toEqual([]);

  if (estrictaYaEsLaActual()) expect(informadas).toEqual([]);
});

test('con la CSP puesta, las fotos en data: siguen cargando', async ({ page }) => {
  // img-src tiene que dejar pasar data:, o se caen las poses de Kal.AI y, sobre todo, las
  // fotos que el equipo sube en el editor (se guardan como data URL, no como archivo).
  const { errores, leer } = await abrirConCabeceras(page);

  await page.click('#bTut');
  await page.waitForSelector('.kalimg');
  const ancho = await page.evaluate(() => {
    const img = document.querySelector('.kalimg');
    return img.complete ? img.naturalWidth : 0;
  });

  expect(ancho, 'la imagen en data: no cargó: revisa img-src').toBeGreaterThan(0);
  expect((await leer()).filter((v) => v.modo === 'enforce')).toEqual([]);
  expect(errores).toEqual([]);
});

test('con la CSP puesta, "Exportar mis datos" sigue bajando el archivo', async ({ page }) => {
  // La descarga se arma con URL.createObjectURL(new Blob(...)): si la CSP la bloqueara, el
  // equipo no podría llevarse su trabajo al mudarse de dominio (S11).
  const { errores, leer } = await abrirConCabeceras(page);

  await page.click('#navMas');
  await page.click('#bExportar');
  await page.waitForSelector('#expBajar');

  const [descarga] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#expBajar'),
  ]);

  expect(descarga.suggestedFilename()).toMatch(/\.json$/);
  expect((await leer()).filter((v) => v.modo === 'enforce')).toEqual([]);
  expect(errores).toEqual([]);
});

test('la CSP estricta es la que pide el slice S22', () => {
  const estricta = csp(GUION_ESTRICTO);
  expect(estricta).toContain("default-src 'self'");
  expect(estricta).toContain("script-src 'self'");
  expect(estricta).toContain("frame-ancestors 'none'");
  expect(estricta).not.toContain('unsafe-eval');
  // La de hoy puede tener excepciones de script-src, pero ninguna otra puerta abierta.
  const actual = csp(GUION_ACTUAL);
  expect(actual.match(/unsafe-inline/g).length).toBe(2); // script-src y style-src
  expect(actual).toContain("connect-src 'self'");
});

test('vercel.json está generado desde seguridad/politica.mjs', () => {
  // vercel.json se commitea porque es lo que lee Vercel, pero no se edita a mano: si alguien
  // lo toca (o cambia la política y no regenera), acá se nota.
  const enDisco = readFileSync(RUTA_VERCEL_JSON, 'utf8');
  expect(enDisco).toBe(`${JSON.stringify(vercelJson(), null, 2)}\n`);
});
