# S103 — Piezas y campaña: Deshacer que restaura

**Rama:** `s103-deshacer-que-restaura` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** L ·
**Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S103`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-1-arreglos.md` (§2.1, §5.1 y §5.2), `docs/historia/slices/S87-piezas-comprometidas.md`,
> `docs/historia/slices/S96-aprobacion-equipo.md`, `docs/arquitectura/campanas.md` y este archivo, y ejecuta el slice S103.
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

2026-11-30, agente `s103` (worktree desde `origin/v5`, empujado directo a `v5` sin PR: la CI sigue en pausa).

- **Base, migración `20261130135542_deshacer_que_restaura.sql`** (pgTAP `39_deshacer_que_restaura`, 49 aserciones,
  primero en rojo; nació `20261130134028` y `38_…`, y se renombró con `git mv` al rebasar sobre S108, que empujó
  antes). Decisiones:
  - **La papelera la llena un trigger, no las RPC.** `piezas_plan_papelera` (BEFORE DELETE, `private.a_la_papelera`,
    definer) guarda la fila entera y sus comentarios de todo lo que la RLS de quien borra dejó borrar (también el
    `delete` directo del Radar de antes y lo que se lleva `quitar_creador`). Así ninguna RPC escribe la papelera con
    datos que vienen de afuera: no hay cómo inventar un comentario "del cliente". Sin sesión no guarda. Las RPC leen sus
    ids con `private.papelera_de` (solo lo de quien llama, en esa transacción: `cuando = now()`).
  - `quitar_de_campana` suma `papelera` y deja `plan` como estaba (el slice decía "en vez de"): así el Radar de antes,
    en la ventana de la salida, sigue andando igual. `quitar_piezas_plan` devuelve `(id, papelera)`.
  - `restaurar_piezas_plan`: public definer → private definer. Todo o nada; mismo id de la pieza **y de sus
    comentarios**; `created_by` queda como quien la devuelve (lo firma `firmar_cambio`; no está en lo que se promete).
    Si su publicación ya no está libre o no es de la campaña, vuelve a como estaba antes de publicarse. VR015:
    `no_es_tuya` (otra persona, o ya no ve la campaña), `vencida` (24 h), `no_existe` (ya se devolvió, o se borró la
    campaña o la persona).
  - **El Historial no anota lo restaurado** (`historial_piezas_plan` y `historial_pieza_comentario` miran la marca
    `restaurar`): si no, Deshacer dejaba "El cliente comentó…" repetido. Por eso se redefinen también esas dos y
    `antes_pieza_comentario` (deja pasar el comentario con acción al restaurar); no estaban en la lista del slice.
  - C2: la búsqueda inversa de `estado_plan` al insertar elige entre **publicaciones** para una sola pieza: ordenar
    por el estado de la pieza no cambia nada ahí, así que C2 queda en `vincular_pieza`.
  - C5: además de no avisar, el Deshacer **descuenta** `detalle.n` del aviso sin leer agrupado de quien la recibió por
    error (lo borra si llega a 0), en vez de borrarlo entero: así no se lleva asignaciones legítimas de la misma
    campaña. Para descontar al volver a "sin responsable", el trigger `campana_creadores_avisos` ahora corre en todo
    cambio de `responsable` (la función sigue sin avisar a null).
  - Job `limpiar-piezas-quitadas` a las **04:20** UTC cada día (04:15 ya es `limpiar-historial` los domingos).
  - Prevuelo de solo lectura en producción (2026-11-30): 27 migraciones, sin papelera ni funciones ni job con esos
    nombres; `piezas_plan` y `pieza_comentarios` todavía no existen allí (llegan con la v5), así que los conteos de
    piezas no pendientes y comentarios son 0 el día de la salida.
- **App.** `borrarPlan` pasa por `quitar_piezas_plan` y devuelve `{ids, papelera}`; `restaurarPlan` /
  `restaurarPiezasPlan` (en `datos/trabajo.js` para no cruzar imports con `datos/plan.js`). El Deshacer de "Quitar" en
  `vistas/plan.js` y `restaurarCreadores` (que usan `campana.js` y `campana-lote.js` sin otro cambio que el tipo)
  devuelven las piezas por la papelera; sin papelera ya no se recrean vacías: `planFalto`. VR015 → `ErrorGuardado`
  'conflicto' con su frase (`NO_SE_DEVUELVE`). Los Deshacer siguen siendo una entrada cada uno.
- **C4 en `pieza.js`:** "Cambiar el link la vuelve a Por revisar." bajo el link de una aprobada (con
  `aria-describedby`); el aviso nuevo `borrador-a-revision` ("Link nuevo, vuelve a Por revisar", `ACCIONES_DESHACER`
  pasa a 60) y su Deshacer devuelve primero el link y después el estado (`volver_estado_pieza`), dos pedidos en una
  entrada. `guardarBorrador` se exporta como `guardarBorradorPieza` para el test.
- **P8:** `BORRADOR` por pestaña y `PINTADA` (de qué pestaña es el campo pintado); se vacían al abrir otra pieza o
  cerrar. "Lo verá el cliente" junto a los botones en esa pestaña.
- **Revisión visual:** no hay vista `campana` en el kit (el slice la nombraba); sumé la vista `pieza` (el panel de una
  pieza aprobada, en la pestaña del cliente), con la campaña de mentira pidiendo aprobación y un link en la pieza 5, y
  `cerrarFicha` cierra el `<dialog>` antes de la vista siguiente. `--vistas pieza,campana-tablero --anchos 390,1440`:
  `campana-tablero` igual en los 4; `pieza` cambia en los 4 justo por la línea nueva bajo el link (lo de abajo baja
  ~24 px) y "Lo verá el cliente" a la derecha de **Solo comentar**; sin desbordes ni montados, consola limpia.
- E2E `pruebas/s103-deshacer-que-restaura.spec.mjs` (escrito, sin correr: no hay Docker).


### Revisión v5.1 (2026-11-30)

La revisión de S103 dejó dos problemas de gravedad baja, y la revisión final pidió uno más. Confirmé los tres en el código
y en la base local antes de arreglarlos. Van en la migración `20261130142846_borrador_y_papelera.sql`, que redefine
`estado_plan` y `restaurar_piezas_plan` con la misma firma y los mismos permisos. Su pgTAP es
`41_borrador_y_papelera.test.sql`, con 12 aserciones. Escribí primero el test y vi fallar 7 de las 12.

- **Vaciar el link.** La regla de C4 no revisaba si el link nuevo era `null`: vaciarlo en una aprobada la dejaba
  `por_revisar` sin borrador, y el cliente la veía en `/p/revision` para aprobar nada. Ahora `estado_plan` responde
  VR014 `falta_borrador` si el link se vacía en `por_revisar` o `aprobada`, y también en `publicada` cuando
  `estado_previo` es uno de esos dos (al desvincular volvería así). En `pendiente` y `cambios` se puede vaciar como
  siempre, porque pasar a Por revisar ya pide un link. En el panel, `guardarBorradorPieza` ni lo manda: dice "Una
  pieza por revisar o aprobada necesita su link: pega el nuevo en vez de borrarlo." junto al campo, con
  `aria-invalid`, y le devuelve el foco (`vistas/pieza.test.js`).
- **C4 limpia la revisión.** Un link nuevo en una aprobada la vuelve a `por_revisar` con `revisado_por` y `revisado_en`
  en `null`, porque eran el visto bueno del link de antes. Al deshacer (`volver_estado_pieza` por_revisar → aprobada)
  vuelve aprobada pero sin esa firma, y el panel ya no dice "Aprobada por … el …". La base no guarda la firma de antes:
  devolverla con un dato que escribe el equipo (por ejemplo `extra`) dejaría inventar quién aprobó.
- **Lo restaurado anota su publicación.** Si una pieza vuelve de la papelera sin publicación y `estado_plan` la vincula
  con una que llegó mientras tanto, `restaurar_piezas_plan` anota "publicada" con `private.anotar`, con `sin_aprobar`
  si corresponde. Es lo mismo que anota `historial_piezas_plan` cuando una pieza se vincula al insertarse. Lo anota la
  RPC y no el trigger, porque solo ella sabe con qué publicación volvía. La que vuelve con su misma publicación sigue
  sin anotar nada.
- **Checks.** `bash scripts/base-local.sh todo` quedó todo en verde, `39_deshacer_que_restaura` sigue igual y
  `docs/salida-v5.md` tiene su sección, ahora con 23 migraciones y 64 en producción. La revisión visual
  (`creadores,pieza,campana-tablero,home`) dio 16 pares iguales, sin desbordes ni montados. El error junto al campo
  solo sale al apretar **Cambiar link** con el campo vacío, así que esas capturas no lo muestran.
