# S92 — Avisos: la bandeja

**Rama:** `s92-avisos` · **Base:** `v5` · **Requiere:** S91 (fin de "primero"; usa S84 y S85) · **Tamaño:** L ·
**Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S92`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S47 cambios en vivo, S54 listas, S55 formulario, Responsables S81), `docs/PRD-v5-trabajo-diario.md`
> (§4.7) y este archivo, y ejecuta el slice S92. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design-taste-frontend`,
> `ux-heuristics`, `design:ux-copy`, `microinteractions`.

## Por qué
Decisión U7: una bandeja mínima **dentro del Radar, sin correo**, solo con lo que te toca: el cliente responde o
confirma una lista, el creador acepta o rechaza en el formulario, te asignan algo o te @mencionan en una nota del
Historial. **Nunca por tus propias acciones** (Slack: "de qué me entero" aparte de "cómo me llega"; Linear y Asana).
Interrumpir cuesta (Mark et al. CHI 2008; Iqbal y Horvitz CSCW 2010): por eso pocos motivos y agrupados.

## Qué hacer

### 1. La base (pgTAP primero), migración `avisos`
- Tabla **`avisos`**: `id`, `para uuid not null` (FK on delete cascade), `tipo` (`cliente_respondio` \|
  `cliente_confirmo` \| `creador_respondio` \| `asignacion` \| `mencion`; S97 suma `cliente_reviso`), `de uuid` (quién
  lo provocó; null = cliente o creador), `persona_id`, `campana_id`, `propuesta_id`, `nota_id` (FK on delete
  cascade), `detalle jsonb` (`{n, decision?, acepta?, que?}`; **nunca** lo que escribió el cliente o el creador),
  `leido_en`, `archivado_en`, `creado`. Índices: `(para, leido_en, creado desc)`; único parcial `(para, tipo,
  propuesta_id, campana_id) where leido_en is null and tipo in ('cliente_respondio', 'creador_respondio',
  'asignacion')` para agrupar.
- RLS: cada uno lee, marca (`leido_en`, `archivado_en`) y borra **los suyos**; nadie inserta por la API (sin `grant`).
  Realtime: `avisos` en la publicación (la RLS deja pasar solo los propios).
- **Los triggers** (security definer en `private`, `search_path = ''`; destinatarios = los responsables de la campaña o
  propuesta + quien la creó, **menos quien hizo la acción**; un aviso agrupado suma `detalle.n` y sube `creado` con
  `on conflict` sobre el índice parcial):

  | Cuándo | Tipo | A quién |
  |---|---|---|
  | `respuestas_cliente` insert o cambio de `decision` | `cliente_respondio` (agrupado por propuesta) | responsables de la propuesta y su `owner` |
  | `confirmaciones_cliente` insert | `cliente_confirmo` | ídem |
  | `respuestas_formulario` insert | `creador_respondio` `{acepta}` (agrupado por campaña) | el responsable del creador en esa campaña (S84) si tiene; si no, los de la campaña |
  | `responsables` insert con `user_id ≠ auth.uid()` | `asignacion {que: campana \| propuesta}` | el asignado |
  | `campana_creadores.responsable` cambia a otro | `asignacion {que: creadores, n}` (agrupado por campaña) | el asignado |
  | `campana_pasos.responsable` cambia a otro | `asignacion {que: paso}` | el asignado |
  | `notas` insert o `menciones` nuevas | `mencion` | cada mencionado (S85 ya dejó solo a quien ve la ficha), menos el autor |

- Limpieza: `private.limpiar_avisos()` en el job semanal (leídos de más de 90 días; los no leídos no se borran).
- pgTAP `NN_avisos.test.sql`: cada trigger con su destinatario; **nunca a quien hizo la acción**; agrupado (30
  respuestas del cliente = 1 aviso con `n = 30`; después de leerlo, la siguiente abre uno nuevo); RLS (otro no los
  ve); `detalle` sin el comentario del cliente ni datos del formulario.

### 2. Lo puro (`src/calculo/bandeja.js`, tests primero)
`textoAviso(a, {nombres, campanas, propuestas})` ("El cliente respondió 30 creadores de «Propuesta Verano»", "Ana te
asignó 3 creadores en «X»", "Pedro te mencionó en @creador"), `destinoDe(a)` (vista y ancla: la nota, la fila),
`porDia(avisos, hoy)` ("Hoy", "Ayer", "Esta semana", "Antes"), `contarNoLeidos`.

### 3. El Radar (solo B)
- `src/datos/avisos.js`: `leerAvisos({antes, limite: 50})`, `marcarLeidos(ids)`, `marcarTodoLeido()`,
  `archivarAviso(id)`; los no leídos entran a la carga (`T`, opcional) y llegan en vivo.
- **La campana** `#bAvisos` en la barra de B, junto a "Buscar…" y Deshacer: número de no leídos ("9+"; para el lector:
  "3 avisos sin leer"). Abre un panel (`role="dialog"`, foco atrapado como la ayuda; Esc cierra y el foco vuelve):
  "Sin leer" y "Leídos", agrupados por día; cada aviso abre su destino y queda leído; **Marcar todo como leído**;
  **Archivar**. Vacío: "Sin avisos. Te avisamos cuando el cliente o un creador respondan, cuando te asignen algo o te
  mencionen."
- Un aviso nuevo con el Radar abierto: el número sube y, solo para menciones y asignaciones, un aviso breve (S44)
  con "Ver". El aviso breve de S81 "Te asignaron a «X»" se queda (y ahora también queda en la bandeja).
- Atajo **G luego B** (bandeja) en el registro de S90. Vista `midia` (S88): "N avisos sin leer →" arriba.
- Sin correo, sin push del navegador, sin sonido (U7). Manual: capítulo "Avisos" y cap. 3.

## Criterios de aceptación
- [ ] Con `equipo` y `equipo2`: `equipo2` asigna a `equipo` en una campaña → `equipo` tiene 1 aviso; `equipo` menciona
  a `equipo2` en una nota → `equipo2` tiene 1; ninguno recibe aviso por lo propio.
- [ ] El cliente responde 5 creadores por la lista pública → los responsables tienen **un** aviso "respondió 5".
- [ ] El creador responde el formulario → aviso al responsable del creador (S84) o, si no tiene, a los de la campaña.
- [ ] Unitarios y pgTAP en verde; E2E `pruebas/s92-*.spec.mjs` escrito.
- [ ] La evidencia de HECHO es `pruebas/s92-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
