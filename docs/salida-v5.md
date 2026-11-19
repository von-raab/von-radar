# Salida de la v5 a producción (tercer despliegue)

El paso a paso para llevar la rama `v5` a producción. Va **después** de `mejoras` (`docs/salida-mejoras.md`), que va
después de la v4 (`docs/salida-v4.md`): no se empieza hasta que `mejoras` esté mergeada en `main`, con su prueba de humo
hecha. Mismas reglas: lo hace el **dev** (quien tiene la terminal y las cuentas de la agencia), con la CLI del repo
(`npx supabase`, 2.120.0), las migraciones **antes** del merge y siempre con `--dry-run` primero. Ninguna clave va a un
chat, un PR ni un commit. Se hace **en orden**; si un paso falla y su "Si falla" no lo resuelve, **detente**: el Radar
sigue con `mejoras` mientras no hayas mergeado.

> **Este documento crece con la v5.** Cada slice con migración agrega su sección en "Detalle de lo que cambia la base";
> la revisión final de la ola completa los pasos generales (etiqueta, PR, CI, respaldo, ventana, merge, prueba de humo),
> que siguen el mismo molde que `docs/salida-mejoras.md`, pasos 0 a 11.

- **Dev:** quien tiene la terminal y las cuentas de GitHub, Supabase y Vercel de la agencia.
- **Admin del Radar:** una persona con rol admin dentro del Radar.

## Datos fijos

| Qué | Valor |
|---|---|
| Rama que se lleva a producción | `v5` (= `mejoras` + los slices S83–S102 que estén en `origin/v5`) |
| Etiqueta de vuelta atrás | `antes-de-v5` → el commit de `main` con `mejoras` ya mergeada |
| Migraciones nuevas (en orden de timestamp) | `20261118191946_historial.sql` (S85), `20261118193443_personalidad_lote.sql` (S83), `20261118193709_piezas_plan.sql` (S87), `20261118195748_linea_de_tiempo_fichas.sql` (S86), `20261118200730_lote_en_campana.sql` (S84), `20261118201702_esperando_cliente.sql` (S88), `20261118205022_recordatorios.sql` (S89), `20261119033326_favoritos.sql` (S91). Las de los demás slices se suman acá, en su orden |
| Producción esperada antes de la v5 | la v4 y `mejoras` aplicadas: **41** migraciones, la última `20261118133549` |

## Pasos (resumen; los completa la revisión final de la ola)

| # | Paso | Quién | Cuándo |
|---|---|---|---|
| 0 | Requisitos y chequeo previo (solo lectura): 41 migraciones, la última `20261118133549` | dev | antes |
| 1 | La etiqueta `antes-de-v5` y el PR `v5` → `main` (merge commit) | dev | antes |
| 2 | La CI del PR, toda en verde (incluido `Migraciones, seed y RLS` con los pgTAP nuevos) | dev | antes |
| 3 | Respaldo de la base antes de migrar | dev | antes, el mismo día |
| 4 | Prevuelo de cada migración (secciones de abajo) | dev | antes |
| 5 | **Ventana:** `npx supabase db push --linked --dry-run`, que liste exactamente las migraciones de "Datos fijos"; después `db push` y la "Verificación" de cada sección | dev | ventana |
| 6 | **Ventana:** mergear a mano y esperar a Vercel | dev | ventana |
| 7 | Después del merge: lo que pida cada sección (por ejemplo, volver a correr `private.recuperar_historial()`) | dev | después |
| 8 | Prueba de humo | admin del Radar + dev | después |

---

# Detalle de lo que cambia la base

## Historial y notas (S85)

**Migración:** `supabase/migrations/20261118191946_historial.sql`. Crea dos tablas, una RPC, triggers en 13 tablas, un
job de pg_cron, y migra lo que hay. No cambia ni borra ninguna fila existente.

| Qué | Antes | Después |
|---|---|---|
| `historial` | no existe | una fila por cambio de una ficha (creador, campaña, propuesta). La escriben solo los triggers (`private.anotar`); `authenticated` solo lee lo de las fichas que ve (S81); `service_role` solo lee. Sin datos de contacto |
| `notas` | no existe ("Nota del equipo" era una fila de `ediciones` con `campo = 'nota'`) | las notas del equipo, con autor, menciones y borrado suave. En Realtime |
| Triggers `after` | — | en `personas`, `ediciones`, `cuentas`, `campanas`, `campana_creadores`, `campana_pasos`, `piezas`, `propuestas`, `responsables`, `enlaces_publicos`, `respuestas_cliente`, `confirmaciones_cliente` y `respuestas_formulario` |
| RPC | — | `linea_de_tiempo(text, text, timestamptz, integer, boolean)`, security invoker, solo `authenticated` |
| pg_cron | — | `limpiar-historial`, domingos 04:15 UTC: lo del sistema de más de 180 días y las notas borradas hace más de 30 |
| Lo que hay | — | `private.recuperar_historial()`: la última "Nota del equipo" de cada creador pasa a `notas`; los eventos conocidos entran con `recuperado = true`. `contactos.extra.nota_equipo` no se mueve |

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos: ninguna fila de personas.

```sql
select
 (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in ('historial', 'notas')) as choque_tablas,          -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.proname in ('linea_de_tiempo', 'anotar', 'puede_ver',
     'recuperar_historial', 'limpiar_historial', 'limpiar_menciones', 'firmar_nota', 'campo_sensible', 'recortar',
     'detalle_edicion')) as choque_funciones,                                                       -- 0
 (select count(*) from pg_extension where extname = 'pg_cron') as pg_cron,                           -- 1
 (select count(*) from cron.job where jobname = 'limpiar-historial') as job,                          -- 0
 (select count(*) from public.ediciones where campo = 'nota') as ediciones_nota,
 (select count(distinct persona_id) from public.ediciones where campo = 'nota') as personas_con_nota,
 (select count(*) from public.ediciones where campo <> 'nota') as ediciones_otras,
 (select count(*) from public.campanas where origen <> 'import') as campanas_radar,
 (select count(*) from public.propuestas) as propuestas,
 (select count(*) from public.campana_pasos where hecho_at is not null) as pasos_hechos,
 (select count(*) from public.respuestas_cliente) as respuestas_cliente,
 (select count(*) from public.respuestas_formulario) as respuestas_formulario,
 (select count(*) from public.piezas where extra ->> 'origen' = 'radar') as piezas_radar;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `choque_tablas` 0,
`choque_funciones` 0, `pg_cron` 1, `job` 0; `ediciones_nota` 0 (ninguna "Nota del equipo" escrita en el editor),
`ediciones_otras` 0, `campanas_radar` 1, `propuestas` 0, `pasos_hechos` 0, `respuestas_cliente` 0,
`respuestas_formulario` 0, `piezas_radar` 0. Con eso, la migración crearía **0 notas y unas pocas filas recuperadas**
(el alta de esa campaña). La consulta de responsables no se corrió: la tabla llega con la v4. Si el día del despliegue
los conteos son mucho mayores (miles de ediciones), la migración igual es un `insert … select` por fuente; no hace falta
nada distinto.

### Riesgo en la ventana

**Bajo.** Crear los triggers toma un bloqueo corto en cada una de las 13 tablas (las escrituras que coincidan esperan
milisegundos) y `alter publication supabase_realtime add table notas` es instantáneo. Entre el `db push` y el merge, la
versión publicada (`mejoras`) sigue igual: los triggers solo agregan filas a `historial` y nada de esa versión lee
`historial` ni `notas`. Lo único que se puede perder es **una "Nota del equipo" escrita en el editor dentro de la
ventana**: la versión vieja la guarda en `ediciones` y la migración ya corrió. Por eso, después del merge (paso 7):

```sql
select private.recuperar_historial();   -- repetible: no duplica lo que ya migró
```

No corras el importador durante la ventana (no rompe nada, pero sus altas se anotan como `sistema` y es más fácil
revisar con la ventana tranquila).

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118191946_historial.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

1. Las tablas, la RPC y el job:
   ```sql
   select (select count(*) from pg_class where relname in ('historial', 'notas') and relnamespace = 'public'::regnamespace) tablas,   -- 2
          (select bool_and(relrowsecurity) from pg_class where relname in ('historial', 'notas') and relnamespace = 'public'::regnamespace) rls,  -- true
          has_function_privilege('anon', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean)', 'EXECUTE') anon_rpc,  -- false
          (select schedule from cron.job where jobname = 'limpiar-historial') cron,   -- 15 4 * * 0
          (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notas') realtime,  -- 1
          (select count(*) from pg_trigger where not tgisinternal and tgname like '%historial%') triggers;   -- 21 (23 con S87: piezas_plan_historial y _alta)
   ```
2. Lo migrado (conteos, sin leer textos): `select count(*) from public.notas;` = `personas_con_nota` del prevuelo menos
   las que quedaron vacías; `select origen, count(*) from public.historial where recuperado group by 1;`.
3. Ningún detalle con datos de contacto (tiene que dar 0):
   ```sql
   select count(*) from public.historial
    where detalle ? 'despues' and detalle ->> 'campo' in ('rut', 'telefono', 'email', 'direccion', 'depto', 'cp',
      'nombre_ficha', 'agente', 'agente_email', 'agente_tel', 'foto');
   ```
4. Prueba de humo (paso 8), con una cuenta `equipo`: cambiar la comuna de un creador de prueba en el editor y
   comprobar en el SQL Editor que hay una fila nueva: `select accion, origen, detalle ->> 'campo' from public.historial
   order by id desc limit 1;` → `edito`, `equipo`, `comuna`. La pantalla del historial llega con S86.
5. **Advisors:** el Security Advisor no suma avisos nuevos de `historial` ni `notas` (RLS activa, funciones con
   `search_path` fijo). `private.puede_ver` es security definer en `private` (no se expone en la Data API).

### Vuelta atrás

La app de `mejoras` no usa nada de esto: si algo anda mal, se puede sacar sin tocar la app. **Se pierde lo anotado y
las notas escritas después del despliegue** (las "Notas del equipo" de antes siguen en `ediciones`). Antes, si hay notas
nuevas, respáldalas (paso 3 de `docs/salida-mejoras.md`, el respaldo semanal). En el SQL Editor:

```sql
select cron.unschedule('limpiar-historial');
do $$
declare r record;
begin
  for r in select tgname, tgrelid::regclass t from pg_trigger
            where not tgisinternal and tgname like '%historial%' and tgrelid::regclass::text not in ('historial') loop
    execute format('drop trigger %I on %s', r.tgname, r.t);
  end loop;
end $$;
drop function public.linea_de_tiempo(text, text, timestamptz, integer, boolean);
drop table public.notas, public.historial;
drop function private.anotar(text, jsonb, text, text, bigint, text, text), private.recuperar_historial(),
  private.limpiar_historial(), private.limpiar_menciones(), private.firmar_nota(), private.puede_ver(uuid, text, text, bigint),
  private.detalle_edicion(text, jsonb), private.recortar(jsonb), private.campo_sensible(text),
  private.historial_personas(), private.historial_ediciones(), private.historial_cuentas(), private.historial_campanas(),
  private.historial_campana_creadores(), private.historial_campana_pasos(), private.historial_piezas(),
  private.historial_propuestas(), private.historial_responsables(), private.historial_enlaces(), private.historial_publico();
delete from supabase_migrations.schema_migrations where version = '20261118191946';
```

Con la app de la v5 ya mergeada (S86 en adelante lee `notas` y `linea_de_tiempo`), volver atrás la base exige volver
atrás también la app (la etiqueta `antes-de-v5`).

## Etiquetar en lote (S83)

**Migración:** `supabase/migrations/20261118193443_personalidad_lote.sql`. Solo agrega una función: no crea ni cambia tablas, políticas ni
filas.

| Qué | Antes | Después |
|---|---|---|
| RPC `cambiar_personalidad_lote(text[], text, boolean) returns text[]` | no existe (la barra de los elegidos no tenía "Etiquetar…") | pone o quita una etiqueta de `personas.personalidad` a hasta 500 creadores en un UPDATE y devuelve solo los ids que cambiaron. Security invoker (RLS "miembros editan sus columnas" y el grant de columnas de `personas`), `search_path` vacío, más de 500 ids → error `VR010`. EXECUTE solo para `authenticated` |

La pantalla (casillas en Creadores y Scouting, la barra, Deshacer) no toca la base fuera de esta RPC: agregar a una
propuesta o a una campaña usa lo que ya había (`propuestas` con versión, `campana_creadores`, `quitar_creador`).

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'cambiar_personalidad_lote') as choque,                      -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'cambiar_personalidad') as unitaria,                         -- 1 (llega con la v4)
 (select data_type || ' ' || is_nullable from information_schema.columns
   where table_schema = 'public' and table_name = 'personas' and column_name = 'personalidad') as columna,  -- jsonb NO
 (select count(*) from public.personas where jsonb_typeof(personalidad) <> 'array') as no_arreglo,       -- 0
 (select string_agg(privilege_type, ',' order by privilege_type) from information_schema.column_privileges
   where table_schema = 'public' and table_name = 'personas' and column_name = 'personalidad'
     and grantee = 'authenticated') as grant_columna;                                                     -- incluye UPDATE
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `choque` 0, `unitaria` 0 (la
trae la v4, `20261116170452_cambiar_personalidad`), `columna` `jsonb NO`, `no_arreglo` 0 (de 6.504 personas),
`grant_columna` `INSERT,SELECT,UPDATE`, y la política de UPDATE de `personas` es "miembros editan sus columnas"
(`private.es_miembro()`). Con eso la función se crea sin choque y aplica la misma regla que la de la v4.

### Riesgo en la ventana

**Ninguno para la app publicada:** crear una función no toma bloqueos sobre `personas` y la versión de `mejoras` no la
llama. Después del merge, un lote de 500 es un UPDATE de hasta 500 filas de `personas` (con los triggers de historial
de S85, una fila de `historial` por creador que cambió): milisegundos.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118193443_personalidad_lote.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select has_function_privilege('authenticated', 'public.cambiar_personalidad_lote(text[], text, boolean)', 'EXECUTE') auth,  -- true
       has_function_privilege('anon', 'public.cambiar_personalidad_lote(text[], text, boolean)', 'EXECUTE') anon,           -- false
       (select prosecdef from pg_proc where oid = 'public.cambiar_personalidad_lote(text[], text, boolean)'::regprocedure) definer,  -- false
       (select proconfig from pg_proc where oid = 'public.cambiar_personalidad_lote(text[], text, boolean)'::regprocedure) config;   -- {search_path=""}
```

Prueba de humo (paso 8), con una cuenta `equipo`: en **Creadores**, elegir dos creadores de prueba, **Etiquetar…** con
una etiqueta nueva ("Prueba salida", por ejemplo) → el aviso dice "«Prueba salida» puesta a 2"; **Deshacer** → "Deshecho:
…" y la etiqueta ya no está en sus fichas. En el SQL Editor (conteo, sin leer filas):
`select count(*) from public.personas where personalidad ? 'Prueba salida';` → 0.

### Vuelta atrás

La app de `mejoras` no la usa. Para sacarla:

```sql
drop function public.cambiar_personalidad_lote(text[], text, boolean);
delete from supabase_migrations.schema_migrations where version = '20261118193443';
```

Con la app de la v5 ya mergeada, sin la función "Etiquetar…" de la barra falla con el error genérico (lo demás del
lote sigue): volver atrás la base exige volver atrás también la app (la etiqueta `antes-de-v5`).

## Piezas comprometidas con fecha (S87)

**Migración:** `supabase/migrations/20261118193709_piezas_plan.sql`. Va **después** de la de historial (S85): usa
`private.anotar`. Crea una tabla, cuatro funciones en `private` (tres triggers y dos helpers), un trigger en `piezas` y
dos de historial. No cambia ni borra ninguna fila existente: ninguna campaña tiene piezas comprometidas hasta que alguien
las arma en el Radar.

| Qué | Antes | Después |
|---|---|---|
| `piezas_plan` | no existe (lo comprometido era `campana_creadores.extra.piezas_por_formato`, un conteo) | una fila por pieza comprometida: campaña, creador, formato (los del brief), red, fecha, `estado` (`pendiente` \| `publicada`) y `pieza_id` (la publicación que la cumple). RLS de S81 (quien ve la campaña), una política por comando `to authenticated`. `authenticated` crea (sin `estado` ni `pieza_id`), edita red, formato, fecha, orden y `pieza_id`, lee y borra; `anon`, nada. En Realtime |
| Trigger en `piezas` | — | `piezas_vincular_plan` (after insert or update of `campana_id`, `link`): una publicación con campaña cumple la pieza comprometida pendiente de esa campaña y persona (o una fundida, `private.misma_persona`), de la misma red si la tiene, con formato compatible (`private.formato_de`) y la fecha más cercana; si sale de la campaña, la suelta |
| Triggers en `piezas_plan` | — | `piezas_plan_estado` (el estado lo decide la base; una pieza nueva toma una publicación libre de su campaña), `piezas_plan_firma` (`firmar_cambio`), `piezas_plan_updated_at`, `piezas_plan_historial_alta` y `piezas_plan_historial` (S85: alta, fecha y estado) |
| Permisos | `private.clave_usuario` solo para las RPC definer | también `execute` para `authenticated` y `service_role` (el vínculo corre con el rol de quien escribe: el Radar o el importador) |

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos.

```sql
select
 (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'piezas_plan') as choque_tabla,                       -- 0
 (select count(*) from pg_proc p where p.pronamespace = 'private'::regnamespace
   and p.proname in ('formato_de', 'misma_persona', 'estado_plan', 'vincular_pieza', 'historial_piezas_plan')) as choque_funciones,  -- 0
 (select count(*) from pg_proc p where p.pronamespace = 'private'::regnamespace
   and p.proname in ('clave_usuario', 'firmar_cambio', 'cuenta_borrada', 'campanas_visibles', 'anotar')) as dependencias,  -- 5
 (select string_agg(t.tgname, ',' order by t.tgname) from pg_trigger t
   where t.tgrelid = 'public.piezas'::regclass and not t.tgisinternal) as triggers_piezas,
 (select count(*) from public.piezas) as piezas,
 (select count(*) from public.piezas where campana_id is not null) as piezas_con_campana,
 (select string_agg(distinct coalesce(tipo, '(null)'), ',') from public.piezas) as tipos;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `choque_tabla` 0,
`choque_funciones` 0; de las dependencias estaban `clave_usuario` y `firmar_cambio` (las otras tres llegan con la v4 —
`cuenta_borrada`, `campanas_visibles` — y con S85 — `anotar` —: el día del despliegue tienen que ser **5**);
`triggers_piezas` solo `piezas_updated_at` (con S85 se suman `piezas_historial` y `piezas_historial_alta`); `piezas` 28,
`piezas_con_campana` 0, `tipos` `IG_VIDEO,TK_VIDEO` (los dos tienen familia: video). Con eso, la migración no vincula nada
al aplicarse.

### Riesgo en la ventana

**Bajo.** Crear la tabla es instantáneo; el trigger nuevo de `piezas` toma un bloqueo corto de esa tabla. Entre el
`db push` y el merge, la versión publicada (`mejoras`) sigue igual: no lee `piezas_plan`, y registrar una publicación
solo corre el trigger nuevo, que busca piezas comprometidas que todavía no existen (no encuentra nada y sigue). La app de
la v5 carga `piezas_plan` como tabla opcional: si por error se desplegara antes de la migración, abre igual, sin la
sección (la carga la deja vacía).

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118193709_piezas_plan.sql después de 20261118191946_historial.sql
npx supabase db push --linked
```

### Verificación

1. La tabla, sus permisos y Realtime:
   ```sql
   select (select relrowsecurity from pg_class where oid = 'public.piezas_plan'::regclass) rls,                 -- true
          (select count(*) from pg_policies where tablename = 'piezas_plan') politicas,                         -- 4
          has_table_privilege('anon', 'public.piezas_plan', 'SELECT') anon_lee,                                -- false
          has_column_privilege('authenticated', 'public.piezas_plan', 'estado', 'UPDATE') escribe_estado,      -- false
          (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'piezas_plan') realtime,  -- 1
          (select count(*) from pg_trigger where tgname = 'piezas_vincular_plan') vinculo;                      -- 1
   ```
2. Prueba de humo (paso 8), con una cuenta `equipo` y una campaña de prueba del Radar con un creador invitado con 1
   Reel: en la vista de la campaña, "Armar las piezas comprometidas" → "Crear 1 pieza"; pegar en Publicaciones el link
   de un reel de ese creador y guardar: la pieza pasa a **Publicada**. En el SQL Editor:
   `select estado, pieza_id is not null from public.piezas_plan order by id desc limit 1;` → `publicada`, `true`.
   Borrar la publicación (y la campaña de prueba al final): la pieza vuelve a **Pendiente**.
3. **Advisors:** sin avisos nuevos de `piezas_plan` (RLS activa, índices en las FK, funciones con `search_path` fijo).

### Vuelta atrás

La app de `mejoras` no usa nada de esto. **Se pierden las piezas comprometidas armadas después del despliegue** (las
publicaciones no se tocan). En el SQL Editor:

```sql
drop trigger piezas_vincular_plan on public.piezas;
drop table public.piezas_plan;   -- se lleva sus triggers, sus políticas y su lugar en supabase_realtime
drop function private.vincular_pieza(), private.estado_plan(), private.historial_piezas_plan(),
  private.formato_de(text), private.misma_persona(text, text);
revoke execute on function private.clave_usuario(text, text) from authenticated, service_role;
delete from supabase_migrations.schema_migrations where version = '20261118193709';
```

Con la app de la v5 ya mergeada, la vista de la campaña deja de mostrar la sección (la carga trae la tabla vacía), pero
volver atrás la base sin volver atrás la app deja errores al armar: vuelve atrás también la app (la etiqueta
`antes-de-v5`). Si se vuelve atrás S85 (su sección), corre esto antes: su `drop` de triggers `%historial%` se lleva los
dos de `piezas_plan`, pero no la función `private.historial_piezas_plan()`.

## La línea de tiempo dice de qué ficha es cada evento (S86)

**Migración:** `supabase/migrations/20261118195748_linea_de_tiempo_fichas.sql`. Va **después** de la de S85 (la
necesita). No toca datos: vuelve a crear la RPC `linea_de_tiempo` con tres columnas más al final (`persona_id`,
`campana_id`, `propuesta_id`), para que la pantalla del Historial diga "pasó a @ana de Invitado a Aceptó en «Verano»".
Cambiar lo que devuelve una función exige `drop` + `create`, así que la migración también vuelve a dar sus permisos.

| Qué | Antes (S85) | Después |
|---|---|---|
| `public.linea_de_tiempo(text, text, timestamptz, integer, boolean)` | 12 columnas | las mismas 12 + `persona_id text`, `campana_id text`, `propuesta_id bigint`. Sigue security invoker (la RLS de S85 decide), `execute` solo para `authenticated` |

### Prevuelo (solo lectura)

Antes del `db push` de la v5 (la RPC llega con S85 en el mismo push, así que todavía no existe):

```sql
select
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'linea_de_tiempo') as linea_de_tiempo,          -- 0
 (select count(*) from supabase_migrations.schema_migrations where version = '20261118195748') as ya_aplicada;  -- 0
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4): `linea_de_tiempo` 0, `equipo_asignable` 0
(llega con la v4), la publicación `supabase_realtime` existe y la última migración es `20261110140035`: como se
esperaba. Si `linea_de_tiempo` diera 1 sin que S85 figure aplicada, **detente** (alguien la creó a mano).

### Riesgo en la ventana

**Muy bajo.** Entre el `drop` y el `create` (la misma transacción de la migración) nadie puede llamar la RPC, y la
versión publicada (`mejoras`) no la usa. No bloquea tablas ni toca filas.

### Aplicar

En el mismo `db push` de la v5 (paso 5): el `--dry-run` la lista después de `20261118191946_historial.sql` (S85),
`20261118193443_personalidad_lote.sql` (S83) y `20261118193709_piezas_plan.sql` (S87).

### Verificación

```sql
select pg_get_function_result('public.linea_de_tiempo(text, text, timestamptz, integer, boolean)'::regprocedure) like
         '%persona_id text, campana_id text, propuesta_id bigint)' as columnas,                          -- true
       has_function_privilege('authenticated', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean)', 'EXECUTE') auth,  -- true
       has_function_privilege('anon', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean)', 'EXECUTE') anon,           -- false
       (select prosecdef from pg_proc where oid = 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean)'::regprocedure) definer;  -- false
```

Prueba de humo (paso 8), con una cuenta `equipo`: abrir la ficha de un creador de prueba → sección **Historial**:
escribir una nota con una @mención, editarla, borrarla y "Deshacer"; en una campaña, "Historial (N)" de la cabecera
lleva a la sección y los cambios de estado dicen de qué creador son.

### Vuelta atrás

Volver a la RPC de S85 (sin las tres columnas): en el SQL Editor, `drop function public.linea_de_tiempo(text, text,
timestamptz, integer, boolean);`, pegar el bloque `create or replace function public.linea_de_tiempo(...)` de
`20261118191946_historial.sql` con su `comment`, `revoke` y `grant`, y `delete from supabase_migrations.schema_migrations
where version = '20261118195748';`. La app de la v5 la necesita: si la v5 ya está mergeada, vuelve atrás también la app
(`antes-de-v5`); sin ella, la pantalla del Historial no nombra la campaña ni el creador de cada cambio (dice solo "pasó de
Invitado a Aceptó"), pero no se cae.

## Lote en la campaña y responsable por creador (S84)

**Migración:** `supabase/migrations/20261118200730_lote_en_campana.sql`. Agrega una columna, dos índices, un trigger y dos
funciones. No cambia políticas ni filas.

| Qué | Antes | Después |
|---|---|---|
| `campana_creadores.responsable` | no existe | `uuid` que acepta null, `references auth.users on delete set null`: quién del equipo sigue a ese creador en esa campaña. Sin valor por defecto: agregarla no reescribe la tabla |
| Índices | los 3 de siempre | `campana_creadores_campana_responsable_idx (campana_id, responsable)` y `campana_creadores_responsable_idx (responsable) where responsable is not null` (la FK) |
| Trigger `campana_creadores_validar_responsable` | no existe | before insert or update of `responsable`: null o alguien de `miembros` (`private.es_del_equipo`, de la v4); si no, `VR004` "esa persona no es del equipo" |
| `grant update (responsable)` a `authenticated` | (la tabla ya da UPDATE entero) | escrito para la columna; la RLS de S81 decide en qué filas |
| RPC `guardar_estado_creadores(text, jsonb, text) returns jsonb` | no existe | el estado de hasta 500 creadores (grupos de ids de una persona fundida) en un paso, atómica (`VR011` si uno no está, `VR010` si son más de 500), devuelve `[{ids, antes}]`. Security invoker, `search_path` vacío, EXECUTE solo `authenticated` |
| RPC `asignar_creadores(text, text[], uuid, boolean, uuid)` | no existe | el responsable de hasta 2.000 filas; devuelve `(persona_id, antes)` de las que cambiaron; con `p_revisar`, solo las que siguen con `p_era` (Deshacer). Security invoker, `search_path` vacío, EXECUTE solo `authenticated` |

El historial de S85 ya anota el cambio de `responsable` (su trigger lo lee con `to_jsonb`, sin depender de esta columna).
La app sube `ESQUEMA_COPIA` a 5: la copia local de antes se descarta y se arma de nuevo con la carga.

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
 (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'campana_creadores'
   and column_name = 'responsable') as columna_choque,                                                     -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
   and p.proname in ('guardar_estado_creadores', 'asignar_creadores')) as rpc_choque,                     -- 0
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private'
   and p.proname = 'es_del_equipo') as es_del_equipo,                                                      -- 1 (llega con la v4)
 (select count(*) from pg_indexes where schemaname = 'public' and indexname in
   ('campana_creadores_campana_responsable_idx', 'campana_creadores_responsable_idx')) as indices_choque,  -- 0
 (select count(*) from pg_trigger where tgname = 'campana_creadores_validar_responsable') as trigger_choque, -- 0
 (select count(*) from public.campana_creadores) as filas,
 (select pg_size_pretty(pg_total_relation_size('public.campana_creadores'))) as tamano;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `columna_choque` 0, `rpc_choque`
0, `es_del_equipo` 0 (la trae la v4, `20261116124433_responsables`: el trigger y `asignar_creadores` la llaman, así que
esta migración va después de la v4, como toda la v5), `indices_choque` 0, `trigger_choque` 0; `campana_creadores` con 32 filas y 64 kB, triggers
`campana_creadores_firma` y `campana_creadores_updated_at`, `authenticated` con DELETE, INSERT, SELECT y UPDATE sobre la
tabla, la tabla en `supabase_realtime` y `guardar_estado_creador` presente. 5 miembros con cuenta.

### Riesgo en la ventana

**Bajo.** `alter table … add column` sin valor por defecto toma un bloqueo exclusivo de `campana_creadores` por
milisegundos (cambia el catálogo, no reescribe las 32 filas); los dos índices sobre 32 filas son instantáneos. La app de
`mejoras` pide sus columnas por nombre (no ve la nueva) y al deshacer "Quitar" no manda `responsable`: sigue igual. Lo
único que cambia para ella es que el trigger corre en cada INSERT (siempre con null: pasa sin consultar nada).

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118200730_lote_en_campana.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select (select data_type || ' ' || is_nullable from information_schema.columns where table_schema = 'public'
         and table_name = 'campana_creadores' and column_name = 'responsable') columna,                          -- uuid YES
       (select confdeltype from pg_constraint where conrelid = 'public.campana_creadores'::regclass
         and contype = 'f' and confrelid = 'auth.users'::regclass
         and conkey = array[(select attnum from pg_attribute where attrelid = 'public.campana_creadores'::regclass
                             and attname = 'responsable')]) borrar,                                               -- n
       has_function_privilege('authenticated', 'public.guardar_estado_creadores(text, jsonb, text)', 'EXECUTE') estado_auth,   -- true
       has_function_privilege('anon', 'public.guardar_estado_creadores(text, jsonb, text)', 'EXECUTE') estado_anon,            -- false
       has_function_privilege('authenticated', 'public.asignar_creadores(text, text[], uuid, boolean, uuid)', 'EXECUTE') asig_auth, -- true
       has_function_privilege('anon', 'public.asignar_creadores(text, text[], uuid, boolean, uuid)', 'EXECUTE') asig_anon,         -- false
       (select count(*) from public.campana_creadores where responsable is not null) asignados;                  -- 0
```

Prueba de humo (paso 8), con una cuenta `equipo` en una campaña de prueba armada en el Radar: **Elegir todos** →
**Cambiar estado a…** → **Aceptó** ("N pasaron a «Aceptó»"); **⌘Z** → "Deshecho: …" y vuelven a Invitado. **Asignar a…**
→ uno mismo; la columna Responsable muestra las iniciales y **Solo los míos** deja solo a esos. **Deshacer** los deja sin
responsable. En el SQL Editor (conteo): `select count(*) from public.campana_creadores where responsable is not null;` → 0.

### Vuelta atrás

La app de `mejoras` no usa nada de esto. Para sacarlo (borra los responsables asignados):

```sql
drop function public.asignar_creadores(text, text[], uuid, boolean, uuid);
drop function public.guardar_estado_creadores(text, jsonb, text);
drop trigger campana_creadores_validar_responsable on public.campana_creadores;
drop function private.validar_responsable_creador();
drop index public.campana_creadores_responsable_idx;
drop index public.campana_creadores_campana_responsable_idx;
alter table public.campana_creadores drop column responsable;
delete from supabase_migrations.schema_migrations where version = '20261118200730';
```

Con la app de la v5 ya mergeada, sin la columna la carga falla (pide `responsable` en `campana_creadores`): volver atrás
la base exige volver atrás también la app (la etiqueta `antes-de-v5`).

## Mi día: las propuestas que esperan al cliente (S88)

**Migración:** `supabase/migrations/20261118201702_esperando_cliente.sql`. Agrega una función. No cambia tablas,
políticas ni filas.

| Qué | Antes | Después |
|---|---|---|
| RPC `esperando_cliente() returns table (propuesta_id bigint, enviada_en timestamptz, ultima_respuesta timestamptz, confirmada boolean)` | no existe | por propuesta en `enviada` que se ve: el `created_at` más viejo de sus enlaces de lista activos (sin revocar, sin vencer, con usos), la última respuesta del cliente de esos enlaces y si alguno tiene confirmación. `language sql stable`, security invoker (decide la RLS de S81), `search_path` vacío, EXECUTE solo `authenticated` |

La app además pide `despachos.fecha` en la carga (solo quien carga despachos: un admin en B). La columna existe desde
la primera migración; no hay cambio de base por eso.

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
 (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
   and p.proname = 'esperando_cliente') as rpc_choque,                                                      -- 0
 (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'enlaces_publicos'
   and column_name in ('propuesta_id','tipo','revocado_en','expira_en','usos','max_usos','created_at')) as cols_enlaces, -- 7
 (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'respuestas_cliente'
   and column_name in ('enlace_id','updated_at')) as cols_respuestas,                                       -- 2
 (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'despachos'
   and column_name = 'fecha') as despachos_fecha,                                                           -- 1
 (select count(*) from pg_indexes where schemaname = 'public' and indexname = 'enlaces_publicos_propuesta_idx') as idx, -- 1
 (select count(*) from public.propuestas where estado = 'enviada') as enviadas,
 (select count(*) from public.enlaces_publicos where tipo = 'lista') as enlaces_lista,
 (select count(*) from public.despachos where fecha is not null) as despachos_con_fecha;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `rpc_choque` 0, `cols_enlaces` 7,
`cols_respuestas` 2, `despachos_fecha` 1, `idx` 1; 0 propuestas enviadas, 0 enlaces de lista, 0 respuestas, y **0 de 267
despachos con fecha**: hasta que el importador o alguien les ponga fecha, el grupo "Esperando a otros" de Mi día no
mostrará despachos (los ignora sin fecha). `authenticated` lee `enlaces_publicos` por columnas (11 columnas con SELECT:
la función usa solo las que tiene). La RLS de S81 sobre `propuestas`, `enlaces_publicos` y `respuestas_cliente` llega con
la v4.

### Riesgo en la ventana

**Ninguno para la app de `mejoras`:** es una función nueva que nadie llama. `create function` no toma bloqueos sobre
las tablas.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118201702_esperando_cliente.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select has_function_privilege('authenticated', 'public.esperando_cliente()', 'EXECUTE') auth,   -- true
       has_function_privilege('anon', 'public.esperando_cliente()', 'EXECUTE') anon,            -- false
       (select prosecdef from pg_proc where oid = 'public.esperando_cliente()'::regprocedure) definer, -- false
       (select proconfig from pg_proc where oid = 'public.esperando_cliente()'::regprocedure) config;  -- {search_path=""}
```

Prueba de humo (paso 8), con una cuenta `equipo`: **Mi día** está en el menú debajo de **Home**; abre sin errores y
muestra sus grupos. En la pestaña Red del navegador, `rpc/esperando_cliente` responde 200. Con una tarea vencida de
prueba: **Hecho** → "Tarea marcada" con **Deshacer**, y **¿Qué sigue?** → **Omitir**. Un admin ve **Ver el día de** y
puede elegir a otra persona.

### Vuelta atrás

```sql
drop function public.esperando_cliente();
delete from supabase_migrations.schema_migrations where version = '20261118201702';
```

Con la app de la v5 ya mergeada, Mi día sigue abriendo sin la función: "Esperando a otros" dice "No se pudo ver qué
propuestas esperan al cliente" con **Reintentar**, y lo demás (vencido, hoy, próximos) funciona igual.

## Recordatorios (S89)

**Migración:** `supabase/migrations/20261118205022_recordatorios.sql`. Crea una tabla, un trigger de tope y sus
políticas. No toca tablas existentes ni filas.

| Qué | Antes | Después |
|---|---|---|
| `recordatorios` | no existe | un recordatorio personal sobre exactamente una ficha (`persona_id`, `campana_id` o `propuesta_id`, cada FK on delete cascade): `owner` (default `auth.uid()`, FK a `auth.users` on delete cascade), `texto` (≤ 280), `para`, `pospuesto`, `hecho_en`. Índice `(owner, hecho_en, para)` y uno parcial por ficha. Sin Realtime ni Historial |
| RLS | — | una política por comando, `to authenticated`: cada uno lee, edita y borra solo los suyos (ni un admin ve los de otro); crear exige además ver la ficha (campaña o propuesta: regla de S81, un admin todas; un creador, cualquier miembro) |
| GRANT | — | `authenticated`: SELECT y DELETE; INSERT de `persona_id, campana_id, propuesta_id, texto, para`; UPDATE de `texto, para, pospuesto, hecho_en`. `anon`: nada. `service_role`: todo |
| `private.tope_recordatorios()` | no existe | trigger `before insert or update of hecho_en`: más de 200 sin hacer por persona da `VR012` (con un candado por persona). Security invoker, `search_path` vacío, sin EXECUTE para nadie |

La app carga `recordatorios` (los propios sin hacer y los hechos de los últimos 7 días) como tabla **opcional**: si la
base todavía no la tiene, carga vacía y no falla. La copia local sube a la versión 6 (las copias 5 se descartan solas).

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname = 'recordatorios') as choque_tabla, -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace and proname = 'tope_recordatorios') as choque_fn, -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace
     and proname in ('tocar_updated_at', 'es_miembro', 'rol_actual', 'campanas_visibles', 'propuestas_visibles')) as helpers, -- 5 (3 antes de la v4)
  (select format_type(atttypid, null) from pg_attribute where attrelid = 'public.propuestas'::regclass and attname = 'id') as propuesta_id, -- bigint
  (select format_type(atttypid, null) from pg_attribute where attrelid = 'public.campanas'::regclass and attname = 'id') as campana_id,     -- text
  to_regprocedure('pg_catalog.hashtextextended(text,bigint)') is not null as hash,       -- true
  has_function_privilege('authenticated', 'pg_catalog.pg_advisory_xact_lock(bigint)', 'EXECUTE') as candado, -- true
  (select count(*) from auth.users) as cuentas;
```

Lo que se vio el **2026-11-18** (producción con `main`, antes de la v4 y de `mejoras`): `choque_tabla` 0, `choque_fn` 0,
`helpers` **3** (`campanas_visibles` y `propuestas_visibles` llegan con la migración `responsables` de la v4: esta
migración va después y los necesita), `propuesta_id` bigint, `campana_id` text, `hash` true, `candado` true, Postgres
17.11, 5 cuentas, 6.504 personas, 3 campañas y 0 propuestas. Sin la v4 aplicada, la migración falla al crear la política
de INSERT (no existe `private.campanas_visibles`): se aplica en el orden de "Datos fijos".

### Riesgo en la ventana

**Ninguno para la app de `mejoras`:** es una tabla nueva que nadie usa. Las FK nuevas toman un `SHARE ROW EXCLUSIVE` breve
sobre `personas`, `campanas`, `propuestas` y `auth.users` (sin filas que revisar: la tabla nace vacía); bloquea escrituras
en esas tablas por milisegundos.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261118205022_recordatorios.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select (select relrowsecurity from pg_class where oid = 'public.recordatorios'::regclass) rls,             -- true
       (select count(*) from pg_policies where tablename = 'recordatorios') politicas,                     -- 4
       has_table_privilege('anon', 'public.recordatorios', 'SELECT') anon,                                 -- false
       has_column_privilege('authenticated', 'public.recordatorios', 'owner', 'UPDATE') cambia_dueno,      -- false
       has_column_privilege('authenticated', 'public.recordatorios', 'pospuesto', 'UPDATE') pospone,       -- true
       (select count(*) from pg_trigger where tgrelid = 'public.recordatorios'::regclass and not tgisinternal) triggers; -- 2
```

Prueba de humo (paso 8), con una cuenta `equipo`: en la ficha de un creador, **Recordarme** → **Mañana a las 9:00**;
sale "Recordatorio creado: mañana 9:00" con **Deshacer** y la línea "Recordatorio: mañana 9:00 · Posponer · Hecho" en la
ficha. En **Mi día**, grupo **Recordatorios**. **Posponer** → **1 hora**: aparece el chip "1 pospuesto". **Hecho** →
**Deshacer**. Con otra cuenta (y con un admin), la misma ficha no muestra ese recordatorio. Al final, **Hecho** para
dejarlo cerrado.

### Vuelta atrás

```sql
drop table public.recordatorios;              -- se lleva sus políticas, índices y triggers
drop function private.tope_recordatorios();
delete from supabase_migrations.schema_migrations where version = '20261118205022';
```

Con la app de la v5 ya mergeada, el Radar sigue abriendo sin la tabla (la carga la toma como opcional y queda vacía);
**Recordarme** falla al guardar con "No se guardó el recordatorio" en la barra. Se pierden los recordatorios creados.

## Favoritos (S91)

**Migración:** `supabase/migrations/20261119033326_favoritos.sql`. Crea una tabla, un trigger de tope, sus políticas, la
función de limpieza y su job de pg_cron. No toca tablas existentes ni filas.

| Qué | Antes | Después |
|---|---|---|
| `favoritos` | no existe | la estrella de cada persona: `owner` (default `auth.uid()`, FK a `auth.users` on delete cascade), `tipo` (`persona` \| `campana` \| `propuesta`), `ref` (el id de la ficha como texto, 1 a 200 caracteres; **sin FK**: son tres tablas), `orden`, `created_at`. Clave primaria `(owner, tipo, ref)`. Sin Realtime ni Historial |
| RLS | — | una política por comando, `to authenticated`, como `filtros_guardados`: cada uno lee, marca, ordena y quita solo los suyos (ni un admin ve los de otro) |
| GRANT | — | `authenticated`: SELECT y DELETE; INSERT de `tipo, ref, orden`; UPDATE de `orden`. `anon`: nada. `service_role`: todo |
| `private.tope_favoritos()` | no existe | trigger `before insert`: más de 50 por persona da `VR013` (con un candado por persona; `VR012` ya es el de recordatorios). Security invoker, `search_path` vacío, sin EXECUTE para nadie |
| `private.limpiar_favoritos()` | no existe | borra los favoritos de fichas que ya no existen (y una `ref` de propuesta que no es un número); devuelve cuántos. Sin EXECUTE para nadie |
| pg_cron `limpiar-favoritos` | no existe | `30 4 * * 0` (domingos 04:30 UTC): `select private.limpiar_favoritos()` |

La app carga `favoritos` (los propios) como tabla **opcional**: si la base todavía no la tiene, carga vacía y no falla.
La copia local sube a la versión 7 (las copias 6 se descartan solas). Los **recientes** no tocan la base: son del
aparato (`localStorage`, clave `radar_recientes`, con el uid de quien entró).

### Prevuelo (solo lectura)

En el SQL Editor de producción. Solo catálogos y conteos:

```sql
select
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname = 'favoritos') as choque_tabla, -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace
     and proname in ('tope_favoritos', 'limpiar_favoritos')) as choque_fn,                                          -- 0
  (select count(*) from pg_proc where pronamespace = 'private'::regnamespace and proname = 'es_miembro') as helper,  -- 1
  (select count(*) from pg_extension where extname = 'pg_cron') as pg_cron,                                          -- 1
  (select count(*) from cron.job where jobname = 'limpiar-favoritos') as choque_job,                                 -- 0
  (select string_agg(jobname || ' ' || schedule, ', ') from cron.job) as jobs;
```

Lo que se vio el **2026-11-19** (producción con `main`, antes de la v4 y de `mejoras`; última migración
`20261110140035`): `choque_tabla` 0, `choque_fn` 0, `helper` 1, `pg_cron` 1, `choque_job` 0 y un solo job
(`limpiar-errores-cliente 30 3 * * *`; `limpiar-historial` de S85 llega con la v5, los domingos 04:15). La migración
solo necesita `private.es_miembro()`, que ya está: no depende de la v4 más allá del orden de "Datos fijos".

### Riesgo en la ventana

**Ninguno para la app de `mejoras`:** es una tabla nueva que nadie usa. La FK nueva toma un `SHARE ROW EXCLUSIVE` breve
sobre `auth.users` (la tabla nace vacía: no hay filas que revisar). El job corre recién el domingo siguiente y, sin
favoritos, no borra nada.

### Aplicar

```bash
npx supabase db push --linked --dry-run   # lista 20261119033326_favoritos.sql (junto con las demás de la v5, en orden)
npx supabase db push --linked
```

### Verificación

```sql
select (select relrowsecurity from pg_class where oid = 'public.favoritos'::regclass) rls,              -- true
       (select count(*) from pg_policies where tablename = 'favoritos') politicas,                      -- 4
       has_table_privilege('anon', 'public.favoritos', 'SELECT') anon,                                  -- false
       has_column_privilege('authenticated', 'public.favoritos', 'ref', 'UPDATE') cambia_ref,          -- false
       has_column_privilege('authenticated', 'public.favoritos', 'orden', 'UPDATE') ordena,            -- true
       (select count(*) from pg_trigger where tgrelid = 'public.favoritos'::regclass and not tgisinternal) triggers, -- 1
       (select schedule from cron.job where jobname = 'limpiar-favoritos') job,                         -- 30 4 * * 0
       private.limpiar_favoritos() limpiados;                                                           -- 0
```

Prueba de humo (paso 8), con una cuenta `equipo`: en la cabecera de una campaña, **Favorito** (la estrella queda
amarilla); sale "Agregado a favoritos: …" con **Deshacer** y la campaña aparece en la barra, en **Favoritos**, bajo la
navegación. **Ctrl K** con el campo vacío: **Favoritos** primero. En la ficha de un creador, la tecla **S** lo agrega.
Quitar la campaña con la estrella y **Deshacer**: vuelve a su lugar. Con otra cuenta, la barra no muestra esos
favoritos. Al final, quitar los dos.

### Vuelta atrás

```sql
select cron.unschedule('limpiar-favoritos');
drop table public.favoritos;                   -- se lleva sus políticas y su trigger
drop function private.tope_favoritos();
drop function private.limpiar_favoritos();
delete from supabase_migrations.schema_migrations where version = '20261119033326';
```

Con la app de la v5 ya mergeada, el Radar sigue abriendo sin la tabla (la carga la toma como opcional y queda vacía); la
estrella falla al guardar con "No se guardó el favorito" en la barra y vuelve atrás. Se pierden los favoritos marcados.
