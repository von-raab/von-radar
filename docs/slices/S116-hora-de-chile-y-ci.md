# S116 — Una sola hora de Chile y una CI que revisa lo que promete

**Rama:** `s116-hora-de-chile-y-ci` · **Base:** `orden-archivos` · **Requiere:** que `v5` con este doc ya esté en
`orden-archivos` · **Tamaño:** L · **Toca la base:** no (toca `.github/workflows/ci.yml`)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/orden-archivos`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/orden-archivos HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/orden-archivos docs/slices | grep -q '^docs/slices/S116-' && echo "doc en la rama"
> git ls-tree -r --name-only origin/orden-archivos src/calculo | grep -q '^src/calculo/fechas\.js$' && echo "YA HECHO"
> ```
> Si falta "rama al día" o "doc en la rama", o sale "YA HECHO", detente y reporta.
> Lee `CLAUDE.md`, `docs/PRD-v5-2.md` (§2.5, §2.6, §5.8, §5.9 y §8), `docs/arquitectura/reglas-del-codigo.md` (el
> typecheck de la capa de datos), `docs/arquitectura/pruebas.md`, `docs/arquitectura/ci-y-operacion.md`,
> `docs/historia/slices/S108-fundido-y-hoy-de-chile.md` y este archivo, y ejecuta el slice S116.
> Skills: `superpowers:test-driven-development`, `refactoring-patterns`, `working-with-legacy-code`,
> `engineering:testing-strategy`.

## Por qué
La fecha y la hora de Chile se calculan en nueve archivos: siete copias de "sumar días" con cuatro nombres, tres
formateadores y dos desfases con signo opuesto (PT-1). Por eso cada arreglo de fechas (S108, C6) deja otros lugares
mal: el enlace del formulario vence una hora antes el último día del horario de verano (BUG-11) y Auditoría y
Eficiencia cuentan desde la medianoche del aparato (BUG-12). BUG-7 vive en el mismo archivo del formulario.

Al lado, la CI promete más de lo que revisa: `src/datos/tipos-de-la-base.js` puede quedar viejo después de una
migración sin que nadie se entere, porque el test se salta sin el Postgres de Homebrew (PT-2); la suite se pasa de
tiempo con el Mac cargado y se corre con `--testTimeout=120000` (COD-2); y 14 tests leen código por ruta en vez de
probar comportamiento (COD-10).

## Qué hacer

### PT-1, una sola hora de Chile
- **`src/calculo/fechas.js`** nuevo, puro, con JSDoc y su test: `hoyChile()`, `sumarDias(iso, n)`, `partesChile(t)` e
  `instanteChile(fecha, h, mi)` (las de `calculo/recordatorios.js` y `calculo/midia.js` son el punto de partida; elige
  la que hoy está bien en el cambio de horario y fíjala con tests).
- **Borrar las copias** en `src/ui/fechas.js` y `src/calculo/{midia,formulario,recordatorios,plan,seguimiento,clientes,
  cruce,captura}.js` (`sumarDias`, `masDias`, `diaMasCli`, `FECHA_CHILE`, `diaDeChile`…): todos importan de
  `calculo/fechas.js`. `ui/fechas.js` queda como fachada de la UI (`hoyISO`, `isoMas`, `diaMas`) o desaparece si
  nadie la necesita.
- Las Edge Functions **mantienen la suya** en `supabase/functions/_compartido/` (Deno no importa `src/`).
- Un test en `src/revisiones/` que falla si aparece otra definición de "hoy en Chile" o de sumar días fuera de
  `calculo/fechas.js` (busca `timeZone: 'America/Santiago'` y los nombres viejos; deja explícitos, con su porqué, los
  formateadores de texto que sí pueden tener su zona).

### BUG-11, BUG-12 y BUG-7
- **BUG-11:** `venceFormulario` (`calculo/formulario.js`) con `instanteChile`.
- **BUG-12:** `rangoPeriodo` (`calculo/actividad.js`) cuenta "hoy", 7, 30 y 90 días desde la medianoche de Chile.
- **BUG-7:** `origenEscritura` (`calculo/formulario.js`): se autocompleta solo si nadie tecleó antes en el campo; el
  corrector del navegador ("Psaje 7" → "Pasaje 7") no parte calle y número.

### PT-2, la CI revisa los tipos de la base
- `scripts/tipos-de-la-base.mjs` acepta `--url <postgres>`: lee el catálogo de una base ya levantada en vez de
  levantar la de Homebrew; sin `--url`, como hoy. Con su test.
- `.github/workflows/ci.yml`, job `ci`, después de "Levantar Supabase local": `node scripts/tipos-de-la-base.mjs
  --revisar --url <la URL de la base que da supabase status>`. Si Supabase agrega al esquema `public` algo que la base
  de Homebrew no tiene, se filtra en el script (y se dice en su comentario), no en el workflow.
- Al día `CLAUDE.md` ("Antes de empujar": la CI ahora sí los revisa) y `reglas-del-codigo.md`.

### COD-2 y COD-10, una suite que no se pasa de tiempo
- **COD-2:** los tests que levantan Postgres (`scripts/base-local.test.js`, `scripts/tipos-de-la-base.test.js`) corren
  solo con `BASE_LOCAL=1`; los de shell y git (`scripts/limpiar-ramas.test.js` y similares) en un proyecto de Vitest
  aparte con `testTimeout` 30 s; `src/vistas/vivo.test.js` con `vi.useFakeTimers`; `importador/cargar.test.js` carga
  el fixture una vez y lo clona. Meta: `npx vitest run` pasa con el `testTimeout` por defecto; documenta en
  `pruebas.md` cómo correr todo (`BASE_LOCAL=1`).
- **COD-10:** los 14 tests fuera de `src/revisiones/` que leen código por ruta y comparan texto (p. ej.
  `vistas/referencia.test.js`, `ui/permisos.test.js`, `datos/memoria.test.js`; `grep -ln readFileSync` en los tests
  de `src/` fuera de `revisiones/` trae 24: los 14 son los que leen un `.js` para comparar su texto): cada uno pasa
  a probar comportamiento o se muda a `src/revisiones/` si de verdad revisa una regla del código.

## Test primero
- `src/calculo/fechas.test.js` (evidencia de HECHO junto con el archivo): con `process.env.TZ` en `UTC` y en
  `Europe/Madrid`, el día del fin y del comienzo del horario de verano de Chile, a las 23:30 y a las 00:30: `hoyChile`,
  `sumarDias` cruzando el cambio, `instanteChile` del último minuto del día.
- `calculo/formulario.test.js`: BUG-11 (el enlace vence a la medianoche de Chile ese día) y BUG-7 (escribir y después
  corregir no parte la calle). `calculo/actividad.test.js`: BUG-12 con `TZ` de Europa.
- El test de `src/revisiones/` de una sola definición (falla antes de borrar las copias).
- `scripts/tipos-de-la-base.test.js`: `--url` arma la consulta contra esa URL (con una base de mentira o un mock).

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md` **sin** `--testTimeout=120000`; con `BASE_LOCAL=1`, también los de
  Postgres.
- **La CI:** el push a `orden-archivos` corre `ci.yml`; el paso nuevo tiene que salir en verde. Para ver que falla
  cuando debe, en una rama de prueba (que después se borra) cambia una línea de `src/datos/tipos-de-la-base.js` y
  mira que la CI caiga en ese paso. Anota los dos links de la corrida.
- `npm run revision-visual -- origin/orden-archivos --detalle`: 0 pares distintos (si cambia una fecha, explícalo).

## Para no pisarse
S115 corre en paralelo: comparten `src/vistas/vivo.test.js` (allá CAR-6) y `src/revisiones/`. S117 toca
`campanas/lista.js` (UX-14, fechas con `fechaTxt`): no toca `calculo/fechas.js`. Si S114 ya escribió el README de
`src/calculo/`, nombra la regla nueva ("las fechas de Chile, solo en `fechas.js`") ahí.

## Criterios de aceptación
- [ ] Un solo lugar define "hoy", sumar días y las partes de una fecha en Chile, y un test lo vigila.
- [ ] BUG-7, BUG-11 y BUG-12 con su test.
- [ ] La CI revisa que `tipos-de-la-base.js` esté al día y falla si no.
- [ ] `npx vitest run` pasa sin `--testTimeout=120000`; 0 tests fuera de `revisiones/` que comparen texto de código.
- [ ] La evidencia de HECHO es `src/calculo/fechas.js` en `origin/orden-archivos`.

## Notas de ejecución

**2026-12-01 (agente, rama local `s116` desde `origin/orden-archivos`, empujada a `orden-archivos`).** Paso 0 en verde
("rama al día", "doc en la rama", sin "YA HECHO").

### PT-1: una sola hora de Chile
- **Primero los resguardos** (`src/calculo/fechas-resguardo.test.js` y el bloque PT-1 de `src/ui/fechas.test.js`):
  cada copia fijada por lo que hace hacia afuera, con el aparato en UTC, Madrid y Santiago, en las noches del 4 de
  abril y el 5 de septiembre de 2026, a las 23:30 y a las 00:30/01:30. BUG-11, BUG-12 y el hueco de septiembre de
  la `instanteChile` de recordatorios quedaron fijados como estaban; cada uno cambió en su commit, con su porqué.
- **`src/calculo/fechas.js`** (`hoyChile`, `diaDeChile`, `sumarDias`, `partesChile`, `instanteChile`, `ZONA_CHILE`):
  `partesChile` e `instanteChile` son las de `recordatorios.js` (las que andaban bien en abril); `diaDeChile`, la de
  `midia.js`. `instanteChile` ahora prueba los dos desfases posibles del día (medio día antes y medio día después): en
  abril, la hora repetida es la primera (como antes); en septiembre, la que no existe se corre hacia adelante (antes
  daba la del sábado). Así `instanteChile(f, 0)` es siempre el comienzo del día `f`, lo que necesitan BUG-11 y BUG-12.
- **Copias borradas (antes → después):** `ui/fechas.js` `FECHA_CHILE` + `sumarDias` → fachada (`hoyISO`, `isoMas`,
  `diaMas` sobre `hoyChile`/`sumarDias`); `recordatorios.js` `ZONA`, `PARTES`, `desfase`, `partesChile`,
  `instanteChile`, `sumarDias` → importa de `fechas.js`; `midia.js` `FECHA_CHILE`, `diaDeChile` → `fechas.js` (y
  `frescura.js` la importa de ahí); `formulario.js` `desfaseChile` (el desfase de signo opuesto) → `instanteChile`;
  `seguimiento.js` `masDias`, `clientes.js` `diaMasCli`, `cruce.js` `menosDias`, el cuerpo de `plan.js` `moverFecha`
  → `sumarDias`; `captura.js` `ZONA_CAPTURA`, `DIA`, `HORA`, `diaChile`, `ayerDe` → `diaDeChile`, `hoyChile`,
  `partesChile`, `sumarDias`; `historias-capturadas.js` `ZONA`, `PARTES` → `partesChile`. Quedaron 0 formateadores con
  la zona de Chile fuera de `fechas.js` (la hora "14:30" de una corrida o de una historia sale de `partesChile`), así
  que la lista `FORMATEADORES_DE_TEXTO` del test vigía está vacía, con su explicación.
- **Lo único que cambia por juntar:** un recordatorio elegido para las 00:00–00:59 del domingo de septiembre (hora que
  no existe) queda a la 01:xx de ese domingo y no a las 23:xx del sábado.
- `src/revisiones/una-sola-hora-de-chile.test.js` falló antes de borrar (con la lista exacta de copias) y pasa después:
  `'America/Santiago'` solo en `fechas.js`, ningún nombre viejo definido afuera, ninguna suma de días a mano
  (`Date.UTC(... + n)).toISOString()` o `setUTCDate`) y la lista de formateadores de texto.
- **Edge Functions:** no se tocaron. La captura sigue con su `sumarDias` en `supabase/functions/captura/perfiles.js` y
  `topes.js` y su formateador en `mapeo.js` (no en `_compartido/`): moverlas sería cambiar una Edge Function, y PRD
  v5.2 §5.12 deja `orden-archivos` sin funciones para que el paso 4 de ESTADO siga siendo un merge sin despliegue.
- Sin cambiar, a propósito: `calculo/enlaces.js` `venceTexto` ("Vence hoy / mañana") cuenta en la hora del aparato
  (es el texto para quien mira) y `calculo/alertas.js` `diasEntre` es aritmética de fechas, no de la zona.

### BUG-11, BUG-12 y BUG-7 (cada uno con su test rojo primero)
- **BUG-11:** `formulario.test.js` pedía `2026-04-05T04:00Z` para el 4 de abril y recibía `03:00Z`. El sábado de
  septiembre sigue a las 24:00 (`04:00Z`), gracias al hueco de `instanteChile`.
- **BUG-12:** `actividad.test.js` con el aparato en Madrid: "hoy" a las 22:00 de Chile del 9 de junio daba
  `2026-06-09T22:00Z` (la medianoche de Madrid); ahora `04:00Z`. Los dos tests viejos ("medianoche local") describían
  el bug y se reemplazaron.
- **BUG-7:** `origenEscritura(inputType, huboTecla, escribioAntes)`; test del cálculo y de la página
  (`publico/formulario.test.js`: "Psaje 7" a mano y la corrección a "Pasaje 7" deja la calle entera; antes,
  "Pasaje" y "7"). El E2E de S105 (autocompletar en una página nueva) no cambia.

### PT-2: la CI revisa los tipos de la base
- `scripts/tipos-de-la-base.mjs --url <postgres>` lee el catálogo con psql (`PSQL` o el del PATH) de una base ya
  levantada; sin `--url`, como antes. `--revisar` ahora dice qué líneas cambian (nombres y tipos; la URL nunca se
  imprime). Tests: `opciones`, la llamada a psql con un `ejecutar` de mentira, `diferencias`, un catálogo vacío.
- **Probado de verdad en local:** `base-local.sh iniciar` + `migrar` y `--revisar --url` contra esa base por TCP con
  el psql 17 de Homebrew: al día sale 0; con una línea agregada a `tipos-de-la-base.js`, sale 1 y la muestra.
- `ci.yml`, job `ci`, paso "Tipos de la base al día con las migraciones", justo después de "Levantar Supabase local":
  `DB_URL` de `npx supabase status -o env`, `test -n "$url"` y `node scripts/tipos-de-la-base.mjs --revisar --url
  "$url"`. `actionlint` (está en el Mac) en verde y `scripts/workflows.test.js` lo fija (orden y que no imprime la URL).
  `LO_DE_SUPABASE` (lo que solo traería Supabase en `public`) quedó vacío: la imitación pone los mismos permisos por
  defecto y las extensiones viven en su esquema.
- **No confirmado en GitHub Actions.** `ci.yml` corre en PR, push a `main` y `workflow_dispatch`, no en push a
  `orden-archivos`, y no hay PR abierto de esa rama. Intenté una rama de prueba con `gh workflow run` (para la corrida
  verde y la que cae cambiando una línea): el permiso de esta sesión lo rechazó y no insistí. Queda para la primera
  corrida de `ci.yml` con esto (el PR `orden-archivos` → `main` del paso 4 de ESTADO): mirar que el paso salga en verde
  y, si Supabase trae algo en `public` que la base de Homebrew no, agregarlo a `LO_DE_SUPABASE` con su porqué. Riesgo
  conocido: que el runner no tenga `psql` (la imagen de Ubuntu lo trae) — el paso fallaría con "psql: not found".

### COD-2: una suite que no se pasa de tiempo
- `vite.config.js`: proyectos `unidad` (tope por defecto) y `shell` (`PRUEBAS_DE_SHELL`, 30 s: base-local,
  cabeceras-vercel, correo-produccion, limpiar-ramas, puente-libres, tipos-de-la-base). Los de Postgres, solo con
  `BASE_LOCAL=1`. `scripts/proyectos-vitest.test.js` lo vigila (y que todo test de `scripts/` con `child_process` esté
  en `shell`). `vivo.test.js` con `vi.useFakeTimers` (16 esperas de 400 ms reales → reloj falso).
  `importador/memoria.js` gana `foto()` y `desde` (con test): `cargar.test.js` importa el fixture una vez para
  `baseCargada` (los tests que prueban la primera carga misma siguen importando el suyo).
- **Tiempos** (este Mac, sin carga extra): antes, `npx vitest run` 28,2 s de reloj (4.793 tests) y con
  `--testTimeout=120000` 21,3 s; los archivos más lentos: `base-local.test.js` 19,7 s, `limpiar-ramas.test.js` 16,8 s,
  `importador/cargar.test.js` 7,0 s, `vivo.test.js` 6,0 s, `tipos-de-la-base.test.js` 5,5 s. Después: 16,8 s y 18,1 s
  (4.926 pasan, 2 saltados sin `BASE_LOCAL`); `vivo.test.js` ~0,5 s y `cargar.test.js` ~4,3 s. `BASE_LOCAL=1 npx vitest
  run --project shell`: 6 archivos, 129 tests en 13,6 s. Antes también pasaba sin el tope largo con el Mac tranquilo; lo
  que cambia es que ningún test de `unidad` espera procesos ni tiempo real, y los que sí, tienen 30 s.

### COD-10: tests de comportamiento fuera de `revisiones/`
- El barrido (`readFileSync`/`new URL`/`join` con un `.js`, recorridos que filtran `.js`, `leer('../x.js')`) dio **11
  archivos**, no 14. Se mudan a `src/revisiones/`: `una-sola-fuente` y `acciones-teclado` enteros; de `ui/escape`,
  `ui/formato` y `ui/redes` → `escape-y-formato`; de `ui/permisos` → `permisos-en-uso`; de `vistas/proyeccion-textos`
  y `vistas/referencia` → `proyeccion-y-referencia`; de `datos/permisos-base` → `acceso-api` (el script corre al
  importarse). A comportamiento: la casilla del plan (`vistas/plan.test.js` con `planHTML()`, en vez de leer `plan.js`
  desde `celular-desborde.test.js`) y "nadie marca contactos pendientes" (lo que exporta `memoria.js`, en vez de leer
  `arranque.js`). `src/revisiones/tests-de-comportamiento.test.js` falló con los 11 y queda en 0.

### Verificación
- `npm run lint`, `npm run typecheck`, `npx vitest run` (y con `--testTimeout=120000`), `npm run build`,
  `npm run build:test`, `node scripts/chequeo-datos.js`, `node scripts/puente-libres.mjs` (133 nombres),
  `bash scripts/base-local.sh todo` (66 archivos, 2.733 aserciones), `node scripts/tipos-de-la-base.mjs --revisar`,
  `BASE_LOCAL=1 npx vitest run --project shell` y `npx playwright test --list` (556 tests): en verde.
- **Kit visual:** `npm run revision-visual -- origin/orden-archivos HEAD --detalle` (con `PLAYWRIGHT_BROWSERS_PATH` en
  una carpeta temporal con enlaces al Chromium que ya estaba; nada instalado): **80 pares, 80 iguales**; la consola, 6
  errores o avisos antes y 6 después (los mismos de la base de mentira). Ningún cambio de fechas se ve en esas
  capturas: sus días no caen en las noches del cambio de hora.
