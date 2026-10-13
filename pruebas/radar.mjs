// Helpers compartidos para los tests. Ver "Cómo probar" en CLAUDE.md.

const CIERRE_IIFE = '\n})();';
const PUENTE = '\nwindow.__radar = src => eval(src);';

// Todo el JS del Radar vive dentro de (() => { ... })();, así que P, tramoDe, etc. no son
// globales de `window` y un page.evaluate normal no los ve. Esta función busca el cierre de
// ESE IIFE -- la última aparición de "\n})();" antes del </script> final (justo antes hay
// otro "})();" que cierra el arranque async, no es ese) -- e inyecta ahí un puente de eval
// directo: como ese `eval` vive dentro del IIFE, ve todas sus variables. Se usa solo al
// servir la página durante los tests, vía page.route; el index.html del disco no se toca.
export const inyectarAccesoAlIIFE = (html) => {
  const finScript = html.lastIndexOf('</script>');
  const pos = finScript === -1 ? -1 : html.lastIndexOf(CIERRE_IIFE, finScript);
  if (pos === -1) throw new Error('no encontré el cierre del IIFE del Radar');
  return html.slice(0, pos) + PUENTE + html.slice(pos);
};

// Abre "/" con la intro desactivada, el estado guardado limpio y el acceso al IIFE
// inyectado. Espera a que el Home esté pintado (selector estable: las tarjetas de KPI en
// #hKpis, pintadas por pintarHome()) y devuelve los errores de consola/página ocurridos
// durante la carga, para que cada test verifique que no hubo ninguno.
export const abrirRadar = async (page) => {
  await page.addInitScript(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('radar_'))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.setItem('radar_intro_modo', 'nunca');
  });

  await page.route(
    (url) => url.pathname === '/' || url.pathname === '/index.html',
    async (route) => {
      const response = await route.fetch();
      const html = inyectarAccesoAlIIFE(await response.text());
      await route.fulfill({ response, body: html });
    },
  );

  const errores = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errores.push(msg.text()); });
  page.on('pageerror', (err) => errores.push(String(err)));

  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');

  return errores;
};

// Ejecuta fn DENTRO del IIFE del Radar y devuelve su resultado. fn no puede cerrar sobre
// variables del test (se serializa con toString() y se reevalúa en la página): pásalas
// como args, que deben ser serializables a JSON.
export const enRadar = (page, fn, ...args) =>
  page.evaluate(([src, a]) => window.__radar('(' + src + ')')(...a), [fn.toString(), args]);
