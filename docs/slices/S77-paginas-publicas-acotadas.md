# S77 — Páginas públicas más acotadas

**Rama:** `s77-publicas-acotadas` · **Requiere:** S75

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S77`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S53–S57), `docs/PRD-v4-entrega.md` §6 y este archivo. Skills `supabase`,
> `supabase-postgres-best-practices`, `superpowers:test-driven-development`.

## Qué hacer
1. **Límite de llamadas (H-seg 7).** En la base, sin servicios nuevos:
   - `private.usar_enlace` no suma un uso si el último fue hace menos de 30 s (columna `ultimo_uso`): recargar el
     reporte no cuenta como otra visita ni escribe en cada vista.
   - `responder_lista`: máximo 60 respuestas por enlace por minuto; sobre eso lanza `demasiadas_respuestas` y la página
     dice "Vas muy rápido: espera un momento".
   - `enviar_formulario` ya tiene 3 usos; no cambia.
2. **Enlaces más cortos por defecto:** lista y reporte vencen a los **14 días** por defecto (hoy 30); el máximo sigue en
   90. El formulario sigue venciendo con la campaña. El reporte nace con `max_usos` 200. En "Copiar enlace" se puede
   elegir 7, 14, 30 o 90 días.
3. **Aviso al equipo:** en el panel de enlaces, los que vencen en menos de 3 días se marcan "Vence pronto" con
   "Renovar" (crea uno nuevo y revoca el viejo).

## Criterios de aceptación
- [ ] Migración nueva que solo reemplaza funciones y agrega la columna (sin tocar permisos), con pgTAP de cada regla.
- [ ] Unitarios y E2E del selector de días y del "Vence pronto".
- [ ] La migración la aplica quien administra **antes** del merge (runbook §9). Manual cap. 10 actualizado.
- [ ] La evidencia de HECHO es `pruebas/s77-*.spec.mjs` en `main`.
