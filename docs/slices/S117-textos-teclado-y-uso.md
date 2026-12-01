# S117 — Textos, teclado y uso: lo que queda de la auditoría

**Rama:** `s117-textos-teclado-y-uso` · **Base:** `orden-archivos` · **Requiere:** S113 ya en `orden-archivos` (con
el merge de `v5`) y S115 · **Tamaño:** L · **Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/orden-archivos`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/orden-archivos HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/orden-archivos docs/slices | grep -q '^docs/slices/S117-' && echo "doc en la rama"
> git ls-tree -r --name-only origin/orden-archivos pruebas | grep -q '^pruebas/s113-' && echo "S113 hecho"
> git grep -q crearCampanaEnB origin/orden-archivos -- pruebas src || echo "S115 hecho"
> git ls-tree -r --name-only origin/orden-archivos pruebas | grep -q '^pruebas/s117-' && echo "YA HECHO"
> ```
> Si falta alguna de las cuatro primeras, o sale "YA HECHO", detente y reporta.
> Lee `CLAUDE.md`, `docs/PRD-v5-2.md` (§2.7, §2.9, §5.11 y §8), la tabla "UX/UI y accesibilidad" y "Bugs" de
> `docs/auditoria-2026-12-01.md`, `docs/arquitectura/estilos-y-ui.md`, `docs/arquitectura/creadores-y-scouting.md`,
> `docs/arquitectura/campanas.md`, `docs/historia/slices/S107-teclado-y-contraste.md`,
> `docs/slices/S113-errores-a-la-vista.md` y este archivo, y ejecuta el slice S117.
> Skills: `superpowers:test-driven-development`, `ux-heuristics`, `design:accessibility-review`, `design:ux-copy`.

## Por qué
Lo que queda de la auditoría de uso: cosas que a alguien con teclado, lector de pantalla o celular le cuestan
(UX-3 a UX-11), textos que dicen lo mismo con dos palabras o que ya no son verdad (UX-12 a UX-17), la validación del
brief duplicada y distinta (COD-6), y dos fallas chicas del lote y de responsables (BUG-5, BUG-6). Ninguna deja a
nadie sin trabajar; juntas hacen que el Radar parezca menos cuidado de lo que es. Va después de S115 (renombra en los
mismos archivos) y de S113 (UX-3 toca el mismo bloque `.hcta` que UX-1).

## Qué hacer
Un commit por hallazgo (el id en el mensaje). Lugares de la auditoría, con las rutas de `orden-archivos`:

### Teclado, lector y celular
- **UX-3:** a 1280×860, "Vista lista", tu menú, el "?" y Kal.AI a la vista: "Vista lista" a la fila de Comparar /
  Crear campaña y el pie de la barra lateral sticky (`.hcta`, en `src/estilos/radar/base-home-y-barra.css` y
  `pantallas/base-*.css`, sin romper la franja de S113).
- **UX-4:** `#cmpdock` sin `.on` con `visibility:hidden` o `inert` (no recibe el foco).
- **UX-5 y UX-6** (`src/vistas/lote.js`): tras "Agregar los N", el foco vuelve al botón o a `.lotemsg`; al deshacer, se
  limpia el mensaje del lote.
- **UX-7** (`src/vistas/creadores/busqueda.js`): en el celular, Buscar lleva a los resultados (`scrollIntoView`) y
  cierra el teclado.
- **UX-8** (`src/vistas/ficha.js`): bajo 700 px, sin la tarjeta repetida antes del nombre y con saltos a Contacto e
  Historial.
- **UX-9** (`src/vistas/creadores/resultados.js`): la tarjeta de creador pasa de `role="button"` con enlaces adentro a
  `<article>` con un enlace estirado al nombre; el resto de los enlaces siguen funcionando.
- **UX-10:** `aria-label` con a quién o qué en los botones de un símbolo ("+", "✕", "?") de `campanas/invitados.js`,
  `home.js` y `estadistica/pantalla.js`.
- **UX-11** (`src/vistas/recordatorios.js`): separador entre la opción y su hora ("1 hora · hoy 13:00").

### Textos (una palabra por concepto)
- **UX-12** (`home.js`): el pie del Home ya no dice que las flechas son una demostración.
- **UX-13:** el estado de una campaña con la palabra de `src/calculo/campanas.js` en la lista
  (`campanas/lista.js`), el Home y el manual; "1 pool", no "1 pools".
- **UX-14:** `fechaTxt` en las fechas de `campanas/lista.js`, el Home y Noticias.
- **UX-15** (`creadores/resultados.js`): el globo de "Likes collab" sin el prefijo roto.
- **UX-16** (`campanas/crear.js`): "Crear campaña" sin creadores avisa (`role="alert"`) y lleva al paso 2.
- **UX-17** (`ficha.js`): el id interno de Lefty sale de la cabecera y va a "Más datos".
- **COD-6** (`campanas/brief.js` `guardarEdicion`, `campanas/crear.js` `crearCampana`): un solo `leerBrief()`; el
  nombre vacío no se acepta ni al crear ni al editar (`avisarCampo`).

### BUG-5 y BUG-6
- **BUG-5** (`src/vistas/campana-lote.js` `devolverLote`): si el Deshacer de "Quitar" en lote falla a medias, deja una
  entrada nueva con los que no volvieron (o la falla en la barra con Reintentar); no gasta la entrada en silencio.
- **BUG-6** (`src/vistas/responsables.js` `respQuitar`): un `Set` de ids en curso, como `QUITANDO`: el doble clic no
  deja un error falso de permisos.

## Test primero
- E2E `pruebas/s117-textos-teclado-y-uso.spec.mjs` (evidencia de HECHO; lo corre la CI): a 1280×860 "Vista lista" y el
  pie de la barra se ven sin desplazarse (UX-3); la barra de comparar escondida no recibe el foco (UX-4); tras "Agregar
  los N" el foco no queda en el body y al deshacer el mensaje se limpia (UX-5, UX-6); a 390 px, Buscar deja los
  resultados a la vista (UX-7); la tarjeta de creador es un `article` con un enlace con nombre (UX-9).
- Vitest: el estado de una campaña dice lo mismo en la lista y en el Home (UX-13); `leerBrief()` rechaza el nombre
  vacío al crear y al editar (COD-6); BUG-5 con una falla de red a medio lote; BUG-6 con doble clic.
- `src/revisiones/accesibilidad.test.js` (o uno nuevo ahí): ningún botón de un solo símbolo sin `aria-label` (UX-10).

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md`; `npx playwright test --list` sin errores.
- `npm run revision-visual -- origin/orden-archivos --detalle --anchos 390,1280,1440`: **explica cada par que cambie**
  (UX-3, UX-8, UX-9, UX-11, UX-13, UX-14 y UX-17 se ven distintos a propósito; nada más). Sin desbordes a 390 px ni
  montados nuevos, claro y oscuro.

## Docs
El manual en el mismo commit de cada cambio que se ve (estados de campaña, la ficha en el celular, "Más datos", el
aviso de "Crear campaña"); `docs/arquitectura/estilos-y-ui.md` (UX-3, UX-4), `creadores-y-scouting.md` (UX-9) y
`campanas.md` (COD-6, BUG-5).

## Criterios de aceptación
- [ ] UX-3 a UX-11 resueltos con su test; nada que reciba el foco sin verse.
- [ ] Cada estado de campaña y cada fecha dice lo mismo en todas las pantallas; los textos de UX-12, UX-15 a UX-17 al
      día; el brief se valida en un solo lugar.
- [ ] BUG-5 y BUG-6 con su test.
- [ ] Kit visual: solo los pares esperados, explicados.
- [ ] La evidencia de HECHO es `pruebas/s117-*.spec.mjs` en `origin/orden-archivos`.

## Notas de ejecución

**2026-12-01 (agente, rama `s117` desde `origin/orden-archivos`, empujado directo a `orden-archivos`).**

- **Paso 0:** "rama al día", "doc en la rama" y "S113 hecho"; el de S115 no imprimió porque `git grep crearCampanaEnB`
  encuentra el nombre en `src/revisiones/un-solo-diseno.test.js`, el test que vigila que no vuelva (S115 sí está:
  `d873bff`). Sin "YA HECHO". Un commit por hallazgo o grupo chico; test primero en cada uno.
- **UX-10:** `aria-label` con a quién o qué en "+", "✕", "−" y los "?" (`role="button"`) de `invitados.js`, `home.js`,
  `estadistica/pantalla.js`, `scouting/lista.js` e `index.html`. El test de `revisiones/accesibilidad.test.js` recorre
  `index.html` y todo el JS de `src/` (un solo test con la lista de los que faltan).
- **UX-11:** " · " en un span solo para lectores (`.rec-sr`); en la pantalla no cambia nada (la hora ya va a la
  derecha). `opcionesHTML` se exporta para su test.
- **UX-12, UX-13, UX-14 (decisión):** cada campaña lleva la palabra de `calculo/campanas.js` (`ESTADO_LBL`:
  Borrador, En curso, Terminada, Cerrada y "Pool de scouting"), en la lista, el Home, su vista y el calendario. Los
  **grupos** (los filtros, la cuenta de arriba y los KPI del Home) no podían seguir siendo "Activas/Finalizadas", casi
  sinónimos de "En curso/Terminada", ni pasar a "En curso" (traen también los Borradores): se llaman **"Sin terminar"
  y "Terminadas"** (`KPIS_LBL`, `FILTROS_LISTA`, `resumenLista`). Los valores de los filtros (`activa`, `fin`) y
  `estadoCamp` no cambian. "1 pool". Las fechas, con `fechaTxt` ("1 de noviembre al 30 de noviembre") en la lista,
  "Tus campañas", "Seguir donde quedaste" y las noticias; `fechaComoISO` (nuevo en `calculo/fechas.js`, con su test y
  en la lista de `una-sola-hora-de-chile.test.js`) lee las noticias guardadas como "30-11-2026"; las nuevas guardan
  AAAA-MM-DD. "Equipo" (vista de admin) sigue diciendo "Campañas activas": no estaba en el alcance (lista, Home y
  manual). E2E al día: `s75-remates` (los KPI) y `cerrar-campana` (en "Terminadas", dice "Cerrada").
- **UX-9 (decisión):** `<article aria-label="Plantilla de @x">` sin `role` ni `tabindex`, con el nombre como **botón**
  (`.carta-abrir`), no un enlace estirado: abre un diálogo (la ficha), no navega, y el clic en el resto de la tarjeta
  ya lo da su `data-accion` sin capa encima de las redes, el ⇄ y la casilla. Se fue el `keydown` de `ficha.js` que
  abría la ficha con Enter en cualquier parte de una `.carta` (también sobre el enlace de una red). En la ficha, la
  carta va sin acción. `acciones-teclado.test.js` acepta una acción calculada si el botón de adentro trae la misma
  expresión. E2E `s83` enfoca `.carta-abrir`.
- **UX-15:** sin piezas, "Sin piezas con nosotros todavía".
- **UX-8 y UX-17:** bajo 700 px la plantilla (`.fcartaw`) no sale y debajo del nombre van "Contacto" e "Historial"
  (`saltosFicha`, 44 px). "MetaId …" sale de la cabecera (`subFicha`) y es la última fila de "Más datos" ("Id de
  Lefty"), fuera de lo que se copia. Con la fila de contacto cargando o con error no se ve (sale con "Más datos").
- **COD-6 y UX-16:** `leerBrief()` en `campanas/brief.js` para crear y editar; el nombre vacío no se acepta en
  ninguno (al crear pasaba a "Campaña sin nombre"). `avisarBrief` pasa por `avisarCampo` (`ui/aviso-campo.js`, el del
  editor: suma `aria-describedby`); el ayudante del brief se llama `avisarDelBrief`. `crearCampana` revisa primero el
  brief y después los invitados: sin ninguno, `#invitarAviso` (`role="alert"`) arriba del paso 2 y el foco en "Pega
  una lista de cuentas". Se fue `fechasBrief` (sin uso).
- **BUG-5:** `devolverLote` ya no corta en la primera falla: sigue y los que fallaron por la red quedan en una entrada
  nueva de Deshacer con su aviso ("1 sigue fuera de la campaña: falló la conexión"); la nota del Deshacer lo dice. Si
  no vuelve ninguno, el error va al indicador y la entrada nueva los trae a todos (antes, la primera falla de red
  gastaba la entrada). Test con la red cortada para uno de tres y para todos.
- **BUG-6:** `QUITANDO_RESP` (un `Set` de ids en curso) en `respQuitar`. Test: la base de mentira contesta "sin
  permiso" a un segundo borrado; un solo borrado y ningún error.
- **UX-3:** desde 1100 px el pie de la barra (`header .hcta`) es `sticky;bottom:0` con el fondo de la barra (la barra
  pasa su `padding-bottom` al pie); con la barra plegada también. "Vista lista" deja el pie y la fila de arriba del
  celular y va en `.rbar` de Creadores, junto a Crear campaña, con su texto y el mismo alto (34 px). Se fueron el
  cuadrado con dibujo del celular, sus reglas `pointer:coarse` y `forced-colors` y la que sacaba la sesión de la fila a
  320 px con el dedo (sin "Vista lista" caben: 240 px en 288). `celular-desborde.test.js`, al día.
- **UX-4:** `visibility:hidden` en `.cmpdock` sin `.on` (con `visibility 0s .22s` al irse), y si se esconde con el foco
  adentro vuelve a "Comparar". **UX-5 y UX-6:** `devolverFoco` en `correr` (`lote.js`): donde estaba, el botón del
  panel o `.lotemsg` (`tabindex="-1"`); al deshacer, el mensaje se limpia si sigue diciendo lo deshecho.
  **UX-7:** bajo 700 px, Buscar y Enter llevan a `#rtit` (`tabindex="-1"`) justo bajo la barra sticky (con
  `scrollIntoView` quedaba tapado por ella: se calcula con el alto de la barra) y el foco va ahí: el teclado se cierra.
- **Lo que dejó S113:** con una capa abierta, `#guardadoVivo` (`role="status"` solo para lectores, hijo del body,
  libre por su rol) repite el estado del guardado mientras la barra está `inert`; sin capa queda vacío. Test en
  `ui/guardado.test.js`.
- **Comprobado en Chromium** (build de test y la base de mentira de la revisión visual, Chromium 1254 enlazado desde
  `PLAYWRIGHT_BROWSERS_PATH` a una carpeta temporal; no se instaló nada): a 1280×860 y 1440×900, "Vista lista", tu
  menú, el "?" y Kal.AI dentro de la pantalla y "Vista lista" en la fila de Crear campaña (con la barra plegada a
  1280×700, también el pie); 120 Tabs por Creadores sin entrar nunca a `#cmpdock`, que con un creador marcado se ve y
  se usa y con "Limpiar" (Enter) se esconde con el foco en "Comparar"; "Agregar los 2" con Enter deja el foco en el
  botón "Agregar a campaña…" de la barra (no en el body) y Deshacer (botón de la barra) deja `.lotemsg` vacío; a
  390×844 con el dedo, Buscar y Enter dejan "Resultados" a 77 px de arriba con el foco ahí y la primera tarjeta a la
  vista; la ficha a 390 empieza por el nombre (y = 64), sin la plantilla, "Contacto" (44 px) deja el foco en su
  título dentro de la pantalla y "Más datos" trae "Id de Lefty"; la plantilla es `ARTICLE` sin rol ni tabindex, su
  botón "Abrir la plantilla de …" abre la ficha con Enter y al cerrarla el foco vuelve a él, y el clic en sus cifras
  también la abre; "Crear campaña" sin creadores: el aviso a la vista y el foco en `#pegaIn`; sin nombre, "Escribe el
  nombre de la campaña." con el foco en el nombre; con la ficha abierta y la red cortada para el favorito, la barra
  `inert` y `#guardadoVivo` con "Sin conexión: no se guardó el favorito…". Consola sin errores (salvo el de la red
  cortada a propósito).
- **E2E** `pruebas/s117-textos-teclado-y-uso.spec.mjs` (117.1 a 117.7: UX-3, UX-4, UX-5/6, UX-9, UX-16, UX-7 y UX-8).
  No corrió: sin Docker ni CI; `npx playwright test --list` sin errores y sus pasos, uno por uno, contra la base de
  mentira (arriba).
- **Revisión visual** (Chromium 1254 enlazado como el 1248 que pide Playwright 1.64.1, como S110 y S113).
  `origin/orden-archivos HEAD --detalle`: **80 pares, 34 iguales, 46 distintos**. El barrido `--anchos
  320,390,768,1280 --temas claro,oscuro --detalle`: **160 pares, 94 iguales, 66 distintos**. Ni desbordes ni montados
  (tampoco en 320 y 768), antes ni después; la consola, los mismos 6 (y 8) avisos de la base de mentira antes y
  después. Las capturas, miradas una por una. Cada distinto es buscado:
  - **Todas las vistas del Radar a 1280** (36 pares en el barrido, en claro y oscuro): UX-3, el pie de la barra queda
    pegado abajo (Kal.AI, "Atajos y ayuda" y la sesión entre y = 709 y 859) y lo de arriba ("Ajustes y fórmulas",
    Favoritos) pasa por detrás. Antes, a 860 px de alto, el pie quedaba cortado.
  - **Creadores y `guardado-error`** (1280, 768, 390, 320): UX-3, "Vista lista" aparece en la fila de Comparar y Crear
    campaña y se va de la fila de arriba del celular; a 320 baja a su propia fila (la página crece 44 px y todo lo de
    abajo se corre, por eso 1,09 M pixeles). En `guardado-error` a 1280 el pie muestra el error con Reintentar (antes
    bajo el pliegue); su texto sale cortado con "…" como antes (el entero, en la franja de arriba y en el `title`).
  - **La ficha**: a 1280 y 768, UX-17 (sin "MetaId …" bajo el nombre; a 768 era su propia línea y todo sube 20 px);
    a 390 y 320, UX-8 (sin la plantilla, con "Contacto" e "Historial" bajo el nombre; todo sube).
  - **Campañas** (todos los anchos): UX-13 y UX-14, los chips "Terminada", "En curso", "Pool de scouting", la cuenta
    "1 sin terminar · 1 terminada · 1 pool", los filtros "Sin terminar" y "Terminadas", las fechas con `fechaTxt` y el
    pie nuevo (más largo: la página crece 21 a 41 px).
  - **El Home** (todos los anchos): UX-13 (KPI "Campañas sin terminar" y "Campañas terminadas"; a 320 el rótulo baja de
    línea, como "Ya trabajaron con nosotros"), UX-14 ("5 de noviembre al 10 de diciembre", "guardada el 18 de
    noviembre", la noticia "1 de octubre") y UX-12 (el pie, más corto: la página baja 20 px a 1280 y 390).
  - Lo demás no se ve en las capturas (UX-4, UX-5, UX-6, UX-7, UX-9 y UX-11 son de foco, nombres y teclado; UX-16, de
    un clic): se comprobó en Chromium (arriba).
- **Antes de empujar:** `npm run lint`, `npm run typecheck`, `npx vitest run` (5010 pasan, 2 saltados), los dos builds,
  `chequeo-datos.js`, `puente-libres.mjs` y `npx playwright test --list` (563 tests en 118 archivos), en verde. No
  toca `supabase/` ni la base.
- **No confirmado:** los E2E (el nuevo y los que se tocaron: `s75-remates`, `cerrar-campana`, `s83`) con el Supabase
  de verdad; un lector de pantalla real (VoiceOver/NVDA) para el `<article>`, los `aria-label`, `#guardadoVivo` y los
  avisos `role="alert"`; el teclado de un celular de verdad (que Buscar lo cierre). "Equipo" sigue diciendo "Campañas
  activas" (fuera del alcance del slice). En el pie de la barra de escritorio el error del guardado se corta con "…"
  (ya era así; el texto entero está en la franja de S113).
