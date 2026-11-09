# S61 — El importador respeta el trabajo del equipo

**Rama:** `s61-importador-respeta-equipo` · **Requiere:** S59

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S61`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md`, `docs/PRD-v4-entrega.md`, `docs/supabase.md` ("Cargar los datos") y este archivo, y ejecuta S61.
> Usa `superpowers:systematic-debugging` y TDD: primero el test que muestra el bug.

## Hallazgos que cierra
- **H-bug 1 (Alto, reproducido).** `importador/tablas.js` (`campana_creadores`, compara y escribe `extra` entero) y
  `importador/cargar.js` (`escribir`, upsert). Al reimportar, `campana_creadores.extra` se reemplaza por lo del JSON y
  se pierden `estado`, `piezas_por_formato`, `formulario`, `redes_seguir`, `canje`. Igual con `piezas.extra`
  (`origen: 'radar'`, `id_red`) cuando el link coincide. Reproducción: en la base en memoria de `cargar.test.js`,
  importar, poner `extra.estado = 'acepto'` y reimportar → `actualiza: 1` y el `extra` queda sin `estado`.
  **Arreglo:** en `planear` y `escribir`, para `campana_creadores` y `piezas`, mezclar `{...existente.extra,
  ...fila.extra}` conservando siempre las llaves del equipo (lista explícita en `tablas.js`, con test). Que el plan
  no cuente como "actualiza" una fila cuyo único cambio sería pisar llaves del equipo.
- **H-bug 7 (Medio).** La RPC `guardar_estado_creador` (`20261103143612_cuentas_del_equipo_v2.sql`) actualiza solo la
  fila del primer id de `p.ids`; tras una importación que cambia el orden de la fusión, el estado "vuelve atrás".
  **Arreglo:** migración nueva que actualiza todas las filas de `p_persona_ids` en esa campaña; pgTAP.
- **H-bug 9 (Medio-Bajo).** `src/datos/piezas.js` (`upsert … ignoreDuplicates`): un link que ya existía con
  `campana_id` null (lo trajo el importador) "ya estaba registrada" pero no suma en la campaña. **Arreglo:** si existe
  con `campana_id` null, asignarle la campaña con un update; si está en otra campaña, decir en cuál
  (`src/vistas/publicaciones.js`).
- **H-bug 10 (Medio-Bajo).** `src/calculo/piezas.js` (`cifrasConPiezas`): en una campaña importada, las piezas que
  el equipo registra se suman a las `pub/imp/emv` que ya trae `campana_creadores` del export. **Arreglo:** no sumar las
  piezas registradas de un creador cuya fila ya tiene `pub > 0` medido (y decirlo en la UI con una nota corta).

## Criterios de aceptación
- [ ] Tests unitarios del importador (base en memoria) que fallan antes y pasan después, para `campana_creadores` y
  `piezas`. `node importador/prueba-ci.mjs` sigue en verde.
- [ ] pgTAP de la RPC con una persona fundida de dos ids. E2E en B: registrar un link que existía sin campaña lo suma.
- [ ] La evidencia de HECHO es `pruebas/s61-*.spec.mjs` en `main`. Sin datos personales. CI en verde.
