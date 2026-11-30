# S50 — Respaldo semanal cifrado

**Rama:** `s50-respaldo-semanal` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S50`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-1-opcion-b.md` y este archivo, y ejecuta el slice S50. Todo lo visible va solo en la versión B.

## Qué hacer
Lo que describe `docs/historia/PRD-v2-1-opcion-b.md`, Fila 13 y §3.

## Criterios de aceptación
- [ ] Lo descrito funciona en B a 1440 px (y no se rompe a 390); A no cambia.
- [ ] Tests unitarios de la lógica pura y E2E del flujo (o, en los workflows, una corrida manual con `workflow_dispatch`).
- [ ] La evidencia de HECHO es `.github/workflows/respaldo-semanal.yml` en `main`.
- [ ] Sin datos personales en tests, logs, artefactos sin cifrar ni commits. CI en verde.
