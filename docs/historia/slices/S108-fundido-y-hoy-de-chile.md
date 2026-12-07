# S108 — El creador fundido y el "hoy" de Chile

**Rama:** `s108-fundido-y-hoy-de-chile` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** M ·
**Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S108`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-1-arreglos.md` (§2.1, §5.3 y §5.4), `docs/arquitectura/creadores-y-scouting.md`,
> `docs/arquitectura/historial-avisos-mi-dia.md`, `docs/historia/slices/S86-historial-y-notas.md` y este archivo, y ejecuta el
> slice S108.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`.

## Por qué
Un creador **fundido** (sus filas `ig:` y `tt:` juntas) toma como id el de la cuenta con más seguidores, y ese id
cambia cuando un import da vuelta las cifras. Todo lo de la v5 que se guarda con un solo id (notas, Historial,
favorito, recordatorios, etiquetas de personalidad) queda colgando del viejo y la ficha no lo encuentra; y aunque no
cambie, la ficha nunca muestra lo anotado con el otro id (C3). Lo de campaña ya usa todos los ids
(`private.familia`): la v5 rompió esa convención en lo nuevo. Al lado, Mi día mezcla la fecha del aparato con la de
Chile (C6); el verificador pidió arreglarlo en `hoyISO`, para toda la app.

## Qué hacer

### C3, el creador fundido
- **Id estable (`src/calculo/personas.js`, `fundirPersonas`):** la plantilla base se elige de forma estable, sin
  mirar seguidores: la de origen manual si hay, si no la de menor id. La **foto** y las cifras pueden seguir viniendo
  de la medida con más seguidores; el **id** no. Ojo: para los fundidos que hoy tienen de base la cuenta con más
  seguidores, el id cambia **una vez**; por eso el punto siguiente es obligatorio.
- **Todos los ids llevan a la persona (`src/estado.js`):** `PID` guarda cada id de `p.ids`, no solo `p.id`. Con eso
  `tituloFicha` (`vistas/favoritos.js`), `nombreFicha` y `conIds` (`vistas/recordatorios.js`), `persDe`
  (`vistas/alta-editor.js`) y las etiquetas de personalidad (`PERS`, juntando lo de todos los ids) encuentran a la
  persona con cualquiera de sus ids. Revisa con `grep` cada `PID.get(`.
- **El Historial de toda la familia (base):** `linea_de_tiempo` con `p_tipo = 'persona'` lee los eventos y las notas de
  `private.familia(v_persona)` en vez de `persona_id = v_persona` (misma firma: el Radar no cambia la llamada). Las
  notas nuevas se crean con `p.id` (ya estable).
- `src/vistas/ficha.js` (`montarHistorial`): sin cambios si la base resuelve la familia; si no, pasar el id estable.

### C6, el "hoy" de Chile
- `src/ui/fechas.js`: `hoyISO` (e `isoMas`, `diaMas`) con la fecha de `America/Santiago` (`Intl.DateTimeFormat`,
  como `partesChile`/`diaDeChile` de `calculo/`). Revisa los ~20 lugares que lo usan y el comentario de
  `calculo/midia.js`. Sin cambiar lo que se guarda (las fechas siguen siendo `YYYY-MM-DD`).

## Test primero
- `src/calculo/personas.test.js`: `agruparPersonas` con dos cuentas cuyos seguidores se cruzan entre dos imports deja
  el **mismo** `p.id`; `p.ids` trae los dos.
- `src/estado.test.js` (o el de la vista): `PID.get` con el id de la otra cuenta devuelve la persona fundida;
  `tituloFicha` de un favorito guardado con el id viejo encuentra el nombre.
- pgTAP `NN_historial_familia.test.sql` (evidencia de HECHO): nota y evento guardados con `ig:x`, `linea_de_tiempo`
  pedida con `tt:x` (misma familia) los trae; otra persona no.
- `src/ui/fechas.test.js`: con `process.env.TZ` en `Europe/Madrid` y el reloj a las 21:00 de Chile del 4 de
  diciembre, `hoyISO()` = `2026-12-04`; a las 23:30 de Chile sigue siendo el 4.

## Cómo verificar
- `bash scripts/base-local.sh todo` en verde; la lista de "Antes de empujar" de `CLAUDE.md` con
  `npx vitest run --testTimeout=120000` (C6 puede mover tests de fechas: arregla el test solo si probaba la zona del
  aparato, nunca un umbral).
- `npm run revision-visual -- origin/v5 --detalle`: no debería cambiar nada; si cambia una fecha, explícalo.

## Qué toca la base
Una migración con la nueva versión de `public.linea_de_tiempo` (misma firma) que usa `private.familia`. Sección en
`docs/salida-v5.md` (prevuelo: cuántas personas comparten `clave_usuario`, solo el conteo; vuelta atrás: la versión
anterior) y la cuenta de migraciones al día.

## Criterios de aceptación
- [ ] El id de un creador fundido no cambia con los seguidores.
- [ ] Notas, Historial, favorito, recordatorios y etiquetas se encuentran con cualquiera de sus ids.
- [ ] La ficha muestra el Historial de toda la familia.
- [ ] "Hoy" es la fecha de Chile en toda la app, cualquiera sea la zona del aparato.
- [ ] La evidencia de HECHO es `supabase/tests/database/*historial_familia*.test.sql` en `origin/v5`.

## Notas de ejecución

**2026-11-30.** Paso 0 `LISTO`. Tests primero en cada punto (los vi fallar por la razón correcta antes del arreglo).

**C6, el "hoy" de Chile.** `ui/fechas.js`: `hoyISO` formatea `new Date()` con `Intl.DateTimeFormat('en-CA', {timeZone:
'America/Santiago'})`; `isoMas` suma días de calendario en UTC sobre esa fecha y `diaMas` es el mediodía (del reloj del
aparato) de ese día, para que `toLocaleDateString` lo lea como ese día. Test con `TZ=Europe/Madrid`: a las 21:00 y a
las 23:30 de Chile del 4 de diciembre, `hoyISO()` = `2026-12-04`. Los ~40 usos comparan texto `AAAA-MM-DD`: ninguno
cambió; ningún otro test se movió. Comentarios al día en `calculo/midia.js`, `calculo/alertas.js` y `vistas/campanas.js`.

**C3, el creador fundido.**
- `fundirPersonas`: el id sale de `baseEstable` (exportada, con su JSDoc): la fila con `manual` si hay, si no la de
  menor id (comparación de texto). La foto y lo que no se calcula siguen de la medida con más seguidores (`mayor`, el
  orden de antes); `p.ids` (y el orden de `fundirHist`, el contacto) es la base primero y después por seguidores. Dos
  tests de antes fijaban la regla vieja (`personaDeCuenta` en `personas.test.js` y en `adaptador.test.js`): los ajusté a
  la nueva base sin perder lo que probaban (la cuenta que no es de la base sigue yendo a su fila). En el importador,
  `idsEstables` sigue adoptando el id que ya está en la base, así que las personas cargadas con la regla de antes no
  cambian; ajusté el test de "la plantilla que no es la base" y los comentarios de `mapeo.js`.
- `estado.js`: `PID` indexa cada id de `p.ids` (los propios primero, `rearmarPID`); `agregarPersona` y `quitarPersona`
  ponen y sacan todos. Revisé cada `PID.get(`: todos ganan con encontrar a la persona por cualquier id (fichas, piezas,
  selecciones, recordatorios con `conIds`, la bandeja); ninguno recorre `PID` (lo cuentan o iteran `P`).
- Favoritos (`vistas/favoritos.js`): `tituloFicha` ya anda con `PID`. La estrella comparaba `ref === p.id`: ahora un
  creador se compara por su id de hoy (`refActual`), quitar borra la fila de la base con su `ref` guardada, y
  `fichasAlDia` deja la barra y ⌘K (también los recientes) con el id de hoy y sin repetir. Test nuevo
  `vistas/favoritos.test.js` con el estado de verdad.
- Personalidad (`vistas/alta-editor.js`): vive por fila (`personas.personalidad`). `persDe` junta las de todas las filas
  (con cualquier id); `persDeFila`, una. Poner escribe en el id de la persona; quitar, en la fila que la tiene (y si otra
  también, sigue con esa). De paso, "si mientras tanto hubo otro cambio" ya no se saltaba la vuelta atrás al quitar la
  última etiqueta (comparaba un `[]` nuevo). El lote (`etiquetarLote`) quita en todas las filas y cuenta personas.
- Historial: migración `20261130134321_historial_familia.sql`, `create or replace` de `linea_de_tiempo` (misma firma,
  invoker, mismos permisos) con `persona_id = any (private.familia(p_id))` en cambios y notas. pgTAP
  `38_historial_familia.test.sql` (13 aserciones): nota y cambio con `ig:` se leen pidiendo `tt:` y al revés, otra
  persona no, el cursor sigue, campañas igual. `contarSistema` acepta `ids` (el número de "Mostrar cambios del
  sistema"). `ficha.js` no cambió: pide con `p.id`, que ya es estable.
- No toqué: las ediciones de la plantilla (`T.ediciones`) siguen por `p.id` (no estaban en el slice; con el id estable
  ya no se mueven) y el Realtime de notas de la ficha escucha solo `p.id` (una nota nueva en otra fila llega al recargar
  el Historial).

**Prevuelo (solo lectura, 2026-11-30):** producción con 27 migraciones (`20261110140035`), sin `linea_de_tiempo` ni
`private.familia`, y **0 personas comparten clave de usuario**: el importador ya funde antes de cargar, así que hoy
ningún id cambia; el arreglo cubre las familias que aparezcan (un alta manual de un usuario que ya está).

**Verificación.** `npm run lint`, `typecheck`, `npx vitest run --testTimeout=120000` (236 archivos tras el rebase),
`build`, `build:test`, `chequeo-datos`, `puente-libres`, `npx playwright test --list` y `bash scripts/base-local.sh todo` (59
archivos pgTAP) en verde. `npm run revision-visual -- origin/v5 --detalle`: 72 pares iguales, 0 errores de consola
(los datos de mentira no tienen fundidos ni cruzan la medianoche). Docs: `salida-v5.md` (sección y cuenta: 19
migraciones, 60 en producción), `ESTADO.md`, `arquitectura/creadores-y-scouting.md`, `historial-avisos-mi-dia.md`,
`estilos-y-ui.md` y `reglas-del-codigo.md`. El manual no cambia: no hay botones ni pantallas nuevas.

**2026-11-30 · corrección de la revisión v5.1: las fechas de los E2E.** `isoEnDias` (`pruebas/radar.mjs`) seguía con el
día del aparato; en la CI (UTC), entre las 21:00 y las 24:00 de Chile, s88 (`vence` de "¿Qué sigue?"), s32 (el día
marcado en el calendario) y los demás esperaban el día siguiente. Ahora parte del día de Chile y suma días en UTC, como
`diaCL` de s89, sin importar `src/`. Test en `ui/fechas.test.js` con `TZ=UTC` (22:30 de Chile, Año Nuevo, invierno y
mediodía), rojo antes del arreglo. Revisé los 11 specs que lo usan: s38 ("pestaña abierta desde antes de la
medianoche") ponía el reloj a las 23:59 del aparato y en UTC no cruzaba la medianoche de Chile, así que fallaba a
cualquier hora: ahora parte de las 23:59 de Chile. La prueba en UTC+14 de `reportes-campanas` compara además el día de
la app con `isoEnDias(0)`. `revision-numeros-links` y s31 calculan solo un término lejano: no les afecta. No fijé
`timezoneId` en `playwright.config.mjs`: los E2E tienen que pasar en cualquier zona.
