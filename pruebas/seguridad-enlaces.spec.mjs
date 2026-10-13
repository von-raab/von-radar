// S8 — Escape de HTML y enlaces seguros. Ver docs/slices/S8-seguridad-enlaces.md.
// Los datos de contacto reales no se tocan acá: el creador de prueba se inventa (por el mismo
// camino del alta manual) y de la base solo se mira si un link se cambia o no, nunca su contenido.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

const RUTA_INDEX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html');

const MALO = 'javascript:alert(1)';
const BUENO = 'https://ejemplo.cl/pagina?a=1&b=2';   // con un & para ver que el escape no lo come

// Un href que un <a> puede tener en pantalla: http, https, mailto, tel (las fichas lo arman con
// el esquema fijo) o '#', el destino inerte con que urlSegura reemplaza un link no seguro.
const hrefAceptable = h => /^(https?:|mailto:|tel:|#)/i.test(h);

// Crea (o actualiza) un creador inventado con el mismo link en cada lugar donde el Radar arma
// un enlace con datos: su cuenta, el sitio de su ficha de contacto y una publicación.
const crearConLink = (page, url) => enRadar(page, (url) => {
  let p = P.find(x => x.id === 'man:prueba8');
  if (!p) {
    p = prepararPersona(manAPersona({u: 'prueba8', seg: '23000', er: '4,5', red: 'INSTA'}));
    P.push(p);
  }
  p.cuentas[0].link = url;
  p.contacto.website = url;
  p.top_posts = [{tipo: 'IG_REEL', network: 'INSTA', fecha: '2026-09-15', link: url,
    impresiones: 1000, likes: 100, comentarios: 10, er: 0.05, emv_clp: 1000}];
  return p.id;
}, url);

// Los lugares de la ficha donde sale un enlace armado con datos, y cómo encontrarlos.
const LUGARES_FICHA = {
  'la carta': '.fcarta .credes a',
  'el sitio de la ficha de contacto': '.cont .v a[target="_blank"]',
  'los botones de las cuentas': '.fbtns a.pbtn',
  'la tabla de cuentas': 'table.htab a.pbtn',
  'las publicaciones': 'a.plink',
};

// Abre la ficha del creador de prueba y devuelve los href de cada lugar.
const hrefsDeLaFicha = async (page, url) => {
  const id = await crearConLink(page, url);
  await enRadar(page, (id) => abrir(id), id);
  return page.evaluate((lugares) => Object.fromEntries(Object.entries(lugares).map(([nombre, sel]) =>
    [nombre, [...document.querySelectorAll('#ficha ' + sel)].map(a => a.getAttribute('href'))])),
  LUGARES_FICHA);
};

// Arma la propuesta de scouting con el creador de prueba y devuelve los href de su lista de links.
const hrefsDeLaPropuesta = async (page, url) => {
  const id = await crearConLink(page, url);
  await enRadar(page, (id) => { SC_SEL = [id]; scVerPropuesta(); }, id);
  return page.$$eval('#propBox .proplinks a', as => as.map(a => a.getAttribute('href')));
};

test('8.1 · urlSegura deja pasar solo http, https y mailto', async ({ page }) => {
  const errores = await abrirRadar(page);
  const seguros = ['https://x.com/a', 'http://x.com/a?b=1&c=2', 'HTTPS://X.COM/A',
    'mailto:alguien@ejemplo.cl'];
  // Con el esquema escondido de todas las formas que un navegador perdona (mayúsculas,
  // espacios o saltos antes, tabuladores en medio) y con los que no son web.
  const peligrosos = [MALO, 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', '\tjavascript:alert(1)',
    '\njavascript:alert(1)', '\x01javascript:alert(1)', 'java\tscript:alert(1)',
    'java\nscript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)',
    'file:///etc/hosts', '//ejemplo.cl/x', '/ruta/relativa', 'www.ejemplo.cl', '', '   '];

  expect(await enRadar(page, (l) => l.map(urlSegura), seguros)).toEqual(seguros);
  expect(await enRadar(page, (l) => l.map(urlSegura), peligrosos)).toEqual(peligrosos.map(() => '#'));
  // sin dato, o con algo que no es texto
  expect(await enRadar(page, () => [urlSegura(null), urlSegura(undefined), urlSegura(42)]))
    .toEqual(['#', '#', '#']);
  // un link bueno pegado con espacios o un salto de línea alrededor se limpia, no se pierde
  expect(await enRadar(page, () => urlSegura('  https://x.com/a \n'))).toBe('https://x.com/a');
  expect(errores).toEqual([]);
});

test('8.1 · los links de la base pasan por urlSegura sin cambiar', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => {
    let total = 0, cambiados = 0;
    const ver = u => { if (!u) return; total++; if (urlSegura(u) !== u) cambiados++; };
    P.forEach(p => {
      p.cuentas.forEach(c => ver(c.link));
      ver(p.contacto?.website);
      (p.top_posts || []).forEach(t => ver(t.link));
    });
    return { total, cambiados };
  });
  expect(r.total).toBeGreaterThan(1000);
  expect(r.cambiados).toBe(0);
  expect(errores).toEqual([]);
});

test('8.1 · con links buenos, la ficha los pinta tal cual en sus cinco lugares', async ({ page }) => {
  const errores = await abrirRadar(page);
  const hrefs = await hrefsDeLaFicha(page, BUENO);
  for (const [lugar, lista] of Object.entries(hrefs)) expect(lista, lugar).toEqual([BUENO]);
  expect(errores).toEqual([]);
});

test('8.1 · una persona con links no seguros no genera ningún href peligroso en su ficha', async ({ page }) => {
  const errores = await abrirRadar(page);
  const hrefs = await hrefsDeLaFicha(page, MALO);
  const peligrosos = Object.entries(hrefs).flatMap(([lugar, lista]) =>
    lista.filter(h => !hrefAceptable(h)).map(h => `${lugar}: ${h}`));
  expect(peligrosos).toEqual([]);
  expect(errores).toEqual([]);
});

test('8.1 · con links buenos, la propuesta los pinta tal cual', async ({ page }) => {
  const errores = await abrirRadar(page);
  expect(await hrefsDeLaPropuesta(page, BUENO)).toEqual([BUENO]);
  expect(errores).toEqual([]);
});

test('8.1 · una persona con links no seguros no genera ningún href peligroso en la propuesta', async ({ page }) => {
  const errores = await abrirRadar(page);
  const hrefs = await hrefsDeLaPropuesta(page, MALO);
  expect(hrefs.filter(h => !hrefAceptable(h))).toEqual([]);
  expect(errores).toEqual([]);
});

// Lo que de verdad importa: que no se ejecute nada. El link de la propuesta no abre pestaña
// aparte, así que un javascript: ahí correría en la página misma.
test('8.1 · hacer clic en un link no seguro de la propuesta no ejecuta nada', async ({ page }) => {
  const errores = await abrirRadar(page);
  const id = await crearConLink(page, 'javascript:window.__ejecuto=1');
  await enRadar(page, (id) => { SC_SEL = [id]; scVerPropuesta(); }, id);

  await page.click('#propBox .proplinks a');

  expect(await page.evaluate(() => window.__ejecuto)).toBeUndefined();
  expect(errores).toEqual([]);
});

// La búsqueda de la slice (grep -n 'href="\${' index.html) hecha test, para que el próximo href
// que alguien arme con datos no se quede sin protección.
test('8.1 · ningún href armado con datos queda sin urlSegura en index.html', () => {
  const html = readFileSync(RUTA_INDEX, 'utf8');
  const sinProteger = [];
  let hallados = 0;
  for (const m of html.matchAll(/href\s*=\s*["']?\$\{/g)) {
    hallados++;
    // la expresión de la interpolación, hasta su "}" de cierre
    const ini = m.index + m[0].length;
    let fin = ini, nivel = 1;
    while (fin < html.length && nivel > 0) {
      const c = html[fin++];
      nivel += c === '{' ? 1 : c === '}' ? -1 : 0;
    }
    const expresion = html.slice(ini, fin - 1);
    if (!expresion.includes('urlSegura(')) {
      sinProteger.push(`línea ${html.slice(0, m.index).split('\n').length}: ${expresion}`);
    }
  }
  // si la búsqueda no encuentra nada, está rota y el test pasaría sin mirar nada
  expect(hallados).toBeGreaterThanOrEqual(6);
  expect(sinProteger).toEqual([]);
});
