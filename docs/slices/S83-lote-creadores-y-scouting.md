# S83 — Selección múltiple y acciones en lote en Creadores y Scouting

**Rama:** `s83-lote-creadores` · **Base:** `v5` · **Requiere:** la v4 en `main` y la rama `v5` · **Tamaño:** M ·
**Toca la base:** sí (una RPC)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S83`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-trabajo-diario.md` y este archivo, y ejecuta el slice S83. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design-taste-frontend`,
> `ux-heuristics`, `design:ux-copy`, `microinteractions`.

## Por qué
Decisión U2 del PRD. Hoy S43 deja casillas solo en la **vista de lista** de Creadores, con "Agregar a campaña…",
"Agregar a propuesta…" y "Exportar a Excel". Falta: elegir en la grilla de tarjetas y en Scouting, elegir por teclado y
por rango, elegir **todo lo filtrado** (no solo la página), **etiquetar** en lote, **Deshacer** en todo y "ocultar los
que ya están en esta propuesta/campaña" (Linear, NN/g Bulk Actions 2025, Modash, Lefty).

## Qué hacer

### 1. Lo puro, con tests primero
- `src/calculo/seleccion.js` (nuevo): `alternar(sel, id)`, `rango(ids, ancla, id)` (Shift: del último marcado al
  actual, en el orden de la vista), `todoLoFiltrado(ids)`, `estadoSeleccion(sel, visibles)` (`{n, todosVisibles,
  algunos, fueraDeVista}`: cuántos elegidos ya no se ven por un filtro, para decirlo) y `TOPE_LOTE = 500`.
  `src/calculo/seleccion.test.js`.
- `src/calculo/lote.js`: `idsEnDestino(destino, {propuestas, filasCampana})` (con los ids fundidos, como
  `agruparPersonas`), `sinLosQueYaEstan(personas, idsDestino)`, `textoLote({accion, n, destino})` ("12 agregados a
  «X»; 3 ya estaban"), `TEXTOS_LOTE`. Ampliar `lote.test.js`.

### 2. La base (pgTAP primero)
- Migración `personalidad_lote` (`npx supabase migration new personalidad_lote < /dev/null`): RPC
  `public.cambiar_personalidad_lote(p_ids text[], p_etiqueta text, p_poner boolean) returns text[]` (security
  invoker, como `cambiar_personalidad` de la migración `cambiar_personalidad`: misma validación de la etiqueta, atómica
  sobre la lista que hay en la base). Devuelve **solo los ids que cambiaron** (para que Deshacer no toque a los que ya
  la tenían). Más de 500 ids → error `VR010` "demasiados". `execute` solo a `authenticated`.
- pgTAP `supabase/tests/database/NN_personalidad_lote.test.sql` (el número que siga): miembro sí, anon no; pone y
  quita; devuelve solo los cambiados; no borra etiquetas puestas por otro; tope 500. Corre con
  `bash scripts/base-local.sh todo`.

### 3. El Radar (solo B)
- `src/ui/seleccion.js` (nuevo, lo reusa S84 y S93): `montarSeleccion(contenedor, {ids: () => string[], alCambiar})`
  con: clic en la casilla; **Shift + clic** marca el rango; **X** marca la fila o tarjeta con foco; **Ctrl/⌘ A** con el
  foco en la lista (nunca dentro de un campo) elige todo lo filtrado; **Esc** quita la selección. Las casillas tienen
  `aria-label` con el usuario ("Elegir @usuario").
- **La barra** (evoluciona `#loteBarra` de S43): aparece solo con algo elegido, abajo y fija, con el número ("12
  elegidos" y, si hay elegidos fuera del filtro, "3 no se ven con este filtro"), "Elegir los 1.234 del filtro" cuando
  se eligió toda la página, y las acciones: **Agregar a propuesta…**, **Agregar a campaña…**, **Etiquetar…** (combobox
  con las etiquetas de personalidad que existen + crear; "Poner" o "Quitar"), **Exportar a Excel**, **Quitar
  selección**. Con más de 500 elegidos las acciones se deshabilitan con el motivo ("Elige 500 o menos").
- **En la grilla de tarjetas** también: la casilla aparece al pasar el mouse o con foco, y siempre visible si ya hay
  algo elegido.
- **"Ocultar los que ya están en «X»"**: al elegir el destino en el panel, una casilla lo deja como filtro de la sesión
  (`F.ocultarEn = {tipo, id}`), con su chip "Sin los de «X» ✕" en la barra de filtros. No entra a los filtros
  guardados de S42.
- **Scouting** (`src/vistas/scouting.js`): casillas en la lista de la propuesta y en las sugerencias. En la propuesta:
  **Quitar de la propuesta** (con la verificación de versión de `scSacarDe`/`scDevolverA`), **Agregar a campaña…**,
  **Etiquetar…**, **Exportar a Excel**. En las sugerencias: **Agregar a la propuesta**.
- **Deshacer** en todo, con `avisar(texto, {deshacer, que})` (entra al historial de la sesión de "Deshacer siempre a la
  vista"): agregar a propuesta → `quitarDePropuesta` con la versión; agregar a campaña → quita solo las filas que
  creó (`restaurarCreadores` inverso: `quitarCreador` de las nuevas); etiquetar → la RPC al revés **solo con los ids
  que cambiaron**. Sumar las acciones a `ACCIONES_DESHACER`.
- `datos/trabajo.js`: `cambiarPersonalidadLote(ids, etiqueta, poner)`. Actividad: `registrar('lote', {accion, n})`.
- Manual cap. 4 y 6 y la tabla de atajos del cap. 3 (X, Shift + clic, Ctrl/⌘ A, Esc).

## Criterios de aceptación
- [ ] Con el teclado solo: Tab a la lista, X en tres filas, Shift + clic, Ctrl/⌘ A (elige todo lo filtrado, dice
  cuántos), Esc. Dentro de un campo de texto, X y Ctrl/⌘ A hacen lo de siempre.
- [ ] Agregar 20 a una propuesta y a una campaña, etiquetar 20 y quitar 5 de una propuesta: cada una con un aviso que
  dice cuántos y Deshacer que deja todo como estaba (también con ⌘Z y con el botón de la barra).
- [ ] "Ocultar los que ya están" saca de la búsqueda a los de ese destino, incluidos los fundidos.
- [ ] A 390 px la barra no tapa el último resultado y sus acciones caben (menú "Más acciones").
- [ ] Unitarios, pgTAP en verde con `bash scripts/base-local.sh todo`; E2E `pruebas/s83-*.spec.mjs` escrito (corre
  en la CI). A no cambia y `pruebas/s43-acciones-en-lote.spec.mjs` sigue pasando (o se ajusta en el mismo PR).
- [ ] La evidencia de HECHO es `pruebas/s83-*.spec.mjs` en `origin/v5`.

## Notas de ejecución

**2026-11-18, empujado directo a `v5` (CI en pausa).** Verificado en local: lint, typecheck, Vitest (todo), los dos
builds, `puente-libres`, `chequeo-datos` y `bash scripts/base-local.sh todo` (con `22_personalidad_lote.test.sql`). Los
E2E (`pruebas/s83-lote-creadores-y-scouting.spec.mjs` y el ajuste de `s43-acciones-en-lote.spec.mjs`) están escritos
para la CI; lo que piden se recorrió a mano con Chromium, el build de test y una base de mentira (`page.route`), a
1280 y 390 px.

- **La selección ya no se limpia al cambiar los filtros** (antes, S43, se limpiaba con el aviso `#loteAviso`, que se
  sacó): con `estadoSeleccion` la barra dice "N no se ven con este filtro". `s43` se ajustó en el mismo commit: el
  paso "cambiar los filtros limpia la selección" pasó a "la selección sigue", y los textos del resultado son los de
  `textoLote` ("3 agregados a «X»", "Ninguno nuevo: los 3 ya estaban en «X»").
- **La grilla y la lista comparten una sola selección** (`montarSeleccion([grid, listaw])`). En la grilla la casilla
  va arriba a la derecha de la tarjeta (a la izquierda tapaba las iniciales). Mientras se arma una campaña (S34/S68)
  manda ese modo: no hay casillas del lote ni barra, y X no hace nada.
- **"Agregar a campaña…" en lote sí se deshace** (antes no): quita con `quitar_creador` solo las filas que acaba de
  crear. Si entre medio alguien registró una publicación de alguno, la base no deja (VR002) y el aviso lo dice.
  "Agregar creadores" desde la vista de la campaña (S68) sigue sin Deshacer: no se tocó.
- **Etiquetar** usa el combobox en modo libre: una etiqueta que no existe se crea con Enter. Los botones dicen
  "Poner a los N" / "Quitar a los N". `cambiarPersonalidadLote` relee de a 100 las filas que cambiaron para dejar la
  memoria al día; si la relectura falla, el cambio ya está hecho y la lista se arma en memoria con la etiqueta.
- **Scouting:** las "sugerencias" no existían; son la tabla nueva **Otros que calzan con el brief** (`sugeridos`: los
  30 de más alcance esperado que calzan con el brief de la pantalla y no están en la propuesta), visible con una
  propuesta abierta o después de **Proponer**. La casilla va dentro de la celda del creador (no en una columna aparte):
  en el celular la tabla se vuelve filas por la posición de cada columna. Elegir en una lista suelta la otra, para que
  haya una sola barra a la vista. "Quitar de la propuesta" cambia la pantalla y guarda con el autoguardado (versión);
  su Deshacer y el de "Agregar a la propuesta" van directo a la propuesta de origen si ya se abrió otra (`scCambiarEn`,
  el mismo camino de `scSacarDe`/`scDevolverA`).
- **Ctrl/⌘ Z con el foco en una casilla** ahora deshace lo del Radar (`ui/avisos.js`: una casilla o un botón no son un
  campo de texto). Sin eso, el criterio "Deshacer con ⌘Z" no se cumplía justo después de elegir con el teclado.
- **El alto de la barra** se mide en `--b-lote-alto`: los avisos con "Deshacer" y el `scroll-padding-bottom` del
  celular suben sobre ella aunque se haga de dos líneas o se abra "Más acciones".
- Las acciones nuevas de `ACCIONES_DESHACER`: `lote-a-propuesta`, `lote-a-campana`, `lote-poner-etiqueta`,
  `lote-quitar-etiqueta`, `lote-quitar-de-propuesta` y `lote-sumar-a-propuesta`. La actividad acepta `accion` y `n` en
  el detalle (`registrar('lote', {accion, n})`).
- El panel `?` suma X, Shift + clic, Ctrl/⌘ A y Esc (S90 lo rehace).
- Visto y no tocado: en Scouting a 390 px, la línea "EMV · costo · envío" de cada fila se monta sobre "¿Por qué…?"
  (ya pasaba antes de S83).
- **Pulido de la base (2026-11-19, migración `pulido_base_v5`):** Deshacer de **Agregar a campaña…** borraba con
  `quitar_creador` aunque después les hubieran puesto estado, responsable, formulario, piezas comprometidas o
  publicaciones. Ahora usa la RPC `quitar_agregados`, que quita solo las filas que siguen como se crearon (sin
  `estado`, sin `responsable`, sin plan, sin formulario, sin nada medido y `updated_at = created_at`) y devuelve el
  motivo de cada una; el aviso lo dice con `textoQuedanEnCampana` ("Quedan 2 en la campaña: 1 con publicaciones y 1
  con responsable."). Si no sale ninguno, Deshacer no se hizo y dice por qué. Test: `vistas/lote.test.js` (nuevo) y
  pgTAP `30_pulido_base_v5`.
