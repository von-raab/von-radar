# S84 — Acciones en lote en la campaña y responsable por creador

**Rama:** `s84-lote-campana` · **Base:** `v5` · **Requiere:** S83 · **Tamaño:** M · **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S84`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (Responsables S81, "No aceptó" y "Quitar"), `docs/PRD-v5-trabajo-diario.md` y este archivo, y ejecuta
> el slice S84. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design-taste-frontend`,
> `ux-heuristics`, `design:ux-copy`.

## Por qué
Decisión U2. En la vista de una campaña (`src/vistas/campana.js`) el estado se cambia creador por creador con su
selector y no hay a quién asignarle cada creador. **Supuesto del PRD (§4.2, pregunta 3):** "asignar responsable" es el
responsable de **cada creador dentro de la campaña** (quién le escribe y lo sigue), además de los responsables de la
campaña de S81. Lo usan "Mi día" (S88), los avisos (S92) y la tarjeta del tablero (S93).

## Qué hacer

### 1. La base (pgTAP primero)
Migración `lote_en_campana`:
- `campana_creadores.responsable uuid references auth.users (id) on delete set null` + índice
  `(campana_id, responsable)`. Trigger `private.validar_responsable_creador()` (before insert or update of
  `responsable`): null o `private.es_del_equipo(new.responsable)`; si no, `VR004` "esa persona no es del equipo". Si la
  firma tuviera que reponerse alguna vez, respeta `private.cuenta_borrada` (regla de CLAUDE.md).
- `grant update (responsable)` a `authenticated`: la RLS de S81 sobre `campana_creadores` decide quién (admin; el
  `equipo` en lo que ve).
- RPC `public.guardar_estado_creadores(p_campana text, p_grupos jsonb, p_estado text) returns jsonb` (security
  invoker): `p_grupos` es `[[ids de una persona fundida], …]` (≤ 500 grupos); por grupo hace lo mismo que
  `guardar_estado_creador` (todas las filas de la persona o ninguna, acepta `rechazo`) y devuelve
  `[{ids, antes}]` para el Deshacer. Atómica: si un grupo falla, ninguno cambia.
- RPC `public.asignar_creadores(p_campana text, p_personas text[], p_user uuid) returns table (persona_id text, antes
  uuid)` (security invoker; `p_user` null = "sin responsable").
- El importador no toca `responsable` (no está en `importador/tablas.js` → `campana_creadores.columnas`): un test en
  `importador/cargar.test.js` lo fija.
- pgTAP `NN_lote_en_campana.test.sql`: admin, creador, responsable y ajeno (modelo S81); asignar a alguien que no es
  del equipo falla; estado en lote con fundidos; atomicidad; `on delete set null` al eliminar a la persona asignada
  (pgTAP `17_eliminar_usuario` sigue verde).

### 2. Lo puro
- `src/calculo/seguimiento.js`: `gruposDeLote(creadores, idsElegidos)` (los ids de cada persona fundida) y
  `textoLoteEstado(n, estado)` ("5 pasaron a «Aceptó»"). `src/calculo/responsables.js`: `responsableDeCreador(h)`,
  `soloMios(creadores, yo)`. Tests.

### 3. El Radar (solo B)
- La tabla de creadores de la campaña lleva casillas y la selección de `ui/seleccion.js` (S83). La barra: **Cambiar
  estado a…** (Invitado, Aceptó, Publicó, No aceptó), **Asignar a…** (combobox con `equipo_asignable()` + "Sin
  responsable"), **Quitar de la campaña** (solo campañas del Radar; uno por uno con `quitarCreador`: el aviso dice
  cuántos salieron y cuántos no y por qué —"2 tienen publicaciones: cámbialos a «No aceptó»"—, con un botón que lo
  hace) y **Copiar cuentas**.
- Columna **Responsable** (iniciales + nombre en el `title`) con su selector por fila, y el filtro **Solo los míos**.
- **Deshacer** de cada acción en lote (estado: vuelve cada grupo a su `antes`; asignación: vuelve cada `antes`;
  quitar: `restaurarCreadores`). Antes de revertir, se revisa que nadie lo haya cambiado después (como `desmarcarPaso`):
  lo que cambió otra persona no se pisa y el aviso lo dice.
- "Agregar creadores" a la campaña (pegar cuentas de S37 y "armar campaña" desde Creadores): la casilla **"Ocultar los
  que ya están en esta campaña"**, marcada por defecto (usa `F.ocultarEn` de S83).
- `vistas/vivo.js`: si a mí me asignan creadores en una campaña, el aviso breve "Te asignaron 3 creadores en «X»"
  (S92 lo suma a la bandeja).
- Si la copia local guarda las filas de `campana_creadores` tal cual, sube `ESQUEMA_COPIA`.
- Manual cap. 8 (seguir la campaña) y cap. 11 (Deshacer).

## Criterios de aceptación
- [ ] Elegir 10 creadores y pasarlos a Aceptó, asignarlos a una persona y deshacer cada cosa (también con ⌘Z).
- [ ] Quitar en lote con 2 que tienen publicaciones: salen los demás y el aviso ofrece "Cambiar a «No aceptó»".
- [ ] "Solo los míos" muestra solo los creadores asignados a quien mira.
- [ ] Unitarios y pgTAP en verde; E2E `pruebas/s84-*.spec.mjs` escrito con `equipo`, `equipo2` y `admin`.
- [ ] La evidencia de HECHO es `pruebas/s84-*.spec.mjs` en `origin/v5`.

## Notas de ejecución

**2026-11-18, construido sobre `v5` (con S83, S85, S86 y S87), empujado directo a `v5` (CI en pausa).**

- **Base** (`20261118200730_lote_en_campana.sql`, pgTAP `24_lote_en_campana.test.sql`, 57 aserciones; `base-local.sh
  todo` en verde, `17_eliminar_usuario` incluido). La firma de `asignar_creadores` suma dos parámetros con valor por
  defecto (`p_revisar boolean default false, p_era uuid default null`): con los tres del slice hace lo pedido, y Deshacer
  los usa para no pisar lo que otra persona cambió después en la misma llamada (como `desmarcarPaso`). Por lo mismo, un
  grupo de `guardar_estado_creadores` puede ser `{ids, estado, si}` (su estado y "solo si sigue en `si`"): Deshacer
  vuelve cada grupo a su `antes` en una sola llamada atómica. Un grupo sin filas visibles (no está o la RLS no deja)
  hace fallar todo con `VR011`. Ninguna función nueva es definer; además del índice pedido hay uno parcial por
  `responsable` para la FK (borrar una cuenta) y "Mi día" (S88). La migración se renombró al rebasar (iba antes de
  `linea_de_tiempo_fichas` de S86).
- **El importador** no tiene `responsable` en sus columnas: lo fija un test de `importador/cargar.test.js`.
- **Copia local:** S87 ya había subido `ESQUEMA_COPIA` a 4 (el título de un commit intermedio dice "sube a 4": al
  rebasar quedó en **5**).
- **La barra** es la de S83 con tres agregados en `vistas/lote.js`: `paneles` propios (con `botones` para pocas
  opciones: "Cambiar estado a…" es una fila de cuatro botones, un clic y listo, en vez de una lista que se busca),
  `oculta` en una acción propia (Quitar de la campaña no va en las del export) y `boton` en el resultado (el aviso del
  quitar ofrece "Cambiar a «No aceptó»" con los que no salieron, que además quedan elegidos). La barra vuelve a medir su
  alto al escribir su mensaje, así los avisos no la tapan.
- **Deshacer a medias:** `resultadoDeshacer` acepta `{ok: true, nota}` y el aviso dice "Deshecho: … . 1 lo cambió otra
  persona después: queda como lo dejó." Si no volvió ninguno, "No se pudo deshacer" con el motivo.
- **Responsable:** iniciales en un círculo (el nombre en el `title`) con el `<select>` real encima y transparente:
  mouse, teclado y lector de pantalla usan el control nativo. En el celular la casilla y el círculo van en una columna a
  la izquierda de la tarjeta (44 px al tacto, a más de 8 px de lo demás). "Solo los míos" no cambia las cifras.
- **Quitar en lote** llama a `quitar_creador` uno por uno dentro de un solo guardado del indicador (lo pide el slice);
  los que tienen algo medido o publicaciones no se intentan. Deshacer los vuelve a crear uno por uno (con su
  responsable).
- **"Agregar creadores":** S37 (pegar cuentas) solo existe al crear una campaña nueva, donde nadie está todavía: la casilla
  "Ocultar los que ya están en esta campaña" va en el modo "armar" de Creadores que abre la vista, marcada por defecto,
  y al salir vuelve el filtro que había.
- **Aviso en vivo:** "Te asignaron N creadores en «X»" (clave por campaña) reemplaza al genérico "… cambió los
  creadores de «X»" para esos cambios; S92 lo sumará a la bandeja.
- **Prevuelo** (producción con `main`, solo lectura): sin choques de columna, funciones, índices ni trigger; 32 filas
  en `campana_creadores`; `private.es_del_equipo` todavía no está (llega con la v4). Detalle en `docs/salida-v5.md`.
- **Verificado en local:** lint, typecheck, vitest, los dos builds, `puente-libres`, `chequeo-datos`, `base-local.sh
  todo` y la pantalla en Chromium contra una base de mentira (`page.route`) a 1280 y 390 px: lote de estado y de
  responsable con ⌘Z, Deshacer que respeta el cambio de otra persona, Solo los míos, selector por fila, quitar con uno
  medido y "Cambiar a «No aceptó»", Copiar cuentas, la casilla de "Agregar creadores", sin errores de página. Los E2E
  (`pruebas/s84-lote-en-la-campana.spec.mjs`) se escribieron para la CI y no corrieron acá.
- **Pulido de la base (2026-11-19, migración `pulido_base_v5`):** Deshacer de **Cambiar estado a…** escribía el estado
  que se veía, aunque la fila no tuviera estado guardado (Invitado porque el export decía que no había publicado): un
  import posterior con `activado = true` ya no la pasaba a Publicó. `guardar_estado_creadores` devuelve ahora
  `previos` (el estado guardado de cada fila, null si no tenía) y Deshacer los manda: cada fila vuelve a lo suyo, sin
  estado guardado si así estaba. Sin `previos`, la RPC hace lo de antes. **Quitar de la campaña** (uno o en lote) se
  lleva sus piezas comprometidas (`quitar_de_campana`) y su Deshacer las vuelve a crear (con id nuevo; si no puede, el
  aviso lo dice). `24_lote_en_campana` se ajustó al contrato nuevo (la salida trae `previos`).
