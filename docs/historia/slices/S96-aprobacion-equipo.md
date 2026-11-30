# S96 — Aprobación de contenido: el flujo del equipo

**Rama:** `s96-aprobacion` · **Base:** `v5` · **Requiere:** S92, S93 y S94 (fin de "después"; usa S87) ·
**Tamaño:** M · **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S96`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-trabajo-diario.md`, `docs/historia/slices/S87-piezas-comprometidas.md` y este archivo, y
> ejecuta el slice S96. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design-taste-frontend`,
> `ux-heuristics`, `design:ux-copy`, `microinteractions`.

## Por qué
Decisión U11: cada pieza pasa por **Pendiente → Por revisar → Cambios pedidos (comentario obligatorio) → Aprobado →
Publicado**, con comentarios internos separados de los que ve el cliente (Later, Aspire). Este slice es el flujo del
equipo; S97, el enlace para el cliente.

## Qué hacer

### 1. La base (pgTAP primero), migración `aprobacion_piezas`
- `piezas_plan` (S87): el check de `estado` suma `por_revisar`, `cambios`, `aprobada`; columnas `borrador_link text`
  (http/https, ≤ 500), `revisado_por uuid` (FK on delete set null), `revisado_en`, `estado_previo text` (para volver
  al desvincular).
- Tabla **`pieza_comentarios`**: `id`, `pieza_plan_id` (FK on delete cascade), `campana_id` (copia para la RLS, la
  pone un trigger), `autor uuid` (null = cliente), `origen` (`equipo` \| `cliente`), `interno boolean not null default
  true`, `texto` (1–2.000), `accion` (`cambios` \| `aprobada` \| null), `creado`. RLS S81 por `campana_id`; el equipo
  crea con `autor = auth.uid()` y `origen = 'equipo'`; nadie edita; borra el autor. Realtime.
- RPC **`cambiar_estado_pieza(p_id bigint, p_estado text, p_comentario text default null, p_interno boolean default
  false)`** (security invoker): transiciones válidas (`private.transicion_pieza(de, a)`): pendiente → por_revisar
  (exige `borrador_link`), por_revisar → cambios (**exige comentario**, que queda como comentario `accion = 'cambios'`),
  por_revisar → aprobada, cambios → por_revisar (borrador nuevo), aprobada → por_revisar (reabrir, con comentario).
  `publicada` solo la pone el vínculo de S87. Error `VR013` con el motivo.
- El vínculo de S87: si la campaña tiene `extra.aprobacion` y se publica una pieza que no estaba `aprobada`, igual se
  vincula (manda lo que pasó) pero queda `extra.sin_aprobar = true` en la pieza; al desvincular vuelve a
  `estado_previo`.
- Historial (S85): los cambios de estado y los comentarios (sin el texto de los internos en el `detalle`: "comentó").
- pgTAP `NN_aprobacion_piezas.test.sql`: cada transición válida e inválida, comentario obligatorio, RLS, internos.

### 2. Lo puro (`src/calculo/aprobacion.js`, tests primero)
`ESTADOS_PIEZA` y sus rótulos (Pendiente, Por revisar, Cambios pedidos, Aprobada, Publicada), `accionesPosibles(estado,
{tieneBorrador})`, `textoEstado`, `ultimoPedidoDeCambios(comentarios)`, `paraElCreador(pieza, comentarios)` (el texto
para copiar: qué cambiar + el link del borrador).

### 3. El Radar (solo B)
- En "Piezas comprometidas" (S87), con la campaña en "Requiere aprobación": chips de estado y un panel por pieza
  (`src/vistas/pieza.js`, `role="dialog"` lateral): **Link del borrador** (Drive, WeTransfer, Frame.io…; abre con
  `urlSegura` y `rel="noopener noreferrer"`), **Enviar a revisión**, **Pedir cambios** (el campo de comentario es
  obligatorio: el botón dice por qué no avanza), **Aprobar**, y los comentarios en dos pestañas: **"Con el cliente"** y
  **"Internos"** (por defecto, Internos; cada comentario dice dónde quedó). **"Copiar para el creador"** copia lo que
  pidió cambiar con el link.
- Una pieza publicada sin aprobar: chip **"Publicada sin aprobación"** (texto y color).
- **Mi día** (S88): grupo "Para revisar" (piezas en Por revisar de mis campañas) y "Cambios pedidos" (para el
  responsable del creador).
- Deshacer en los cambios de estado del equipo (vuelve al estado anterior si nadie lo movió después).
- Manual cap. 8.

## Criterios de aceptación
- [ ] Pieza de una campaña con aprobación: pegar el borrador → Por revisar → Pedir cambios sin comentario (no deja) y
  con comentario → Por revisar → Aprobar → registrar el link (S56) → Publicada.
- [ ] Un comentario interno no aparece en "Con el cliente" ni (en S97) en la página del cliente.
- [ ] Unitarios y pgTAP en verde; E2E `pruebas/s96-*.spec.mjs` escrito.
- [ ] La evidencia de HECHO es `pruebas/s96-*.spec.mjs` en `origin/v5`.

## Notas de ejecución

**2026-11-19.** Empujado directo a `v5` (CI en pausa; PRD §8), con lint, typecheck, Vitest, los dos builds,
`puente-libres`, `chequeo-datos` y `scripts/base-local.sh todo` en verde. Migración `20261119135844_aprobacion_piezas.sql`
(sección en `docs/salida-v5.md`), pgTAP `35_aprobacion_piezas.test.sql`, E2E `pruebas/s96-aprobacion-equipo.spec.mjs`
(escrito para la CI; no corrió acá).

Decisiones:

- **VR014, no VR013:** VR013 ya era el tope de favoritos (S91). El motivo va en el mensaje (`falta_borrador`,
  `falta_comentario`, `transicion`, `movida`, `no_existe`, `publicada`, `largo`, `directo`) y `datos/trabajo.js` lo
  traduce con `motivoAprobacion` (calculo/aprobacion.js); nunca se muestra el mensaje crudo.
- **El estado, solo por las RPC sin security definer:** como `cambiar_estado_pieza` es invoker, `authenticated` necesita
  UPDATE de la columna `estado`. Para que no se pueda escribir a mano, las RPC dejan una marca local de la transacción
  (`radar.estado_pieza`) que `private.estado_plan` exige (la API no expone `set_config`). El pgTAP de S87 que decía
  "authenticated no tiene UPDATE de estado" pasó a comprobar que un UPDATE directo da VR014.
- **Deshacer** es una RPC aparte, `volver_estado_pieza`: las vueltas atrás (por revisar → pendiente, aprobada → por
  revisar sin comentario…) no son transiciones del flujo. Vuelve solo si la pieza sigue en el estado que dejó la
  acción y borra el comentario que la acompañó (si es de quien deshace). Una entrada por acción.
- **`extra` en `piezas_plan`** (no existía) para `sin_aprobar`; `estado_previo` lo guarda el vínculo al publicarse y
  al desvincular la pieza vuelve a ese estado (aprobada vuelve a aprobada).
- **El comentario de un cambio de estado** queda en la pestaña que se está viendo (por defecto, Internos): lo que se
  escribe en "Con el cliente" lo verá el cliente (S97). `cambiar_estado_pieza` por defecto lo deja para el cliente
  (`p_interno` false, como dice el slice); el panel siempre manda la pestaña.
- **Historial:** los estados nuevos los anota el trigger de S87 (`cambio` = el estado) y un comentario es `cambio`
  `comentario` con `interno` y, si no es interno, los primeros 140 caracteres del texto.
- **Mi día:** "Para revisar" (piezas Por revisar de campañas mías con aprobación) y "Cambios pedidos" (para quien sigue
  al creador; sin responsable, quien tiene la campaña). Esas piezas no se repiten como pieza con fecha; sin fecha van
  al final. "Revisar" abre el panel sin salir de Mi día.
- **Los comentarios no van a la carga** (ni a la copia local): el panel los pide al abrirse. La tabla está en
  Realtime para S97, pero el panel no la escucha todavía: se pone al día al reabrirlo (un cambio en vivo de
  `piezas_plan` sí lo repinta).
- **El interruptor "Requiere aprobación antes de publicar"** es de S95 (`campanas.extra.aprobacion`), que no estaba en
  `v5` al empujar: hasta que llegue, el flujo se ve solo en campañas que ya tengan esa llave (el E2E la pone por la
  API). `ESQUEMA_COPIA` sube a 8.
- Revisado en local con Chromium (build de test y base de mentira con `page.route`), a 1280 y 390 px, claro y oscuro:
  la sección con los chips, el panel con las dos pestañas y Mi día.
- **Revisión final de la v5 (2026-11-19):** borrar un comentario suelto propio no avisaba ni entraba al historial de
  Deshacer. Ahora avisa "Comentario borrado" con Deshacer (lo vuelve a escribir en la misma pestaña, con la hora de
  ahora; `borrar-comentario-pieza` en `ACCIONES_DESHACER`), y el comentario que acompañó un cambio de estado ya no
  muestra **Borrar** (lo saca el Deshacer de ese cambio; la base no deja volver a crearlo fuera del flujo). Test en
  `src/vistas/pieza.test.js`.
