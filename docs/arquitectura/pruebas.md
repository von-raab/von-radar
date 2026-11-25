# Pruebas

Cómo se prueba el Radar: unitarios (Vitest), la base (pgTAP, sin Docker), los E2E (Playwright, con un Supabase local)
y el puente de pruebas. Comandos en `CLAUDE.md`, "Comandos".

## Qué corre dónde

| Qué | Dónde | Sin Docker |
|---|---|---|
| Unitarios: `npx vitest run` (`src/`, `scripts/`, `importador/`, `supabase/functions/`) | local y CI | sí |
| `npm run lint`, `npm run typecheck` | local y CI | sí |
| Los dos builds, `node scripts/puente-libres.mjs`, `node scripts/chequeo-datos.js` | local y CI | sí |
| La base: `bash scripts/base-local.sh todo` | local | sí |
| La base con el Supabase de verdad (`supabase.yml`) | CI | no |
| E2E: `npm test` | local con Docker, o CI (`ci.yml`) | no |

`npm run test:unit` es lo mismo que `npx vitest run`.

## La base, en local

- **Migraciones, RLS y pgTAP se prueban en local, sin Docker ni Actions:** `bash scripts/base-local.sh todo` (ver
  `docs/supabase.md`, "Probar la base"). Postgres 17 + pgTAP de Homebrew, migraciones, seed y todos los pgTAP.
- Una migración nueva o un pgTAP nuevo se prueba ahí antes del push; si la migración usa algo de Supabase que la
  imitación no tiene, se agrega a `supabase/tests/imitacion.sql`.
- La CI con el Supabase de verdad sigue confirmando (y es la única que corre el hook de registro, los advisors y la
  API).
- **Entrar como alguien en un pgTAP:** `\ir _como.psql` (en `supabase/tests/database/`) crea el esquema `pruebas` con
  `pruebas.como_sub(sub, aal)` y `pruebas.claims(texto)`; cada test define su `pruebas.como(p_quien)` con sus personas.
  `_como.psql` no termina en `.sql` para que ni base-local ni `npx supabase test db` lo corran como prueba.
- Postgres no escucha en la red: psql entra por un socket Unix dentro de la carpeta de la base (los filtros de red de
  este Mac cuelgan a ratos una conexión a 127.0.0.1); si la ruta no cabe en 103 caracteres, TCP en 127.0.0.1.

## Unitarios que revisan todo `src/`

- `src/humo.test.js`, `src/textos.test.js`, `src/controles.test.js`, `src/almacenamiento.test.js`, `src/solo-b.test.js`.
- `src/repetido.test.js`: que `esMac` viva solo en `ui/atajos.js` y que Scouting tenga un solo guardado directo en una
  propuesta cerrada (`scCambiarEn`).
- `src/estilos/pulido-v5.test.js` y `pruebas/pulido-v5.spec.mjs`: lo visual (el porqué de Scouting a 390 px, la barra
  del equipo, "Elegir todos" a medias, el chip elegido en oscuro, "ER a revisar" en las líneas de datos con `erEnLinea`
  de `ui/formato.js`).
- De mentira y compartidos: supabase-js en `src/datos/consulta-falsa.js`; los almacenamientos y el arranque del cliente
  en `src/almacen-falso.mjs`; el contraste de WCAG y los colores de B en `src/estilos/contraste-css.js`; la página y
  `rpcPublica` de las páginas públicas en `src/publico/pagina-falsa.js`.
- Todos los tests de Vitest van al lado de su módulo (`src/**/*.test.js`), más los que revisan todo `src/` (arriba).
- `scripts/tap.mjs`: `crearTap({fallaron, pasaron})` → `{ok, terminar}`, la salida tipo TAP ("ok N - …", el plan "1..N"
  y el total; con una falla sale con 1) de `importador/prueba-ci.mjs`, `importador/prueba-ci-fotos.mjs` y
  `scripts/supabase-acceso-api.mjs`, las pruebas de la CI contra el Supabase local. Test `scripts/tap.test.js`.

## Los E2E (`pruebas/`)

- **Necesitan el Supabase local** (Docker): `npx supabase start` + `seed.sql` (usuarios de prueba por rol con contraseña
  sintética) + el fixture sintético del importador, y el build armado con la URL y la publishable key de ese stack.
  Pasos en `docs/supabase.md`, "Los E2E de la app". Sin Docker, corren en la CI (`ci.yml`, en cada PR): push y
  `gh run watch`.
- `npm test`: Playwright sobre Chromium headless. Primero arma `dist/` y `dist-test/`; después Playwright levanta
  `vite preview --mode test` (que sirve `dist-test/`) en `$CONDUCTOR_PORT+1`, o en un puerto libre fuera de Conductor.
  `testDir` es `pruebas/`. Si `dist-test/` falta o es más viejo que `src/` o `index.html`, Playwright se niega a correr:
  usa `npm test`.
- Sin trazas, capturas ni videos (`trace`, `screenshot` y `video` en `'off'`): pueden mostrar datos personales.
- **Tests sin internet:** `abrirRadar` corta con `page.route` toda petición fuera de `localhost`/`127.0.0.1`. Ningún
  dominio externo es esperado (las fuentes salen del propio sitio): cualquiera se bloquea y se anota en los errores que
  devuelve, así que el test que exige `errores == []` falla.
- `formulas-viejo.mjs` es el evaluador de fórmulas de antes de S13, solo como referencia para
  `src/calculo/formulas.test.js`.

### Los helpers

- `pruebas/radar.mjs`:
  - entrar y esperar: `abrirRadar`, `enRadar`, `ponerSesion`, `recargarAlDia`, `esperarGuardados`, `configSinGuardar`,
    `simularTurnstile`, `vigilarErrores(page, {consola, errores})` (bloquea la red externa y junta los errores; la usan
    `abrirRadar` y `codigo.mjs`), `abrirComo(browser, rol, {ancho})` (otra página, en su contexto) →
    `{contexto, page, errores}`;
  - en vivo (S47): `suscrita(page)` y `tieneCampana(page, nombre)`;
  - Scouting: `armarPropuesta(page, cli)` (una propuesta nueva con todo lo que calce, sin guardar);
  - campañas: `abrirNuevaCampana(page)` (Campañas → Nueva, con los sugeridos) y
    `crearCampanaEnB(page, {nombre, cliente, creadores, desde, hasta, antes})` → `{cod, pids}`;
  - la ficha y el reporte: `abrirFicha(page, id)` y `leerReporte(scope)` (cifras, mejores y creadores del reporte
    final);
  - `espiarGuardados(page)`: como `configSinGuardar`, pero devuelve la lista de lo que la app quiso guardar;
  - nombres únicos en la base compartida: `SUF` (uno por worker, que comparten los specs que corren en él: cada uno
    le pone su prefijo) y `unico(base)` (uno nuevo en cada llamada);
  - lo demás: `q`, `aviso`, `irACreadores`, `VISTAS` (las 8 del menú), `isoEnDias(n)` (la fecha local de dentro de n
    días) y `RAIZ`.
- `pruebas/sesiones.mjs` y `global-setup.mjs`: las sesiones de prueba por rol contra el Supabase local. En
  `sesiones.mjs`: `leerBase`, `escribirBase`, `idDe`, `asignar`, `rpc(nombre, cuerpo, {rol})`, `crearEnlacePublico`,
  `crearPropuestaPorApi`, `borrarCampana(cod, rol)`, `borrarPropuesta(id, rol)`, `puedeEntrar` y
  `fotoContacto(pid)` / `restaurarContacto(pid, antes)` (dejar el contacto como estaba).
- `pruebas/codigo.mjs`: `funcion` (admin-usuarios) y lo del código de verificación.
- `pruebas/captura-falsa.mjs`: la función `captura` de mentira para los E2E de la captura (S99–S102):
  `simularCaptura(page, {estado, actualizar, probar})` (devuelve los pedidos), `FUNCION`, `CORS`, `ENCENDIDA` y
  `responderJson(route, cuerpo)`.
- Antes de copiar un helper, búscalo en esos archivos.

### Sesiones

- El `globalSetup` entra una vez por rol (`equipo`, `equipo2`, `admin`, `sinacceso` y `actividad`, un `equipo` que solo
  usa el test de Auditoría de S20).
- `abrirRadar(page, {rol})` deja esa sesión en localStorage (`radar-sesion`) antes de abrir; por defecto, `equipo`.
  `ponerSesion(page, rol)` hace solo eso, para tests que abren la página a su manera.
- `leerBase(ruta, {rol})` lee la base por la Data API sin pasar por la app; `escribirBase(ruta, {rol, metodo, cuerpo})`
  escribe (para probar la RLS) e `idDe(rol)` da el `auth.uid()` de esa sesión.
- Los datos son sintéticos: los tests miden contra la base, no contra el JSON.
- **Un `equipo` solo ve las campañas y propuestas que creó o donde es responsable (S81):** un test en que un rol crea y
  otro mira deja antes al segundo a cargo con `asignar({campana_id | propuesta_id}, rol, {por})` (`sesiones.mjs`), y eso
  le llega en vivo como "Te asignaron a «X»".
- Una vista de admin se abre con `{ rol: 'admin' }` (S79): Estadística, Reportes, Despacho, Ajustes.

### La base es compartida (S19)

- Todos los tests de una corrida escriben en el mismo Supabase local, en paralelo.
- Lo que se crea (altas, campañas, propuestas) lleva un nombre único por corrida, y lo que se edita es una persona del
  seed que ningún otro test toca (por usuario, `sintetica_NN`).
- Antes de recargar o de leer la base, esperar a que termine el guardado:
  `await enRadar(page, () => guardadosPendientes())` (o `scGuardarYa()` para el guardado automático de la propuesta
  abierta).
- Para contar personas contra la base, contar las `origen=eq.import`: las altas de otros tests entran mientras tanto.
- **`config_equipo` es una sola fila (S20):** un test que guarda la configuración para ver qué pasa en la pantalla usa
  `configSinGuardar(page)` (`radar.mjs`), que contesta el guardado sin tocar la base; el que sí la guarda cambia un
  valor que nadie más mira, la deja como estaba y corre al final, solo (proyecto `config-compartida` de
  `pruebas/proyectos-e2e.mjs`).
- La actividad se cuenta contra lo que había antes del test, y la cola se manda con
  `await enRadar(page, () => vaciarActividad())`.

### Workers y proyectos

- `workers` y los proyectos viven en `pruebas/proyectos-e2e.mjs` (`playwright.config.mjs` los importa;
  `scripts/proyectos-e2e.test.js` los revisa sin navegador).
- **2 workers en la CI:** los runners de repos privados tienen 2 vCPU y Playwright, sin fijarlo, usa 1 (341 tests en 7,8
  min pagados por minuto); no 3, porque en esas 2 vCPU también corre el Supabase en Docker. Fuera de la CI, el valor por
  defecto.
- Los specs con **umbral de tiempo** (S9: 500 y 1.500 ms; S41: 50 ms por tecla) corren aparte, solos (proyecto
  `tiempos`, `workers: 1`, detrás de `chromium`), y la cadena sigue `tiempos` → `config-compartida` → `segundo-factor`.
  Un spec nuevo con umbral de tiempo va a `TIEMPOS` de ese archivo.
- Sin `retries`: un choque entre tests en paralelo tiene que verse. Si un test se vuelve intermitente por el paralelo,
  se marca con `test.describe.configure({ mode: 'serial' })` o se mueve a un proyecto de la cadena; **nunca se relaja el
  umbral**.
- **Medición pendiente** (Actions sin cuota): 3 corridas de `ci.yml` y comparar `passed (` con los 7,8 min; si baja
  menos del 20 % o aparece un choque que no se arregla así, volver a 1 en `workersE2E` (y en su test).

### `localStorage`, recargas y diálogos

- **`abrirRadar` no borra `localStorage`:** cada test arranca con un contexto nuevo, así que ya está vacío, y lo que el
  test guarde sobrevive a `page.reload()` (lo necesitan los tests de configuración y de preferencias). Lo único que fija
  es `radar_intro_modo = 'nunca'`, solo si el test no le dio otro valor antes.
- Todos los E2E corren en el único diseño, sin helper. Los de Crear campaña llenan la fecha de término (S36) y esperan
  la vista de la campaña (S38).
- **Recargar (S45):** el Radar abre con la copia local y la carga real llega detrás. Un test que recarga para leer lo
  que guardó usa `recargarAlDia(page)` (`radar.mjs`), que espera a que se vaya el aviso "actualizando…".
- **Navegar con algo por guardar:** el `beforeunload` de `ui/guardado.js` pide confirmar mientras algo se guarda,
  Scouting tiene su autoguardado programado o quedó un guardado que falló sin guardarse después (un `page.route` con 500
  o un abort).
  - Playwright (1.64) acepta solo ese aviso cuando el test no tiene oyente de `dialog`, y la recarga corta el guardado.
    Con un `page.on`/`page.once`/`waitForEvent('dialog')` activo que no lo acepta, `reload()` se queda esperando hasta
    el tope.
  - Antes de `reload`/`goto` tras editar, `esperarGuardados(page)` (`radar.mjs`: `scGuardarYa()` +
    `guardadosPendientes()`, sin timers); `recargarAlDia` ya lo hace.
  - Un test que prueba justo la salida con algo pendiente maneja el diálogo explícito y revisa
    `type() === 'beforeunload'` (E4b y E4c en `guardados-que-no-se-pierden.spec.mjs`; con "Quedarse", `page.reload()` no
    llega nunca: E4c le pone un tope corto y sigue). Nunca un oyente global que acepte todo.
- **Selector de "Home pintado":** `#hKpis .hk`, las tarjetas de KPI que `pintarHome()` (`vistas/home.js`) llena en
  `$('hKpis').innerHTML`. `abrirRadar(page)` espera ese selector antes de devolver el control.
- Para saltarte la intro de ~5 s a mano: en la consola del navegador,
  `localStorage.setItem('radar_intro_modo','nunca')`.
- El objeto `D` es el mismo que el código modifica. Si un test necesita el valor original, léelo de la base con
  `leerBase` desde Node y compáralo adentro de la página sin sacarlo (ver la huella SHA-256 del test 3.4 en
  `s3-alta-y-editor.spec.mjs`).

## El puente de pruebas

- `P`, `tramoDe`, etc. son variables de los módulos del Radar y no se ven desde `page.evaluate`. La última línea de
  `main.js` es `if (import.meta.env.MODE === 'test') window.__radar = src => eval(src);`.
- Solo existe en el build de test (`vite build --mode test`): en producción la condición es falsa al armar y la línea
  desaparece, y un test revisa que `dist/index.html` no traiga `__radar` ni `eval(`. `vite.config.js` calla el aviso
  `[EVAL]` que Vite da por esa línea.
- Como es un eval directo dentro del mismo módulo, ve todas sus variables y lo que importa. Para que lleguen con su
  nombre el build no minifica, y como el bundler reescribe los nombres de los imports, `estado.js` copia el JSON a su
  propia `const D`.
- **Lo de `estado.js`, `vistas/`, `calculo/` y `ui/` también se ve** (`P`, `abrir`, `tramoDe`, `logStats`, `esc`…): el
  bundler junta todos los módulos en uno y deja cada cosa con el nombre con que se declaró. Si un nombre choca, Rolldown
  conserva el que `main.js` (el módulo con el eval) declara o importa, y renombra el otro (`fitER$1`, `irA$1`). Por eso
  un import con `as` no llega al puente con el nombre nuevo: el eval solo ve el nombre original.
- En los tests usa siempre `enRadar(page, fn, ...args)`: serializa `fn` y la ejecuta dentro del módulo del Radar. Por
  ejemplo, `await enRadar(page, () => P.length)` o `await enRadar(page, (v) => erPercentil(v), 0.05)`. `fn` no puede
  usar variables del test por cierre: pásalas como `args`, que deben ser serializables a JSON.
- Si la página no trae el puente (por ejemplo, el build de producción), `abrirRadar` falla con un error explícito. Nunca
  debe fallar en silencio.
- **El puente y las vistas que cargan aparte (S46):** en producción Kal.AI, Estadística, Audiencia, Reportes, Más y
  Eficiencia (y las demás de `VISTAS_PEREZOSAS`) van en sus propios archivos y el eval de `main.js` no las vería. En el
  build de test, `vite.config.js` cambia `vistas/cargadores.js` por `cargadores-test.js`, que las importa de forma
  estática: quedan en el archivo de `main.js` con su nombre (`pintarEst`, `aInforme`, `repCartera`, `PREG`…) y, al final
  del arranque, `main.js` las carga y monta todas (`VISTAS_PEREZOSAS.forEach(cargarVista)`), así que después de
  `abrirRadar` están listas. Por eso no van en el `void [...]` del final: `main.js` no las importa. Lo que de verdad se
  carga aparte se prueba contra `dist/` (`pruebas/s46-cargar-por-vista.spec.mjs`, como la CSP).
- **El puente con dos archivos (S18):** `arranque.js` y lo que comparte con el Radar (`datos/`, `calculo/personas.js`)
  quedan en el archivo de entrada; `main.js` con todo lo demás, en el suyo. El eval de `main.js` ve esos nombres porque
  el archivo del Radar los importa con su nombre (`import { tramoDe } from "./index-….js"`). No importes desde
  `arranque.js` cosas de `ui/` o `vistas/`.
- Reglas para que un nombre llegue al puente: [reglas-del-codigo.md](reglas-del-codigo.md), "El puente de pruebas".

## La CSP y el CAPTCHA

- `pruebas/s22-csp.spec.mjs` no usa el puente. Levanta su propio `vite preview` del build de producción (`dist/`) con la
  CSP en modo enforce y recorre la app con clics, mirando el evento `securitypolicyviolation`. Pasa también con un
  `dist/` armado con `VITE_TURNSTILE_SITE_KEY` (usa el Turnstile falso `simularTurnstile` de `radar.mjs`).
- `pruebas/s71-captcha-login.spec.mjs` prueba los dos modos: sin la clave (el `dist/` de la CI: sin Cloudflare en el
  build ni en la CSP), y con la clave de prueba de Cloudflare en un build propio que arma en una carpeta temporal.
- El Supabase local no tiene el CAPTCHA encendido: se prueba que el token viaja, no que Auth lo exija.

## Abrir la app en local

- `npm run dev`, con `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env` (sin ellas la app muestra "El Radar
  no está bien instalado"). Sin un Supabase local eso apunta a producción, con datos personales reales: solo con un
  usuario propio y para mirar.
- Para mirar el build tal como se publica: `npm run build && npm run preview` (con las cabeceras de producción, CSP
  incluida).

## Ejemplo de test nuevo

Combina `abrirRadar` y `enRadar` (así escriben sus tests S1–S12):

```js
import { test, expect } from '@playwright/test';
import { abrirRadar, enRadar } from './radar.mjs';

test('tramoDe clasifica por seguidores', async ({ page }) => {
  const errores = await abrirRadar(page);
  expect(await enRadar(page, (seg) => tramoDe(seg), 50000)).toBe('Micro');
  expect(errores).toEqual([]);
});
```
