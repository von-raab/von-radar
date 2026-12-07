// Cuántos workers usan los E2E y en qué proyectos se reparten los specs. Vive aparte de playwright.config.mjs para que
// scripts/proyectos-e2e.test.js lo revise sin armar el build de test (el config corta si falta dist-test/).
//
// Workers: en la CI son 2. Los runners de GitHub para repos privados tienen 2 vCPU y Playwright, sin este valor, usa la
// mitad: 1 worker, con 341 tests en 7,8 min, que se pagan por minuto. No son 3 porque en esas 2 vCPU también corre el
// Supabase local en Docker (Postgres, Auth, REST, Realtime, edge runtime, Mailpit). La suite ya se escribió para correr
// en paralelo contra la misma base (S19: nombres únicos por corrida, una persona sintetica_NN por test, cuentas
// sintéticas propias en S59, S65, S76 y S82). Fuera de la CI se deja el valor por defecto de Playwright.
export const workersE2E = (env) => (env.CI ? 2 : undefined);

// Los specs que no corren junto al resto: los de umbral de tiempo, los que cambian la configuración del equipo y los
// que actúan sobre una vista que se repinta en vivo.
const TIEMPOS = [/s9-sin-esperas\.spec/, /s41-buscador-global\.spec/];
// Los dos workers usan la misma base y la misma cuenta, y el Radar se suscribe en vivo (Realtime) a las campañas, sus
// creadores, los pasos, las propuestas, los responsables y las piezas: lo que escribe el otro worker repinta la lista,
// el tablero o el banner justo cuando este test mide, aprieta o cuenta, y el clic cae en un nodo ya reemplazado. Con
// un solo worker nadie escribe al lado. Se parcheó test por test (diez commits del 1 y 2 de diciembre) y el siguiente
// seguía cayendo: estos specs, que fallaron al azar en la CI, corren solos.
const SOLOS = [
  /deshacer-siempre-a-la-vista\.spec/, /no-acepto-y-quitar\.spec/, /pulido-v5\.spec/, /s102-captura-ajustes\.spec/,
  /s11-exportar-datos\.spec/, /s32-alertas-calendario\.spec/, /s44-cargas-sin-espera\.spec/,
  /s56-captura-publicaciones\.spec/, /s57-reporte-final\.spec/, /s58-panel-clientes\.spec/, /s79-vistas-por-rol\.spec/,
  /s83-lote-creadores-y-scouting\.spec/, /s88-mi-dia\.spec/, /s93-tablero-de-la-campana\.spec/,
  /s96-aprobacion-equipo\.spec/, /s97-revision-cliente\.spec/,
];
const CONFIG_COMPARTIDA = /s20-config-compartida\.spec/;
const SEGUNDO_FACTOR = /s76-segundo-factor-compartida\.spec/;

// Sin `use`: playwright.config.mjs le pone a cada uno el navegador. Cada proyecto con dependencies arranca cuando
// termina el anterior, y con workers: 1 corre de a un test por vez, sin nada más en paralelo.
export const PROYECTOS = [
  // S51: pruebas/vigia/ es la vigilancia de producción, con su propio config: la CI normal no la corre.
  { name: 'chromium', testIgnore: [...TIEMPOS, ...SOLOS, CONFIG_COMPARTIDA, /-compartida\.spec/, /vigia\//] },
  // Los que se repintan en vivo con lo que escribe el otro worker (arriba, SOLOS): de a uno, justo detrás de chromium.
  { name: 'solos', testMatch: SOLOS, dependencies: ['chromium'], workers: 1 },
  // S9 mide en la página que armar la proyección y crear la campaña tarden menos de 500 ms y que el Home quede pintado
  // en menos de 1,5 s; S41, menos de 50 ms por tecla en el buscador. Con otro Chromium al lado compiten por la CPU:
  // corren solos, después de todo lo demás. Los umbrales no se relajan.
  { name: 'tiempos', testMatch: TIEMPOS, dependencies: ['solos'], workers: 1 },
  // S20: el test que cambia de verdad la configuración del equipo (una sola fila) corre al final, solo: si corriera
  // en paralelo, los demás cargarían su valor de prueba.
  { name: 'config-compartida', testMatch: CONFIG_COMPARTIDA, dependencies: ['tiempos'], workers: 1 },
  // S76: enciende "Exigir código a los admins" (config_equipo) y lo vuelve a apagar: con eso encendido, las sesiones
  // aal1 del admin del seed no administran nada. Corre al final de todo, solo y en serie.
  { name: 'segundo-factor', testMatch: SEGUNDO_FACTOR, dependencies: ['config-compartida'], workers: 1 },
];
