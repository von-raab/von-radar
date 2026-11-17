# S88 — Mi día

**Rama:** `s88-mi-dia` · **Base:** `v5` · **Requiere:** S84 y S87 · **Tamaño:** M · **Toca la base:** sí (una RPC)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S88`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (Responsables S81, alertas S32, vista Equipo), `docs/PRD-v5-trabajo-diario.md` (§4.3) y este
> archivo, y ejecuta el slice S88. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design-taste-frontend`,
> `ux-heuristics`, `design:ux-copy`, `microinteractions`.

## Por qué
Decisión U4: cada persona ve en un lugar lo que le toca, sin recorrer campañas (Asana My Tasks, ClickUp My Work,
Pipedrive: rojo vencido, hoy, próximo). Usa Responsabilidades (S81) y el responsable por creador (S84).

## Qué entra (de quién es cada cosa)
"Lo mío" = campañas o propuestas donde soy responsable (S81) o que creé; y, dentro de una campaña, los creadores que
tengo asignados (S84). Si un creador tiene responsable, lo suyo es **solo de esa persona**; si no, de los responsables
de la campaña.

| Grupo | Qué | Regla |
|---|---|---|
| **Vencido** | Pasos (`campana_pasos`) | sin hacer, `vence < hoy`; con `responsable` = yo, o sin responsable en una campaña mía (la regla de la vista Equipo de S81) |
| | Piezas comprometidas (S87) | `pendiente`, `fecha < hoy`, campaña activa, creador no en `rechazo` |
| **Hoy** | Pasos y piezas que vencen hoy | |
| **Próximos 7 días** | Pasos y piezas | |
| **Esperando a otros** | Propuestas enviadas sin respuesta del cliente | propuesta mía en `enviada`, con enlace de lista activo hace ≥ `dias_sin_respuesta` (3) y sin respuestas ni confirmación desde entonces |
| | Despachos entregados sin publicación | (supuesto del PRD §4.3) despacho de un creador de una campaña mía activa, con `fecha` entre `desde − 15 días` y `hasta`; se da por entregado a `fecha + dias_entrega` (5) y aparece si a los `dias_publicar` (7) de entregado el creador no tiene pieza publicada en esa campaña |
| **Recordatorios** | (los llena S89) | |

Los tres días (`dias_sin_respuesta`, `dias_entrega`, `dias_publicar`) van en `CFG_DEF` (`config_equipo.cfg`) y se
editan en Ajustes (admin).

## Qué hacer

### 1. La base (pgTAP primero)
Migración `esperando_cliente`: RPC `public.esperando_cliente()` (security invoker) → por propuesta en `enviada` que
la persona ve: `propuesta_id`, `enviada_en` (el `created_at` más viejo de sus enlaces de lista activos: sin revocar ni
vencer), `ultima_respuesta` (la más nueva de `respuestas_cliente` de esos enlaces), `confirmada`. pgTAP
`NN_esperando_cliente.test.sql` (RLS S81, enlaces revocados o vencidos no cuentan).

### 2. Lo puro (`src/calculo/midia.js`, tests primero; "hoy" llega por parámetro como en `alertas.js`)
`itemsMiDia({yo, campanas, responsables, creadores, pasos, plan, piezas, propuestas, esperando, despachos,
recordatorios, hoy, cfg})` → `{vencido, hoy, proximos, esperando, recordatorios}`, cada ítem `{tipo, id, titulo,
donde, fecha, dias, accion}`, ordenados (el más atrasado primero). `contarVencidos(items)`. Casos de test: creador con
responsable (no le llega al resto), campaña archivada (no cuenta), `rechazo`, pool de scouting, despacho fuera de
rango, propuesta confirmada, paso sin fecha (nunca vence), cambio de mes.

### 3. El Radar (solo B)
- Vista nueva **Mi día** (`src/vistas/midia.js`, clave `midia`, carga aparte como `equipo`: `cargadores.js`,
  `VISTAS_PEREZOSAS`; CSS `b/midia.css`). Para **todos los roles** (no va en `VISTAS_SOLO_ADMIN`). Entrada en la barra
  de B **arriba, después de Home**, con el número de vencidos (`.cuenta`, "3 vencidos" para el lector de pantalla), en
  el menú del celular y en ⌘K.
- Cada ítem con una acción en el lugar: paso → **Hecho** (`marcarPaso`, con Deshacer `desmarcarPaso`) y, al marcarlo,
  "¿Qué sigue? (opcional)" para crear el próximo paso con fecha (Pipedrive; se puede omitir); pieza → **Mover fecha**
  y **Abrir campaña**; propuesta → **Copiar enlace** y **Abrir**; despacho → **Abrir campaña**. Todo abre en el
  contexto (la campaña con la fila marcada).
- Un **admin** tiene "Ver el día de: [persona]" (de `equipo_asignable()`): misma función con `yo` = la persona elegida
  (el admin ve todo por la RLS).
- **Home:** el banner de alertas (S32) suma "Mi día: 3 vencidos · 2 para hoy →".
- Se recalcula con los cambios en vivo (S47) y al volver a la pestaña; sin pedidos nuevos salvo `esperando_cliente()`
  (al abrir la vista y cada 10 min con la vista abierta).
- Vacío: "Nada vencido ni para hoy." + lo próximo. Ajustes: los tres días. Manual: capítulo nuevo "Mi día" (y el
  índice) y cap. 12 (Ajustes).

## Criterios de aceptación
- [ ] Con `equipo` y `equipo2` en la misma campaña y un creador asignado a `equipo2`: la pieza vencida de ese creador
  sale solo en el día de `equipo2`; un paso sin responsable, en los dos.
- [ ] Marcar Hecho desde Mi día y deshacer; mover la fecha de una pieza la saca de Vencido.
- [ ] El admin ve el día de otra persona.
- [ ] Unitarios y pgTAP en verde; E2E `pruebas/s88-*.spec.mjs` escrito; a 390 px funciona.
- [ ] La evidencia de HECHO es `pruebas/s88-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
