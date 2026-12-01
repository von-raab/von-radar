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
