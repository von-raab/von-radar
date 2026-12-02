# S89 — Recordatorios

**Rama:** `s89-recordatorios` · **Base:** `v5` · **Requiere:** S88 y S86 · **Tamaño:** M · **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S89`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-trabajo-diario.md`, `docs/slices/S88-mi-dia.md` y este archivo, y ejecuta el slice S89.
> Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design-taste-frontend`,
> `ux-heuristics`, `design:ux-copy`, `microinteractions`.

## Por qué
Decisión U5: recordatorios sobre un creador, una campaña o una propuesta, que aparecen en "Mi día" y en la ficha, **y
se ve cuántos hay pospuestos** para que nada quede escondido para siempre (Linear: H o "remind"; Notion: @remind).

## Qué hacer

### 1. La base (pgTAP primero), migración `recordatorios`
- Tabla **`recordatorios`**: `id`, `owner uuid not null default auth.uid()` (FK on delete cascade), `persona_id` \|
  `campana_id` \| `propuesta_id` (exactamente uno; FK on delete cascade), `texto` (≤ 280, opcional), `para timestamptz
  not null` (cuándo aparece), `pospuesto smallint not null default 0`, `hecho_en timestamptz`, `created_at`,
  `updated_at`. Índice `(owner, hecho_en, para)`.
- RLS como `filtros_guardados` (S42): **cada uno solo los suyos**, ni un admin ve los de otro. Crear exige además poder
  ver la ficha (`campanas_visibles()` / `propuestas_visibles()`; un creador, cualquier miembro). `grant` por columna
  (`texto`, `para`, `pospuesto`, `hecho_en`). Tope de 200 sin hacer por persona (trigger, `VR011`).
- pgTAP `NN_recordatorios.test.sql`: dueño sí, otro y admin no; ficha que no ve, no; tope; `on delete cascade` de la
  ficha y de la cuenta.

### 2. Lo puro (`src/calculo/recordatorios.js`, tests primero)
- `opcionesRecordar(ahora)`: "Esta tarde (18:00)" (si es antes de las 17:00), "Mañana a las 9:00", "En 3 días",
  "El lunes a las 9:00", "Elegir fecha y hora…"; todo en la hora de Chile (`America/Santiago`, con `Intl`), con
  test en los cambios de horario de abril y septiembre.
- `posponer(rec, opcion, ahora)` → `{para, pospuesto: +1}`; `estadoRecordatorio(rec, ahora)` (`vencido` \| `hoy` \|
  `proximo` \| `hecho`); `contarPospuestos(lista)` (sin hacer y `pospuesto ≥ 1`).

### 3. El Radar (solo B)
- Carga: `recordatorios` (los míos sin hacer y los hechos de los últimos 7 días) en `T`, opcional; `ESQUEMA_COPIA`
  sube. `src/datos/recordatorios.js`: `crearRecordatorio`, `posponerRecordatorio`, `marcarRecordatorio`,
  `borrarRecordatorio`, con Deshacer.
- **"Recordarme"** (botón con ícono y texto) en la ficha del creador, la cabecera de la campaña y la de la propuesta
  en Scouting: un popover con las opciones y "¿Qué tienes que hacer? (opcional)". Tecla **H** con la ficha abierta
  (fuera de un campo; S90 la pasa al registro de atajos). En ⌘K, "Recordarme sobre…" con la ficha abierta.
- En la ficha: "Recordatorio: mañana 9:00 · Posponer · Hecho" (los míos).
- **Mi día** (S88), grupo **Recordatorios**: los vencidos y de hoy arriba (también entran a Vencido / Hoy como ítems),
  los próximos abajo; **Hecho** (Deshacer) y **Posponer ▾** (1 hora, mañana, 3 días, lunes). En la cabecera de Mi día,
  el chip **"N pospuestos"** que filtra los que se pospusieron al menos una vez (con cuántas veces: "pospuesto 3
  veces").
- Sin notificaciones del navegador ni correo: aparecen en Mi día y en la ficha (y el número de vencidos de la barra
  los cuenta).
- Manual: capítulo "Mi día" (recordatorios) y cap. 3 (la tecla H).

## Criterios de aceptación
- [ ] Crear un recordatorio para "mañana 9:00" sobre un creador; aparece en la ficha y en Mi día → Próximos; con el
  reloj del test en el día siguiente, en Vencido / Hoy.
- [ ] Posponer dos veces: el chip dice "1 pospuesto" y el ítem "pospuesto 2 veces"; Hecho y deshacer.
- [ ] Otra persona (y un admin) no ven mis recordatorios (pgTAP y E2E).
- [ ] Unitarios y pgTAP en verde; E2E `pruebas/s89-*.spec.mjs` escrito.
- [ ] La evidencia de HECHO es `pruebas/s89-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
