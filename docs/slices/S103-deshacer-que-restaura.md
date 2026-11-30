# S103 — Piezas y campaña: Deshacer que restaura

**Rama:** `s103-deshacer-que-restaura` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** L ·
**Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S103`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-1-arreglos.md` (§2.1, §5.1 y §5.2), `docs/slices/S87-piezas-comprometidas.md`,
> `docs/slices/S96-aprobacion-equipo.md`, `docs/arquitectura/campanas.md` y este archivo, y ejecuta el slice S103.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design:ux-copy`,
> `ux-heuristics`, `microinteractions`.

## Por qué
La v5 promete que **Deshacer restaura** y que **nada se pierde**. Hoy, quitar una pieza comprometida (o a un creador,
que se lleva sus piezas) y deshacer borra para siempre lo de la aprobación, incluidos los comentarios del cliente
(C1, alta). Al lado hay cuatro problemas del mismo flujo: la publicación se pega a la pieza equivocada (C2), el link
de una pieza aprobada cambia sin volver a revisión (C4), el Deshacer de "Asignar a…" manda avisos falsos (C5) y un
comentario interno puede terminar en el enlace del cliente (P8). Van juntos porque tocan las mismas funciones de la
base (`quitar_de_campana`, `estado_plan`, `vincular_pieza`) y las mismas vistas (`plan.js`, `pieza.js`,
`campana.js`, `campana-lote.js`).

## Qué hacer

### 1. La base (pgTAP primero), migración `deshacer_que_restaura`

- **C1, la papelera.** Tabla `private.piezas_quitadas` (identity, `pieza jsonb` con la fila entera de `piezas_plan`,
  `comentarios jsonb` con sus `pieza_comentarios`, `campana_id`, `quien uuid`, `cuando timestamptz`). Sin permisos
  para `authenticated` (vive en `private`).
  - `quitar_de_campana` y una RPC nueva `quitar_piezas_plan(p_ids bigint[])` (invoker, que reemplaza el borrado
    directo de `borrarPlan` desde "Quitar") guardan en la papelera, **antes** de borrar, la fila entera y sus
    comentarios, y devuelven los ids de papelera en vez del JSON parcial de hoy.
  - RPC `restaurar_piezas_plan(p_papelera bigint[])` en `private` + envoltorio `public` (definer con
    `search_path = ''`): restaura **con el mismo id** (`overriding system value`), con `estado`, `estado_previo`,
    `borrador_link`, `revisado_por`, `revisado_en` y `extra`, y vuelve a insertar los comentarios con su autor, origen,
    `interno` y fecha. Pone la marca `radar.estado_pieza` para que `estado_plan` acepte el estado y **no** marque
    `sin_aprobar` por la reinserción. Solo restaura lo que quitó quien llama, dentro de 24 h y si sigue viendo la
    campaña; si no, `VR015` con el motivo (`no_es_tuya`, `vencida`, `no_existe`).
  - pg_cron `limpiar-piezas-quitadas` (diario): borra lo de más de 7 días.
  - Que `quitar_de_campana` y el Deshacer de "Quitar de la campaña" (`restaurarCreadores`) restauren también las
    piezas por la papelera.
- **C2.** En `private.vincular_pieza` y en la búsqueda inversa de `estado_plan` al insertar, ordenar primero por
  estado: `(pp.estado = 'aprobada') desc, (pp.estado = 'por_revisar') desc` después de la persona y antes de la
  cercanía de fecha.
- **C4.** En `estado_plan` (BEFORE UPDATE): si cambia `borrador_link` con la pieza `aprobada`, pasa a `por_revisar`
  (queda en el Historial como cambio de estado). En `por_revisar` el link se cambia como hoy.
- **C5.** `asignar_creadores` con `p_revisar = true` (el Deshacer) pone `set_config('radar.deshacer', 'si', true)` y
  `private.avisos_asignacion` no avisa con esa marca. Además borra el aviso **sin leer** que dejó la asignación
  deshecha (el del responsable que la recibió por error).

### 2. Los datos y las vistas

- `src/datos/plan.js` (`borrarPlan`, `AL_CREAR`) y `src/datos/trabajo.js` (`COLUMNAS_PLAN`, `restaurarCreadores`):
  quitar pasa por las RPC y Deshacer por `restaurar_piezas_plan`. El texto del aviso no cambia; el Deshacer sí
  restaura todo.
- `src/vistas/plan.js` (`quitar`), `src/vistas/campana.js` y `src/vistas/campana-lote.js`: mismo Deshacer, una entrada
  por acción, `guardando()` y `ACCIONES_DESHACER` al día.
- **C4 en `src/vistas/pieza.js`:** con la pieza aprobada, junto a "Cambiar link", la línea "Cambiar el link la vuelve
  a Por revisar" (`design:ux-copy`); el aviso de Deshacer devuelve el link y el estado.
- **P8 en `src/vistas/pieza.js` (`pintar`, cambio de pestaña):** un borrador por pestaña (`BORRADOR[pestaña]`): al
  pasar de "Internos" a "Con el cliente" el campo muestra el borrador de esa pestaña (vacío si no hay), nunca el de la
  otra. Junto a los botones, en la pestaña del cliente: "Lo verá el cliente".
- Manual: capítulo de la campaña y de la aprobación (lo que hace "Cambiar link" con una pieza aprobada).

## Test primero
- pgTAP `NN_deshacer_que_restaura.test.sql` (el que sigue a los de `origin/v5`):
  - C1: pieza aprobada con borrador y 2 comentarios (uno del cliente) → quitar → restaurar: mismo id, mismo estado,
    borrador, revisión, `extra` y 2 comentarios; sin `sin_aprobar`. Lo mismo por `quitar_de_campana`. Otro usuario o
    pasadas 24 h: `VR015`. Insertar en la papelera por la API: sin permiso.
  - C2: A aprobada el 5/12 y B pendiente el 12/12, publicación el 10/12 → se vincula con A.
  - C4: cambiar el link de una aprobada → `por_revisar`.
  - C5: asignar a otro y deshacer → 0 avisos nuevos para el de antes y 0 sin leer para el de después.
- Vitest: `src/vistas/pieza.test.js` (P8: escribir en Internos, cambiar a Cliente → campo vacío; volver → el borrador
  sigue) y el Deshacer de `plan.js` llama a `restaurar_piezas_plan` con los ids que devolvió quitar.
- E2E `pruebas/s103-deshacer-que-restaura.spec.mjs`: pieza en "Por revisar" con comentario → Quitar → Deshacer → el
  panel muestra el mismo estado, link y comentario.

## Cómo verificar
- `bash scripts/base-local.sh todo` en verde; la lista de "Antes de empujar" de `CLAUDE.md` con
  `npx vitest run --testTimeout=120000`; `npx playwright test --list` sin errores.
- `npm run revision-visual -- origin/v5 --vistas campana --anchos 390,1440 --detalle`: explicar cada par que cambie
  (la línea nueva bajo "Cambiar link", "Lo verá el cliente"); sin desbordes.

## Qué toca la base
Una migración: papelera `private.piezas_quitadas` + pg_cron de limpieza, RPC `quitar_piezas_plan` y
`restaurar_piezas_plan`, y nuevas versiones de `quitar_de_campana`, `private.vincular_pieza`, `private.estado_plan`,
`asignar_creadores` y `private.avisos_asignacion`. Sección en `docs/salida-v5.md` (prevuelo de solo lectura: cuántas
piezas tienen estado distinto de pendiente y cuántos comentarios hay, solo conteos; vuelta atrás: las versiones
anteriores de las funciones) y la cuenta de migraciones al día. `VR015` en `docs/arquitectura/permisos-y-roles.md`.

## Criterios de aceptación
- [ ] Quitar → Deshacer devuelve la pieza idéntica (mismo id, estado, borrador, revisión y comentarios).
- [ ] Una publicación se vincula primero a la pieza aprobada.
- [ ] Cambiar el link de una pieza aprobada la vuelve a "Por revisar".
- [ ] Deshacer "Asignar a…" no deja avisos.
- [ ] Un borrador escrito en "Internos" nunca aparece en "Con el cliente".
- [ ] pgTAP, Vitest y E2E escritos; la evidencia de HECHO es `pruebas/s103-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
