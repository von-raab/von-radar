# S87 — Piezas comprometidas con fecha

**Rama:** `s87-piezas-comprometidas` · **Base:** `v5` · **Requiere:** la v4 en `main` y la rama `v5` ·
**Tamaño:** M · **Toca la base:** sí

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S87`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (S37 invitación, S38 campaña, S56/S61 publicaciones, Responsables S81),
> `docs/PRD-v5-trabajo-diario.md` (§4.1) y este archivo, y ejecuta el slice S87. Todo lo visible va solo en B.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`, `design-taste-frontend`,
> `ux-heuristics`, `design:ux-copy`.

## Por qué
Slice habilitante (PRD §4.1). Hoy una pieza existe recién cuando está publicada (`piezas`, con link); lo comprometido
es un conteo por creador (`campana_creadores.extra.piezas_por_formato`, de S37). Sin una pieza con **fecha** antes de
publicarse no hay "piezas cuya fecha pasó sin publicar" (Mi día, S88), ni fecha en la tarjeta (S93), ni "publicada
cuando aparece su post" (S94), ni aprobación por pieza (S96–S97), ni historia que marque su pieza (S100).

## Qué hacer

### 1. La base (pgTAP primero), migración `piezas_plan`
- Tabla **`piezas_plan`**: `id`, `campana_id text not null` (FK on delete cascade), `persona_id text not null` (FK on
  delete cascade), `red text` (las cuatro llaves de `cuentas.red` o null), `formato text not null` (los de
  `FORMATOS` de `calculo/brief.js`: reel, post, carrusel, story, video…), `fecha date` (la comprometida; puede faltar),
  `estado text not null default 'pendiente'` (`pendiente` \| `publicada`; S96 agrega los de aprobación), `pieza_id
  bigint unique` (FK `piezas` on delete set null), `orden smallint`, `created_by uuid default auth.uid()` (FK on delete
  set null, firmado por la base como `private.firmar_cambio`, respetando `private.cuenta_borrada`), `created_at`,
  `updated_at`. Índices: `(campana_id, fecha)`, `(persona_id)`, `(pieza_id)`. Check: `estado = 'publicada'` ⇔
  `pieza_id is not null`.
- RLS como `campana_creadores` (S81): `(select private.es_miembro())` y `campana_id in (select
  private.campanas_visibles())` para leer, crear, editar y borrar.
- **El vínculo con la publicación, en la base** (así sirve igual para el Radar, el importador y la captura):
  trigger `private.vincular_pieza()` after insert or update of `campana_id`, `link` en `piezas`: si la pieza tiene
  campaña y no está vinculada, busca la pieza comprometida **pendiente** de esa campaña y de esa persona (o de otra
  persona con la misma cuenta, `private.misma_persona(a, b)`: comparten `cuentas.usuario_norm`, como la fusión del
  Radar), de la misma red si la tiene, con formato compatible (`private.formato_de(tipo)`: reel ↔ video, post ↔
  carrusel ↔ foto, story), la de fecha más cercana (sin fecha al final) → `pieza_id` y `estado = 'publicada'`. Si la
  pieza se borra o sale de la campaña, la comprometida vuelve a `pendiente` (trigger en `piezas_plan` cuando
  `pieza_id` pasa a null).
- Si S85 ya está en `v5`: trigger de historial para `piezas_plan` (alta, fecha, estado). Si no, S85 lo agrega.
- Realtime: `piezas_plan` en la publicación.
- pgTAP `NN_piezas_plan.test.sql`: RLS S81 (ajeno no ve), el vínculo (formato, red, fecha más cercana, persona
  fundida, sin campaña no vincula, desvincular), el check, `on delete set null`.

### 2. Lo puro (`src/calculo/plan.js`, tests primero)
- `planDesdeInvitacion(creadores, campana)`: por cada creador en Invitado o Aceptó (nunca `rechazo`) sin plan, una
  fila por pieza de `piezas_por_formato`, con fechas repartidas parejo entre `desde` y `hasta` (`fechasRepartidas(desde,
  hasta, n)`; sin fechas en la campaña, sin fecha).
- `estadoPlan(fila, hoy)` → `publicada` \| `vencida` (fecha < hoy y pendiente) \| `hoy` \| `proxima` \| `sin_fecha`;
  `vencidasDe(plan, hoy)`.
- `cifrasCampana` (`calculo/seguimiento.js`): si un creador tiene plan, sus **comprometidas** son las filas del plan
  (si no, lo de siempre). Test de que no cambia nada en campañas sin plan.

### 3. El Radar (solo B)
- Carga: `piezas_plan` en `T` (opcional, `faltaLaTabla` como `responsables`), en `TABLAS_VIVO` (+ `CLAVES_VIVO`) y en la
  copia local (**`ESQUEMA_COPIA` sube**). `src/datos/plan.js`: `crearPlan(filas)`, `editarPlan(id, cambios)`,
  `borrarPlan(ids)` y su Deshacer.
- Vista de campaña, sección nueva **"Piezas comprometidas"** (`src/vistas/plan.js`, CSS `b/plan.css`): por creador, cada
  pieza con su formato, red, **fecha** (campo de fecha en línea), estado (**Pendiente** / **Publicada** con su link /
  **Vencida hace 3 días** en rojo con texto, no solo color) y quitar. "Agregar pieza" por creador.
- Sin plan todavía: **"Armar las piezas comprometidas"** muestra lo que va a crear (desde la invitación, con las fechas
  repartidas) y **"Crear N piezas"**; después se edita. Con la selección de S83 (si ya está): **"Mover fechas…"** (+/−
  N días) para varias.
- El calendario de Campañas (S32) muestra las piezas comprometidas del mes de las campañas que se ven (un punto por
  día con su número; P1 si no alcanza).
- Manual cap. 8.

## Criterios de aceptación
- [ ] Armar las piezas de una campaña con 3 creadores (uno con 2 reels y 1 story), cambiar una fecha, deshacer.
- [ ] Registrar el link de un reel (S56) deja **Publicada** la pieza comprometida correcta; borrarlo la deja Pendiente.
- [ ] Las cifras de la campaña (vista, lista, Clientes, reporte final) no cambian en campañas sin plan.
- [ ] Unitarios y pgTAP en verde; E2E `pruebas/s87-*.spec.mjs` escrito.
- [ ] La evidencia de HECHO es `pruebas/s87-*.spec.mjs` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)
