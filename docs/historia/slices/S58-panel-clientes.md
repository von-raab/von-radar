# S58 — Panel por cliente o marca

**Rama:** `s58-panel-clientes` · **Requiere:** S30

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S58`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/historia/PRD-v3-tipo-lefty.md` y este archivo, y ejecuta el slice S58. Lo del equipo va solo en la versión B.

## Qué hacer
Lo que describe `docs/historia/PRD-v3-tipo-lefty.md`, §2 fila 5, con las reglas de §3.

## Criterios de aceptación
- [ ] Lo descrito funciona en B a 1440 px (y no se rompe a 390); A no cambia. Las páginas públicas, a 390 y 1440 px.
- [ ] Tests unitarios de la lógica pura, pgTAP si hay migración y E2E del flujo.
- [ ] La evidencia de HECHO es `pruebas/s58-*.spec.mjs` en `main`.
- [ ] Sin datos personales en tests, logs ni commits. CI en verde.
