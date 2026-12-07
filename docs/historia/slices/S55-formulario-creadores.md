# S55 — Formulario para creadores

**Rama:** `s55-formulario-creadores` · **Requiere:** S53

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S55`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/historia/PRD-v3-tipo-lefty.md` y este archivo, y ejecuta el slice S55. Lo del equipo va solo en la versión B.

## Qué hacer
Lo que describe `docs/historia/PRD-v3-tipo-lefty.md`, §2 fila 4, con las reglas de §3.

## Criterios de aceptación
- [ ] Lo descrito funciona en B a 1440 px (y no se rompe a 390); A no cambia. Las páginas públicas, a 390 y 1440 px.
- [ ] Tests unitarios de la lógica pura, pgTAP si hay migración y E2E del flujo.
- [ ] La evidencia de HECHO es `pruebas/s55-*.spec.mjs` en `main`.
- [ ] Sin datos personales en tests, logs ni commits. CI en verde.
