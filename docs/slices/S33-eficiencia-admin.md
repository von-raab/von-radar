# S33 — Pestaña Eficiencia para el administrador

**Ola 2 · P2 · Rama:** `s33-eficiencia-admin` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S33`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/PRD-v2-opcion-b.md` y `docs/slices/S33-*.md`, y ejecuta el slice S33. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
El administrador quiere ver la eficiencia del equipo y cuánto se ha cargado o scrapeado y con qué recursos.

## Qué hacer
1. Migración `importaciones` (id, fuente, inicio, fin, filas, cuentas, ok, detalle jsonb). El importador (`importador/`) escribe una fila por corrida. Lectura solo admin (RLS) + pgTAP.
2. En B, pestaña **Eficiencia** (solo admin, junto a Auditoría): uso por persona (de `actividad`: sesiones, vistas, campañas y propuestas creadas, por semana), cargas hechas (fecha, fuente, filas, cuentas, duración, ok) y un total del período.
3. Un lugar marcado para el costo de scraping de la fase 4 (Apify), sin cifras inventadas.

## Criterios de aceptación
- [ ] pgTAP: equipo no lee `importaciones`; admin sí.
- [ ] Test del importador: una corrida con el fixture sintético deja una fila en `importaciones`.
- [ ] E2E (B): admin ve Eficiencia con cifras que suman lo que hay en la base de prueba; equipo no ve la pestaña.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s33-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Bajo.
