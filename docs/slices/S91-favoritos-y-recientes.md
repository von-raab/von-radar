# S91 — Favoritos y recientes

**Rama:** `s91-favoritos` · **Base:** `v5` · **Requiere:** S90 · **Tamaño:** S · **Toca la base:** sí (una tabla)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S91`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S41 ⌘K, S42 filtros guardados), `docs/PRD-v5-trabajo-diario.md` y este archivo, y ejecuta el slice
> S91. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design-taste-frontend`,
> `ux-heuristics`, `design:ux-copy`.

## Por qué
Decisión U6 (parte 2). Linear: una estrella deja la ficha arriba en la barra y primero en ⌘K; lo reciente, a un
Enter. Hoy volver a la campaña de todos los días es buscarla cada vez.

## Qué hacer

### 1. La base (pgTAP primero), migración `favoritos`
- Tabla **`favoritos`**: `owner uuid not null default auth.uid()` (FK on delete cascade), `tipo` (`persona` \|
  `campana` \| `propuesta`), `ref text not null`, `orden int not null default 0`, `created_at`; clave primaria
  `(owner, tipo, ref)`. Sin FK a la ficha (son tres tablas): una ficha borrada o que ya no se ve simplemente no se
  muestra, y `private.limpiar_favoritos()` (en el job semanal de S85 o uno propio) borra los huérfanos.
- RLS como `filtros_guardados` (S42): cada uno solo los suyos. Tope 50 por persona (trigger, `VR012`).
- pgTAP `NN_favoritos.test.sql`.

### 2. Lo puro (tests primero)
- `src/calculo/recientes.js`: `sumarReciente(lista, item, tope = 10)` (sin repetidos, el último primero) y
  `recientesDe(guardado, uid)` (la lista es del aparato y de esa persona: si el `uid` guardado no es el de quien
  entró, vacía).
- `src/calculo/paleta.js`: con la consulta vacía, `GRUPOS` empieza con **Favoritos** y **Recientes**; con texto, un
  favorito gana en el desempate (`peso`). Tests.

### 3. El Radar (solo B)
- Carga: `favoritos` (los míos) en `T`, opcional; `ESQUEMA_COPIA` sube. `src/datos/favoritos.js`: `marcarFavorito`,
  `quitarFavorito` (con Deshacer), `ordenarFavoritos`.
- **Estrella** (`aria-pressed`, "Agregar a favoritos (S)" / "Quitar de favoritos") en la ficha del creador, la
  cabecera de la campaña y la de la propuesta; tecla **S** con la ficha abierta (en el registro de S90).
- **Barra de B:** sección "Favoritos" bajo la navegación, hasta 7 (los demás con "Ver todos", que abre ⌘K en
  Favoritos); plegada, solo íconos con `title`. En el celular, dentro del menú.
- **Recientes:** las últimas 10 fichas abiertas en este aparato (`store`, clave por persona); en ⌘K con la consulta
  vacía.
- Manual cap. 3.

## Criterios de aceptación
- [ ] Marcar una campaña y un creador: aparecen en la barra y primero en ⌘K vacío; quitar y deshacer.
- [ ] Abrir tres fichas: ⌘K vacío las muestra en Recientes, la última primero; otra persona en el mismo navegador no
  las ve.
- [ ] Unitarios y pgTAP en verde; E2E `pruebas/s91-*.spec.mjs` escrito.
- [ ] La evidencia de HECHO es `pruebas/s91-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
