# S63 — Scouting, guardado y creadores fusionados

**Rama:** `s63-scouting-guardado-fusionados` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S63`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md` y este archivo, y ejecuta S63. TDD y `superpowers:systematic-debugging`.

## Hallazgos que cierra
- **H-bug 4 (Medio).** `src/vistas/scouting.js` (`scGuardarActual`): con red lenta, el segundo autoguardado sale con
  la misma `x.version` porque no espera a `scEnCurso`; el primero sube la versión, el segundo afecta 0 filas y aparece
  "Alguien más editó esta propuesta" sin que nadie la haya tocado. **Arreglo:** encadenar
  `scEnCurso = (scEnCurso || Promise.resolve()).then(…)` y leer `x.version` adentro. **E2E:** con `page.route` que
  demore 2 s el PATCH de `propuestas`, cambiar el brief, esperar 1,1 s, cambiar otra cosa: no aparece `#scConflicto`.
- **H-bug 20 (Bajo).** `scouting.js`: mientras `x._creando` está pendiente, abrir otra propuesta hace que
  `scCambios()` lea la pantalla de la nueva y la guarde en la anterior. **Arreglo:** capturar `scCambios()` antes del
  `await`.
- **H-bug 11 (Bajo).** `src/ui/guardado.js`: `if (r.ok && !enCurso.size)` corre antes de `enCurso.delete(p)`, así que
  "Sin conexión: no se guardó…" nunca se borra. **Arreglo:** mover el `delete` antes; test unitario de `crearGuardado`.
- **H-bug 5 (Medio).** `src/calculo/personas.js` (`fundirPersonas`: `top_posts…slice(0, 8)` por impresiones): una
  persona fusionada con más de 8 piezas del export pierde las `origen: 'radar'` (vienen sin impresiones), y la lista
  de Campañas, Clientes y el reporte final cuentan menos. **Arreglo:** no cortar en la fusión (o conservar siempre
  las que tienen `cid`); el corte a 8 solo donde se muestra. Test unitario.
- **H-bug 15 (Bajo).** `personas.js`: el tope de ER dudoso está fijo en `0.25`; si el admin cambia `er_tope` no
  aplica a fusionados. **Arreglo:** pasar `er_tope` por parámetro desde quien llama (`CFG`).
- **H-bug 6 (Medio).** `supabase/migrations/20261105183128_reporte_publico.sql` (CTE `cre`, una fila por
  `persona_id`) y `src/calculo/reporte-final.js` (`entradaPublica`): en campañas importadas la misma persona tiene una
  fila por red; el Radar las funde, `/p/reporte/<token>` las muestra dos veces y los conteos no cuadran. **Arreglo:**
  agrupar en la RPC por el mismo criterio de `fundirPersonas` (usuario normalizado), migración nueva + pgTAP con dos
  filas del mismo usuario, y `entradaPublica` igual. **E2E:** seed con dos cuentas del mismo usuario en una campaña;
  los KPIs del reporte en el Radar y en `/p/reporte/<token>` coinciden.

## Criterios de aceptación
- [ ] Unitarios (`guardado`, `personas`, `reporte-final`) que fallan antes y pasan después; pgTAP de la RPC.
- [ ] E2E de H4 y H6. Los E2E de S54, S57 y Scouting siguen en verde.
- [ ] La evidencia de HECHO es `pruebas/s63-*.spec.mjs` en `main`. CI en verde. `CLAUDE.md` al día.
