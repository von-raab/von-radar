// Helpers compartidos para los tests. Ver "Cómo probar" en CLAUDE.md.
import path from 'node:path';
import { expect } from '@playwright/test';
import { CLAVE_SESION, sesionDe } from './sesiones.mjs';

// Lo que repetían muchos specs: la raíz del repo, el alias de encodeURIComponent para las rutas de la Data API, un
// aviso breve de B por su texto e ir a Creadores con la grilla pintada.
export const RAIZ = path.resolve(import.meta.dirname, '..');
export const q = encodeURIComponent;
// Lo que se crea en la base compartida lleva un nombre único por corrida: SUF, uno por worker (todos los specs que
// corren en él lo comparten: cada uno pone su propio prefijo), y unico(base), uno nuevo en cada llamada.
export const SUF = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const unico = base => `${base} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const aviso = (page, texto) => page.locator('#avisos .aviso-flotante', { hasText: texto });
export const irACreadores = async page => {
  await page.click('#navBusca');
  await page.waitForSelector('#vBusca:not(.oculto)');
  await page.waitForSelector('#grid .carta');
};

// Las 8 vistas del menú (ver header en index.html) y cómo se confirma que cada una quedó visible tras hacer clic en su
// botón de navegación. Las recorren humo, s12-build y s22-csp.
export const VISTAS = [
  { boton: '#navHome', visible: '#vHome:not(.oculto)' },
  { boton: '#navBusca', visible: '#vBusca:not(.oculto)' },
  { boton: '#navCamps', visible: '#vCamps:not(.oculto)' },
  { boton: '#navScout', visible: '#vScout:not(.oculto)' },
  { boton: '#navAud', visible: '#vAud:not(.oculto)' },
  { boton: '#navEst', visible: '#vEst:not(.oculto)' },
  { boton: '#navRep', visible: '#vRep:not(.oculto)' },
  { boton: '#navMas', visible: '#menuMas.on' },
];

// Desde S18 el Radar pide login y lee sus datos del Supabase local (127.0.0.1): esas peticiones son
// locales y pasan. La sesión de cada rol la deja el globalSetup (pruebas/sesiones.mjs).

// Los tests no dependen de internet. Desde 2026-11-18 la página no pide nada fuera de su propio origen: las
// fuentes se sirven desde el sitio (src/estilos/fuentes.css), ya no desde Google. Toda petición a un dominio
// externo se bloquea y queda anotada en `errores`, así que todo test que exige errores == [] la atrapa.
const LOCALES = ['127.0.0.1', 'localhost'];

export const bloquearRedExterna = (page, errores) => page.route(
  (url) => /^https?:$/.test(url.protocol) && !LOCALES.includes(url.hostname),
  (route) => {
    const { hostname } = new URL(route.request().url());
    errores.push(`petición a un dominio externo no previsto: ${hostname}`);
    return route.abort('blockedbyclient');
  },
);

// Los E2E corren contra el build de test (vite build --mode test), que al final de main.js deja
// window.__radar = src => eval(src). Ese eval directo vive en el mismo módulo que P, tramoDe,
// etc., así que los ve. Si la página servida no lo trae (por ejemplo, el build de producción),
// se falla acá con un error explícito: nunca en silencio.
// Junta los errores de la página en `errores` (uno nuevo si no se pasa) y lo devuelve: lo que pide afuera
// (bloquearRedExterna), los de la página y, con `consola`, los console.error. Va donde iba bloquearRedExterna: Playwright
// le da prioridad a la ruta más nueva (simularTurnstile se registra después).
export const vigilarErrores = async (page, { consola = true, errores = [] } = {}) => {
  await bloquearRedExterna(page, errores);
  if (consola) page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  page.on('pageerror', (e) => errores.push(String(e)));
  return errores;
};

export const verificarPuente = async (page) => {
  if (await page.evaluate(() => typeof window.__radar) !== 'function') {
    throw new Error('la página no trae el puente de pruebas (window.__radar): '
      + 'los E2E corren contra el build de test, npm run build:test');
  }
};

// Deja la sesión de prueba de un rol en localStorage antes de que cargue la página, donde la guarda
// supabase-js al entrar. Solo si no hay otra: un test que salió o entró por la pantalla manda.
export const ponerSesion = (page, rol = 'equipo') => page.addInitScript(([clave, sesion]) => {
  if (localStorage.getItem(clave) === null) localStorage.setItem(clave, sesion);
}, [CLAVE_SESION, JSON.stringify(sesionDe(rol))]);

// Abre "/" con la sesión de un rol (por defecto `equipo`) y la intro desactivada. Espera a que el Home esté pintado (selector estable: las
// tarjetas de KPI en #hKpis, pintadas por pintarHome()), comprueba que el puente de pruebas
// exista y devuelve los errores de consola/página ocurridos durante la carga (más cualquier
// petición a un dominio externo no previsto), para que cada test verifique que no hubo ninguno.
export const abrirRadar = async (page, { rol = 'equipo' } = {}) => {
  await ponerSesion(page, rol);
  // addInitScript vuelve a correr en cada navegación, incluido page.reload(): acá no se
  // borra nada, o lo que el test guardó antes de recargar no sobreviviría (lo necesita S3,
  // alta manual + recargar). No hace falta limpiar: cada test arranca con un contexto
  // nuevo. Y radar_intro_modo solo se fija si el test no eligió otro valor.
  await page.addInitScript(() => {
    if (localStorage.getItem('radar_intro_modo') === null) {
      localStorage.setItem('radar_intro_modo', 'nunca');
    }
  });

  const errores = await vigilarErrores(page);

  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');
  await verificarPuente(page);

  return errores;
};

// S45: recargar abre con la copia local y la carga real llega detrás. Un test que recarga para leer lo que
// guardó en la base espera a que esa carga termine (el aviso "actualizando…" se va).
// Antes de recargar espera lo que falte por guardar (esperarGuardados, abajo).
export const recargarAlDia = async (page) => {
  await esperarGuardados(page);
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await page.waitForSelector('#copiaAviso', { state: 'hidden', timeout: 20000 });
};

// Ejecuta fn DENTRO del módulo del Radar y devuelve su resultado. fn no puede cerrar sobre
// variables del test (se serializa con toString() y se reevalúa en la página): pásalas
// como args, que deben ser serializables a JSON.
export const enRadar = (page, fn, ...args) =>
  page.evaluate(([src, a]) => window.__radar('(' + src + ')')(...a), [fn.toString(), args]);

// Antes de recargar o de ir a otra página, que no quede nada por guardar: el autoguardado de Scouting que esperaba su
// segundo sale ya (como al apretar "Salir") y se espera todo lo que va en camino. Es lo que hace una persona (mira que
// diga "Guardado") y lo que el test quiere probar: que quedó en la base. En B, además, el Radar pide confirmar la salida
// mientras algo se guarda o quedó algo que no se pudo guardar (beforeunload, ui/guardado.js): sin oyente de 'dialog',
// Playwright acepta solo ese aviso y la recarga corta el guardado; con un oyente que no lo acepta (un page.once pensado
// para otro diálogo), la recarga se queda esperando hasta el tope del test. No usa timers: sirve también con
// page.clock.install.
// Arma en Scouting una propuesta nueva (Limpiar) con todo lo que calce para el cliente `cli`, sin guardarla todavía.
export const armarPropuesta = (page, cli) => enRadar(page, (cli) => {
  irA('scout');
  $('scLimpiar').click();
  $('scCli').value = cli; $('scCamp').value = '';
  $('scMin').value = '0'; $('scPres').value = '0'; $('scPz').value = '1';
  $('scComuna').value = ''; $('scNicho').value = ''; $('scRed').value = '';
  $('scSoloDesp').checked = false;
  SC_TRAMOS.clear();
  scProponer();
}, cli);

// Campañas → Nueva, con los sugeridos pintados.
export const abrirNuevaCampana = async page => {
  await page.click('#navCamps');
  await page.click('#bNueva');
  await page.waitForSelector('#vCamp:not(.oculto) #sug [data-add]');
};

/**
 * Crea una campaña por la pantalla (Campañas → Nueva) con los primeros `creadores` sugeridos libres, espera a que se
 * guarde y devuelve su código y los ids de sus creadores. Las fechas van antes de elegir (no cambian los sugeridos) y
 * `antes(page)` corre justo antes de "Crear".
 */
export const crearCampanaPorPantalla = async (page, { nombre, cliente, creadores = 1, desde = null, hasta = isoEnDias(60), antes = null }) => {
  await abrirNuevaCampana(page);
  if (desde) await page.fill('#cDesde', desde);
  await page.fill('#cHasta', hasta);
  const libres = page.locator('#sug [data-add]:not([aria-disabled="true"])');
  for (let i = 0; i < creadores; i++) await libres.first().click();
  await page.fill('#cNom', nombre);
  await page.fill('#cCli', cliente);
  if (antes) await antes(page);
  await page.click('#bCrear');
  await page.waitForSelector('#vCampana:not(.oculto) #cvCod');
  await enRadar(page, () => guardadosPendientes());
  const cod = (await page.textContent('#cvCod')).trim();
  // las filas de los creadores se pintan después del código (y se repintan con los cambios en vivo de otros tests)
  // (todas las pedidas: con "Armando tu campaña…" entran de a una; puede haber más, si ya venían elegidos de antes)
  if (creadores > 0) await expect.poll(() => page.locator('#vCampana .cvt tbody tr[data-pid]').count()).toBeGreaterThanOrEqual(creadores);
  const pids = await page.locator('#vCampana .cvt tbody tr[data-pid]').evaluateAll(l => l.map(tr => tr.dataset.pid));
  return { cod, pids };
};

// La fecha de Chile (AAAA-MM-DD) de dentro de `n` días de calendario (negativo: hace `n` días). Desde S108 (C6) la
// app usa el día de America/Santiago (hoyISO, isoMas), no el del aparato: la CI corre en UTC y entre las 21:00 y las
// 24:00 de Chile ya está en el día siguiente. Se calcula aparte, sin importar src/ (como diaCL de s89).
const FECHA_CHILE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });
export const isoEnDias = n => {
  const [a, m, d] = FECHA_CHILE.format(new Date()).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};

// Cómo muestra la app una fecha corta (fechaTxt de src/ui/formato.js): "20 de diciembre". Los specs ya no fijan un día
// de 2026 para el fin de sus campañas (con "2026-12-20" a mano, desde el 17 de diciembre esas campañas "terminaban
// pronto", con alerta en el Home, y desde el 21 ya estaban cerradas): usan isoEnDias(60) y arman el texto con esto.
export const fechaTxt = iso => new Date(iso + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'long' });

// Una página nueva, en su propio contexto, con la sesión de `rol`; con `ancho`, una pantalla de ese ancho (y 844 de alto).
export const abrirComo = async (browser, rol, { ancho } = {}) => {
  const contexto = await browser.newContext(ancho ? { viewport: { width: ancho, height: 844 } } : {});
  const page = await contexto.newPage();
  const errores = await abrirRadar(page, { rol });
  return { contexto, page, errores };
};

// Los cambios en vivo (S47) de esta página ya están suscritos.
export const suscrita = page => expect.poll(() => enRadar(page, () => suscripcionVivo()), { timeout: 15000 }).toBe('suscrito');
// La campaña de nombre `nombre` está entre las que carga esta página.
export const tieneCampana = (page, nombre) => enRadar(page, n => todasCampanas().some(c => c.nombre === n), nombre);

export const esperarGuardados = (page) => enRadar(page, async () => { await scGuardarYa(); await guardadosPendientes(); });

// S20: la configuración es del equipo (config_equipo, una sola fila) y solo un admin la guarda. Un test que prueba
// lo que pasa al guardar, sin querer cambiarla para el resto de la corrida, contesta el guardado acá: la app sigue
// su camino normal (recalcula, repinta) y la base no se entera.
export const configSinGuardar = page => page.route(/\/rest\/v1\/config_equipo/, route => {
  if (route.request().method() !== 'PATCH') return route.fallback();
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ version: 1 }]) });
});

// Como configSinGuardar, pero anota cada guardado de config_equipo (lo que pidió la app) en la lista que devuelve.
export const espiarGuardados = page => {
  const guardados = [];
  page.route(/\/rest\/v1\/config_equipo/, route => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    guardados.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ version: 999 }]) });
  });
  return guardados;
};

// Abre la ficha de la persona `id` y espera a que se vea.
export const abrirFicha = async (page, id) => {
  await enRadar(page, x => abrir(x), id);
  await page.waitForSelector('#ficha.on');
};

// Lo que dice el reporte final (en el Radar o en la página pública): cifras, mejores contenidos y filas por creador.
export const leerReporte = scope => scope.locator('.rf').evaluate(rf => ({
  kpis: [...rf.querySelectorAll('.rf-kpi')].map(k => [k.dataset.kpi, k.querySelector('.rf-kpi-val').textContent.trim(),
    k.querySelector('.rf-kpi-nota').textContent.trim()]),
  mejores: [...rf.querySelectorAll('.rf-pieza')].map(p => [p.dataset.link, p.querySelector('.rf-pieza-quien b').textContent.trim(),
    p.querySelector('.rf-pieza-cifras').textContent.replace(/\s+/g, ' ').trim()]),
  creadores: [...rf.querySelectorAll('#rfCreadores tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim())),
  total: [...rf.querySelectorAll('#rfCreadores tfoot td.r')].map(td => td.textContent.trim()),
}));

// S71 · Un Cloudflare Turnstile falso, sin internet: responde el script (https://challenges.cloudflare.com/turnstile/
// v0/api.js) con uno que dibuja un iframe del mismo dominio (así la CSP mira script-src y frame-src de verdad) y
// entrega el token de las claves de prueba de Cloudflare, el que da la clave "always passes" del sitio. Se registra
// después de bloquearRedExterna (Playwright usa la ruta más nueva). Con `{falla: true}` el script no carga.
// window.__turnstile anota con qué se dibujó el widget y cuántas veces se reinició.
export const TOKEN_TURNSTILE = 'XXXX.DUMMY.TOKEN.XXXX';
export const simularTurnstile = (page, { falla = false } = {}) => page.route('https://challenges.cloudflare.com/**', (route) => {
  const url = new URL(route.request().url());
  if (falla) return route.abort('connectionfailed');
  if (url.pathname === '/turnstile/v0/api.js') {
    return route.fulfill({ contentType: 'text/javascript', body: `(() => {
      const anotado = window.__turnstile = { render: [], reinicios: 0, script: ${JSON.stringify(url.search)} };
      let opciones;
      const resolver = () => setTimeout(() => opciones.callback(${JSON.stringify(TOKEN_TURNSTILE)}), 30);
      window.turnstile = {
        render(el, o) {
          opciones = o;
          anotado.render.push({ sitekey: o.sitekey, language: o.language });
          const f = document.createElement('iframe');
          f.src = 'https://challenges.cloudflare.com/cdn-cgi/challenge-platform/prueba';
          f.title = 'Verificación de prueba';
          f.width = '300'; f.height = '65';
          el.append(f);
          resolver();
          return 'w1';
        },
        reset() { anotado.reinicios += 1; resolver(); },
        remove() {}, getResponse() { return ''; },
      };
    })();` });
  }
  return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>prueba</title><p>ok</p>' });
});
