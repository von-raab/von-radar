# S57 — Reporte final de campaña

**Rama:** `s57-reporte-final` · **Requiere:** S53, S56

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S57`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/historia/PRD-v3-tipo-lefty.md` y este archivo, y ejecuta el slice S57. Lo del equipo va solo en la versión B.

## Qué hacer
Lo que describe `docs/historia/PRD-v3-tipo-lefty.md`, §2 fila 3, con las reglas de §3.

## Criterios de aceptación
- [ ] Lo descrito funciona en B a 1440 px (y no se rompe a 390); A no cambia. Las páginas públicas, a 390 y 1440 px.
- [ ] Tests unitarios de la lógica pura, pgTAP si hay migración y E2E del flujo.
- [ ] La evidencia de HECHO es `pruebas/s57-*.spec.mjs` en `main`.
- [ ] Sin datos personales en tests, logs ni commits. CI en verde.

## Notas de ejecución
- Migración `reporte_publico` (RPC pública) + pgTAP `09_reporte_publico.test.sql`. No se aplicó a la base real: el
  usuario corre `npx supabase db push` después del merge (PRD §4.2).
- Las cifras del Radar y de la página pública salen de la misma función pura (`calculo/reporte-final.js`) con los
  mismos datos. Límite conocido: si dos personas fusionadas en el Radar (`p.ids`) están las dos en la misma campaña,
  el Radar las cuenta como una y la RPC como dos.
- La vista de la campaña llama "Alcance" a la suma de impresiones (S38); el reporte la llama "Impresiones" y usa
  "Alcance" para el alcance medido de las piezas. No se renombró la vista (no es de este slice).
