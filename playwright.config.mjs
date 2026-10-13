import { defineConfig, devices } from '@playwright/test';
import net from 'node:net';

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
// porque el primero es el del run script (python3 -m http.server $CONDUCTOR_PORT): si no,
// npm test chocaría con el servidor que se usa para mirar el Radar a mano.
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

export default defineConfig({
  testDir: 'pruebas',
  fullyParallel: true,
  use: {
    baseURL: `http://127.0.0.1:${PUERTO}`,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `python3 -m http.server ${PUERTO}`,
    url: `http://127.0.0.1:${PUERTO}`,
    // Cada workspace levanta el suyo: nunca hay que reusar uno que ya esté corriendo,
    // porque sería el de otro workspace (u otro proceso) escuchando por casualidad ese puerto.
    reuseExistingServer: false,
  },
});
