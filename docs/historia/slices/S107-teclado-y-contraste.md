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
  error a su propia fila en la barra de arriba: queda para otro arreglo. **Arreglado el 2026-11-30**: ver "La fila de
  arriba con un error de guardado", al final.

### Revisión v5.1 (2026-11-30)

La revisión de S107 dejó cuatro problemas de gravedad baja. Confirmé los cuatro en el código y los arreglé con el test
primero, después de verlo fallar.

- **P11, la casilla de Creadores.** Medía 40×40 al tacto y no 44: el `::before` absoluto se mide desde adentro del
  borde, porque Chromium le da `box-sizing:border-box` al checkbox (22 − 2·2 = 18; 18 + 22 = 40). Ahora usa
  `inset:-13px` (18 + 26 = 44), y el test de `celular-desborde.test.js` resta el borde de `input.selcas`. Lo medí con
  Playwright, recorriendo con `elementFromPoint` desde el centro: con `pointer:coarse` alcanza 22 px por lado.
- **El foco al ocultar el botón.** Reintentar y Cerrar se ocultan al apretarlos, y con teclado el foco caía al body.
  Ahora `pintar` (`ui/guardado.js`) le pasa el foco a `#guardado` antes de ocultarlo, con `focus({preventScroll:true})`
  y `tabindex="-1"` en `index.html`. Eso pasa solo si el botón tenía el foco. `#guardado` dice "Guardando…" o
  "Guardado", y si el reintento vuelve a fallar el botón reaparece al lado.
- **"elegido" y Label in Name (WCAG 2.5.3).** El texto a la vista del chip queda fijo en "comparar". Cuando está
  elegido, lo muestran el estilo `.on` y una ✓ con `aria-hidden`, y `aria-pressed` lo anuncia. `cmpPintar` además
  cambia el `title` (antes se quedaba en "Agregar a la comparación"). Lo revisé en Chromium: el chip dice "✓ comparar",
  se llama "Comparar @usuario", no pierde el foco al apretar Enter y cabe en la tarjeta a 390 px.
- **El botón bajo 1100 px.** Ahora siempre lleva `title`: "Reintentar" o "Cerrar el aviso de guardado". Entre 700 y
  1099 px hay lugar (el error tiene unos 300 px), así que el botón dice su palabra y el texto le cede 100 px en vez de
  52. Bajo 700 px queda en su dibujo. Encontré otro problema con la barra plegada: S107 decía que el botón se veía como
  dibujo, pero no tenía la regla, así que "Reintentar" (82 px) se salía de la barra de 64. Ahora se ve como dibujo y
  cabe (63 de 64).
- **Revisión visual** (`creadores,pieza,campana-tablero,home`, a 1280 y 390, en claro y oscuro): 16 pares iguales, sin
  desbordes ni montados. Lo que cambia no sale en esas capturas: el error del guardado, el chip elegido y el tacto. Lo
  medí aparte con la base de mentira. Sigue pasando lo de antes (ver "Quedó afuera"): con un error de guardado, la fila
  de arriba es más ancha que la pantalla, 55 a 95 px de más a 390 y 54 px a 768 en Creadores. El cambio no lo empeora
  (a 768 con el dedo, de 94 a 84).

### La fila de arriba con un error de guardado (2026-11-30)

Lo que había quedado afuera. Lo medí primero con la base de mentira: con un error de guardado, Creadores medía 435 px
a 320, 485 a 390 y 822 a 768; con el dedo, 485, 535 y 852. Lo que ensanchaba era `.hcta`: el texto del error (cortado
a ~127 px, "No se guardó el fa…") y su botón iban en la fila de arriba, junto a "Vista lista", la sesión y Kal.AI, y
la columna de `.hcta` es `auto`. Sin error, la fila cabía, salvo una cosa: a 320 px con el dedo medía 338 (siete
botones de 44 px no caben en 288).

- **El aviso, en su propia franja.** `#guardado` y `#guardadoAcc` van juntos en `.guardado-fila` (dentro de `.hcta`;
  el orden del foco no cambia), que no se dibuja (`display:contents`): el escritorio y la barra plegada quedan igual.
  Bajo 1100 px, con un error o "Sin conexión", es una franja de 44 px abajo de la barra de arriba, a 16 px de cada lado,
  y la barra le guarda el lugar con `padding-bottom`: no tapa nada. Ahí el texto tiene dos líneas y el botón dice su
  palabra ("Reintentar", como dice el aviso); con el dedo sigue de 44 px. Las reglas que achicaban el texto para el
  botón y el dibujo ↻/✕ bajo 700 px ya no hacían falta y se fueron (el dibujo sigue con la barra plegada). Una 3.ª
  línea se asomaba en el padding de abajo: el aire va en un borde transparente.
- **320 px con el dedo, en Creadores:** la sesión deja la fila (abre el mismo menú que "Más" o "Mi cuenta", que en el
  celular está en la barra de abajo). Solo bajo 360 px, con `pointer:coarse` y "Vista lista" a la vista.
- **Tests primero:** `src/estilos/celular-desborde.test.js` (la envoltura en `index.html`, la franja, las dos líneas y
  la sesión a 320 con el dedo) y la vista nueva `guardado-error` de la revisión visual, que en rojo dio los anchos de
  arriba.
- **Revisión visual** (`home,creadores,ficha,campana-tablero,guardado-error`, a 320, 390, 768 y 1280, claro y oscuro):
  40 pares, 34 iguales, sin desbordes ni montados en el después. Los 6 distintos son `guardado-error` a 320, 390 y 768
  en los dos temas: antes la página era más ancha que la pantalla (435, 485 y 822) y ahora mide la pantalla, con la
  barra 52 px más alta por la franja, así que todo lo de abajo se corre. Mirando las capturas: la franja con el texto
  en dos líneas y "Reintentar" a la derecha. A 1280, igual.
- **Con el dedo y lo que el kit no captura** (Playwright contra la base de mentira, build de test): de 320 a 1280 px,
  con mouse y con el dedo, con el error largo (500), el de red ("Sin conexión: no se guardó…", con Reintentar) y uno
  que solo se cierra (repetido), la página mide la pantalla en Creadores y en el Home, sin montados; el botón mide 44
  px con el dedo. Solo "Sin conexión" (sin botón) va también en la franja y se va al volver la red. Con el teclado,
  el orden sigue siendo la campana, Reintentar, "Vista lista", la sesión…; Enter en Reintentar lo guarda, la franja se
  va y el foco queda en `#guardado`. Contraste en la franja: texto 5,9:1 (claro) y 8,0:1 (oscuro) sobre el fondo del
  error, 6,4:1 y 7,6:1 sobre el de "Sin conexión"; el borde del botón, 3,3:1 y 3,7:1.
