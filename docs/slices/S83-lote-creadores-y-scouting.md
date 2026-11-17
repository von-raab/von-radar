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
(Las escribe quien ejecuta el slice.)
