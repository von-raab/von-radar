# Pruebas

Cómo se prueba el Radar: unitarios (Vitest), la base (pgTAP, sin Docker), los E2E (Playwright, con un Supabase local)
y el puente de pruebas. Comandos en `CLAUDE.md`, "Comandos".

## Qué corre dónde

| Qué | Dónde | Sin Docker |
|---|---|---|
| Unitarios: `npx vitest run` (`src/`, `scripts/`, `importador/`, `supabase/functions/`) | local y CI | sí |
| Los unitarios que levantan Postgres: `BASE_LOCAL=1 npx vitest run` ("Vitest: dos proyectos", abajo) | local | sí |
| `npm run lint`, `npm run typecheck` (`calculo/` y la capa de datos contra la forma de la base) | local y CI | sí |
| `node scripts/tipos-de-la-base.mjs --revisar`: los tipos al día (en la CI, con `--url`) | local y CI | sí |
| Los dos builds, `node scripts/puente-libres.mjs`, `node scripts/chequeo-datos.js` | local y CI | sí |
| La base: `bash scripts/base-local.sh todo` | local | sí |
| La base con el Supabase de verdad (`supabase.yml`) | CI | no |
| E2E: `npm test` | local con Docker, o CI (`ci.yml`) | no |
| Las pantallas entre dos versiones: `npm run revision-visual -- <antes>` ("Revisión visual", abajo) | local | sí |

`npm run test:unit` es lo mismo que `npx vitest run`.

## Vitest: dos proyectos (S116, COD-2)

- `npx vitest run` pasa con el `testTimeout` por defecto (5 s); ya no se corre con `--testTimeout=120000`.
- `vite.config.js` arma dos proyectos: **`unidad`** (todo, con el tope por defecto) y **`shell`**
  (`PRUEBAS_DE_SHELL`: los tests de `scripts/` que corren bash, git o Postgres, con 30 s por test). Un test nuevo de
  `scripts/` que importa `node:child_process` va a esa lista (`scripts/proyectos-vitest.test.js` lo revisa). Uno solo:
  `npx vitest run --project shell`.
- **Los que levantan Postgres** (el `todo` de `scripts/base-local.test.js` y el "al día" de
  `scripts/tipos-de-la-base.test.js`) corren solo con **`BASE_LOCAL=1`**; sin eso se saltan. Si se piden y falta el
  Postgres 17 con pgTAP de Homebrew, fallan diciéndolo. **Todo:** `BASE_LOCAL=1 npx vitest run`.
- Sin esperas de verdad: `src/vistas/vivo.test.js` usa `vi.useFakeTimers` y `importador/cargar.test.js` importa el
  fixture sintético una vez y cada test parte de una copia (`crearBaseMemoria({desde: base.foto()})`).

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

- Viven en `src/revisiones/` (no prueban un módulo): `humo`, `textos`, `controles`, `accesibilidad`, `cabecera`,
  `almacenamiento`, `claves-subidas`, `un-solo-diseno`, `repetido`, `vistas-partidas`, `una-sola-hora-de-chile`,
  `una-sola-fuente`, `acciones-teclado`, `escape-y-formato`, `permisos-en-uso`, `proyeccion-y-referencia`,
  `acceso-api` y `tests-de-comportamiento` (`.test.js`).
- **Fuera de `src/revisiones/`, un test prueba comportamiento** (COD-10, S116): no lee un `.js` por su ruta para
  comparar su texto (se rompe al mover un archivo y no prueba lo que hace). Una regla del código que sí se revisa
  leyendo texto va aquí; `tests-de-comportamiento.test.js` lo vigila. Leer HTML, CSS o SQL afuera sí se puede.
- `vistas-partidas.test.js`: el archivo de entrada de cada vista partida en carpeta (`creadores`, `campanas`, `mas`…)
  sigue exportando lo de antes, y sus partes no lo importan, no tienen ciclos entre ellas ni pasan de 400 líneas; y
  todas tienen la misma cabecera (la entrada lista sus partes, cada parte nombra su entrada). Lee el código, no lo
  importa.
- `repetido.test.js`: que `esMac` viva solo en `ui/atajos.js` y que Scouting tenga un solo guardado
  directo en una propuesta cerrada (`scCambiarEn`).
- `src/estilos/pulido-v5.test.js` y `pruebas/pulido-v5.spec.mjs`: lo visual (el porqué de Scouting a 390 px, la barra
  del equipo, "Elegir todos" a medias, el chip elegido en oscuro, "ER a revisar" en las líneas de datos con `erEnLinea`
  de `ui/formato.js`).
- `src/estilos/celular-desborde.test.js`: las reglas que dejan cada vista dentro de la pantalla de 320 a 1024 px (la
  tabla de usuarios sin el ancho mínimo de `table.lst` en todos los anchos; `.cv-tabla` como bloque contenedor de sus
  `.cv-sr`; "Vista lista" en un cuadrado en el celular y menos aire en la cabecera bajo 360 px; el estado de las
  piezas comprometidas que baja de línea; bajo 390 px, la fila de cada pieza con la red entera, sin montarse sobre
  "Quitar", y "Quitar" de 44 px al tacto) y la caja "Cifras del export…" vieja del ancho de su texto. En pantalla lo
  mide la revisión visual ("Más anchas que la pantalla" y "Montados sobre su vecino", abajo).
- De mentira y compartidos: supabase-js en `src/datos/consulta-falsa.js`; los almacenamientos y el arranque del cliente
  en `src/sesion/almacen-falso.mjs`; el contraste de WCAG y los colores de B en `src/estilos/contraste-css.js`; la
  página y `rpcPublica` de las páginas públicas en `src/publico/pagina-falsa.js` (con `foco.nodo`, el último que recibió
  el foco, S105); los bordes y la opción elegida de las páginas públicas, en `src/estilos/contraste-publico.test.js`.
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
    `crearCampanaPorPantalla(page, {nombre, cliente, creadores, desde, hasta, antes})` → `{cod, pids}`;
  - la ficha y el reporte: `abrirFicha(page, id)` y `leerReporte(scope)` (cifras, mejores y creadores del reporte
    final);
  - `espiarGuardados(page)`: como `configSinGuardar`, pero devuelve la lista de lo que la app quiso guardar;
  - nombres únicos en la base compartida: `SUF` (uno por worker, que comparten los specs que corren en él: cada uno
    le pone su prefijo) y `unico(base)` (uno nuevo en cada llamada);
  - lo demás: `q`, `aviso`, `irACreadores`, `VISTAS` (las 8 del menú), `isoEnDias(n)` (la fecha de Chile de dentro de n
    días, como `isoMas` de la app: no la del aparato, que en la CI es UTC) y `RAIZ`.
- `pruebas/sesiones.mjs` y `global-setup.mjs`: las sesiones de prueba por rol contra el Supabase local. En
  `sesiones.mjs`: `leerBase`, `escribirBase`, `idDe`, `asignar`, `rpc(nombre, cuerpo, {rol})`, `crearEnlacePublico`,
  `crearPropuestaPorApi`, `borrarCampana(cod, rol)` (por defecto `admin`: desde S104 solo un admin borra campañas),
  `borrarPropuesta(id, rol)`, `puedeEntrar` y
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
  `tiempos`, `workers: 1`), y la cadena es `chromium` → `solos` → `tiempos` → `config-compartida` → `segundo-factor`.
  Un spec nuevo con umbral de tiempo va a `TIEMPOS` de ese archivo.
- Los specs que **actúan sobre una vista que se repinta en vivo** corren en el proyecto `solos` (`workers: 1`, detrás de
  `chromium`, lista `SOLOS` de ese archivo). Los dos workers usan la misma base y la misma cuenta y el Radar se suscribe
  a las campañas, los pasos, las propuestas, los responsables y las piezas: lo que escribe el otro worker repinta la
  lista, el tablero o el banner justo cuando un test mide, aprieta o cuenta, y el clic cae en un nodo ya reemplazado. Se
  parchó test por test (diez commits del 1 y 2 de diciembre de 2026) y fallaba otro: un spec que se vuelva intermitente
  por eso se suma a `SOLOS`. En el spec, además: sin coordenadas medidas con `boundingBox()` para apretar o arrastrar
  (`hover()` y `click()` buscan el nodo otra vez) y sin contar el total de una tabla compartida (se cuenta lo propio).
  Sus fechas son relativas (`isoEnDias`): con un día fijo, el spec se rompe el día que la fecha pasa o queda a 3 días.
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

## Revisión visual (`scripts/revision-visual/`)

Compara cómo se ven las pantallas entre dos versiones del código, **sin Docker ni Supabase**: arma el build de test de
cada una, lo abre en Chromium contra una base de mentira y compara las capturas pixel a pixel.

- **Cuándo:** después de una limpieza o un cambio de CSS que no debería verse (reglas que se borran o se juntan, código
  muerto de una vista, un helper que reemplaza a otro). Si dice "72 pares, 72 iguales", las pantallas que cubre no
  cambiaron. También para ver qué cambió exactamente un arreglo visual (`--detalle`).
- **Cómo:**

  ```bash
  npm run revision-visual -- origin/v5             # origin/v5 contra el árbol actual (con lo que no está commiteado)
  npm run revision-visual -- origin/v5 HEAD        # contra lo commiteado
  npm run revision-visual -- 3259207 origin/v5 --detalle --vistas campanas,clientes --temas oscuro
  ```

  Sin `[despues]`, el después es el árbol actual: lo versionado y lo nuevo sin ignorar, tal como está en el disco.
  Opciones: `--vistas a,b`, `--anchos 1280,390` (cualquier ancho en px, de 240 a 3840), `--temas claro,oscuro`,
  `--detalle` y `--salida <carpeta>` (fuera del repo, nueva o vacía); `--ayuda` lista las vistas. Con todo (20 vistas ×
  2 anchos × 2 temas = 80 pares, más el ancho de la página en 320 y 768 px), ~4 min. Para barrer todos los anchos
  comunes: `--anchos 320,360,390,414,600,768,1024 --temas claro` (el desborde no depende del tema).
- **Qué hace:** por cada versión copia el código a una carpeta temporal fuera del repo (`git archive`; el árbol actual,
  archivo por archivo), usa el `node_modules` del repo si su `package-lock.json` es igual (si no, `npm ci` en la
  copia), arma `npm run build:test` con `VITE_SUPABASE_URL=http://127.0.0.1:54321` y una publishable key inventada
  (ninguna `VITE_` de afuera ni `.env`), lo sirve con `vite preview --mode test` en un puerto libre y lo captura. Los
  servidores se apagan y las copias se borran siempre, aunque algo falle o se corte con Ctrl+C (como `base-local.sh`).
- **El resultado:** "N pares, M iguales" y una línea por par distinto (cuántos pixeles y entre qué filas; si cambió el
  alto, los dos tamaños). Con `--detalle`, además, la diferencia más grande de un canal (0–255), cuántos pixeles por
  tramo, las zonas y una imagen por par en `<salida>/diferencias/`: antes | después | lo distinto en magenta. Después,
  las vistas que no se pudieron abrir, lo que la base de mentira no supo contestar, las vistas **más anchas que la
  pantalla**, lo que **se monta sobre su vecino de fila** y las líneas de la consola que salen en una versión y no en
  la otra. Las capturas quedan en la carpeta temporal que nombra al final. Sale con 0 si todo es igual, 1 si algo
  cambió, una vista no se abrió o una vista del después quedó más ancha que la pantalla o con algo montado, 2 si algo
  falló.
- **Más anchas que la pantalla:** antes de cada captura mide si `document.documentElement.scrollWidth` pasa del ancho
  de la pantalla (hay que deslizar la página de lado) y nombra lo que la ensancha (`medirDesborde` de `capturar.mjs`):
  los elementos cuyo borde derecho pasa de la pantalla y que ninguna caja con `overflow` recorta o desliza por su
  cuenta, solo el de más afuera de cada rama. Una tabla o el tablero que se deslizan dentro de su caja no cuentan; la
  página, sí. Un `position:absolute` cuenta desde su bloque contenedor: un texto "solo para lectores" dentro de una
  tabla que se desliza, sin un `position:relative` en esa caja, se escapa y ensancha la página aunque mida 1 px. Lo
  dice para las dos versiones, pero solo un desborde del después hace salir con 1. Lo mide en los anchos que captura
  y, **sin capturar**, en `ANCHOS_DESBORDE` (320 y 768 px, en el primer tema): el celular más angosto y la tablet,
  entre los cortes del celular (560, 640, 700 px) y los de escritorio (900, 1100). Capturarlos también duplicaría los
  pares y el tiempo; medirlos suma ~30 s por versión. Así se encontraron Ajustes (793 px) y una campaña en tablero
  (871 px) a 390 px y, en el barrido de 320 a 1024 px, Ajustes a 600 y 768 (793 y 801), Creadores y la ficha a 320
  (358: la fila de arriba con "Vista lista") y una campaña a 320 (337: "Vencida hace 2 días"); sus reglas las vigila
  además `src/estilos/celular-desborde.test.js`. Mide con puntero de mouse, como captura: con el dedo (`pointer:coarse`)
  los botones crecen a 44 px, y eso se mide aparte con Playwright contra la base de mentira (así se encontró la fila de
  arriba de Creadores a 320 px con el dedo: 338, arreglada el 2026-11-30 sacando la sesión de esa fila).
- **Montados sobre su vecino:** en los mismos anchos y momentos, `medirMontados` (`capturar.mjs`) busca en cada fila
  flex o grid un hijo cuyo contenido se sale de su caja por la derecha (más ancho que su columna, con `overflow`
  visible) y cae sobre la caja de un hermano: así "Instagram" se montaba 33 px sobre "Quitar" en las piezas
  comprometidas a 320 px (la columna de la red quedaba en 18 px) sin ensanchar la página, y "Más anchas que la
  pantalla" no lo veía. Cuenta solo lo que se derrama, no dos cajas que se tocan: un margen negativo o dos hijos en
  la misma celda son a propósito (la línea de personalidad de una carta de Creadores sube 4 px sobre la carta: con
  las cajas eran 4 avisos falsos en cada ancho). Con ese criterio, en las 18 vistas de 320 a 1280 px solo avisa esa
  fila, y en el arreglo, nada. No ve un hijo que se encoge en vez de derramarse (a 360 px el ícono de la red quedaba
  en 0 px y el texto cabía), ni lo que se monta por la izquierda o hacia abajo, ni lo absolute. Sale con 1 si pasa en
  el después.
- **Repetible:** hora fija (`AHORA`, en `base-falsa.mjs`), movimiento reducido y `animations: 'disabled'`, las fuentes
  cargadas, `Math.random` con semilla, `bypassCSP` (el build de test trae el eval del puente), es-CL y
  America/Santiago, escala 1, y Chromium con el rasterizado determinista (`ARGS_CHROMIUM` de `capturar.mjs`): sin él,
  de vez en cuando un borde redondeado salía un tono distinto entre dos corridas del mismo código.
- **Las piezas:** `base-falsa.mjs` (los datos inventados y `responder(pedido)`: tablas y RPC por REST con los filtros
  que la app usa, Auth, Edge Functions, Storage y el WebSocket de Realtime; no aplica la RLS ni guarda nada, y anota
  lo que no conoce), `capturar.mjs` (`VISTAS`: cómo se abre cada pantalla y qué esperar), `comparar.mjs` y
  `revision.mjs` (el comando). `capturar.mjs` (contra una URL ya servida) y `comparar.mjs` (dos carpetas) también se
  corren solos: el uso está en su cabecera.
- **Que no se desfase:** `base-falsa.test.js` corre la carga de verdad (`cargarFilas` de `datos/cargar.js`, con el
  cliente de `datos/cliente.js`) contra la base de mentira y falla si pide algo que no sabe contestar o si una fila no
  trae una columna que la carga pide; también, si `src/` nombra una tabla, RPC, Edge Function o bucket que la base de
  mentira no tiene. `comparar.test.js` y `revision.test.js` prueban la comparación y los argumentos.
- **Una tabla, una RPC o una pantalla nueva se suma a la base de mentira:** la tabla a `TABLAS` y la RPC a `RPC` de
  `base-falsa.mjs` (con filas inventadas si una vista la pinta; si la carga la lee, con todas sus columnas), y la
  pantalla a `VISTAS` de `capturar.mjs` (el botón que la abre y el selector que dice que ya se ve). Un `<dialog>`
  que queda abierto se cierra antes de la vista que sigue (`cerrarFicha` cierra también `#piezaPanel`, la vista
  `pieza` de S103: el panel de una pieza aprobada en la pestaña del cliente). Un estado que se queda en la pantalla va
  al final de las del Radar: `guardado-error` (Creadores con un error de guardado a la vista, 2026-11-30) hace que el
  favorito de la ficha no se guarde (`page.route` contesta 500 solo a esa escritura) y deja la barra con "No se guardó
  el favorito…" y Reintentar; el error no se va solo y saldría en las vistas que vienen después (lo vigila
  `revision.test.js`). Así se midió la fila de arriba con un error: 435, 485 y 822 px a 320, 390 y 768. Datos siempre
  inventados: nombres "Ficticio", RUT `FICTICIO-nn`, correos `@example.com`.
- **Qué no cubre:** las interacciones (menús abiertos, editar, arrastrar en el tablero, diálogos, Kal.AI): solo cada
  pantalla tal como abre (y el error de guardado de `guardado-error`), ni el puntero del dedo (`pointer:coarse`). Entra
  como admin: lo que ve un `equipo` no se mira. Ni la RLS ni lo que devuelve la base de verdad (los datos son siempre
  los mismos), ni las fotos (nadie tiene), ni el build de producción con su CSP (`s22-csp.spec.mjs`). No reemplaza los
  E2E (`npm test`): una pantalla igual puede funcionar mal.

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
