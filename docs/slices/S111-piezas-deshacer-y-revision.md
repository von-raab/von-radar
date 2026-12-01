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
- [ ] Deshacer "Armar" o "Agregar pieza" no quita piezas aprobadas, en revisión, comentadas ni publicadas, y lo dice.
- [ ] Aprobar o pedir cambios sobre un borrador que cambió no hace nada y pone la página al día.
- [ ] Restaurar una pieza de un creador que salió de la campaña responde VR015 y no la devuelve.
- [ ] La evidencia de HECHO es `supabase/tests/database/*borrador_visto*.test.sql` en `origin/v5`.

## Notas de ejecución
