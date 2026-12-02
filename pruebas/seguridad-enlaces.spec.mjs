// S8 — Escape de HTML y enlaces seguros. Ver docs/historia/slices/S8-seguridad-enlaces.md.
// Los datos de contacto reales no se tocan acá: el creador de prueba se inventa (por el mismo
// camino del alta manual) y de la base solo se mira si un link se cambia o no, nunca su contenido.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar, RAIZ } from './radar.mjs';

// El código fuente del Radar: el esqueleto index.html y todo el JS de src/.
const FUENTES = ['index.html', ...readdirSync(path.join(RAIZ, 'src'), { recursive: true })
  .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js')).map((f) => path.join('src', f))];

const MALO = 'javascript:alert(1)';
const BUENO = 'https://ejemplo.cl/pagina?a=1&b=2';   // con un & para ver que el escape no lo come

// Un href que un <a> puede tener en pantalla: http, https, mailto, tel (las fichas lo arman con
// el esquema fijo) o '#', el destino inerte con que urlSegura reemplaza un link no seguro.
const hrefAceptable = h => /^(https?:|mailto:|tel:|#)/i.test(h);

// Crea (o actualiza) un creador inventado con el mismo link en cada lugar donde el Radar arma
// un enlace con datos: su cuenta, el sitio de su ficha de contacto y una publicación.
const crearConLink = (page, url) => enRadar(page, (url) => {
  let p = PID.get('man:prueba8');
  if (!p) {
    // por el mismo camino que el alta manual: entra a P y al índice por id
    p = agregarPersona(prepararPersona(manAPersona({u: 'prueba8', seg: '23000', er: '4,5', red: 'INSTA'})));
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
  // la sección Contacto (ui/contacto.js) enlaza la cuenta de Instagram; el sitio va en "Más datos" recién cuando
  // llega la fila de contactos de la persona (contactos a pedido), y de una inventada no llega ninguna
  'el Instagram de la sección Contacto': '.contb .v a[target="_blank"]',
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

// Un href está protegido si su expresión pasa por urlSegura (o, en las páginas públicas, que no cargan ui/formato.js,
// por linkBorrador de calculo/revision.js: solo deja http y https, con su test). Si es una variable o una constante
// (`link`, `esc(link)`, `MANUAL`), se mira dónde se le da valor en el mismo archivo: cada declaración con ese nombre
// tiene que pasar por una de las dos o ser un texto fijo, y nada más le asigna otro valor. Sin declaración, no está
// protegido.
const SANEA = /\b(urlSegura|linkBorrador)\(/;
const protegida = (fuente, expresion) => {
  if (SANEA.test(expresion)) return true;
  const nombre = expresion.trim().match(/^(?:esc\(\s*)?([A-Za-z_$][\w$]*)\s*\)?$/)?.[1];
  if (!nombre) return false;
  const n = nombre.replace(/\$/g, '\\$');
  const decls = [...fuente.matchAll(new RegExp(`\\b(?:const|let|var)\\s+${n}\\s*=\\s*([^\\n;]+)`, 'g'))].map(m => m[1].trim());
  const asignaciones = [...fuente.matchAll(new RegExp(`(?<![\\w$.])${n}\\s*=(?![=>])`, 'g'))].length;
  return decls.length > 0 && asignaciones === decls.length
    && decls.every(d => SANEA.test(d) || /^(['"`])[^'"`$]*\1$/.test(d));
};

// La búsqueda de la slice (grep -n 'href="\${' index.html) hecha test, para que el próximo href
// que alguien arme con datos no se quede sin protección. Desde S12 el JS vive en src/.
test('8.1 · ningún href armado con datos queda sin urlSegura en el código del Radar', () => {
  const sinProteger = [];
  let hallados = 0;
  for (const archivo of FUENTES) {
    const html = readFileSync(path.join(RAIZ, archivo), 'utf8');
    // `[href="${…}"]` es un selector CSS (precarga-radar.js busca su <link> ya pedido), no un href que se arma
    for (const m of html.matchAll(/(?<!\[)href\s*=\s*["']?\$\{/g)) {
      hallados++;
      // la expresión de la interpolación, hasta su "}" de cierre
      const ini = m.index + m[0].length;
      let fin = ini, nivel = 1;
      while (fin < html.length && nivel > 0) {
        const c = html[fin++];
        nivel += c === '{' ? 1 : c === '}' ? -1 : 0;
      }
      const expresion = html.slice(ini, fin - 1);
      if (!protegida(html, expresion)) {
        sinProteger.push(`${archivo}, línea ${html.slice(0, m.index).split('\n').length}: ${expresion}`);
      }
    }
  }
  // si la búsqueda no encuentra nada, está rota y el test pasaría sin mirar nada
  expect(hallados).toBeGreaterThanOrEqual(6);
  expect(sinProteger).toEqual([]);
});

// ------------------------------------------------------------------------------------------
// 8.2 · esc y la comilla simple
// ------------------------------------------------------------------------------------------

// Un texto que cierra un atributo de comilla simple y abre otro: un onmouseover que corre al
// pasar el mouse. El // del final deja el resto de la línea como comentario.
const INYECCION = "x' onmouseover='window.__ejecuto=1//";

test('8.2 · esc escapa también la comilla simple y sigue escapando lo demás', async ({ page }) => {
  const errores = await abrirRadar(page);
  const r = await enRadar(page, () => ({
    apostrofe: esc("O'Higgins"),
    todo: esc(`<a href="x" title='y'>&</a>`),
    sinTexto: [esc(null), esc(undefined), esc('')],
    numero: esc(0),
  }));
  expect(r.apostrofe).not.toContain("'");
  expect(r.apostrofe).toBe('O&#39;Higgins');
  expect(r.todo).toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  expect(r.sinTexto).toEqual(['', '', '']);
  expect(r.numero).toBe('0');
  expect(errores).toEqual([]);
});

// Arma el gráfico que guarda JSON en un atributo del SVG (data-graf) con el texto dado como
// etiqueta, lo mete en la página y devuelve lo que quedó: los
// atributos del elemento que lleva el JSON, las etiquetas que el Radar lee de él con JSON.parse
// (como engancharGraficos) y si algo se ejecutó al pasar el mouse por encima.
const probarJson = (page, cual, texto) => enRadar(page, (cual, texto) => {
  const datos = [100, 200, 300, 400, 500, 600, 700, 800];
  const S = logStats(datos);
  const x0 = Math.log(50), x1 = Math.log(1000);
  const casos = {
    graf: { sel: 'svg[data-graf]', attr: 'graf', etiquetas: G => [G.series[0].lbl, G.un],
      html: () => grafico({series: [{...S, lbl: texto, color: 'var(--ink)'},
        {...S, lbl: 'otra', color: 'var(--vr)'}], x0, x1, fmt: String, un: texto}) },
  };
  const c = casos[cual];
  window.__ejecuto = undefined;
  const cont = document.createElement('div');
  document.body.appendChild(cont);
  cont.innerHTML = c.html();
  const el = cont.querySelector(c.sel);
  el.dispatchEvent(new MouseEvent('mouseover'));
  let etiquetas = null, error = null;
  try { engancharGraficos(cont); etiquetas = c.etiquetas(JSON.parse(el.dataset[c.attr])); }
  catch (e) { error = String(e); }
  const salida = { atributos: [...el.attributes].map(a => a.name), etiquetas, error,
    ejecuto: window.__ejecuto ?? null };
  cont.remove();
  return salida;
}, cual, texto);

for (const [cual, etiquetas] of [['graf', 2]]) {
  test(`8.2 · un apóstrofe en el texto no rompe data-${cual} ni deja inyectar atributos`, async ({ page }) => {
    const errores = await abrirRadar(page);
    const r = await probarJson(page, cual, INYECCION);
    expect(r.atributos).not.toContain('onmouseover');
    expect(r.ejecuto).toBeNull();
    expect(r.error).toBeNull();
    expect(r.etiquetas).toEqual(Array(etiquetas).fill(INYECCION));
    expect(errores).toEqual([]);
  });
}

// Un cambio en esc no puede mover lo que se ve: un apóstrofe tiene que seguir saliendo como
// apóstrofe, en el texto y en los atributos, y nunca como el "&#39;" escrito. Se prueba por el
// camino real: el alta a mano de alguien con apóstrofe en el usuario y en el nombre.
test('8.2 · un apóstrofe en el usuario y en el nombre se ve igual en pantalla', async ({ page }) => {
  const errores = await abrirRadar(page);
  // con sufijo: desde S19 el alta queda en el Supabase local que comparten los tests
  const USUARIO = "o'higgins" + Date.now().toString(36), NOMBRE = "Sofía O'Higgins";
  await page.click('#navBusca');
  await page.click('#bAlta');
  await page.fill('#ma_u', USUARIO);
  await page.fill('#ma_nom', NOMBRE);
  await page.fill('#ma_seg', '23000');
  await page.click('#maGuardar');
  await page.waitForSelector('#ficha.on');   // el alta abre la ficha sola

  const ficha = await page.evaluate(() => ({
    titulo: document.querySelector('#ficha h2').textContent,
    sub: document.querySelector('#ficha .sub').textContent,
    carta: document.querySelector('#ficha .carta').getAttribute('aria-label'),
    id: document.querySelector('#ficha .carta').dataset.id,
  }));
  expect(ficha.titulo).toBe(USUARIO);
  expect(ficha.sub).toContain(NOMBRE);
  expect(ficha.carta).toBe('Plantilla de ' + USUARIO);
  expect(ficha.id).toBe('man:' + USUARIO);

  // lo mismo en el editor: el texto "en la base:" y un campo con value="…"
  await page.click('#fedit');
  await page.waitForSelector('#ed_nom');
  expect(await page.textContent('#ed_nom + em.edorig')).toContain(NOMBRE);
  // (el usuario ya no se edita acá desde S35: va en la lista de redes; se edita el nombre)
  await page.fill('#ed_nom', "Ana D'Angelo");
  await page.click('#edGuardar');          // guardar reabre la ficha sola
  await page.waitForSelector('#ficha.on');
  await expect(page.locator('#ficha .sub')).toContainText("Ana D'Angelo");
  await page.click('#fedit');
  await page.waitForSelector('#ed_nom');
  expect(await page.inputValue('#ed_nom')).toBe("Ana D'Angelo");
  expect(await page.textContent('#ed_nom + em.edorig')).toContain(NOMBRE);
  expect(errores).toEqual([]);
});
