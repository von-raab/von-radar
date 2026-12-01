# S115 — Nombres, restos y la carga que no se ve

**Rama:** `s115-nombres-restos-y-carga` · **Base:** `orden-archivos` · **Requiere:** que `v5` con este doc ya esté en
`orden-archivos` · **Tamaño:** L · **Toca la base:** no

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** en el worktree, desde `origin/orden-archivos`:
> ```bash
> git fetch origin && git merge-base --is-ancestor origin/orden-archivos HEAD && echo "rama al día"
> git ls-tree -r --name-only origin/orden-archivos docs/slices | grep -q '^docs/slices/S115-' && echo "doc en la rama"
> git grep -q crearCampanaEnB origin/orden-archivos -- pruebas src || echo "YA HECHO"
> ```
> Si falta "rama al día" o "doc en la rama", o sale "YA HECHO", detente y reporta.
> Lee `CLAUDE.md`, `docs/PRD-v5-2.md` (§2.8, §2.9, §5.11 y §8), `docs/arquitectura/estilos-y-ui.md`,
> `docs/arquitectura/capas-y-arranque.md`, `docs/arquitectura/pruebas.md` (el puente y la revisión visual) y este
> archivo, y ejecuta el slice S115.
> Skills: `refactoring-patterns`, `clean-code`, `superpowers:test-driven-development`, `high-perf-browser`.

## Por qué
Quien llega lee nombres que mienten (la B de un diseño que ya es el único; `B` como nombre del benchmark), CSS que
nunca aplica, exports que nadie usa, dos archivos con el mismo nombre y el tema repartido en dos lugares (COD-4, 5, 7,
11, 12, 14, 15). Y el Radar tarda más de lo necesario por cosas que no se ven: comentarios en el CSS que bloquea el
primer pintado, `main.js` pedido tarde, las páginas públicas en cadena, una relectura justo después de la carga, un
peso de fuente de más y poses de Kal.AI grandes (CAR-1, 2, 3, 6, 8, 9). **Nada de esto cambia lo que se ve** (salvo,
quizás, CAR-8): por eso van juntos y el kit visual tiene que dar 0 pares distintos.

## Qué hacer
Un commit por hallazgo (el id en el mensaje), para que cada uno se pueda revisar y revertir solo.

### Nombres y restos
- **COD-4:** los ~20 nombres con B de la auditoría (`crearCampanaEnB` en los E2E, `#briefB`, `#fCiudadB`, `#pegarB`,
  `#fPersB`, `.brief-b`, `contactoBHTML/Texto/Valores`, `TUT_B`, `ponerEnMarchaB`, `cifrasB`, `ED_FUERA_B`, `statsB`,
  `pintarSelB`, `pintarFiltrosB`, `filtrosB`, `persB`, `avisoErB`), los ~28 comentarios "(B)" y `ROTULO_B` de los
  docs; `B` (el benchmark, `src/app/estado.js`) → `BENCH`. Cada nombre viejo a `VIEJOS` de
  `src/revisiones/un-solo-diseno.test.js`. Un nombre que usan los E2E por el puente se renombra en los dos lados
  (`node scripts/puente-libres.mjs`). `<html data-diseno="b">` y el prefijo `:root[data-diseno="b"]` **se quedan**.
- **COD-5:** las 72 declaraciones de `src/estilos/radar/` que `pantallas/` siempre pisa (menú Más, `.cmpdock`,
  `.miclave`, `.ptit`, `.aviso`, `.loader`…). El fondo blanco de impresión que nunca aplicó **no** se agrega.
- **COD-7:** `montarBotonTema()` pasa de `src/app/main.js` a `src/app/tema-y-barra.js`.
- **COD-11:** borrar `ordenarFavoritos` (`datos/favoritos.js`) y `TIPOS_NUM` (`ui/formato.js`), tras `grep`.
- **COD-12:** uno de los dos `reporte-final.css` (`src/estilos/` y `src/estilos/pantallas/`) cambia a un nombre que diga
  qué es (el de la página impresa o el de la pantalla); al día `src/estilos/app.css`, `hojas.js` y quien lo importe.
- **COD-14:** la `F` local de `src/vistas/duelo.js` → `fila`.
- **COD-15:** `sharp` a `devDependencies` (`package.json` y `npm install --package-lock-only`, sin instalar nada
  nuevo; después `npm ci`). Confirma que solo lo usan scripts de Node y que `npm run build` no lo necesita en Vercel.

### La carga que no se ve
- **CAR-1:** un plugin en `vite.config.js` (`generateBundle`) que borra los `/* … */` del CSS respetando strings y
  `url()`; `minify:false` se queda (decisión de la v5.1).
- **CAR-2:** `src/app/arranque.js` pide `import('./main.js')` al comienzo de `abrirConSesion`, sin esperar la carga;
  monta igual que hoy cuando llegan los datos. No importes `ui/` ni `vistas/` desde `arranque.js`.
- **CAR-3:** `publico.html` con `preconnect` a Supabase (la URL del build) y `src/publico/main.js` pide el trozo de la
  página en paralelo con el estado. **Sin** la RPC única (PRD v5.2 §6).
- **CAR-6:** `src/vistas/vivo.js` / `src/datos/vivo.js`: al suscribirse, si la carga terminó hace menos de 2 s, no se
  releen las siete tablas.
- **CAR-8:** `src/estilos/publico.css` con un solo peso de Barlow. Si los títulos se ven distintos en la revisión
  visual, déjalo como estaba y anótalo (PRD v5.2 §11).
- **CAR-9:** las 12 poses `src/ui/kal/*.webp` reexportadas a ~170 px de ancho con `sharp` (un comando de una vez; no
  un script nuevo). **No las leas con Read** (binarios: `CLAUDE.md`).

## Test primero
- `un-solo-diseno.test.js` con los nombres nuevos en `VIEJOS` (falla antes del renombre).
- Vitest de `scripts/`: el CSS de `dist/` no trae comentarios `/*` (salvo los que el plugin deba dejar, si hay);
  cada pose de `src/ui/kal/` pesa ≤ 40 KB; `sharp` está en `devDependencies`.
- Vitest de `src/app/arranque.js`: `import('./main.js')` se pide antes de que `cargarFilas` resuelva.
- Vitest de `vivo`: con la carga recién terminada no hay relectura; con más de 2 s, sí (reloj falso).
- Vitest de `src/publico/main.js`: el trozo y el estado se piden en paralelo.

## Cómo verificar
- La lista de "Antes de empujar" de `CLAUDE.md`, con `node scripts/puente-libres.mjs` y `npx playwright test --list`
  sin errores.
- `npm run revision-visual -- origin/orden-archivos --detalle` y con `--anchos 320,390,768,1280`: **0 pares
  distintos**, salvo CAR-8 y CAR-9 si se notan (explica cada par). Sin desbordes, claro y oscuro.
- `du -sh dist/assets/*.css` antes y después (anótalo).

## Para no pisarse
S117 corre **después** (renombra cosas en los mismos archivos de campañas, creadores y la ficha). S116 corre en
paralelo: comparten `src/vistas/vivo.test.js` (aquí CAR-6, allá el reloj falso de COD-2) y `src/revisiones/`; funciones
y tests distintos, el rebase los junta. S114 corre en paralelo: si un doc de `docs/arquitectura/` nombra algo que
renombras, al día en el mismo commit.

## Criterios de aceptación
- [ ] 0 nombres de COD-4 en `src/` y `pruebas/`; `B` se llama `BENCH`; el test los vigila.
- [ ] Sin las 72 declaraciones muertas, sin exports sin uso, un solo `reporte-final.css` por nombre, el tema en un
      archivo, `sharp` en `devDependencies`.
- [ ] CSS sin comentarios, `main.js` pedido antes, públicas en paralelo y con `preconnect`, sin relectura inmediata,
      poses ≤ 40 KB.
- [ ] Kit visual sin pares distintos no explicados.
- [ ] La evidencia de HECHO: `git grep crearCampanaEnB origin/orden-archivos -- pruebas src` no encuentra nada.

## Notas de ejecución

**2026-12-01 (agente, rama `s115` desde `origin/orden-archivos`, empujado directo a `orden-archivos`).**

- **Paso 0:** "rama al día" y "doc en la rama"; sin "YA HECHO". Un commit por hallazgo, más uno por los README de S114
  que nombraban lo renombrado. Rebase sobre S114 (`d45fdd0`) a mitad de camino: `scripts/README.md` pide una fila por
  script (`docs-enlaces.test.js`), así que `css-sin-comentarios.js` y `archivos-del-radar.js` van en la fila del build.
- **COD-4.** `crearCampanaEnB` → `crearCampanaPorPantalla` (16 E2E y `radar.mjs`), `#briefB` → `#briefCampana` (sin
  `.brief-b`, que no usaba nadie), `#pegarB` → `#pegarLista`, `#fCiudadB`/`#fPersB` → `#fCiudad`/`#fPers`,
  `contactoB*` → `contactoHTML`/`contactoTexto`/`contactoValores`, `TUT_B` → `TUTORIAL`, `ponerEnMarchaB` →
  `crearYPonerEnMarcha` (`ponerEnMarcha` ya existía: es el "Armando tu campaña…"), `cifrasB` → `cifrasTarjeta` (lista)
  y `cifrasFicha`, `ED_FUERA_B` → `ED_NO_MUESTRA`, `statsB` → `medidasCarta`, `pintarSelB` → `pintarElegidos`,
  `pintarFiltrosB` → `pintarCiudadYPers`, `filtrosB` → `filtrosInvitados`, `persB`/`.persb` → `persFicha`/`.persficha`,
  `avisoErB` → `avisoEr`; `B` → `BENCH` en `estado.js` y sus 9 importadores (y los mocks de 3 tests). Los "(B)",
  "(S34, B)", "(B, admin)" de comentarios y títulos de tests, fuera. `ROTULO_B` ya no existía en el código: salió de
  `creadores-y-scouting.md`. `un-solo-diseno.test.js`: los nombres a `VIEJOS`, un test de los "(B)" (salvo el de
  `tema-y-barra.test.js`, que habla del selector A | B) y otro de `BENCH`. Puente: 133 → 132 nombres (ver COD-7).
- **COD-5.** Las 72 se encontraron con postcss (mismo selector bajo `:root[data-diseno="b"]` en `pantallas/`, la misma
  propiedad o un shorthand que la cubre, sin `@media` que la limite y sin `!important` que la salve) y se borraron con
  un script de una vez (fuera del repo). `src/estilos/radar-sin-pisar.test.js` repite la búsqueda con un lector mínimo
  de CSS (sin dependencias nuevas): daba 72 antes, 0 después.
- **COD-7.** `montarBotonTema({alCambiar})` en `tema-y-barra.js`: lee `radar_tema` sin `store` (el archivo es una de
  las excepciones), pinta `#temaVal` y devuelve `fijarTema`. Los E2E de `tema-oscuro.spec.mjs` usaban `TEMA` y
  `pintarTema` por el puente: ahora `fijarTema(t)`, que `main.js` declara (`const fijarTema = montarBotonTema(…)`). No
  sirvió importarlo: `tema-y-barra.js` vive en el trozo de la entrada y Rolldown no lleva al de `main` un import que
  solo nombra la línea `void` (puente-libres lo atrapó).
- **COD-11, COD-14, COD-15.** `ordenarFavoritos` y `TIPOS_NUM` solo los usaban sus tests. `sharp`: lo importan
  `importador/fotos-lefty.js`, `importador/prueba-ci-fotos.mjs` y `scripts/revision-visual/comparar.mjs` (más tests);
  ni `src/` ni el build. `npm install --package-lock-only` solo cambió las marcas `dev` (ninguna versión); `npm ci`
  después. Vercel corre `npm ci` con las devDependencies, como la CI.
- **COD-12.** Se quedó con el nombre el documento compartido (`estilos/reporte-final.css`); el del Radar pasó a
  `pantallas/reporte-final-radar.css` (paralelo a `publico-reporte.css`). `hojas.test.js`: ninguna hoja repite nombre.
- **CAR-1.** `scripts/css-sin-comentarios.js`: un recorrido carácter a carácter que salta strings (con escapes) y
  `url()` sin comillas y, entre dos nombres, deja `/**/`. Aplicado a los 11 `.css` del build de antes, da lo mismo que
  borrar los comentarios del AST de postcss. Corre en `generateBundle`, después de los hashes: un `.css` no cambia de
  nombre por perder sus comentarios, pero el contenido de cada nombre sigue siendo el mismo CSS. En los dos modos.
- **CAR-2, distinto de lo escrito.** `import('./main.js')` al comienzo de `abrirConSesion` **ejecutaría** `main.js`
  antes de los datos: `estado.js` hace `D = datosCargados()` al cargarse y `main.js` monta todo arriba del archivo
  (falla con "El Radar se armó antes de cargar los datos"). Un `await` de primer nivel en `estado.js` dejaría correr
  antes a los módulos que no dependen de él, con la página a medias. Así que se pide sin ejecutar: `precargarRadar()`
  (`app/precarga-radar.js`, sin imports) agrega un `modulepreload` por archivo y `abrirRadar` importa igual que antes.
  La lista la escribe el plugin `archivos-del-radar` (main y lo que importa, sin lo que ya trae la entrada): son los
  mismos archivos que `__vite__mapDeps` del `import('./main.js')`, y el helper de Vite ve los `<link>` y no los pide de
  nuevo. `src/app/arranque.test.js` (página de mentira, capa de datos con mocks) revisa el orden: la precarga, después
  `cargarFilas`, y `main.js` recién tras `fijarDatos`.
- **CAR-3.** El `import()` de la página se pide con la RPC del estado; si falla, la falla queda en la promesa y se usa
  solo con un estado válido (test: un trozo que no llega con un enlace vencido no deja rechazos sueltos). `preconnect`
  con `%VITE_SUPABASE_URL%`, que `conPreconexion` (vite.config.js) cambia por el origen o quita si no hay URL http(s)
  (sin `.env`, `build:test` lo quita). En la medición local el `preconnect` no se nota (el throttling de CDP suma
  latencia por pedido, no por conexión): lo medido es el paralelo.
- **CAR-6.** `marcarCargaCompleta`/`msDesdeLaCarga` en `datos/memoria.js`; `arranque.js` marca al terminar la carga
  normal y la de detrás de la copia. `alVolver({primera})` no relee si `primera` y < 2 s; tras un corte, siempre. Los
  tests nuevos van al final de `vivo.test.js` y usan el reloj falso que S116 puso en todo el archivo (`setSystemTime`).
- **CAR-8, no se hizo.** Con un solo peso (700 → 600 en `.pub-marca`, el avatar de la lista y el de la revisión) el
  kit dio 8 pares distintos en `publico-form` y `publico-lista` (390 y 1280, claro y oscuro): la marca "Von Raab" (~650
  px) y las iniciales de cada creador (~110 px). Se dejó como estaba (PRD v5.2 §11: lo decide el dueño).
- **CAR-9.** Un comando de `node -e` con sharp (`resize({width:170})`, webp calidad 90, alpha 100), sin script nuevo;
  `scripts/poses-kal.test.js` (≤ 40 KB, 168–180 px, alpha). Comparadas lado a lado a 168 px (una imagen hecha con sharp
  en la carpeta temporal, no las poses con Read), se ven iguales. El kit no abre Kal.AI.
