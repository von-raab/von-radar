# S46 — Cargar el código por vista

**Rama:** `s46-cargar-por-vista` · **Requiere:** S40 S41 S42 S43 S44 S45 S47 S48

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S46`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v2-1-opcion-b.md` y este archivo, y ejecuta el slice S46. Todo lo visible va solo en la versión B.

## Qué hacer
Lo que describe `docs/PRD-v2-1-opcion-b.md`, Fila 9.

## Criterios de aceptación
- [ ] Lo descrito funciona en B a 1440 px (y no se rompe a 390); A no cambia.
- [ ] Tests unitarios de la lógica pura y E2E del flujo (o, en los workflows, una corrida manual con `workflow_dispatch`).
- [ ] La evidencia de HECHO es `pruebas/s46-*.spec.mjs` en `main`.
- [ ] Sin datos personales en tests, logs, artefactos sin cifrar ni commits. CI en verde.
