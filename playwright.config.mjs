import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

// Pide al sistema operativo un puerto libre: lo abre, anota cuál le tocó y lo suelta.
// Hay una ventana breve entre que se suelta y Playwright levanta el webServer ahí, pero
// alcanza para no tener que mantener un servidor de descubrimiento aparte.
const puertoLibre = () => new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.unref();
  srv.on('error', reject);
  srv.listen(0, '127.0.0.1', () => {
    const { port } = srv.address();
    srv.close(() => resolve(port));
  });
});

// En la Ola 1 corren hasta 7 workspaces de Conductor en paralelo, cada uno con su propio
// npm test: el puerto no puede ser fijo o se pisan entre sí. Conductor le asigna a cada
// workspace local un rango de 10 puertos, de $CONDUCTOR_PORT a $CONDUCTOR_PORT+9, así que
// cualquiera de ellos es exclusivo de este workspace. Los tests usan el +1 y no el primero,
// porque el primero es el del run script (npm run dev en $CONDUCTOR_PORT): si no, npm test
// chocaría con el servidor que se usa para mirar el Radar a mano.
// Fuera de Conductor ($CONDUCTOR_PORT no existe: clon suelto, CI) se pide uno libre al
// sistema operativo.
//
// Playwright carga este archivo una vez en el proceso raíz y de nuevo en cada worker: sin
// memoizar, cada proceso pediría su propio puerto libre y el webServer (levantado por el
// raíz) y los tests (corriendo en los workers) terminarían mirando puertos distintos. Por
// eso, si no hay $CONDUCTOR_PORT, el primer proceso que calcula el puerto lo deja en una
// variable de entorno para que el resto de los procesos de esta misma corrida la reutilicen.
let PUERTO;
if (process.env.CONDUCTOR_PORT) {
  PUERTO = Number(process.env.CONDUCTOR_PORT) + 1;
} else if (process.env.__RADAR_TEST_PUERTO) {
  PUERTO = Number(process.env.__RADAR_TEST_PUERTO);
} else {
  PUERTO = await puertoLibre();
  process.env.__RADAR_TEST_PUERTO = String(PUERTO);
}

// Los E2E corren contra el build de test (dist-test/, con el puente de pruebas), no contra
// src/: npm test lo arma antes. Si falta, o si src/ o index.html cambiaron después de armarlo,
// se corta acá con un mensaje claro en vez de probar una versión vieja del Radar.
const BUILD_TEST = path.resolve(import.meta.dirname, 'dist-test', 'index.html');
const masNuevo = (ruta) => {
  const st = fs.statSync(ruta);
  if (!st.isDirectory()) return st.mtimeMs;
  return Math.max(0, ...fs.readdirSync(ruta).map((f) => masNuevo(path.join(ruta, f))));
};
if (!fs.existsSync(BUILD_TEST)) {
  throw new Error('falta dist-test/index.html: corre npm test (o npm run build:test antes de playwright test)');
}
const fuentes = ['index.html', 'publico.html', 'crear-clave.html', 'src', 'vite.config.js'].map((f) => path.resolve(import.meta.dirname, f));
if (Math.max(...fuentes.map(masNuevo)) > fs.statSync(BUILD_TEST).mtimeMs) {
  throw new Error('dist-test/index.html es más viejo que el código: corre npm test (o npm run build:test)');
}

export default defineConfig({
  testDir: 'pruebas',
  // S18: entra una vez por rol en el Supabase local y deja las sesiones para los tests (pruebas/sesiones.mjs).
  globalSetup: './pruebas/global-setup.mjs',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: `http://127.0.0.1:${PUERTO}`,
    // Las trazas, capturas y videos pueden mostrar datos personales: nunca se generan, ni en la
    // CI ni en local.
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    // S51: pruebas/vigia/ es la vigilancia de producción, con su propio config: la CI normal no la corre.
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: [/s20-config-compartida/, /-compartida\.spec/, /vigia\//] },
    // S20: el test que cambia de verdad la configuración del equipo (una sola fila) corre al final, solo: si corriera
    // en paralelo, los demás cargarían su valor de prueba.
    { name: 'config-compartida', use: { ...devices['Desktop Chrome'] }, testMatch: /s20-config-compartida/,
      dependencies: ['chromium'] },
    // S76: enciende "Exigir código a los admins" (config_equipo) y lo vuelve a apagar: con eso encendido, las sesiones
    // aal1 del admin del seed no administran nada. Corre al final de todo, solo y en serie.
    { name: 'segundo-factor', use: { ...devices['Desktop Chrome'] }, testMatch: /s76-segundo-factor-compartida/,
      dependencies: ['config-compartida'] },
  ],
  webServer: {
    // vite preview con --mode test sirve dist-test/ (ver vite.config.js).
    command: `npx vite preview --mode test --host 127.0.0.1 --port ${PUERTO} --strictPort`,
    url: `http://127.0.0.1:${PUERTO}`,
    // Cada workspace levanta el suyo: nunca hay que reusar uno que ya esté corriendo,
    // porque sería el de otro workspace (u otro proceso) escuchando por casualidad ese puerto.
    reuseExistingServer: false,
  },
});
