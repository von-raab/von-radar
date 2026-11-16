# S81 — Responsables de campañas y propuestas

**Rama:** `s81-responsables` · **Base:** `integracion-v4`

## Qué hacer (pedido del usuario, 2026-11-16)
"El administrador ve las responsabilidades de todas las personas; un usuario solo ve las suyas o donde está etiquetado."
1. **Responsables:** cada campaña y cada propuesta creada en el Radar tiene una lista de responsables (usuarios del
   equipo). Quien la crea queda como responsable; se agregan o quitan personas con un selector de usuarios en la
   vista de la campaña y en Scouting ("Responsables"). Tabla `responsables` (recurso, id, user_id, quién lo agregó),
   no un arreglo: así la RLS y Realtime funcionan por fila.
2. **Quién ve qué (en la base, no solo en pantalla):**
   - `admin`: todo.
   - `equipo`: las campañas y propuestas que creó o donde es responsable, y lo que cuelga de ellas
     (`campana_creadores`, `campana_pasos`, `piezas` de esa campaña, enlaces públicos y respuestas, formularios).
   - **Supuesto a confirmar con el usuario:** las campañas importadas de Lefty (`origen = 'import'`) siguen visibles
     para todos, porque son el historial de cada creador (alimentan fichas y cifras). La restricción aplica a lo
     creado en el Radar.
   - Solo el creador, un responsable o un admin editan; solo el creador o un admin cambian los responsables.
3. **Vista "Equipo" (solo admin, en B):** por persona, sus campañas activas, propuestas abiertas y tareas pendientes
   (`campana_pasos`), con acceso a cada una. Es "las responsabilidades de todas las personas".
4. **Para el usuario:** en el Home, "Tus campañas" pasa a ser "creadas por ti o donde eres responsable", con una
   marca "Te asignaron" en las segundas; aviso en vivo "Te asignaron a «X»".
5. Lo existente: las campañas y propuestas ya creadas quedan con su creador como responsable (migración de datos en
   la misma migración). Panel de Clientes, alertas, calendario y ⌘K muestran solo lo que la persona puede ver (sale
   solo de la RLS, pero revisa cachés y la copia local: `ESQUEMA_COPIA` sube).

## Criterios
- [ ] Migración con RLS y pgTAP exhaustivo: admin, creador, responsable, ajeno, importadas, tablas hijas, RPC públicas
  intactas (el cliente sigue abriendo su lista aunque el equipo no la vea), Realtime.
- [ ] Unitarios y E2E `pruebas/s81-*.spec.mjs` con dos usuarios `equipo` y un admin.
- [ ] Manual cap. 7, 8 y 12 y runbook al día. La migración se aplica antes del merge (runbook §9).
