// Captura las pantallas del Radar servido en una URL (un build de test, `vite preview --mode test`) contra la base de
// mentira (base-falsa.mjs), en condiciones fijas para que dos corridas del mismo código den los mismos pixeles: hora
// fija, movimiento reducido, fuentes cargadas, Math.random con semilla, sin CSP (bypassCSP: el build de test trae el
// eval del puente), es-CL y America/Santiago, escala 1 y el rasterizado determinista de Chromium (ARGS_CHROMIUM).
// Lo usa revision.mjs; también se corre solo:
//
//   node scripts/revision-visual/capturar.mjs <url-base> <carpeta> [--vistas a,b] [--anchos 1280,390] [--temas claro,oscuro]
//
// En ANCHOS_DESBORDE (320 y 768 px) no captura: solo mide si alguna vista queda más ancha que la pantalla o algo se
// monta sobre su vecino de fila.
// Deja <vista>-<tema>-<ancho>.png y consola.json (errores y avisos de la consola, vistas que no se pudieron abrir,
// lo que la base de mentira no supo contestar, las vistas más anchas que la pantalla, con lo que las ensancha, y lo
// que se monta sobre su vecino de fila).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { crearBaseFalsa, SESION, AHORA, SUPA, TOKEN_FORM, TOKEN_LISTA } from './base-falsa.mjs';

/** Los anchos que se capturan y comparan, si no se pide otra cosa (--anchos acepta cualquiera, de 240 a 3840). */
export const ANCHOS = [1280, 390];
/**
 * Los anchos donde además se mide, sin capturar, si una vista queda más ancha que la pantalla (en el primer tema: el
 * desborde no depende del color). 320, el celular más angosto; 768, la tablet, entre los cortes del celular (560, 640,
 * 700 px) y los de escritorio (900, 1100). Capturarlos duplicaría los pares y el tiempo; medirlos suma ~30 s por versión.
 */
export const ANCHOS_DESBORDE = [320, 768];
const ANCHO_MIN = 240, ANCHO_MAX = 3840;
/** El tema de la app (localStorage radar_tema) y el del sistema (colorScheme) para cada nombre. */
export const TEMAS = { claro: 'light', oscuro: 'dark' };
/**
 * Chromium con el rasterizado determinista: todo por CPU, sin GPU, y el compositor termina de rasterizar la página
 * entera antes de dibujar (sin baldosas a medias ni a otra escala). Sin esto, de vez en cuando el borde redondeado de
 * una tarjeta o un chip salía 1 a 19 tonos distinto entre dos corridas del mismo código.
 */
export const ARGS_CHROMIUM = ['--disable-gpu', '--disable-gpu-rasterization', '--run-all-compositor-stages-before-draw',
  '--disable-checker-imaging', '--disable-partial-raster', '--disable-threaded-animation', '--disable-threaded-scrolling',
  '--force-color-profile=srgb'];
/** Lo que se espera a que la página quede quieta antes de capturar, después de la red y las fuentes. */
const REPOSO_MS = 700;

/** Un clic de DOM: también llega a los botones que a 390 px están escondidos (la barra lateral, el menú Más). */
const clic = (page, sel) => page.evaluate(s => {
  const e = document.querySelector(s);
  if (!e) throw new Error('no está ' + s);
  /** @type {HTMLElement} */ (e).click();
}, sel);
// Un atajo de la barra lateral. Hasta el 2026-11-30 se llamaba data-ir-b (de la prueba A/B): se buscan los dos
// nombres para poder capturar también las versiones de antes (origin/v5, producción).
const atajo = v => `[data-ir-atajo="${v}"], [data-ir-b="${v}"]`;
const cerrarFicha = async page => {
  // S103: el panel de una pieza es un <dialog> modal: se cierra antes de la vista que sigue
  await page.evaluate(() => { const d = /** @type {HTMLDialogElement | null} */ (document.querySelector('#piezaPanel')); if (d?.open) d.close(); });
  if (!await page.$('#ficha:not([inert])')) return;
  await page.keyboard.press('Escape');
  await page.waitForSelector('#ficha[inert]', { state: 'attached', timeout: 5000 }).catch(() => {});
};
/** Abre una vista del Radar con su botón y espera a que se vea `listo`. */
const ir = (boton, listo) => async page => {
  await cerrarFicha(page);
  await clic(page, boton);
  await page.waitForSelector(listo);
};
const quieto = async page => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await page.waitForTimeout(REPOSO_MS);
};

/**
 * Las vistas, en el orden en que se recorren. Las del Radar se abren una tras otra en la misma página (como alguien
 * que navega); las públicas (`ruta`), cada una en su URL. Una pantalla nueva de la app va aquí (y lo que pida, en
 * base-falsa.mjs).
 * @type {{nombre: string, que: string, abrir?: (page: import('@playwright/test').Page) => Promise<void>, ruta?: string, listo?: string}[]}
 */
export const VISTAS = [
  { nombre: 'home', que: 'Home', abrir: async p => { await cerrarFicha(p); if (!await p.$('#vHome:not(.oculto)')) await ir('#navHome', '#hKpis .hk')(p); } },
  { nombre: 'creadores', que: 'Creadores', abrir: ir('#navBusca', '#grid .carta') },
  { nombre: 'ficha', que: 'la ficha de un creador', abrir: async p => {
    await ir('#navBusca', '#grid .carta')(p); await clic(p, '#grid .carta'); await p.waitForSelector('#ficha:not([inert])'); } },
  { nombre: 'scouting', que: 'Scouting', abrir: ir('#navScout', '#vScout:not(.oculto)') },
  { nombre: 'campanas', que: 'Campañas', abrir: ir('#navCamps', '#cpsLista [data-camp]') },
  { nombre: 'campana-tablero', que: 'una campaña en tablero', abrir: async p => {
    await ir('#navCamps', '#cpsLista [data-camp]')(p);
    await clic(p, '#cpsLista [data-camp="camp-activa"]'); await p.waitForSelector('#vCampana:not(.oculto) #cvCod'); } },
  // S103: el panel de una pieza aprobada (la nota de "Cambiar link"), en la pestaña del cliente ("Lo verá el cliente")
  { nombre: 'pieza', que: 'el panel de una pieza (aprobación)', abrir: async p => {
    await ir('#navCamps', '#cpsLista [data-camp]')(p);
    await clic(p, '#cpsLista [data-camp="camp-activa"]'); await p.waitForSelector('#vCampana:not(.oculto) #cvPlan button.pl-aprob[data-id="5"]');
    await clic(p, '#cvPlan button.pl-aprob[data-id="5"]'); await p.waitForSelector('#piezaPanel[open] #pzBorrador');
    await clic(p, '#pzTab-cliente'); await p.waitForSelector('#pzTab-cliente[aria-selected="true"]'); } },
  { nombre: 'midia', que: 'Mi día', abrir: ir('#navMiDia', '#vMiDia:not(.oculto)') },
  { nombre: 'ajustes', que: 'Ajustes y fórmulas', abrir: ir(atajo('cfg'), '#vCfg:not(.oculto)') },
  { nombre: 'clientes', que: 'Clientes', abrir: ir('#navClientes', '#vClientes:not(.oculto) #clCuerpo > *') },
  { nombre: 'audiencia', que: 'Audiencia', abrir: ir('#navAud', '#vAud:not(.oculto)') },
  { nombre: 'estadistica', que: 'Estadística', abrir: ir('#navEst', '#vEst:not(.oculto)') },
  { nombre: 'reportes', que: 'Reportes', abrir: ir('#navRep', '#vRep:not(.oculto)') },
  { nombre: 'despacho', que: 'Seguimiento de despacho', abrir: ir(atajo('desp'), '#vDesp:not(.oculto)') },
  { nombre: 'auditoria', que: 'Auditoría', abrir: ir(atajo('audit'), '#vAudit:not(.oculto) #audKpis > *') },
  { nombre: 'eficiencia', que: 'Eficiencia', abrir: ir(atajo('efic'), '#vEfic:not(.oculto)') },
  { nombre: 'equipo', que: 'Equipo (responsabilidades)', abrir: ir(atajo('equipo'), '#vEquipo:not(.oculto)') },
  // Creadores con un error de guardado a la vista: el favorito de la ficha no se guarda (la base contesta 500) y la
  // barra de arriba dice "No se guardó el favorito…" con Reintentar. Va la última de las del Radar: el error queda
  // a la vista hasta que se reintenta o se cierra, y saldría en las vistas que vienen después.
  { nombre: 'guardado-error', que: 'Creadores con un error de guardado (Reintentar)', abrir: async p => {
    await ir('#navBusca', '#grid .carta')(p); await clic(p, '#grid .carta'); await p.waitForSelector('#ficha:not([inert]) [data-accion="fav-alternar"]');
    const favoritos = u => u.href.startsWith(SUPA + '/rest/v1/favoritos');
    const falla = r => (r.request().method() === 'GET' ? r.fallback()
      : r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'XX000', message: 'falla de mentira' }) }));
    await p.route(favoritos, falla);
    try {
      await clic(p, '#ficha [data-accion="fav-alternar"]');
      await p.waitForSelector('#guardado[data-estado="error"] + #guardadoAcc:not([hidden])');
    } finally { await p.unroute(favoritos, falla); }
    await cerrarFicha(p); await p.waitForSelector('#vBusca:not(.oculto) #grid .carta'); } },
  { nombre: 'publico-form', que: 'el formulario del creador (/p/form)', ruta: `/p/form/${TOKEN_FORM}`, listo: '#fcForm' },
  { nombre: 'publico-lista', que: 'la lista para el cliente (/p/lista)', ruta: `/p/lista/${TOKEN_LISTA}`, listo: '.pl-lista' },
];

/**
 * Lee las listas de --vistas, --anchos y --temas ("a,b"); sin valor, todas (los anchos, ANCHOS). Lanza si un nombre
 * no existe o un ancho no es un entero de 240 a 3840 px.
 * @param {{vistas?: string, anchos?: string, temas?: string}} o
 * @returns {{vistas: string[], anchos: number[], temas: string[]}}
 */
export const elegir = ({ vistas, anchos, temas } = {}) => {
  const partes = texto => texto.split(',').map(s => s.trim()).filter(Boolean);
  const lista = (texto, todos, que) => {
    if (!texto) return todos;
    const pedidos = partes(texto);
    const malos = pedidos.filter(p => !todos.map(String).includes(p));
    if (malos.length) throw new Error(`${que} que no existe(n): ${malos.join(', ')}. Hay: ${todos.join(', ')}`);
    return todos.filter(t => pedidos.includes(String(t)));
  };
  const enPx = texto => {
    if (!texto) return ANCHOS;
    const pedidos = partes(texto);
    const malos = pedidos.filter(p => !/^\d+$/.test(p) || +p < ANCHO_MIN || +p > ANCHO_MAX);
    if (malos.length) throw new Error(`ancho(s) que no sirve(n): ${malos.join(', ')}. Van en px, de ${ANCHO_MIN} a ${ANCHO_MAX}`);
    return [...new Set(pedidos.map(Number))];
  };
  return {
    vistas: lista(vistas, VISTAS.map(v => v.nombre), 'vista(s)'),
    anchos: enPx(anchos),
    temas: lista(temas, Object.keys(TEMAS), 'tema(s)'),
  };
};

/**
 * Corre dentro de la página (page.evaluate): si la página quedó más ancha que la pantalla (hay que deslizar de lado),
 * cuánto mide y qué la ensancha; si cabe, null. Los culpables son los elementos cuyo borde derecho pasa de la pantalla
 * y que no quedan dentro de una caja que los recorte o los deslice por su cuenta (overflow distinto de visible): una
 * tabla o un tablero que se desliza dentro de su caja está bien; la página entera, no. Un `position:absolute` cuenta
 * desde su bloque contenedor (el ancestro posicionado más cercano), así que un texto "solo para lectores de pantalla"
 * dentro de una tabla que se desliza se escapa de ella y ensancha la página aunque mida 1 px. De cada rama se nombra
 * solo el de más afuera, con el id más cercano para ubicarlo.
 * @returns {{pagina: number, pantalla: number, culpables: string[]} | null}
 */
export const medirDesborde = () => {
  const raiz = document.documentElement;
  const pantalla = raiz.clientWidth;
  const pagina = raiz.scrollWidth;
  if (pagina <= pantalla) return null;
  const estilo = e => getComputedStyle(e);
  /** ¿Su caja llega hasta el scroll de la página, o la recorta una caja de más adentro? */
  const llega = e => {
    for (let x = e; ;) {
      const pos = estilo(x).position;
      if (pos === 'fixed') return false;   // pegado a la pantalla: no la ensancha
      let p = x.parentElement;
      if (pos === 'absolute') while (p && p !== raiz && estilo(p).position === 'static' && estilo(p).transform === 'none') p = p.parentElement;
      if (!p || p === raiz || p === document.body) return true;
      if (estilo(p).overflowX !== 'visible') return false;
      x = p;
    }
  };
  const fuera = new Set([...document.body.querySelectorAll('*')].filter(e => {
    const c = e.getBoundingClientRect();
    return c.width > 0 && c.right > pantalla + 0.5 && llega(e);
  }));
  const nombre = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') +
    [...e.classList].slice(0, 3).map(c => '.' + c).join('');
  const culpables = [...fuera].filter(e => !fuera.has(e.parentElement)).map(e => {
    const conId = e.id ? null : e.parentElement?.closest('[id]');
    return `${conId ? `#${conId.id} … ` : ''}${nombre(e)} (hasta ${Math.round(e.getBoundingClientRect().right)} px)`;
  });
  return { pagina, pantalla, culpables: [...new Set(culpables)] };
};

/**
 * Las líneas que dicen qué vistas quedaron más anchas que la pantalla y qué las ensancha.
 * @param {{vista: string, clave: string, pagina: number, pantalla: number, culpables: string[]}[]} desbordes
 * @returns {string[]}
 */
export const lineasDesborde = desbordes => desbordes.map(d => {
  const que = d.culpables.length ? d.culpables.slice(0, 4).join('; ') + (d.culpables.length > 4 ? ` y ${d.culpables.length - 4} más` : '')
    : 'no se encontró el elemento (¿un margen?)';
  return `${d.vista} (${d.clave}): la página mide ${d.pagina} px en una pantalla de ${d.pantalla}; la ensancha: ${que}`;
});

/**
 * Corre dentro de la página (page.evaluate): en cada fila flex o grid, los hijos cuyo contenido se sale de su caja por
 * la derecha (más ancho que su columna y sin nada que lo recorte: overflow visible) y cae sobre la caja de un hermano.
 * Así se montaba "Instagram" sobre "Quitar" en las piezas comprometidas a 320 px: la página no se ensanchaba y
 * medirDesborde no lo veía. Solo cuenta lo que se derrama, no dos cajas que se tocan: un margen negativo o dos hijos en
 * la misma celda de la grilla son a propósito (la línea de personalidad de una carta de Creadores sube 4 px). Deja
 * fuera los hijos absolute o fixed, los invisibles y los que no miden nada. Más de 2 px en cada sentido.
 * @returns {string[]} "#id … fila: hijo se monta N px sobre hermano", sin repetir
 */
export const medirMontados = () => {
  const estilo = e => getComputedStyle(e);
  const visible = e => { const s = estilo(e); return s.visibility !== 'hidden' && +s.opacity > 0; };
  /** Lo que se le sale por la derecha (su contenido es más ancho que su caja y nada lo recorta), o null. */
  const derrame = e => {
    if (estilo(e).overflowX !== 'visible' || e.scrollWidth <= e.clientWidth + 1) return null;
    const c = e.getBoundingClientRect();
    return { l: c.right, t: c.top, r: c.left + e.scrollWidth, b: c.bottom };
  };
  const nombre = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].slice(0, 2).map(c => '.' + c).join('');
  const hallazgos = [];
  for (const fila of document.body.querySelectorAll('*')) {
    if (!/flex|grid/.test(estilo(fila).display) || !visible(fila) || fila.closest('[hidden],.oculto,[inert]')) continue;
    const hijos = [...fila.children].filter(h => {
      const s = estilo(h);
      if (/^(absolute|fixed)$/.test(s.position) || /^(none|contents)$/.test(s.display) || !visible(h)) return false;
      const c = h.getBoundingClientRect();
      return c.width > 0 && c.height > 0;
    });
    for (const x of hijos) {
      const a = derrame(x);
      if (!a) continue;
      for (const y of hijos) {
        if (y === x) continue;
        const b = y.getBoundingClientRect();
        const ancho = Math.min(a.r, b.right) - Math.max(a.l, b.left), alto = Math.min(a.b, b.bottom) - Math.max(a.t, b.top);
        if (ancho <= 2 || alto <= 2) continue;
        const conId = fila.id ? null : fila.closest('[id]');
        hallazgos.push(`${conId ? `#${conId.id} … ` : ''}${nombre(fila)}: ${nombre(x)} se monta ${Math.round(ancho)} px sobre ${nombre(y)}`);
      }
    }
  }
  return [...new Set(hallazgos)];
};

/**
 * Las líneas que dicen en qué vistas un elemento se monta sobre su hermano.
 * @param {{vista: string, clave: string, hallazgos: string[]}[]} montados
 * @returns {string[]}
 */
export const lineasMontados = montados => montados.map(m =>
  `${m.vista} (${m.clave}): ${m.hallazgos.slice(0, 4).join('; ')}${m.hallazgos.length > 4 ? ` y ${m.hallazgos.length - 4} más` : ''}`);

/** Math.random con semilla (mulberry32), dentro de la página: lo que se sortee sale igual en las dos versiones. */
const semilla = () => {
  let s = 0x5eed;
  Math.random = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * Captura las vistas elegidas en cada tema y ancho.
 * @param {{base: string, salida: string, vistas?: string[], anchos?: number[], temas?: string[], medir?: number[],
 *   avisar?: (t: string) => void}} o
 * También mide, antes de cada captura, si la página quedó más ancha que la pantalla (`desbordes`, con medirDesborde) y
 * si algo se monta sobre su vecino de fila (`montados`, con medirMontados).
 * En los anchos de `medir` que no están en `anchos` solo mide (sin captura), en el primer tema.
 * @returns {Promise<{archivos: string[], fallos: string[], consola: Record<string, string[]>, desconocidos: string[], escrituras: string[],
 *   desbordes: {vista: string, clave: string, pagina: number, pantalla: number, culpables: string[]}[],
 *   montados: {vista: string, clave: string, hallazgos: string[]}[]}>}
 */
export const capturar = async ({ base, salida, vistas, anchos = ANCHOS, temas = Object.keys(TEMAS), medir = [], avisar = () => {},
  args = ARGS_CHROMIUM }) => {
  const elegidas = VISTAS.filter(v => !vistas || vistas.includes(v.nombre));
  const delRadar = elegidas.filter(v => v.abrir);
  const publicas = elegidas.filter(v => v.ruta);
  mkdirSync(salida, { recursive: true });
  const bd = crearBaseFalsa();
  /** @type {Record<string, string[]>} */
  const consola = {};
  const fallos = []; const archivos = []; const desbordes = []; const montados = [];
  // Playwright se carga recién aquí: los tests importan este archivo (VISTAS, elegir) sin abrir un navegador.
  const { chromium } = await import('@playwright/test');
  const navegador = await chromium.launch({ args });
  const pasadas = [...temas.flatMap(tema => anchos.map(ancho => ({ tema, ancho, captura: true }))),
    ...medir.filter(a => !anchos.includes(a)).map(ancho => ({ tema: temas[0], ancho, captura: false }))];
  try {
    for (const { tema, ancho, captura } of pasadas) {
      const clave = `${tema}-${ancho}`;
      const ctx = await navegador.newContext({ viewport: { width: ancho, height: ancho > 500 ? 860 : 844 }, colorScheme: TEMAS[tema],
        reducedMotion: 'reduce', bypassCSP: true, locale: 'es-CL', timezoneId: 'America/Santiago', deviceScaleFactor: 1 });
      try {
        await ctx.clock.setFixedTime(AHORA);
        await bd.enganchar(ctx);
        await ctx.addInitScript(semilla);
        await ctx.addInitScript(([sesion, t]) => {
          localStorage.setItem('radar-sesion', sesion);
          localStorage.setItem('radar_intro_modo', 'nunca');
          localStorage.setItem('radar_tema', t);
          localStorage.setItem('radar_campana_vista', 'tablero');
        }, [JSON.stringify(SESION), TEMAS[tema]]);
        const page = await ctx.newPage();
        page.setDefaultTimeout(15000);
        // Sin el puerto ni el hash de los archivos: así la consola de las dos versiones se puede comparar.
        const anotar = t => (consola[clave] ||= []).push(t.replace(/127\.0\.0\.1:\d+/g, '127.0.0.1:PUERTO').replace(/-[A-Za-z0-9_-]{8}\.(js|css)/g, '-HASH.$1'));
        page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') anotar(`[${m.type()}] ${m.text()}`); });
        page.on('pageerror', e => anotar('[pageerror] ' + e.message));
        const foto = async nombre => {
          await quieto(page);
          await page.evaluate(() => window.scrollTo(0, 0));
          const d = await page.evaluate(medirDesborde);
          if (d) desbordes.push({ vista: nombre, clave, ...d });
          const m = await page.evaluate(medirMontados);
          if (m.length) montados.push({ vista: nombre, clave, hallazgos: m });
          if (!captura) return;
          const archivo = `${nombre}-${clave}.png`;
          await page.screenshot({ path: join(salida, archivo), fullPage: true, animations: 'disabled', caret: 'hide' });
          archivos.push(archivo);
        };
        const fallo = (vista, e) => { const t = `${vista} (${clave}): ${String(e?.message || e).split('\n')[0]}`; fallos.push(t); anotar('[captura] ' + t); };
        if (delRadar.length) {
          try {
            await page.goto(base + '/');
            await page.waitForSelector('#hKpis .hk');
            // La copia local (si la hay) da paso a la carga real: se espera a que se vaya su aviso.
            await page.waitForSelector('#copiaAviso', { state: 'hidden', timeout: 20000 }).catch(() => {});
          } catch (e) { fallo('arranque', e); }
          for (const v of delRadar) {
            try { await v.abrir(page); } catch (e) { fallo(v.nombre, e); }
            await foto(v.nombre);
          }
        }
        for (const v of publicas) {
          try { await page.goto(base + v.ruta); await page.waitForSelector(v.listo); } catch (e) { fallo(v.nombre, e); }
          await foto(v.nombre);
        }
        avisar(`  ${clave}: ${elegidas.length} vista(s)${captura ? '' : ', solo el ancho (sin capturas)'}`);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await navegador.close();
  }
  const r = { archivos, fallos, consola, desconocidos: [...bd.desconocidos].sort(), escrituras: [...bd.escrituras].sort(), desbordes,
    montados };
  writeFileSync(join(salida, 'consola.json'), JSON.stringify({ consola, fallos, desconocidos: r.desconocidos, escrituras: r.escrituras,
    desbordes, montados }, null, 1));
  return r;
};

const principal = async () => {
  const { values, positionals } = parseArgs({ allowPositionals: true,
    options: { vistas: { type: 'string' }, anchos: { type: 'string' }, temas: { type: 'string' } } });
  const [base, salida] = positionals;
  if (!base || !salida) {
    console.error('Uso: node scripts/revision-visual/capturar.mjs <url-base> <carpeta> [--vistas a,b] [--anchos 1280,390] [--temas claro,oscuro]');
    process.exit(2);
  }
  const r = await capturar({ base: base.replace(/\/$/, ''), salida: resolve(salida), ...elegir(values), avisar: t => console.log(t) });
  console.log(`${r.archivos.length} capturas en ${resolve(salida)}`);
  if (r.fallos.length) console.log('Vistas que no se pudieron abrir:\n  ' + r.fallos.join('\n  '));
  if (r.desconocidos.length) console.log('La base de mentira no supo contestar:\n  ' + r.desconocidos.join('\n  '));
  if (r.desbordes.length) console.log('Más anchas que la pantalla (hay que deslizar de lado):\n  ' + lineasDesborde(r.desbordes).join('\n  '));
  if (r.montados.length) console.log('Se monta sobre su vecino de fila:\n  ' + lineasMontados(r.montados).join('\n  '));
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await principal();
