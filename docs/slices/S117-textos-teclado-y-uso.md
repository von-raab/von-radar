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
