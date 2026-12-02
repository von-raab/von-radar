# S96 — Aprobación de contenido: el flujo del equipo

**Rama:** `s96-aprobacion` · **Base:** `v5` · **Requiere:** S92, S93 y S94 (fin de "después"; usa S87) ·
**Tamaño:** M · **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S96`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-trabajo-diario.md`, `docs/slices/S87-piezas-comprometidas.md` y este archivo, y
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
(Las escribe quien ejecuta el slice.)
