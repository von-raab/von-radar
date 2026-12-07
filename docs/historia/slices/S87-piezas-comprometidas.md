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

**2026-11-18, en `v5` (CI en pausa: todo verificado en local; los E2E corren cuando vuelva Actions).**

Qué quedó:
- **Base** (`20261118193709_piezas_plan.sql`, pgTAP `22_piezas_plan.test.sql`): la tabla con la RLS de S81 (una
  política por comando `to authenticated`), el vínculo en la base (`private.vincular_pieza` en `piezas`;
  `private.estado_plan` en `piezas_plan`), `private.formato_de` y `private.misma_persona`, Realtime e historial (S85 ya
  estaba en `v5`: `private.historial_piezas_plan`, accion `pieza` con `plan_id` y `cambio` comprometida / fecha /
  publicada / pendiente). La migración se renombró para ir después de `historial` (usa `private.anotar`).
- **Lo puro:** `calculo/plan.js` (`fechasRepartidas`, `planDesdeInvitacion`, `estadoPlan`, `vencidasDe`,
  `textoEstadoPlan`, `planDeCampana`, `planDeCreador`, `cuentasDelPlan`, `moverFecha`, `piezasPlanDelMes` y las frases de
  Deshacer); `cifrasCampana(filas, delPlan)` y `comprometidasPorPlan` en `calculo/seguimiento.js`; `reporteFinal` con
  `plan`. Sin plan, las cifras son exactamente las de antes (tests).
- **Radar (solo B):** `T.plan`, carga opcional, `TABLAS_VIVO`/`CLAVES_VIVO`, `ESQUEMA_COPIA` 4, `datos/plan.js`,
  `vistas/plan.js` + `b/plan.css`, los puntos del calendario y 5 acciones nuevas en `ACCIONES_DESHACER`.
- **"Mover fechas…"** (S83 llegó a `v5` mientras se hacía este slice): casillas por pieza con la selección pura de S83
  (`crearSeleccion`: clic, Shift + clic para el rango en el orden en que se ven, Esc), una barra con los días (+/−) y
  un solo guardado con un solo Deshacer, que no pisa una fecha que otra persona cambió después (`moverFechasPlan`).
  Casillas propias (`data-plan-sel`) y no `montarSeleccion`: la sección se repinta entera y S84 puede sumar su propia
  selección a la vista de la campaña sin que se crucen. Registrar o
  borrar una publicación relee las piezas de la campaña (`piezasCambiaron` de publicaciones.js → `releerPlan`).

Decisiones (reversibles):
- **Quien ya publicó también arma sus piezas** (el slice dice Invitado o Aceptó, "nunca rechazo"): al crearlas, la base
  vincula sus publicaciones ya registradas (`private.estado_plan` busca una publicación libre de la campaña), así que
  quedan Publicadas y no pendientes falsas.
- **Fechas repartidas sin el primer ni el último día** del período: con 1 pieza, la mitad; con 3, a un cuarto, la mitad
  y tres cuartos. Por creador (todos los creadores con 1 pieza caen el mismo día; se cambia en la fila).
- **La red** sale del formato (Reel, Story, Carrusel → Instagram; Video TikTok → TikTok; Short → YouTube); un Post o un
  Live, la única red del creador (redes seguidas) o de la campaña, si no sin red. Una publicación sin red (o `OTRA`)
  sirve para cualquier red; una sin familia de formato (un link cualquiera) sirve para cualquier formato.
- **Persona fundida** = la clave de `fundirPersonas` (`private.clave_usuario` de `personas.usuario`, la misma de
  `reporte_publico`), no `cuentas.usuario_norm`: dos personas pueden compartir un handle en redes distintas sin ser la
  misma, y el Radar no las funde.
- **El estado lo decide la base:** `authenticated` no tiene GRANT de `estado`; sí de `pieza_id` (el vínculo corre con
  el rol de quien registra la publicación: sin security definer), con el chequeo de que la publicación sea de la misma
  campaña (23514).
- **El formato** está cerrado por check a `FORMATOS` de `calculo/brief.js`; `plan.test.js` compara las dos listas.
- Sin plan y con algo que armar, la sección muestra solo "Armar las piezas comprometidas" (la lista de creadores
  vacíos sería ruido); si no hay nada que armar (invitaciones sin piezas), muestra a cada creador con **Agregar pieza**.

Lo que no se hizo:
- **El reporte público** (`reporte_publico`, la página del cliente) sigue contando lo comprometido desde
  `piezas_por_formato`: si el equipo agrega o quita piezas, el reporte interno y el público pueden diferir en
  "comprometidas". Cambiarlo toca una RPC pública: queda para cuando se revise el reporte.
- Quitar a un creador de la campaña no borra sus piezas comprometidas (no hay FK a `campana_creadores`); la vista no
  las muestra ni las cuenta. Deshacer "Quitar" lo devuelve con ellas.

Verificado en local: lint, typecheck, `npx vitest run` (3.000+ tests), los dos builds, `puente-libres`, `chequeo-datos`,
`bash scripts/base-local.sh todo` (41 archivos pgTAP) y la sección mirada en Chromium a 1280 y 390 px con el build de
test y una base de mentira (`page.route`). Prevuelo de producción (solo lectura) en `docs/salida-v5.md`.
- **Pulido de la base (2026-11-19, migración `pulido_base_v5`):**
  - Rendimiento: `private.estado_plan` y `private.vincular_pieza` llamaban `private.misma_persona` por cada publicación
    candidata de la campaña. Medido en base-local con 30 mil personas y una campaña de 300 creadores y 600
    publicaciones: crear 600 piezas comprometidas tomaba 9,4 s (15 ms cada una, un Seq Scan con la función por fila).
    Ahora buscan una vez la familia de la persona (`private.familia`, con el índice de expresión
    `personas_clave_usuario_idx` sobre `private.clave_usuario(usuario, id)`): 0,2 s. El índice también baja la CTE
    `gente` de `reporte_publico` de 55 ms a 5 ms. `misma_persona` queda (nadie más la usa en los triggers).
  - Quitar a un creador dejaba sus `piezas_plan` huérfanas (seguían en Mi día). Decisión: que se vayan con él, no
    filtrarlas. `quitar_creador` las borra (las de todos sus ids en esa campaña, solo si la RLS dejó borrar su fila) y
    `quitar_de_campana` devuelve además `{filas, plan}` para que Deshacer las vuelva a crear. Se descartó un FK a
    `campana_creadores` con cascade: una pieza comprometida va con el id base de una persona fundida, que puede no
    tener fila propia en la campaña. Al volver, son filas nuevas (otro id) y el Historial anota "comprometida" otra vez.
  - `reporte_publico` toma las piezas por formato de `piezas_plan` cuando un creador invitado desde el Radar las tiene
    (misma forma del JSON: los pgTAP de antes siguen en verde). En una fila del export no se toca: ahí `piezas` es lo
    publicado.
