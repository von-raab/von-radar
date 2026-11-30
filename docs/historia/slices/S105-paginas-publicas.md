# S105 — Páginas públicas y formulario del creador

**Rama:** `s105-paginas-publicas` · **Base:** `v5` · **Requiere:** la v5 (S97 y S102) · **Tamaño:** M ·
**Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S105`. Si no dice `LISTO`, detente y reporta el
> mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v5-1-arreglos.md` (§2.5 y §5.8), `docs/historia/slices/S95-formulario-mas-completo.md`,
> `docs/historia/slices/S97-aprobacion-enlace-cliente.md`, `docs/arquitectura/paginas-publicas-y-formulario.md` y este archivo,
> y ejecuta el slice S105.
> Skills: `superpowers:test-driven-development`, `design:accessibility-review`, `design:ux-copy`, `ux-heuristics`,
> `microinteractions`, `design-taste-frontend`.

## Por qué
Las páginas `/p/…` las usan personas de afuera: creadores y clientes, muchos en el celular y algunos con lector de
pantalla. Ahí está el hallazgo de uso más grave: el formulario **corrompe en silencio** una dirección como "Pasaje 7"
(P1, alta). Además el formulario agradece antes de enviar (P3), la región viva lee la página entera (P4), la
revisión y la lista del cliente pierden el foco y no anuncian errores (P5), los bordes y la opción elegida no se ven
(P6), el combobox de comunas no dice nada (P10) y "Reintentar" de la lista es chico al tacto (P11). Todo vive en
`src/publico/`, `publico.html`, `src/ui/combobox.js` y los tres CSS públicos.

## Qué hacer

- **P1 (`src/publico/formulario.js`, `src/calculo/formulario.js`):** no partir lo escrito a mano. Separar el número
  solo cuando el texto llegó por el autocompletar (`inputType === 'insertReplacementText'` o un `input` sin teclas
  antes). Si se escribió a mano y termina en número, mostrar bajo Calle "¿El 1520 es el número? Pasarlo a Número"
  (`data-accion`, un toque lo pasa; si no, nada cambia).
- **P3:** "Gracias por avisar" solo en la pantalla Recibido. Antes de enviar, bajo "No, gracias": "Toca Enviar
  respuesta para avisarle al equipo".
- **P4 (`publico.html`, `src/publico/main.js`, `formulario.js`, `lista.js`):** quitar `aria-live` y `aria-busy` de
  `#pub`; un `<p role="status">` aparte, vacío desde el principio, para el cambio de estado ("Enlace abierto", "Este
  enlace venció"). Quitar `aria-live` de cada `.fc-err` (ya están en `aria-describedby`). `#fcResumen` se escribe
  solo al enviar, no en `marcar()`.
- **P5 (`src/publico/revision.js`, `lista.js`):** en la revisión, `.rv-estado` es un nodo fijo fuera de lo que se
  repinta (o se actualiza solo su texto); si falla, el foco va a "Reintentar". En la lista, tras "Volver" el foco va a
  "Confirmar selección" y tras confirmar a `.pl-confirmada` (`tabindex="-1"`); "Selección confirmada" se escribe en un
  `#plVivo role="status"` que existe desde el principio.
- **P6 (`src/estilos/formulario-publico.css`, `publico-lista.css`, `publico-revision.css`):** token
  `--p-control-borde` ≥ 3:1 en claro y oscuro, usado en `.fc-campo input/select`, `.cbx-in`, `.fc-opcion`, `.fc-vop`,
  `.pl-op`, `.pl-coment textarea`, `.rv-op.cambios`, `.rv-form textarea` y `.rv-sec`. La opción elegida suma una marca
  que no depende del color (un visto o borde de 2 px en `--p-text`).
- **P10 (`src/ui/combobox.js`):** un `<span class="cv-sr" role="status">` propio del combobox con "7 comunas" o el
  texto de `nada`, después de cada filtrado (con ~300 ms de espera). Sirve también en la app (ciudad, keywords).
- **P11 (solo `publico-lista.css`):** `.pl-link` con `min-height: 44px` y padding en `@media (pointer: coarse)`, como
  `.rv-link`. Las casillas de la app son de S107.
- Manual: el capítulo del formulario y de la lista del cliente, si cambia un texto que se cita.

## Test primero
- `src/calculo/formulario.test.js`: "Pasaje 7", "Calle 2" y "Ruta 68" escritos a mano → `null`; los casos de hoy
  siguen.
- `src/publico/formulario.test.js`: tocar "No, gracias" no muestra "Gracias por avisar"; tras enviar, sí. El resumen
  no se reescribe al escribir. Ningún `.fc-err` con `aria-live`.
- `src/publico/main.test.js`: `#pub` sin `aria-live`; el `role="status"` existe antes de pintar.
- `src/publico/revision.test.js` y `lista.test.js`: el foco tras error, tras "Volver" y tras confirmar.
- Test nuevo `src/estilos/contraste-publico.test.js` (no toques `contraste-b.test.js`, que es de S107): bordes de
  controles ≥ 3:1 y la opción elegida con marca que no es color, en claro y oscuro.
- Test del combobox (P10): el aviso dice cuántas opciones hay o el texto de `nada`.
- E2E `pruebas/s105-paginas-publicas.spec.mjs`: formulario a 390 px con "Pasaje 7" y Número "1520" → se envía
  "Pasaje 7" y "1520"; "No, gracias" → enviar → Recibido.

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md` con `npx vitest run --testTimeout=120000`; `npx playwright test
  --list` sin errores.
- `npm run revision-visual -- origin/v5 --vistas <las públicas> --anchos 390,1440 --detalle`: los bordes y la opción
  elegida cambian a propósito; explica cada par; sin desbordes ni montados a 390 px.
- Con el lector de pantalla del sistema o el árbol de accesibilidad de Chromium: la lista y el reporte ya no se leen
  de corrido.

## Qué toca la base
Nada.

## Criterios de aceptación
- [x] Una calle escrita a mano que termina en número no se parte.
- [x] "Gracias por avisar" solo después de enviar.
- [x] Ninguna región viva envuelve la página; los avisos que importan (Guardado, Recibido, Selección confirmada) se
  anuncian.
- [x] Bordes ≥ 3:1 y opción elegida visible sin color, en claro y oscuro.
- [x] La evidencia de HECHO es `pruebas/s105-*.spec.mjs` en `origin/v5`.

## Notas de ejecución

**2026-11-30 · hecho en `v5`, sin base.** Prerrequisitos: `LISTO`. Cada hallazgo, primero con su test en rojo.

- **P1:** `separarNumero(calle, {aMano})` devuelve `null` con `aMano` y `origenEscritura(inputType, huboTecla)` dice
  de dónde vino lo último que entró (`calculo/formulario.js`, con test: "Pasaje 7", "Calle 2", "Ruta 68" a mano →
  `null`). Se tomó como autocompletar `insertReplacementText` o un `input` **sin tipo** y sin `keydown` antes; un
  `insertText` sin tecla (dictado, el teclado del celular, `fill` de Playwright) cuenta como a mano: es la persona.
  Pegar también es a mano. Bajo Calle, `#fc_calle_sug` "¿El 7 es el número?" + "Pasarlo a Número"
  (`data-accion="fc-pasar-numero"`, delegado en el `form`: la página pública no monta `ui/acciones.js`); se muestra
  al salir de Calle con Número vacío y se va al escribir en Calle o en Número. Su texto se vacía al esconderse, porque
  está en el `aria-describedby` de Calle. `pruebas/s95-*.spec.mjs` llenaba la calle con `fill` esperando que se
  partiera: ahora simula el autocompletar (un `input` sin tipo).
- **P3:** antes de enviar, "Toca Enviar respuesta para avisarle al equipo."; Recibido del "no" dice "Gracias por
  avisar. Ya le contamos al equipo de Von Raab. Si cambias de idea, escríbele a tu contacto."
- **P4:** `#pub` sin `aria-live`/`aria-busy`; `#pubEstado` (`.pub-sr`, `role="status"`) fuera de `#pub` y vacío al
  cargar, escrito por `anunciar` ("Enlace abierto" o el título del estado malo). Los `.fc-err` sin `aria-live` (la
  pregunta Sí/No suma `aria-describedby` en su `fieldset`). `#fcResumen` se escribe solo al enviar; **decisión:** cuando
  ya no queda ningún `.mal` se esconde (sin reescribirse), para no dejar un "Revisa 4 datos" falso a la vista; así
  sigue valiendo lo que pide 95.1 (`#fcResumen` escondido tras corregir). `#plResumen` de la lista tampoco es región
  viva (era el `lista.js:97` del hallazgo).
- **P5:** revisión: cada `<li>` es `.rv-cuerpo` (`display: contents`, se repinta) + `.rv-estado` (`role="status"`,
  fijo, se reescribe solo si cambia); el foco va a "Reintentar" con error o "Vas muy rápido". Lista: `#plVivo`, foco
  a "Confirmar selección" tras "Volver" y tras un fallo al confirmar, a `.pl-confirmada` (`tabindex="-1"`, ya sin
  `role="status"`) tras confirmar, y al primer "Reintentar" si quedó algo sin guardar. `pagina-falsa.js` suma
  `foco.nodo`.
- **P6:** `--p-control-borde` vive en `publico.css` (el `:root` de los tokens `--p-*`, que cargan las tres páginas),
  con los valores de `--b-control-borde` (#8A8A83 / #6C6C66): de 3,1:1 a 3,7:1 contra fondo, superficie y elevado.
  Lo usan las 11 reglas del hallazgo más `.pl-sec` ("Volver"). Elegido: borde + `box-shadow: inset 0 0 0 1px` en
  `--p-text` (2 px sin mover nada) y un visto en Sí/No y en Sí/No/Duda; la talla, solo el anillo (un visto la
  ensancharía al elegir). Los Sí/No/Duda elegidos dejan su borde de color por el de la tinta. Test nuevo
  `src/estilos/contraste-publico.test.js` (no toca `contraste-b.test.js`).
- **P10:** `avisoCombobox(n, o, texto)` y un `<span class="cbx-sr" role="status">` propio. **Decisión:** la clase es
  `cbx-sr` y no `cv-sr` (esa solo existe dentro de `#vCampana`), escondida con estilo en línea para no tocar
  `src/estilos/b/` (de S107); la CSP de estilos admite `'unsafe-inline'`. Espera 300 ms; al cerrar se vacía. Con 60
  (el tope de la lista) dice "60 o más". La comuna pasa `unidad: ['comuna', 'comunas']`; la app queda con "opciones".
- **P11:** `.pl-link` (y `.rv-link`) con `min-height: 44px` y `margin: -12px 0` en `@media (pointer:coarse)`: 44 px de
  zona de toque sin mover la línea (medido: 72×44 a 390 px táctil, 60×19,5 en escritorio).
- **Revisión visual** (`origin/v5`, `publico-form` y `publico-lista`, 390 y 1440, claro y oscuro): 8 pares, 0 desbordes
  y 0 montados. Cambia a propósito: el borde de "Sí, acepto" / "No, gracias" (más oscuro); en cada tarjeta de la
  lista, el borde de Sí/No/Duda y del comentario, y el "Sí" elegido con visto y anillo de tinta. El kit no abre el
  formulario: lo abrí a mano contra la base de mentira (390 claro y oscuro, 1440) con "Sí, acepto", la talla elegida y
  "Pasaje 7": la pregunta bajo Calle, los campos y el elegido se leen bien, ancho de la página = pantalla, consola sin
  errores, y el combobox dijo "1 comuna".
- **Sin probar:** los E2E (`pruebas/s105-paginas-publicas.spec.mjs` y el ajuste de s95) no corrieron (sin Docker);
  `npx playwright test --list` sin errores. Tampoco con VoiceOver o NVDA (anotado en `docs/ESTADO.md`).

**2026-11-30 · correcciones de la revisión v5.1.**
- **El autocompletar se separa en el `input`.** 105.2 y 95.1 simulaban el autocompletar con un `input` sin poner el
  foco en Calle, y la separación solo pasaba en el `focusout` de Calle: los dos iban a fallar. Es lo que hace Chrome
  (llena Calle desde Nombre sin enfocarla), así que el arreglo va en el código: `separarCalle()` corre también en el
  `input` cuando `origenEscritura` da autocompletar y Número está vacío. Los dos E2E reproducen eso (el foco sigue en
  Nombre o Comuna; 105.2 con `insertReplacementText`, 95.1 con un `input` sin tipo) y piden que Calle no tome el foco.
  Lo probé con Playwright sin Docker: build de test contra la base de mentira (`scripts/revision-visual/base-falsa.mjs`)
  y los mismos pasos contra `/p/form`; sin el arreglo, los dos fallan en la calle; con él, pasan hasta Recibido.
- **95.1 y el error de Celular.** La misma prueba mostró otro tropiezo, de antes (95.1 nunca corrió: nació con la CI en
  pausa): con el celular mal escrito, el toque en la casilla de consentimiento saca el foco de Celular, su error
  aparece y empuja la casilla, y el toque cae fuera (igual con `tap`). El spec ahora sale del campo antes de marcar.
  **Queda para decidir:** a una persona le pasa lo mismo con el primer toque tras un dato mal escrito (en la casilla o
  en Enviar); se arreglaría reservando el alto del error o pintándolo tras el toque. *(Decidido y hecho: ver abajo.)*
- **La tarjeta "fuera" se atenúa de nuevo:** `.rv-tarjeta[data-estado="fuera"] .rv-cuerpo>*{opacity:.5}`.
- **`.rv-estado:empty`** ya no es `display: none`: queda como solo lector (1 px recortado, `position: absolute`), sin
  caja ni hueco en la grilla, y la región `role="status"` existe antes del primer "Guardando…". En Chromium: el negro de
  una tarjeta "fuera" pasa de 0,0,0 a 127,127,127, `getByRole('status')` la encuentra vacía y la tarjeta mide lo mismo
  vacía (106 px) y con texto (134 px). Tests de CSS en `publico/revision.test.js`.

**2026-11-30 · el primer toque tras un dato mal escrito (arreglo suelto).**
- **La causa, medida** (Playwright, pointer táctil, build de test contra la base de mentira): el foco sale del campo
  en el `mousedown` de un toque que ya terminó (`pointerdown` y `pointerup` van antes); el `focusout` pintaba ahí el
  error y lo de abajo bajaba **27 px** (la pregunta bajo Calle, **38 px**) antes del `mouseup`. El clic iba al ancestro
  común (`.fc-aprob`, `#fcForm`) y no marcaba ni enviaba. A 390 px con `origin/v5`: **9 de 16** primeros toques
  perdidos (Celular, Nombre o "Pasaje 7" en Calle → aprobación, consentimiento, talla o Enviar); con mouse a 1280, 6 de
  16. Comuna ya se salvaba (revisaba en un `setTimeout`) y un campo que quedó arriba de la pantalla también (el
  _scroll anchoring_ de Chrome compensa).
- **Decisión: pintarlo tras el toque**, no reservar el alto. Reservarlo abre un hueco vacío bajo cada uno de los ~10
  campos (un cambio de diseño de golpe) y un error de dos líneas a 320 px movería igual. Pintarlo tras el toque no mueve
  nada bajo el dedo (WCAG 2.5.x; también 3.2.1/3.2.2: nada cambia de lugar mientras se activa algo) y el aviso llega en
  el mismo instante en que se suelta. Vale para todo lo que sale al salir de un campo: los errores de Nombre, Comuna,
  Calle, Número, Depto, Referencia y Celular, y `#fc_calle_sug`.
- **Cómo:** `trasElToque` en `enganchar`, con oyentes en captura en el `document`: `pointerdown` abre el toque y lo del
  `focusout` queda pendiente; el `click` lo pinta en el acto (su blanco ya se fijó en el `mouseup`). Primero fue un
  `setTimeout` tras el clic y no alcanzó: tras un toque Chrome atrasa los timers mientras llegan otras entradas (el
  error de Nombre salía después del `fill` siguiente). `pointercancel` (desplazar) suelta en el acto y, tras `pointerup`
  sin clic, a los 600 ms (`SOLTAR_MS`). Con teclado no hay toque: el error sale con Tab, como antes. Sin cambios de CSS.
  `aria-describedby`, `aria-invalid` y "Revisa N datos" quedan iguales (el envío los sigue marcando todos).
- **Tests:** 5 nuevos en `src/publico/formulario.test.js` (3 en rojo antes del arreglo; los 2 que ya pasaban fijan que
  el teclado y `pointercancel` no esperan). 95.1 vuelve a marcar el consentimiento con un solo `tap` con el foco en un
  Celular mal escrito, sin el `blur` que se agregó como parche, y pide la casilla marcada y el error visible.
- **Verificación:** un script local de Playwright (16 casos: 4 datos mal escritos × 4 blancos, un solo toque cada uno)
  da 16 de 16 a 390 y 320 px táctil y a 1280 con mouse; con `origin/v5`, 9 y 6 perdidos. Los pasos de 95.1 hasta el
  resumen, contra la base de mentira: fallan en `toBeChecked` con `origin/v5` y pasan con el arreglo. Con teclado, Tab
  desde Celular pinta el error con `aria-invalid="true"` y Enter en Enviar da "Revisa 9 datos…" con el foco en Nombre.
- **Sin probar:** 95.1 entero no corrió (sin Docker: necesita el Supabase local); `npx playwright test --list` sin
  errores. Tampoco en un celular de verdad ni con VoiceOver o TalkBack.
