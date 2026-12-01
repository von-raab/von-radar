# S111 — Piezas: Deshacer sin borrar trabajo y aprobar lo que se vio

**Rama:** `s111-piezas-deshacer-y-revision` · **Base:** `v5` · **Requiere:** nada (la v5 completa) · **Tamaño:** M ·
**Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/v5`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/v5 HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/v5 docs/slices | grep -q '^docs/slices/S111-' && echo "doc en v5"
> git ls-tree -r --name-only origin/v5 supabase/tests/database | grep -q 'borrador_visto' && echo "YA HECHO"
> ```
> Si falta "rama al día" o "doc en v5", o sale "YA HECHO", detente y reporta.
> Lee `CLAUDE.md`, `docs/PRD-v5-2.md` (§2.2, §5.2–§5.4 y §8), `docs/arquitectura/campanas.md`,
> `docs/arquitectura/paginas-publicas-y-formulario.md`, `docs/historia/slices/S103-deshacer-que-restaura.md`,
> `docs/historia/slices/S97-aprobacion-enlace-cliente.md` y este archivo, y ejecuta el slice S111.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design:ux-copy`.

## Por qué
Tres caminos en que el trabajo de una campaña se pierde o queda mal atribuido: un Deshacer tardío de "Armar las piezas
comprometidas" o "Agregar pieza" se lleva piezas que el cliente ya aprobó, comentó o que ya se publicaron (BUG-1); el
cliente aprueba un borrador que no vio porque el equipo cambió el link con su página abierta (BUG-2); y Deshacer
devuelve una pieza a una campaña de la que el creador ya salió, invisible para el equipo y visible para el cliente
(BUG-4). Los tres afectan datos: van antes de la salida de la v5.

## Qué hacer

### BUG-1, Deshacer "Armar" y "Agregar pieza"
- Una RPC nueva con candado, como `quitar_agregados` (`20261119123748_pulido_base_v5.sql`), que recibe los ids que creó
  la acción y **quita solo las piezas que siguen como se crearon**: pendientes, sin borrador, sin comentarios y sin
  publicación vinculada. Devuelve cuántas quitó y cuántas se quedan, con el motivo (aprobada o en revisión, con
  comentarios, publicada). `security definer` en `private` con su envoltorio en `public`, `search_path = ''`, `grant`
  explícito a `authenticated`.
- `src/vistas/plan.js` `quitarVarias` (lo llaman los Deshacer de `armar-plan` y `agregar-pieza-plan`) usa la RPC nueva
  vía `src/datos/plan.js` (hoy `borrarPlan` → `quitar_piezas_plan`). Saca del plan local solo las quitadas y avisa
  "Se quitaron N. M se quedan porque ya tienen aprobación, comentarios o publicación." (afínalo con `design:ux-copy`).
  No se ofrece Deshacer del Deshacer.

### BUG-2, aprobar lo que se vio
- `public.revisar_pieza` recibe además el `borrador_link` que el cliente vio. Si la pieza tiene otro, responde
  `borrador_cambio` (por el mismo camino que `pieza_no_por_revisar`) y no cambia nada. `revisar_pieza` llega con la v5
  y no está en producción: se cambia la firma **sin dejar la vieja** (borra la de cuatro argumentos).
- `src/publico/revision.js` `decidir` manda el link que pintó; con `borrador_cambio`, `ponerAlDia(id, …)` y el texto de
  `textoErrorRevision` (`src/calculo/revision.js`, `ERRORES`): "El borrador cambió mientras lo mirabas. Revisa el nuevo
  antes de decidir."

### BUG-4, restaurar con el creador fuera
- `private.restaurar_piezas_plan`: antes de devolver una pieza, exige que su creador (cualquiera de sus ids,
  `private.familia`) siga en la campaña; si no, `raise exception 'sin_creador' using errcode = 'VR015'` (mismo código
  que el resto de sus errores; no se crea uno nuevo).
- `src/datos/trabajo.js` (donde S103 traduce VR015): `sin_creador` → "Esa pieza no volvió: el creador ya no está en la
  campaña."

## Test primero
- pgTAP `supabase/tests/database/43_borrador_visto.test.sql` (evidencia de HECHO), con datos sintéticos:
  - BUG-2: `revisar_pieza` con el link de antes responde `borrador_cambio` y la pieza no cambia; con el link de hoy,
    aprueba. La firma vieja no existe.
  - BUG-1: armar 4 piezas, aprobar una, comentar otra, vincular una publicación a la tercera; la RPC nueva con los 4 ids
    quita 1 y dice que quedan 3 con su motivo. Otro usuario sin permiso sobre la campaña no quita nada.
  - BUG-4: quitar una pieza, quitar al creador de la campaña, restaurar → VR015 `sin_creador`, y la pieza no vuelve.
- Vitest: `src/vistas/plan.test.js` (el aviso con quitadas y quedan), `src/publico/revision.test.js` (o el de
  `calculo/revision`) con `borrador_cambio`, `src/datos/trabajo.test.js` con `sin_creador`.
- E2E `pruebas/s111-piezas-deshacer-y-revision.spec.mjs` (lo corre la CI): con la página del cliente abierta, el
  equipo cambia el link; Aprobar dice que el borrador cambió y muestra el nuevo. Reusa los helpers de s96/s97.

## Cómo verificar
- `bash scripts/base-local.sh todo` y la lista de "Antes de empujar" de `CLAUDE.md`; `npx playwright test --list` sin
  errores.
- `npm run revision-visual -- origin/v5 --detalle`: no debería cambiar nada; si cambia, explícalo.

## Qué toca la base
Una migración: la RPC nueva de BUG-1, `revisar_pieza` con la firma nueva (y sin la vieja) y
`private.restaurar_piezas_plan`. Sección en `docs/salida-v5.md`: prevuelo de solo lectura (que ninguna de las tres
existe aún en producción: llegan con la v5), riesgo, aplicar, verificación y vuelta atrás. La cuenta de migraciones al
día.

## Para orden-archivos
`src/vistas/plan.js`, `src/publico/revision.js` y `src/calculo/revision.js` están en el mismo lugar; `src/datos/plan.js`
cambió allá por el typecheck; `datos/trabajo.js` allá es la entrada y el código está en `pedir.js`,
`trabajo-creadores.js` y `trabajo-campanas.js`. **Al juntar, `node scripts/tipos-de-la-base.mjs`** (firma nueva y RPC
nueva) y `src/datos/tipos-de-la-base.js` en el commit. Anota aquí las funciones que cambiaste.

## Docs
`docs/arquitectura/campanas.md` (qué quita el Deshacer de armar) y `paginas-publicas-y-formulario.md`
(`borrador_cambio`); el manual, capítulo de piezas, si cambia lo que dice el aviso.

## Criterios de aceptación
- [x] Deshacer "Armar" o "Agregar pieza" no quita piezas aprobadas, en revisión, comentadas ni publicadas, y lo dice.
- [x] Aprobar o pedir cambios sobre un borrador que cambió no hace nada y pone la página al día.
- [x] Restaurar una pieza de un creador que salió de la campaña responde VR015 y no la devuelve.
- [x] La evidencia de HECHO es `supabase/tests/database/*borrador_visto*.test.sql` en `origin/v5`.

## Notas de ejecución

2026-12-01, agente `s111` (worktree desde `origin/v5`, empujado directo a `v5` sin PR: la CI sigue en pausa). Un
commit por bug (BUG-1, BUG-2, BUG-4), cada uno con su test primero en rojo.

- **Base, migración `20261201144331_piezas_deshacer_y_revision.sql`** (pgTAP `43_borrador_visto`, 33 aserciones,
  primero en rojo: la firma nueva no existía). `36_revision_publica` y `19_privilegios_por_defecto` cambian solo la
  firma de `revisar_pieza` (el 36 suma `pruebas.link`, el link que ve el cliente). Decisiones:
  - **BUG-1:** `quitar_piezas_creadas(ids)` (public definer → private definer, `search_path` vacío, EXECUTE solo
    `authenticated`, VR010 sobre 2000). Definer para revisar todos los comentarios con candado (`for update` de las
    piezas: `revisar_pieza` toma la misma fila y un comentario nuevo espera por la llave foránea); el permiso es el de
    la RLS de borrar de `piezas_plan` (miembro, y admin o que vea la campaña), revisado adentro; sin sesión o sin ser
    miembro, 42501. Motivos en este orden: `publicada`, `revision` (por revisar, cambios pedidos o aprobada),
    `comentarios` (internos también), `borrador` (pendiente con link) y `no_esta` (ya no está **o quien llama no ve la
    campaña**: así no se filtra qué ids existen; la prueba "otro usuario no quita nada" lo cubre). Lo quitado pasa
    igual por la papelera de S103 (el trigger), aunque no se ofrece Deshacer del Deshacer.
  - **Una pieza que nace vinculada** (al armar en una campaña con la publicación ya registrada) cuenta como
    `publicada` y se queda: el slice pide "sin publicación vinculada" al pie de la letra. El Deshacer lo dice ("Queda
    1 pieza publicada.") y se puede quitar a mano.
  - **BUG-2:** `revisar_pieza(p_token, p_pieza, p_decision, p_borrador, p_comentario default null)`; `p_borrador` es
    obligatorio (sin default: un cliente con el JS de antes recibe un error en vez de aprobar a ciegas). Se compara
    con `is distinct from` después de `pieza_no_por_revisar`; el error deshace también el +1 del tope por minuto. La de
    cuatro argumentos se borra (`drop function`), con grants solo a la nueva (`anon`, `authenticated`).
  - **BUG-4:** `private.restaurar_piezas_plan` exige una fila de `campana_creadores` con cualquiera de los ids de
    `private.familia` del creador; si no, VR015 `sin_creador` (sin código nuevo). Va después de `no_es_tuya`, antes
    de tocar nada: todo o nada como antes.
  - Prevuelo de solo lectura en producción (2026-12-01): 27 migraciones, la última `20261110140035`; ni la migración
    ni ninguna de las cuatro funciones existe (llegan con la v5).
- **App.** `datos/plan.js` `quitarCreadas` (la RPC nueva; saca de memoria las quitadas y las `no_esta`);
  `calculo/plan.js` `deshacerCreadas` (puro, con su test) arma el aviso con el conteo por motivo, como
  `textoQuedanEnCampana` de "Agregar a campaña…": "Deshecho: armar 5 piezas comprometidas. Se quitaron 2. Quedan 3
  piezas: 1 publicada, 1 aprobada o en revisión y 1 con comentarios." Si no salió ninguna, `{ok: false, motivo}`:
  "No se pudo deshacer: agregar un Reel a @…. Queda la pieza aprobada o en revisión." (el texto del slice, "M se
  quedan porque ya tienen aprobación, comentarios o publicación", quedó más preciso con `design:ux-copy`: dice cuál
  motivo tiene cada una). `borrarPlan` sigue para "Quitar". `publico/revision.js` `decidir` manda
  `p_borrador: p.borrador_link` (el que pintó; el reintento manda el de ese momento) y `borrador_cambio` va por
  `ponerAlDia` con "El borrador cambió mientras lo mirabas. Revisa el nuevo antes de decidir." (`ERRORES` de
  `calculo/revision.js`). `datos/trabajo.js` `NO_SE_DEVUELVE.sin_creador`: "Esa pieza no volvió: el creador ya no
  está en la campaña." `scripts/revision-visual/base-falsa.mjs` suma `quitar_piezas_creadas` (lo pide su test).
- **Tests.** Vitest: `calculo/plan.test.js` (`deshacerCreadas`), `datos/plan.test.js`, `vistas/plan.test.js` (el
  aviso con quitadas y quedan, y sin ninguna), `calculo/revision.test.js`, `publico/revision.test.js`
  (`borrador_cambio`: trae el link nuevo y el segundo Aprobar lo manda), `datos/trabajo.test.js` (`sin_creador`).
  E2E nuevo `pruebas/s111-piezas-deshacer-y-revision.spec.mjs` (111.1 en la página del cliente, 111.2 por la Data
  API) y `s97-revision-cliente.spec.mjs` 97.3 manda `p_borrador`. `s87` (Deshacer "armar" con piezas sin trabajo)
  sigue igual. **Sin E2E corrido**: no hay Docker ni CI; `npx playwright test --list` sin errores.
- **Revisión visual:** `npm run revision-visual -- origin/v5 --detalle` y, con los tres commits, `origin/v5 HEAD
  --detalle` (20 vistas × 1280 y 390 px × claro y oscuro, más el ancho a 320 y 768): **80 pares, 80 iguales** las
  dos veces, sin desbordes; la consola, 6 avisos antes y 6 después (los mismos). Nada visible cambia fuera de los textos de los avisos. Sin `npx playwright install` (no se instala
  nada): el Chromium que pide esta versión no está en la caché, así que se corrió con `PLAYWRIGHT_BROWSERS_PATH` a una
  carpeta temporal con enlaces al headless shell 1254 que ya estaba.
- **Docs:** `salida-v5.md` (25 migraciones, 66 en producción; sección "Piezas: Deshacer sin borrar trabajo y aprobar
  lo que se vio (S111)", punto 28 de la prueba de humo, la vuelta atrás en orden), `ESTADO.md`,
  `arquitectura/campanas.md`, `paginas-publicas-y-formulario.md`, `permisos-y-roles.md` (VR015), el manual (Armar,
  Agregar pieza, Quitar y la revisión del cliente) y `auditoria-2026-12-01.md` (BUG-1, BUG-2 y BUG-4 resueltos).

### Para orden-archivos

- **Base:** migración nueva `20261201144331_piezas_deshacer_y_revision.sql`. Al juntar, `node
  scripts/tipos-de-la-base.mjs` y `src/datos/tipos-de-la-base.js` en el commit: `revisar_pieza` cambia de firma (suma
  `p_borrador`, sin la de cuatro), `quitar_piezas_creadas` es nueva y `private.restaurar_piezas_plan` cambia el cuerpo.
- `src/vistas/plan.js`: `quitarVarias` (usa `quitarCreadas` y `deshacerCreadas`) y su import de `calculo/plan.js`.
- `src/datos/plan.js`: `quitarCreadas` nueva (allá el typecheck la revisa: `{id, motivo}[]`).
- `src/calculo/plan.js`: `deshacerCreadas` y `SE_QUEDA`, nuevas, después de `queAgregarPieza`.
- `src/publico/revision.js`: `decidir` (el `p_borrador` y `borrador_cambio` junto a `pieza_no_por_revisar`).
- `src/calculo/revision.js`: `ERRORES.borrador_cambio`.
- `src/datos/trabajo.js` (`NO_SE_DEVUELVE.sin_creador`): allá vive en `pedir.js`, donde está `traducir`.
- `scripts/revision-visual/base-falsa.mjs`: `quitar_piezas_creadas: escribe` en las RPC.

**Cumplido en `orden-archivos`** (merge de `v5`, 2026-12-01): `NO_SE_DEVUELVE.sin_creador` en `src/datos/pedir.js`;
`quitarCreadas` (`src/datos/plan.js`) pasa el typecheck; `src/datos/tipos-de-la-base.js` regenerado (`revisar_pieza`
con `p_borrador`, `quitar_piezas_creadas` nueva). Lo demás entró en su misma ruta. El E2E
`pruebas/s111-piezas-deshacer-y-revision.spec.mjs` no usa nombres de la prueba A/B.
