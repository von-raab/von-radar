# S34 — Creadores v2: filtro de seguidores, botones, armar campaña y la plantilla

**Ola 2 · P1 · Rama:** `s34-creadores-v2` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S34`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S34-*.md`, y ejecuta el slice S34. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
Buscar creadores es lo más usado. El equipo pidió filtrar por seguidores, quitar etiquetas que no usa y armar una campaña desde la búsqueda.

## Qué hacer
1. **Filtro de seguidores**: rango desde/hasta con atajos Nano/Micro/Macro/Celebrity (cortes de `tramoDe`), junto a los filtros actuales.
2. En B se **quitan las etiquetas** "Ya trabajó con nosotros", "Nunca activado" y "Listos para despachar".
3. **"+ Agregar creador"** pasa a ser el botón principal (más grande); "Comparar" queda secundario.
4. **Armar campaña desde la búsqueda**: botón "Crear campaña" → modo selección (cada plantilla con un check); barra fija "N elegidos · Crear campaña" que lleva a Crear campaña con ellos ya invitados (reusar `SEL` de `campanas.js`).
5. **Plantilla** (B): Eng/100 y Eng/1000 (§5 del PRD), likes y comentarios promedio de las últimas 5 piezas con nosotros (`piezas`), y sin "Publicaciones". Cálculo puro en `src/calculo/` con unit tests.

## Criterios de aceptación
- [ ] Unit tests: Eng/100, Eng/1000 y promedio de las últimas 5 piezas (con 0, 3 y 8 piezas).
- [ ] E2E (B): el rango 10.000–100.000 deja solo cuentas en ese rango; las 3 etiquetas no están; marcar 3 creadores y "Crear campaña" abre Crear campaña con 3 invitados.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s34-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Medio con S35 (`carta` y `creadores.css`): S35 va después.

## Notas de ejecución

- Base: `s30-cimientos-v2` (los PR #35 y #38 aún no estaban en `main`); el PR apunta a `diseno-b`.
- Lo puro quedó en `src/calculo/plantilla.js` (`engPor100`, `engPor1000`, `ultimasPiezas`, `promedioUltimas`) y
  `rangoTramo` en `calculo/personas.js`, con sus unit tests (0, 3 y 8 piezas). Las piezas llegan en `p.top_posts`
  (tabla `piezas`, `datos/adaptador.js`); `fundirPersonas` deja hasta 8 por persona, y de esas se toman las 5 más
  nuevas por fecha.
- Eng/100 sin likes ni comentarios medidos (ficha de scouting) sale del engagement declarado (ER × 100), que es la
  misma razón; lleva el asterisco de A cuando está sobre el tope de confiabilidad.
- Las etiquetas se pintan desde `render()` (`pintarTags`) y solo se reescriben si cambió la versión A/B; al pasar a B
  con un flag activo, el flag se suelta. Si se cambia A ↔ B con otra vista a la vista, Creadores se repinta igual
  (listener propio de `radar:diseno`), para que al entrar ya sea la versión elegida.
- "Buscar" deja de ser amarillo en B: el amarillo lleno de la pantalla pasa a "+ Agregar creador" (Enter en la
  caja busca igual).
- La plantilla (carta) no mostraba "Publicaciones"; ese dato sigue en la ficha (`ficha.js`, S35): quitarlo en B
  deja una celda vacía en el `stgrid`, así que se dejó para S35, que rediseña la ficha.
- El rango de seguidores vive en `F` (`segDesde`/`segHasta`, null = sin tope) y `filtrar()` lo aplica en las dos
  versiones; solo B tiene los controles, así que A no cambia.
