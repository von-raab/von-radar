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

## Notas de ejecución

**Qué quedó** (rama `s81-responsables`, sobre `integracion-v4`):

- **Base** (migración `20261116124433_responsables.sql`, pgTAP `16_responsables.test.sql`): tabla `responsables`
  (`campana_id` o `propuesta_id` con FK y `on delete cascade`, `user_id`, `agregado_por` firmado por la base), quien
  crea queda a cargo (trigger), lo existente quedó con su creador (al final de la migración, repetible). RLS nueva en
  `campanas`, `propuestas`, `campana_creadores`, `campana_pasos`, `piezas`, `respuestas_formulario`,
  `enlaces_publicos`, `respuestas_cliente` y `confirmaciones_cliente`. `crear_enlace_publico` y `renovar_enlace`
  (security definer) ahora piden ver el recurso. RPC `equipo_asignable()` para el selector. Realtime publica
  `responsables`.
- **Radar (solo B):** selector "Responsables" en la vista de campaña y en Scouting; vista **Equipo** (solo admin);
  "Tus campañas" con "Te asignaron"; aviso en vivo "Te asignaron a «X»" / "Ya no eres responsable de «X»".
  `ESQUEMA_COPIA` 3.

**Supuestos tomados (a confirmar con el usuario):**

1. **Las importadas (`origen = 'import'`) quedan como estaban: a la vista y editables para todo el equipo** (estado
   de los creadores, publicaciones, tareas, enlaces de reporte, archivar). El pedido habla de "seguir visibles"; se
   dejó también la escritura para no romper el seguimiento de las campañas de Lefty. Lo mismo las piezas sin campaña.
2. **Editar = ver:** creador, responsable y admin editan todo lo de la campaña o propuesta (incluido borrarla por la
   API, como antes: la UI nunca borra campañas). Solo los responsables están restringidos a creador o admin.
3. Un admin también puede asignar gente a una importada (sirve para que aparezca en su ficha de Equipo y en sus
   "Tus campañas"); no cambia quién la ve.
4. Un admin sin `aal2` con "Exigir código" encendido cuenta como `equipo` (S76): ve lo suyo, no lo de todos.
5. El selector lista a quienes tienen cuenta (`user_id` en `miembros`). **Corregido al integrar (rama
   `bugs-sesion`):** con el correo de bienvenida de S80, crear un usuario ya le crea la cuenta (la invitación), así que
   aparece en el selector antes de crear su contraseña ("Nunca entró" en Usuarios) y se le puede asignar desde ya; es
   lo que se quiere. Solo queda fuera una fila de `miembros` sin cuenta (agregada a mano en la base). Muestra el nombre
   o, si no tiene, el usuario sin el dominio.
6. "Tareas pendientes" de la vista Equipo: los pasos con `responsable` van a esa persona; los que no tienen, a todos
   los que están a cargo de esa campaña. Solo campañas activas (ni terminadas ni archivadas).
7. Una campaña del Radar sin autor (quien la creó fue eliminado) queda solo para admins hasta que asignen a alguien.

**Consecuencias que conviene saber:**

- Las cifras de un creador (historial, piezas) y el panel de Clientes muestran a cada `equipo` solo lo de las campañas
  que ve: dos personas pueden ver totales distintos para el mismo creador o cliente. Un admin ve todo.
- Registrar en una campaña un link que ya está en una campaña de otra persona: no se mueve y el aviso lo dice ("ya
  está registrada en una campaña de otra persona"), sin decir en cuál.
- Si a alguien le quitan una propuesta que tiene abierta en Scouting, sigue en pantalla hasta que la cierre; su
  próximo guardado falla con "La base no te dejó guardar".
- Realtime no aplica la RLS a los DELETE: llegan a todos, solo con la clave (como desde S47).

**Para S79 (navegación y permisos):** la vista se llama `equipo` y es solo admin. Está registrada en
`VISTA_EQUIPO = {vista: 'equipo', soloAdmin: true}` (`src/calculo/responsables.js`) y hoy se protege a mano: el botón
`[data-ir-b="equipo"]` de la barra, `.mit[data-ir="equipo"]` del menú Más (los dos `data-solo-admin`), la entrada de
⌘K (`esAdmin()` en `vistasPaleta`) y `irA` (`main.js`: un `equipo`, o A, va al Home). Al integrar, sumar `'equipo'`
a `VISTAS_SOLO_ADMIN` de `src/calculo/permisos.js` y quitar la línea propia de `irA`. **Hecho al integrar en
`integracion-v4`:** `'equipo'` está en `VISTAS_SOLO_ADMIN` (y su módulo en `MODULOS_SOLO_ADMIN`), ⌘K la filtra con
`vistasQueVe` como al resto, y en `irA` solo queda que la vista existe en B (como Clientes).

**Lo que no se hizo:** correr los E2E (sin Docker en esta máquina; GitHub Actions en pausa). Quedaron escritos
(`pruebas/s81-responsables.spec.mjs`) y adaptados `s47` y `s62` (el admin deja al equipo a cargo de lo que crea).

**Encontrado de paso (no es de este slice):**

- **Eliminar a un usuario que creó algo falla en la base.** `auth.users` → `campanas.created_by` (y `personas`,
  `cuentas`, `campana_pasos.hecho_por`) es `on delete set null`, pero los triggers de firma (`private.firmar_cambio`,
  `firmar_paso_hecho`) devuelven el valor anterior y la FK revienta (`violates foreign key constraint
  "…_created_by_fkey"`). Es anterior a S81 (S19/S32) y afecta a **Usuarios → Eliminar** para cualquiera que haya
  creado una campaña, un alta manual o marcado una tarea. Necesita su propio arreglo (que la firma respete el
  `set null` cuando el usuario ya no existe).
- `14_segundo_factor.test.sql` contaba todos los contactos y fallaba con el seed cargado (como corre en la CI): se
  corrigió acá, en un commit aparte.
