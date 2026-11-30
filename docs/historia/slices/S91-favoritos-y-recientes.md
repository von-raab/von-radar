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
**2026-11-19 (agente, directo a `v5` con la CI en pausa).**

- **Base:** migración `20261119033326_favoritos.sql` como pide el slice, con dos ajustes: el tope de 50 usa **`VR013`**
  (`VR012` ya era el de recordatorios, S89, y `datos/trabajo.js` traduce cada código a una frase) y la limpieza es un
  job propio (`limpiar-favoritos`, domingos 04:30 UTC) para no tocar la función de S85. `ref` va de 1 a 200
  caracteres; una `ref` de propuesta que no es un número también se limpia. pgTAP `27_favoritos.test.sql` (59
  aserciones) y `01_estructura` pasa a 26 tablas. Sin security definer.
- **Prevuelo (2026-11-19, solo catálogos):** en producción no hay `favoritos`, ni sus funciones ni el job; están
  `private.es_miembro()` y pg_cron (un solo job, `limpiar-errores-cliente`). Detalle en `docs/salida-v5.md`.
- **Carga:** `favoritos` opcional, por su clave (`owner,tipo,ref`); como no tiene `id`, `reemplazarDatos` reemplaza
  `T.favoritos` entera (no cambia en vivo: es de una sola persona). Copia local 7.
- **⌘K:** `GRUPOS` empieza con Favoritos y Recientes; `marcarFichas` marca copias de las entradas (la paleta reusa las
  de los creadores entre aperturas). Con la consulta vacía: Favoritos (todos, por su orden; así "Ver todos" de la barra
  es abrir ⌘K), Recientes que no son favoritos, y las vistas **todas** (un test cuida que el tope de 6 no se les cuele).
  Con texto, un favorito gana a igual puntaje.
- **La estrella:** botón "Favorito" con `aria-pressed` y tooltip "Agregar a favoritos (S)" / "Quitar de favoritos (S)"
  (el nombre accesible no cambia; cambia el estado). Junto a "Recordarme" en la ficha, la campaña y la propuesta
  guardada. La tecla S entra al registro de S90 (ámbito ficha, una tecla: respeta el interruptor y no corre en un campo;
  G luego S sigue siendo Scouting). Quitar y volver a poner con Deshacer conserva el orden.
- **La barra:** `#bFavs` es un `div role="navigation"` (no un segundo `<nav>`: los E2E y el CSS usan `header nav`) bajo
  las secciones; sin favoritos no se ve. Plegada, solo la inicial con "Campaña · nombre" en el `title`. Bajo 1100 px,
  `#mFavs` dentro del menú (sus ítems son `.mit`: entran a las flechas de `ui/menu.js`).
- **Recientes:** `store` `radar_recientes` = `{uid, lista}`; los anotan la ficha del creador (al abrir, no al repintar),
  `abrirCampanaVista` y `scAbrirPropuesta` (con id).
- **No hecho:** reordenar los favoritos desde la pantalla (arrastrar). `ordenarFavoritos` existe y está probado; hoy el
  orden es el de cuándo se marcaron.
- **Verificado en local:** lint, typecheck, vitest, los dos builds, `puente-libres`, `chequeo-datos` y
  `base-local.sh todo` (47 archivos). En Chromium con una base de mentira (build de test + `vite preview` +
  `page.route`), a 1280 y 390 px: la estrella con clic y con S, el aviso con Deshacer, la barra (abierta y plegada), el
  menú en el celular, ⌘K con Favoritos y con Recientes (la última primero), y otra persona sin los recientes. El E2E
  `pruebas/s91-favoritos-y-recientes.spec.mjs` corre en la CI.
