# S107 — Teclado, lector y contraste en la app

**Rama:** `s107-teclado-y-contraste` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** M ·
**Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S107`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md` (Accesibilidad y roles), `docs/PRD-v5-1-arreglos.md` (§2.5), `docs/arquitectura/estilos-y-ui.md`,
> `docs/arquitectura/creadores-y-scouting.md` y este archivo, y ejecuta el slice S107.
> Skills: `superpowers:test-driven-development`, `design:accessibility-review`, `ux-heuristics`, `design:ux-copy`,
> `refactoring-ui`.

## Por qué
Seis hallazgos chicos de la app interna que juntos dejan fuera a quien trabaja con teclado o lector de pantalla, o
con el tema oscuro: la vista lista de Creadores no abre fichas con teclado (P7), las pestañas y los meses de Campañas
botan el foco (P9), casillas chicas al tacto (P11, la parte de la app), texto blanco sobre rojo bajo 4,5:1 en oscuro
(P12), el indicador de guardado no es un botón para el lector (P13) y nombres accesibles que no dicen de quién son
(P14). Ninguno cambia datos.

## Qué hacer

- **P7 (`src/vistas/creadores.js`, la fila de "Vista lista"):** en la celda del usuario, `<button type="button"
  class="lnk" data-accion="ficha" data-id="…">@u</button>`; el `<tr data-accion="ficha">` queda igual para el clic.
- **P9 (`src/vistas/alertas.js`, `pintarCalendarioCamps`):** tras repintar, devolver el foco al botón equivalente
  (por `data-modo` o `data-n`). Pestañas con tabindex móvil, flechas y Home/End (como `pieza.js`).
- **P11 (`src/estilos/b/creadores.css`, `src/estilos/b/plan.css`):** en `@media (pointer: coarse)`, zona de toque de
  44×44 sin cambiar el dibujo (un `::before` centrado o un `label` que envuelva, como `.tb-selbox`) para la casilla de
  las tarjetas de Creadores y `#vCampana .pl-sel`. `.pl-link` de la lista pública es de S105.
- **P12 (`src/estilos/b/base.css` y las reglas de `creadores.css`, `admin.css` y `plan.css`):** token
  `--b-neg-sobre` (`#fff` en claro, `#141413` en oscuro y en el tema del sistema) y usarlo en `.pbtn.peligro`,
  `.usr-peligro` y `.cal-pz.vencida`.
- **P13 (`index.html`, `src/ui/guardado.js`):** separar el estado del botón: un `<span role="status">` con el texto y
  al lado un `<button>` "Reintentar" que aparece solo cuando se puede. El texto deja de decir "Haz clic aquí".
  Mantén el comportamiento de `indicador.alClic` (reintentar o descartar) y los nombres que usan los E2E (ajusta los
  E2E que lean `#guardado`).
- **P14 (`src/vistas/duelo.js`, `src/vistas/creadores.js` si arma el chip, `index.html`):** `aria-label` fijo
  "Comparar @usuario" con `aria-pressed` para el estado; en el dock, "Quitar @usuario de la comparación"; `#q` con
  `<label class="cv-sr" for="q">Buscar creadores</label>`.
- Manual: si cambia cómo se ve o se llama el indicador de guardado.

## Test primero
- Test que escanea `src/` (en `src/estilos/` o `src/vistas/`): todo elemento con `data-accion` es un botón, un enlace,
  un campo o tiene `role` + `tabindex`, o está dentro de uno que sí (P7). Hoy falla con la fila de Creadores.
- `src/estilos/contraste-b.test.js`: `--b-neg-sobre` sobre `--b-neg` ≥ 4,5:1 en claro y oscuro (P12).
- `src/estilos/celular-desborde.test.js` (o uno al lado): las casillas de P11 tienen zona ≥ 44 px en `pointer: coarse`.
- Vitest de `alertas` (P9: el foco vuelve a la pestaña o al mes), de `guardado` (P13: el estado es `role="status"` y
  el Reintentar es un `button`) y de `duelo` (P14: el nombre no cambia al elegir).
- E2E `pruebas/s107-teclado-y-contraste.spec.mjs`: abrir una ficha desde "Vista lista" solo con teclado; Campañas →
  Calendario → mes siguiente sin perder el foco.

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md` con `npx vitest run --testTimeout=120000`; `npx playwright test
  --list` sin errores.
- `npm run revision-visual -- origin/v5 --vistas creadores,campanas,ajustes --anchos 390,1440 --detalle` en claro y
  oscuro: cambian el texto de los botones rojos en oscuro y el indicador de guardado; explica cada par. Sin desbordes.

## Qué toca la base
Nada.

## Criterios de aceptación
- [ ] Toda acción con `data-accion` se alcanza con teclado.
- [ ] Las pestañas y los meses de Campañas no botan el foco; las flechas mueven la pestaña.
- [ ] Texto sobre el rojo de peligro ≥ 4,5:1 en oscuro.
- [ ] El indicador de guardado tiene un botón Reintentar de verdad.
- [ ] La evidencia de HECHO es `pruebas/s107-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
