// Helpers compartidos para los tests. Ver "Cómo probar" en CLAUDE.md.
import { CLAVE_SESION, sesionDe } from './sesiones.mjs';

// Desde S18 el Radar pide login y lee sus datos del Supabase local (127.0.0.1): esas peticiones son
// locales y pasan. La sesión de cada rol la deja el globalSetup (pruebas/sesiones.mjs).

// Los tests no dependen de internet. La página pide a propósito un solo recurso externo: las
// fuentes de Google. Acá se responden vacías (la página cae a sus fuentes de respaldo), así un
// corte de red no ensucia la consola ni rompe un E2E. Cualquier otro dominio externo se
// bloquea y queda anotado en `errores`, así que todo test que exige errores == [] lo atrapa.
const FUENTES = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const LOCALES = ['127.0.0.1', 'localhost'];

export const bloquearRedExterna = (page, errores) => page.route(
  (url) => /^https?:$/.test(url.protocol) && !LOCALES.includes(url.hostname),
  (route) => {
    const { hostname } = new URL(route.request().url());
    if (FUENTES.includes(hostname)) {
      const contentType = hostname === 'fonts.googleapis.com' ? 'text/css' : 'font/woff2';
      return route.fulfill({ status: 200, contentType, body: '' });
    }
    errores.push(`petición a un dominio externo no previsto: ${hostname}`);
    return route.abort('blockedbyclient');
  },
);

// Los E2E corren contra el build de test (vite build --mode test), que al final de main.js deja
// window.__radar = src => eval(src). Ese eval directo vive en el mismo módulo que P, tramoDe,
// etc., así que los ve. Si la página servida no lo trae (por ejemplo, el build de producción),
// se falla acá con un error explícito: nunca en silencio.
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
  // S60: B es la versión por defecto, pero los E2E de siempre corren en A: si el test no fijó
  // radar_diseno_clasico (los de B ponen '0' antes de llamar a abrirRadar), acá queda en '1' (A), igual que
  // radar_intro_modo. Desde el 2026-11-16 solo el build de pruebas (dist-test/, el que sirve el webServer) respeta esa
  // clave: lo que se publica abre siempre B y la borra (s60-b-por-defecto lo prueba contra dist/).
  await page.addInitScript(() => {
    if (localStorage.getItem('radar_intro_modo') === null) {
      localStorage.setItem('radar_intro_modo', 'nunca');
    }
    if (localStorage.getItem('radar_diseno_clasico') === null) {
      localStorage.setItem('radar_diseno_clasico', '1');
    }
  });

  const errores = [];
  await bloquearRedExterna(page, errores);
  page.on('console', (msg) => { if (msg.type() === 'error') errores.push(msg.text()); });
  page.on('pageerror', (err) => errores.push(String(err)));

  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');
  await verificarPuente(page);

  return errores;
};

// S60: el selector A | B ya no está a la vista, y desde el 2026-11-16 tampoco el interruptor "Diseño clásico" de Ajustes:
// para las personas solo existe B, y A se abre solo en el build de pruebas (el de estos E2E). Los E2E que cambian de
// versión a mitad de camino llaman a elegirDiseno (src/diseno.js), que main.js le pasa al puente (window.__radar, solo
// en el build de test): guarda la versión en el navegador y la aplica sin recargar, como hacía el interruptor. Si ya
// está en esa versión, no hace nada.
export const cambiarDiseno = async (page, d) => {
  await verificarPuente(page);
  await page.evaluate(v => {
    if ((document.documentElement.dataset.diseno === 'b' ? 'b' : 'a') !== v) window.__radar.elegirDiseno(v);
  }, d);
};

// S45: en B, recargar abre con la copia local y la carga real llega detrás. Un test que recarga para leer lo que
// guardó en la base espera a que esa carga termine (el aviso "actualizando…" se va). En A no hay aviso.
export const recargarAlDia = async (page) => {
  await page.reload();
  await page.waitForSelector('#hKpis .hk');
  await page.waitForSelector('#copiaAviso', { state: 'hidden', timeout: 20000 });
};

// Ejecuta fn DENTRO del módulo del Radar y devuelve su resultado. fn no puede cerrar sobre
// variables del test (se serializa con toString() y se reevalúa en la página): pásalas
// como args, que deben ser serializables a JSON.
export const enRadar = (page, fn, ...args) =>
  page.evaluate(([src, a]) => window.__radar('(' + src + ')')(...a), [fn.toString(), args]);

// S20: la configuración es del equipo (config_equipo, una sola fila) y solo un admin la guarda. Un test que prueba
// lo que pasa al guardar, sin querer cambiarla para el resto de la corrida, contesta el guardado acá: la app sigue
// su camino normal (recalcula, repinta) y la base no se entera.
export const configSinGuardar = page => page.route(/\/rest\/v1\/config_equipo/, route => {
  if (route.request().method() !== 'PATCH') return route.fallback();
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ version: 1 }]) });
});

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
