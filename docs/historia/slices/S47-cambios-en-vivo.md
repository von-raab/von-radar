# S47 — Cambios en vivo con Supabase Realtime

**Rama:** `s47-cambios-en-vivo` · **Requiere:** S45

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S47`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/historia/PRD-v2-1-opcion-b.md` y este archivo, y ejecuta el slice S47. Todo lo visible va solo en la versión B.

## Qué hacer
Lo que describe `docs/historia/PRD-v2-1-opcion-b.md`, Fila 10.

## Criterios de aceptación
- [ ] Lo descrito funciona en B a 1440 px (y no se rompe a 390); A no cambia.
- [ ] Tests unitarios de la lógica pura y E2E del flujo (o, en los workflows, una corrida manual con `workflow_dispatch`).
- [ ] La evidencia de HECHO es `pruebas/s47-*.spec.mjs` en `main`.
- [ ] Sin datos personales en tests, logs, artefactos sin cifrar ni commits. CI en verde.

## Notas de ejecución

- Migración `20261103194801_realtime_v2.sql`: agrega las cuatro tablas a `supabase_realtime` (la crea si no existe;
  en el proyecto existía vacía) y suma `updated_by` a `campana_creadores` y `campana_pasos` con
  `private.firmar_cambio()`, para distinguir lo propio de lo ajeno. Sin `replica identity full` (un DELETE no pasa
  por la RLS en Realtime: con la identidad por defecto solo viaja la clave). pgTAP: `07_realtime.test.sql`.
- La CI (`ci.yml`) ya no excluye `realtime` al levantar el Supabase local: lo necesitan los E2E de S47.
- La RLS de `miembros` solo deja ver la propia fila a un `equipo`: su aviso dice "Alguien del equipo"; el admin ve
  el nombre.
