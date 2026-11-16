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

## Notas de ejecución

- **Migraciones** `20261112145825_paginas_publicas_acotadas.sql` y `20261112150107_renovar_enlace.sql`. La primera agrega `ultimo_uso`, `respuestas_desde` y
  `respuestas_en_minuto` a `enlaces_publicos` y reemplaza `private.usar_enlace`, `responder_lista` (desde la versión
  de S75, con el chequeo de descartada) y `crear_enlace_publico` (desde la de S64). Sin grants ni políticas nuevas:
  authenticated tiene grants por columna, así que las columnas nuevas no las lee nadie fuera de la base.
- **Dos columnas más de las que pedía el slice** (`respuestas_desde`, `respuestas_en_minuto`): el tope de 60 por
  minuto necesita un contador. `respuestas_cliente.updated_at` no sirve porque hay una fila por creador y las
  respuestas repetidas al mismo creador la pisan. Ventana fija de un minuto; si se pasa, el error deshace el +1.
- **El formulario no tiene la espera de 30 s**: `enviar_formulario` usa el `true` de `usar_enlace` para su tope de 3
  envíos; si dos envíos dentro de 30 s no contaran, el tope dejaría de servir. Para lista y reporte, una llamada
  dentro de los 30 s devuelve `true` (el enlace sirve) sin escribir.
- **El reporte con 200 usos lo pone la base** (`coalesce(p_max_usos, 200)` si el tipo es reporte) y también el
  Radar (`pedidoEnlace`). El 14 por defecto vale en la RPC; el default de la columna `expira_en` (30 días) no se tocó
  porque nadie inserta directo desde S64 (y `08_enlaces_publicos` lo prueba así).
- **Renovar corre la fecha del mismo enlace** (corrección de la revisión del PR). La primera versión creaba un
  enlace nuevo y revocaba el viejo, y eso rompía dos cosas: las respuestas y la confirmación del cliente van por
  `enlace_id` (la lista "renovada" le salía vacía y sin confirmar), y en el formulario, que vence con la campaña, el
  "nuevo" vencía el mismo día y el del creador quedaba desactivado. Ahora la RPC `renovar_enlace(id, dias)`
  (migración `renovar_enlace`, pgTAP 15, 27 pruebas) mueve `expira_en` del enlace que ya existe, con los días del
  selector: mismo token, mismas respuestas, nada que reenviar. Solo quien lo creó o un admin (como revocar), solo
  lista y reporte, no un desactivado; tope de 90 días y nunca más allá de los 366 días desde `created_at` que exige
  la tabla (si eso ya no da un día más, 22023: hay que crear otro). El formulario no muestra "Vence pronto" ni
  "Renovar" (`filasEnlaces` mira `tipo`). Si renovar falla, el error se pinta sin recargar: antes `recargar` lo
  borraba antes de verse.
- **La lista no confirma con respuestas sin guardar** (corrección de la revisión): una respuesta frenada por
  `demasiadas_respuestas` quedaba marcada en pantalla, contaba como respondida y la confirmación pasaba sin ella.
  Ahora la tarjeta vuelve a lo guardado, "Reintentar" vuelve a mandar lo que se tocó y "Sí, confirmar" no llama a
  `confirmar_lista` mientras haya tarjetas en "Vas muy rápido" o "No se guardó".
- **Reporte agotado:** `contenidoEstado` recibe el tipo de la ruta; con 200 visitas el reporte dice "Este reporte ya
  no está disponible · Se abrió el máximo de veces", no el texto del formulario.
- **Fecha de la migración:** `paginas_publicas_acotadas` pasó de `20261110153825` a `20261112145825` para quedar
  después de `20261110154349_segundo_factor_admins` (S76, PR #94): si S76 se aplica primero, `db push` se negaba a
  insertar una migración anterior a la última aplicada. Las dos migraciones de S77 se aplican con `db push`
  normal, en cualquier orden respecto de S76.
- **Menores de la revisión:** el selector de días recupera el foco después de repintar; `.ep-pronto` usa
  `--b-am-tinta` (`--b-am-ink` no existía) y `src/estilos/tokens.test.js` lo vigila desde ahora.
- **Verificación local:** sin Docker, armé un Postgres 17 de Homebrew con un stub mínimo de Supabase (roles, `auth`,
  `storage`, sin pg_cron) en el scratchpad y apliqué todas las migraciones: los pgTAP 08–14 pasan (14: 48 pruebas;
  sin la migración nueva, 14 falla). Los que dependen de Supabase de verdad (03 storage, 10_errores_recientes
  pg_cron, 11_cerrar_sesiones auth) no se pueden correr con ese stub. Los E2E no se corrieron (sin Supabase local):
  quedan para la CI.
- **Antes del merge:** quien administra aplica las dos migraciones a producción (runbook §9) y pone `migraciones-aplicadas`.
