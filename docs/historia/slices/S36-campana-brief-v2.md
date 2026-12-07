# S36 — Crear campaña v2: el brief

**Ola 2 · P1 · Rama:** `s36-campana-brief-v2` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S36`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S36-*.md`, y ejecuta el slice S36. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
El brief tiene que recoger la campaña completa (plataformas, formatos, fechas, keywords) y ser cómodo de llenar.

## Qué hacer
1. `src/ui/combobox.js`: desplegable **buscable** reutilizable (teclado, accesible). Reemplaza en B los selects largos de Crear campaña.
2. **Plataformas** (antes "Red"): chips multi-selección Instagram, TikTok, YouTube, X.
3. **Formato de publicaciones**: multi-selección (Reel, Post, Carrusel, Story, Video TikTok, Live, Short).
4. **Fecha de inicio y de término** (obligatorias, término ≥ inicio) en `campanas.desde/hasta`.
5. **Keywords**: chips; se crean escribiendo y se sugieren las ya usadas en otras campañas.
6. En B se ven **todos los nombres** de las sugerencias, sin cortar.
7. Todo se guarda en `campanas.extra` (`plataformas`, `formatos`, `keywords`) y sale en el brief copiable.

## Criterios de aceptación
- [ ] Unit tests del combobox (filtrar, teclado) y de la validación de fechas.
- [ ] E2E (B): crear una campaña sintética con 2 plataformas, 2 formatos, fechas y 3 keywords; al reabrirla está todo.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s36-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Alto con S37 y S38 (mismo `campanas.js`): van después, en ese orden.

## Notas de ejecución

- Base: `s30-cimientos-v2` (PR a `diseno-b`), porque S30 aún no estaba en `main` al ejecutar.
- El estado del brief de B vive en `BRIEF` (`vistas/campanas.js`), no en el DOM: `pintarBrief()` (la llama
  `pintarSug`, que corre al entrar a la vista y con cada filtro) arma chips y desplegables una vez por versión
  y los rearma al cambiar A ↔ B con lo mismo. Las fechas quedan en `#cDesde/#cHasta` (hidden en A).
- En A el brief no cambia: `redesBrief()` lee el select "Red", las fechas son hoy y hoy + 30, y nada va a `extra`.
  En B el inicio parte en hoy y el término lo pone el equipo; hace falta al menos una plataforma.
- `proyectar` de `calculo/proyeccion.js` acepta `redes[]` además de `red` (varias plataformas a la vez).
- El combobox reemplaza en B el select de ciudad (con todas las ciudades, no solo las 12 del select) y es el campo
  de keywords (`libre: true`). S37 puede reusarlo para sus filtros. Su CSS está en `b/campanas.css` mientras solo
  lo use Campañas.
- Decisión abierta: las keywords se guardan en minúsculas (así "Skincare" y "skincare" son la misma).
