// Helpers compartidos para los tests. Ver "Cómo probar" en CLAUDE.md.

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

// Abre "/" con la intro desactivada. Espera a que el Home esté pintado (selector estable: las
// tarjetas de KPI en #hKpis, pintadas por pintarHome()), comprueba que el puente de pruebas
// exista y devuelve los errores de consola/página ocurridos durante la carga, para que cada
// test verifique que no hubo ninguno.
export const abrirRadar = async (page) => {
  // addInitScript vuelve a correr en cada navegación, incluido page.reload(): acá no se
  // borra nada, o lo que el test guardó antes de recargar no sobreviviría (lo necesita S3,
  // alta manual + recargar). No hace falta limpiar: cada test arranca con un contexto
  // nuevo. Y radar_intro_modo solo se fija si el test no eligió otro valor.
  await page.addInitScript(() => {
    if (localStorage.getItem('radar_intro_modo') === null) {
      localStorage.setItem('radar_intro_modo', 'nunca');
    }
  });

  const errores = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errores.push(msg.text()); });
  page.on('pageerror', (err) => errores.push(String(err)));

  await page.goto('/');
  await page.waitForSelector('#hKpis .hk');
  await verificarPuente(page);

  return errores;
};

// Ejecuta fn DENTRO del módulo del Radar y devuelve su resultado. fn no puede cerrar sobre
// variables del test (se serializa con toString() y se reevalúa en la página): pásalas
// como args, que deben ser serializables a JSON.
export const enRadar = (page, fn, ...args) =>
  page.evaluate(([src, a]) => window.__radar('(' + src + ')')(...a), [fn.toString(), args]);
