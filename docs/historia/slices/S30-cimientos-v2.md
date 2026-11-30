# S30 — Cimientos de la v2: esB(), re-pintar al cambiar A/B y la versión

**Ola 1 · P0 · Rama:** `s30-cimientos-v2` · **Requiere:** PR #35 mergeado en `main`

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S30`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-opcion-b.md` y `docs/historia/slices/S30-*.md`, y ejecuta el slice S30. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
Hasta ahora B era solo CSS. Los pedidos del equipo (Home personal, alertas, campaña tipo Lefty) necesitan que el JS pinte distinto en B, sin tocar A.

## Qué hacer
1. `src/ui/version.js`: `export const VERSION = '1.0'` y `export const esB = () => document.documentElement.dataset.diseno === 'b'`.
2. `src/diseno.js`: al aplicar una versión, despachar `document.dispatchEvent(new CustomEvent('radar:diseno', {detail: d}))`.
3. `src/main.js`: escuchar `radar:diseno` y volver a pintar la vista visible con el mismo `irA(vistaActual)` (guardar la vista actual en `irA`); si la ficha está abierta, volver a abrirla con el mismo creador. Mantener el scroll.
4. Documentar en `CLAUDE.md` (sección de la prueba A/B) cómo se agrega algo solo para B.

## Criterios de aceptación
- [ ] Unit test de `esB()` y `VERSION`.
- [ ] E2E: con la vista Campañas abierta, cambiar a B y de vuelta a A no da errores de consola y la vista sigue visible.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/historia/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- `src/ui/version.js` es la evidencia de que este slice está HECHO (`scripts/prerrequisitos.sh`).
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Bajo: archivos nuevos y unas líneas en `main.js`/`diseno.js`.
