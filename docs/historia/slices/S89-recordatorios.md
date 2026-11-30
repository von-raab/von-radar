# S89 — Recordatorios

**Rama:** `s89-recordatorios` · **Base:** `v5` · **Requiere:** S88 y S86 · **Tamaño:** M · **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S89`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-trabajo-diario.md`, `docs/historia/slices/S88-mi-dia.md` y este archivo, y ejecuta el slice S89.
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

**2026-11-18 (agente, sobre `v5`, CI en pausa: verificado en local; los E2E corren cuando vuelva Actions).**

- **Base:** `20261118205022_recordatorios.sql`: tabla `recordatorios` con FK on delete cascade a la ficha y a la cuenta,
  `num_nonnulls(...) = 1`, índice `(owner, hecho_en, para)` y uno parcial por ficha (la regla de 01_estructura: toda FK
  con índice). RLS por dueño como `filtros_guardados`; crear exige `persona_id` (cualquier miembro) o una campaña o
  propuesta que se ve (admin todas; equipo, `campanas_visibles()` / `propuestas_visibles()`). GRANT: INSERT de la
  ficha, `texto` y `para`; UPDATE de `texto`, `para`, `pospuesto`, `hecho_en`. Sin security definer, sin Realtime (son
  de una persona y solo cambian desde su Radar; en otro aparato se ven con la carga siguiente) y sin Historial.
- **Tope: `VR012`, no `VR011`.** `VR011` ya es "no está en la campaña" (S84) en `RAZONES` de `datos/trabajo.js`, que
  traduce el código a una frase para todo el Radar: con el mismo código, el tope diría lo de la campaña. El trigger
  cuenta con el rol de quien escribe (su RLS deja ver solo los suyos) y toma un candado por persona
  (`pg_advisory_xact_lock`). También corre al deshacer un "Hecho" (volver a sin hacer suma uno).
- pgTAP `26_recordatorios.test.sql` (estructura, privilegios, dueño sí, otra persona y admin no, ficha que no ve,
  sin membresía y anon, tope, cascada de la campaña, la propuesta, el creador y la cuenta); `01_estructura` suma la tabla.
- **Mi día:** los vencidos y los de hoy van **solo** a Vencido y Hoy (con Hecho, Posponer y Abrir), y el grupo
  Recordatorios lista los que vienen (sin el límite de 7 días): así no se repiten. Los vencidos cuentan en el número de
  la barra. "Vencido / hoy / próximo" es por el **día** de Chile (uno para hoy a las 18:00 está en Hoy desde la mañana).
  El chip "N pospuestos" (los sin hacer con `pospuesto ≥ 1`) cambia la vista a un solo grupo "Recordatorios pospuestos"
  con "Ver todo". En el día de otra persona (admin) no hay recordatorios: son de cada uno.
- **Opciones:** "Esta tarde (18:00)" solo antes de las 17:00; "En 3 días" es a las 9:00; "El lunes a las 9:00" se
  omite cuando el lunes es mañana (domingo), y un lunes es el de la otra semana. Posponer: 1 hora (desde ahora),
  mañana, 3 días y el lunes. Al lado de cada opción, el día ("jue 19 nov"). Enter en "¿Qué tienes que hacer?" lleva a
  las opciones (no elige por ti).
- **Pantalla:** un `<dialog>` modal anclado al botón (en el celular, una hoja abajo); en la ficha del creador el botón va
  con los demás y la línea debajo; en la campaña, en la cabecera; en Scouting, `#scRec` bajo la propuesta abierta
  (guardada). H: fuera de un campo, sin otro diálogo abierto, con la ficha del creador abierta, la campaña a la vista o
  una propuesta abierta (S90 la pasará al registro de atajos). ⌘K suma "Recordarme sobre…" cuando hay ficha. La hoja
  de atajos (`?`) suma la H.
- **Deshacer y guardados:** crear (Deshacer borra), posponer (vuelve `para` y `pospuesto`, salvo que se haya cambiado
  después) y Hecho (vuelve a sin hacer) entran al historial; posponer y Hecho se ven al tiro y vuelven si la base no los
  acepta. Todo pasa por `guardando(…, 'el recordatorio', {id, reintentar})`.
- **Revisado en local** con el build de test, `vite preview` y una base de mentira (page.route), a 1280 y 390 px: la
  ficha con un vencido pospuesto 3 veces, Recordarme (con texto y "Elegir fecha y hora…"), Posponer, Mi día con el chip
  y su filtro, y la H en una campaña. Sin errores de consola (solo el websocket de Realtime, que la base de mentira no
  tiene).
- **No verificado:** los E2E `pruebas/s89-recordatorios.spec.mjs` (necesitan el Supabase local) y la migración contra
  el Supabase de verdad (la imitación de `base-local.sh` no es Supabase). `scripts/base-local.test.js` pasa solo
  (16/16) pero se pasó de 120 s dentro de la corrida completa de Vitest con la máquina cargada.
