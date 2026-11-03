# S39 — Reportes a Google Slides y Google Sheets

**Ola 2 · P2 · Rama:** `s39-reportes-google` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S39`. Si no dice `LISTO`, haz lo que indica o, si dice `BLOQUEADO` o `HECHO`, **detente y reporta ese mensaje**.
> Lee `CLAUDE.md`, `docs/PRD-v2-opcion-b.md` y `docs/slices/S39-*.md`, y ejecuta el slice S39. El plan ya está aprobado; no hace falta diseño previo. Lo nuevo va solo en la versión B. **Antes del PR:** `git pull --no-rebase origin main` y la CI en verde.

## Por qué
Los reportes se entregan en Slides y Sheets.

## Qué hacer
1. Dos botones en cada reporte (B): **Google Slides** y **Google Sheets**.
2. **Primera entrega, sin configuración:** descargan un `.pptx` y un `.xlsx` con el reporte (Google los abre tal cual). `write-excel-file` ya está; para el `.pptx`, evaluar una librería liviana compatible con la CSP.
3. **Segunda entrega (requiere al usuario):** con un proyecto de Google Cloud y un cliente OAuth de la agencia, crear el archivo directo en Drive (APIs de Slides y Sheets, scope `drive.file`), con la CSP ampliada solo a los dominios de Google necesarios y su test. Hasta tener el cliente, el botón usa la descarga.

## Criterios de aceptación
- [ ] Unit tests del armado de filas del `.xlsx` y de las láminas.
- [ ] E2E (B): los dos botones descargan archivos válidos con el nombre de la campaña.
- [ ] En A nada cambia: los E2E existentes siguen en verde.

## Reglas de la v2 (todas las slices)
- Lo nuevo se ve **solo en B**: en JS, `esB()` de `src/ui/version.js`; en CSS, bajo `:root[data-diseno="b"]` con los tokens `--b-*`.
  A no cambia (ver `docs/PRD-v2-opcion-b.md` §2).
- Al cambiar A ↔ B la vista actual se vuelve a pintar (S30): no guardes en el DOM nada que solo se pinte una vez.
- Sin datos personales en tests, logs, commits ni el PR. Fixtures sintéticos.
- Diseño: skill `design-taste-frontend` (`references/app-screens.md`) y el estilo de B (un amarillo lleno por pantalla,
  Barlow Condensed solo en títulos y cifras grandes, sin mayúsculas espaciadas). Corre
  `node ~/.claude/skills/design-taste-frontend/scripts/lint.mjs --app src/estilos/b/<archivo>.css` (0 FAIL).
- Los E2E de este slice van en `pruebas/s39-<tema>.spec.mjs`: ese archivo en `main` es la evidencia de HECHO.
- Antes del PR: `git pull --no-rebase origin main`, `npm run lint`, `npm run test:unit` y la CI en verde.

## Riesgo de conflicto
Bajo.
