# S85 — Historial: la base (cambios, notas y migración de lo que hay)

**Rama:** `s85-historial-base` · **Base:** `v5` · **Requiere:** la v4 en `main` y la rama `v5` · **Tamaño:** L ·
**Toca la base:** sí (solo base: la pantalla es S86)

> **Prompt para Conductor:**
> **Paso 0 (obligatorio):** corre `bash scripts/prerrequisitos.sh S85`. Si no dice `LISTO`, detente y reporta el mensaje.
> Lee `CLAUDE.md` (Responsables S81, "Firmas y cuentas borradas", "Deshacer siempre a la vista"),
> `docs/PRD-v5-trabajo-diario.md` (§4.4 y §4.5) y este archivo, y ejecuta el slice S85.
> Skills: `superpowers:test-driven-development`, `supabase`, `supabase-postgres-best-practices`.

## Por qué
Decisión U3: cada ficha (creador, campaña, propuesta) cuenta quién cambió qué y cuándo, y **es también el lugar de las
notas internas del equipo**: una sola línea de tiempo con las notas (autor y fecha) y los cambios automáticos. Este
slice deja la base; S86, la pantalla.

**Lo que existe hoy** (revisado el 2026-11-17):
- La "Nota del equipo" de un creador es un campo del editor (`nota`, en `src/vistas/alta-editor.js`) que se guarda como
  fila de `ediciones` (`persona_id`, `campo = 'nota'`, `valor`, `autor`, `creado`) y pisa en pantalla
  `contacto.nota_equipo`. Una sola nota por creador, la última gana.
- `contactos.extra.nota_equipo` también llega desde la planilla importada (la escribe el importador en cada carga).
- `ediciones` ya es un historial de los campos del editor (S19, `leerEdiciones`, `calculo/ediciones.js`).
- **Auditoría** (`actividad`, Más → Auditoría) es uso de la plataforma por persona: tipos e ids, sin qué cambió. No es
  historial de una ficha y **no se migra** (sigue igual, solo admin).
- Campañas y propuestas no tienen notas.

## Qué hacer (pgTAP primero, `bash scripts/base-local.sh todo`)

### 1. Tablas (migración `historial`)
- **`historial`** (solo la escriben triggers): `id`, `persona_id text` (FK `personas` on delete cascade),
  `campana_id text` (FK `campanas` on delete cascade), `propuesta_id bigint` (FK `propuestas` on delete cascade) —al
  menos uno no nulo—, `actor uuid` (FK `auth.users` on delete set null; **null = sistema**), `origen` (`equipo` \|
  `sistema` \| `cliente` \| `creador`), `accion text` (código corto: `alta`, `edito`, `estado`, `agrego`, `quito`,
  `responsable`, `paso`, `pieza`, `enlace`, `respuesta_cliente`, `confirmacion`, `formulario`, `brief`, `archivo`),
  `detalle jsonb` (objeto, ≤ 2 KB: `{campo, antes, despues}`, ids, conteos; **nunca valores de RUT, teléfono,
  dirección, correo, depto, código postal ni contacto del agente**: solo "cambió la dirección"), `recuperado boolean`
  (los del backfill), `creado timestamptz`. Índices: `(persona_id, creado desc)`, `(campana_id, creado desc)`,
  `(propuesta_id, creado desc)` parciales `where … is not null`, y `(origen, creado)` para la limpieza.
- **`notas`**: `id`, `persona_id` \| `campana_id` \| `propuesta_id` (**exactamente uno**, `num_nonnulls(...) = 1`),
  `autor uuid default auth.uid()` (FK on delete set null), `texto` (1–4.000), `menciones uuid[]` (≤ 20), `editada_en`,
  `borrada_en` (borrado suave: el Deshacer de S86 la devuelve; la limpieza las borra de verdad a los 30 días),
  `creado`. Índices por cada FK + `creado desc`. En Realtime (la ficha abierta ve la nota nueva de otro).
- RLS (modelo S81, `(select private.es_miembro())` primero):
  - `historial` y `notas` se leen si: `persona_id` no nulo y (`campana_id` nulo o visible) y (`propuesta_id` nulo o
    visible); o `campana_id in (select private.campanas_visibles())`; o `propuesta_id in (select
    private.propuestas_visibles())`. **Las notas de un creador las ve todo el equipo** (PRD §4.4).
  - `historial`: nadie inserta, edita ni borra desde la API (sin `grant`); `service_role` solo lee.
  - `notas`: insertar con `autor = (select auth.uid())` y viendo la ficha; editar (`texto`, `menciones`,
    `borrada_en`) solo el autor (`using` y `with check`); `borrada_en` también un admin. `grant` por columna.
  - Trigger `private.limpiar_menciones()` (before insert/update): deja en `menciones` solo a quien es del equipo
    (`private.es_del_equipo`) **y puede ver la ficha** (`private.puede_ver(user, persona, campaña, propuesta)`, nueva:
    admin, o quien la creó, o responsable, o importada; misma regla que `campanas_visibles()` pero para otro usuario).
- RPC `public.linea_de_tiempo(p_tipo text, p_id text, p_antes timestamptz default null, p_limite int default 50,
  p_sistema boolean default false)` (security invoker, la RLS decide): une `historial` y `notas` (sin las borradas de
  otros) de esa ficha, más nuevas primero, paginada por `creado`; tipo `persona` incluye lo de esa persona en
  campañas y propuestas que la persona que llama ve. Devuelve `(clase 'nota' | 'cambio', id, actor, origen, accion,
  detalle, texto, menciones, creado, editada_en, recuperado)`.

### 2. Los triggers (`after`, `for each row`, con `when (old.* is distinct from new.*)` donde aplique)
Una sola función `private.anotar(…)` (security definer, `search_path = ''`, sin `execute` para nadie) que arma la fila;
`actor = auth.uid()`, `origen = 'sistema'` si es null (importador, cron, captura), `'cliente'` si viene de una RPC
pública de lista (marca `radar.cambio_del_cliente`), `'creador'` desde `enviar_formulario`.

| Tabla | Qué se anota |
|---|---|
| `personas` | cambios de `usuario`, `nombre`, `comuna`, `nicho`, `personalidad` (etiqueta puesta / quitada), `foto` (sin la ruta). **No** `seg`, `er`, `tramo` ni `extra` (los mueve cada importación) |
| `ediciones` (insert) | `edito {campo, despues}` en la persona; sin `despues` si el campo es sensible; `campo = 'nota'` no se anota (pasa a `notas`, ver §3) |
| `cuentas` | alta y baja de una red, cambio de usuario |
| `campanas` | alta, nombre, cliente, fechas, `archivada_en`; cambios del brief como `brief` sin detalle |
| `campana_creadores` | `agrego` y `quito` (en la campaña **y** en la persona, una fila con los dos ids), `estado {antes, despues}`, `responsable` (de S84, si ya está en `v5`) |
| `campana_pasos` | alta, hecho / deshecho, cambio de responsable o fecha |
| `piezas` | `pieza` al registrar o asignar a una campaña (no las cifras: las mueve la captura) |
| `piezas_plan` | alta, fecha, estado (**si S87 ya está en `v5`; si no, lo agrega S87**) |
| `propuestas` | alta, estado (y si fue el cliente), creadores agregados o quitados de `seleccion` (`{agregados: [ids ≤ 50], quitados}`) |
| `responsables` | se sumó / salió alguien |
| `enlaces_publicos` | se creó, revocó o renovó un enlace (tipo, sin el token) |
| `respuestas_cliente` / `confirmaciones_cliente` | el cliente respondió (sí/no/duda, sin el comentario) / confirmó |
| `respuestas_formulario` | el creador respondió (acepta o no), **sin ningún dato del formulario** |

### 3. Migración de lo que hay (en la misma migración, repetible: no duplica si se vuelve a correr)
- **Notas:** por cada persona, la **última** fila de `ediciones` con `campo = 'nota'` y valor no vacío → una `notas` con
  ese `autor` y `creado` (texto recortado a 4.000). Las versiones anteriores de esa misma nota no se migran (eran la
  misma nota corregida).
- **Historial recuperado** (`recuperado = true`): `ediciones` (todos los campos, con la regla de sensibles),
  `campanas.created_at/created_by`, `propuestas.created_at/owner`, `campana_pasos.hecho_at/hecho_por`,
  `responsables.created_at/agregado_por`, `respuestas_cliente.updated_at`, `respuestas_formulario.created_at` y las
  piezas con `extra.origen = 'radar'` (sin autor: "Alguien del equipo").
- `contactos.extra.nota_equipo` (de la planilla) **no se mueve** (PRD §4.5): S86 la muestra como "Nota de la planilla".

### 4. Limpieza
`private.limpiar_historial()` + job pg_cron `limpiar-historial` (`15 4 * * 0`): borra `historial` con `origen =
'sistema'` de más de 180 días y `notas` con `borrada_en` de más de 30 días. El equipo y el cliente no se borran.

## Criterios de aceptación
- [ ] pgTAP `supabase/tests/database/NN_historial.test.sql` (el número que siga): RLS con `admin`, `equipo`,
  `equipo2` y ajeno (lo de una campaña ajena no se ve ni en la ficha del creador); cada trigger de la tabla anota lo
  que dice y nada más; **ningún `detalle` contiene un RUT, teléfono, dirección o correo sintéticos** que se escribieron
  en el test; importar (como `service_role`) 200 personas con `seg` nuevo no deja filas; una nota con mención a quien
  no ve la campaña queda sin esa mención; editar la nota de otro falla; el backfill crea la nota migrada una vez;
  `linea_de_tiempo` pagina y oculta el sistema por defecto; la limpieza.
- [ ] `pgTAP 17_eliminar_usuario` sigue verde (las FK nuevas a `auth.users` son `on delete set null`).
- [ ] `docs/supabase.md` y `CLAUDE.md` (tabla de la base) al día. La migración se aplica antes del merge a `main`.
- [ ] La evidencia de HECHO es `supabase/tests/database/*historial*.test.sql` en `origin/v5`.

## Notas de ejecución
(Las escribe quien ejecuta el slice.)

**2026-11-18, en `v5` (sin PR: la CI está en pausa).** Migración `20261118191946_historial.sql`, pgTAP
`22_historial.test.sql` (123 aserciones; primero en rojo, después la migración) y `01_estructura` con las dos tablas
nuevas. `bash scripts/base-local.sh todo` en verde (40 archivos), con `17_eliminar_usuario` sin cambios. Salida:
`docs/salida-v5.md` (creado), sección "Historial y notas (S85)".

Decisiones:
- **Una función por tabla** (`private.historial_<tabla>()`, security definer, sin EXECUTE) que llama a `private.anotar`.
  Los triggers también son definer: si no, quien escribe necesitaría EXECUTE sobre `anotar`, que el slice pide cerrado.
- **Origen:** `cliente` si `radar.cambio_del_cliente = 'si'` (ya lo marcaba `confirmar_lista`) o la tabla es del cliente;
  `creador` en `respuestas_formulario` y, sin sesión, cuando el JWT es `anon` (lo único que escribe `enviar_formulario`
  fuera de su tabla es el estado en `campana_creadores`). Así no hubo que reescribir `enviar_formulario` (S95 lo hará).
- **`fuente`** (columna nueva, única parcial, fuera de la API): la fila de origen de lo que la migración recupera
  (`ediciones:<id>`, `campanas:<id>`, …). El trigger en vivo pone la misma, así `recuperar_historial()` se puede volver a
  correr (después del merge, por las notas escritas en la ventana) sin duplicar nada.
- **Lo que se borra en cascada no deja fila:** `anotar` descarta si la persona, campaña o propuesta ya no existe (si no,
  borrar una persona con cuentas o una campaña con creadores fallaba por la FK de `historial`). También descarta un
  `actor` que ya no está en `auth.users`.
- **Nota migrada:** la última fila `nota` de cada persona; si quedó vacía (la borraron), no hay nota.
- **Acciones y detalles:** `personas`/`campanas` `edito {campo, antes, despues}` (texto cortado a 200), personalidad
  `{puestas, quitadas}`, foto `{campo}`; archivar = `estado {campo: archivada}`; selección de propuesta `agrego`/`quito`
  con `{agregados, quitados, n_*}`; pasos `paso {paso_id, paso, cambio}`; piezas `pieza {cambio: registrada | asignada}`;
  enlaces `enlace {tipo, cambio: creado | renovado | revocado}`. Un detalle > 2 KB pierde antes/después/listas.
- No se anota el alta de una persona ni el "se sumó" del creador como responsable (ya lo dice el alta).
- **S84 y S87 no estaban en `v5`:** el responsable por creador se lee con `to_jsonb(...) -> 'responsable'` (cuando S84
  agregue la columna, se anota sin tocar esto); `piezas_plan` lo agrega S87.
- `linea_de_tiempo` devuelve además `borrada_en`: la nota borrada vuelve solo a su autor, para el Deshacer de S86.
- Prevuelo (producción, solo lectura): sin choques de nombres, pg_cron instalado, 0 "Notas del equipo" y 0 ediciones;
  1 campaña del Radar. No cambia nada visible: el manual no cambia (S86 trae la pantalla).
- **Pulido de la base (2026-11-19, migración `pulido_base_v5`):** la política de SELECT de `notas` dejaba leer por
  REST las notas borradas de otros autores (`linea_de_tiempo` las filtraba, la tabla no). Ahora una borrada la ven
  solo su autor y un admin, los mismos que pueden devolverla. Consecuencia en Realtime: el UPDATE que la borra ya no
  llega a los demás (no pueden leer la fila nueva), así que la ficha abierta de otro la sigue mostrando hasta que la
  vuelva a abrir; devolverla sí llega a todos. Se aceptó: el dato deja de estar a la vista y el retraso es solo visual.
