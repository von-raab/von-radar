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

Hecho el 2026-11-30 en `v5`, sin tocar la base (sin migración). Un commit por hallazgo, cada uno con su test en rojo
primero.

- **P7.** El @usuario de cada fila de "Vista lista" es `<button type="button" class="lnk" data-accion="ficha">` (el
  texto a la vista no cambia: sin "@", en negrita 600 como el `<b>` de antes); el clic en la fila sigue igual. El test
  `src/vistas/acciones-teclado.test.js` lee las plantillas de `src/` e `index.html` y pide que toda etiqueta con
  `data-accion` sea un control nativo, lleve `role` + `tabindex`, esté dentro de un botón o enlace de la misma
  plantilla o lleve adentro un botón con la misma acción. Falló con la fila de Creadores y con las sugerencias de
  Campañas, cuyo `role="button" tabindex="0"` venía en una variable (`${comoBoton}`): ahora va escrito en la etiqueta.
- **P9.** `pintarCalendarioCamps` anota el botón equivalente al que tenía el foco y se lo devuelve tras repintar; con
  "Hoy" apagado (volviste al mes de hoy) el foco va a "Mes siguiente". Las pestañas tienen tabindex móvil y
  `teclaPestanas` (← →, Inicio, Fin) en `#cpsPestanas`, con activación automática como en `pieza.js`. Test con un DOM de
  mentira que distingue el botón de antes del repintado del nuevo (`alertas.test.js`).
- **P11.** Creadores: `::before` de `inset:-11px` en la casilla de la tarjeta (22 + 22 = 44) bajo `pointer:coarse`.
  Piezas: `.pl-sel` va en `<label class="pl-selbox">` (16×16; al tacto 44×44 con `margin:-14px`, la fila no cambia).
  Se eligió la etiqueta porque la casilla de la pieza es nativa (`accent-color`) y Chrome no pinta `::before` en una
  casilla nativa.
- **P12.** Token `--b-neg-sobre` (`#FFFFFF` en claro, `#141413` en los dos oscuros) en las tres reglas. Oscuro: de 3,56:1
  a 5,17:1. El test también revisa que ninguna regla con `background:var(--b-neg)` pinte texto con otro color.
- **P13.** `#guardado` es un `<span role="status">` (el `aria-live` sobraba: `status` ya es polite) y `#guardadoAcc` un
  `<button hidden>` al lado. `crearIndicador` le pasa a `pintar` un tercer dato, `'reintentar'`, `'cerrar'` o `''`.
  Decisión: un error que no se puede reintentar desde la barra muestra **Cerrar** (aria-label "Cerrar el aviso de
  guardado"), para no perder el "descartar" que hacía el clic en la barra; "Sin conexión" sin nada perdido no lleva
  botón (vuelve sola con la red). El texto dice "Toca Reintentar" en vez de "Haz clic aquí para reintentar". Bajo
  1100 px el botón queda en su dibujo (↻ o ✕, 34 px; 44 al tacto) y el texto del error cede 52 px de ancho. E2E de
  `guardados-que-no-se-pierden` y manual al día.
- **P14.** `cmpChip`: `aria-label="Comparar @usuario"` fijo y `aria-pressed`; el texto a la vista sigue siendo
  "comparar"/"elegido" (lo pide el slice; ojo, "elegido" no está en el nombre accesible, WCAG 2.5.3). El ✕ del dock:
  "Quitar @usuario de la comparación". `#q`: `<label class="cv-sr" for="q">Buscar creadores</label>`, con su regla
  `.cv-sr` en `#vBusca` (la que había era solo de `#vCampana`).
- **E2E:** `pruebas/s107-teclado-y-contraste.spec.mjs` (P7 y P9, solo teclado). No corrió aquí (sin Docker); se probó el
  mismo recorrido con Playwright contra la base de mentira de la revisión visual: Tab pasa por la casilla de la fila
  siguiente y luego por su @usuario, Enter abre la ficha; Calendario, ← →, "Mes siguiente" y "Hoy" dejan el foco
  donde dice el test.
- **Revisión visual** (`creadores,campanas,ajustes`, 390 y 1440, claro y oscuro): 12 pares, 12 iguales, sin
  desbordes. Las pantallas que cambian no salen en esas capturas (el panel de filtros guardados, el botón de peligro de
  Usuarios, el calendario y el error del guardado): se midieron aparte con la base de mentira. En oscuro, "Borrar",
  el de Usuarios y el número de vencidas pasan a texto `#141413` sobre `#E5566F`; el @usuario de la lista se ve igual
  (600, 13,5 px, el color del texto).
- **Quedó afuera (ya pasaba antes):** con un error de guardado, la fila de arriba del celular y de la tablet ya era más
  ancha que la pantalla por el texto del error (a 390 px, 537; a 768, 806). Con el botón no crece donde el texto se
  corta (390 y 320: 535 y 485), pero a 768 un error corto (que no se corta) suma el botón (856). Arreglarlo es mover el
  error a su propia fila en la barra de arriba: queda para otro arreglo.
