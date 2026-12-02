-- S98 · Captura automática: la base, APAGADA (docs/captura-automatica.md §6, §7, §8 y §10; decisión U12 del PRD v5).
--
-- Todo lo de la base para traer cifras de piezas, historias y perfiles con Apify, construido y apagado. Nada llama a
-- Apify todavía: la función `captura` llega con S99, y aunque llegara, sin `APIFY_TOKEN` responde "no configurado".
--
--   * `captura_config` (fila única, creada acá con todo APAGADO): si está encendida, qué tipos, los topes de gasto
--     (mes, campaña, corrida), cadencias y retención. La leen los miembros y la cambia solo un admin (la regla de
--     config_equipo: `private.rol_actual() = 'admin'`, que con "Exigir código" de S76 pide aal2), con `version` para el
--     conflicto como datos/config.js. `ultimo_aviso` lo escriben la base y la función, nunca el navegador, y no sube la
--     versión (un aviso no hace chocar el guardado de un admin).
--   * `capturas` (corridas, con su costo), `capturas_reparto` (el costo de una corrida de varias campañas, por campaña),
--     `historias_capturadas` (solo las que coinciden con una campaña; sin textos ni otras cuentas) y
--     `perfiles_metricas` (seguidores por cuenta y día). Las tres primeras, por campaña (modelo S81: admin todo; un
--     equipo, lo de las campañas que ve; las corridas sin campaña, todo miembro); perfiles, todo miembro.
--     **Nadie escribe desde la API**: escribe la función con la clave secreta (service_role), después de validar.
--   * Realtime: `capturas` (la vista espera su corrida).
--   * Storage: bucket privado `historias` (2 MB, jpeg, webp, png), `<campana_id>/<persona_id>/<story_id>.jpg`. Lo lee
--     quien ve la campaña (primer segmento de la ruta); sube y borra solo service_role (sin políticas para nadie más).
--   * `private.disparar_captura(tipo)` (security definer: lee Vault; search_path vacío; sin EXECUTE para nadie: la
--     llaman los jobs de pg_cron, que corren como postgres). Apagada o tipo apagado → nada, salvo `limpiar`; sin los dos
--     secretos de Vault → nada y `ultimo_aviso = 'falta_vault'` (solo si está encendida); si no, un `net.http_post` a la
--     función con el header `x-radar-cron` (un secreto propio: nunca la clave secreta del proyecto ni `apikey`, que
--     quedarían en net.http_request_queue mientras el pedido espera) y 10 s de espera.
--   * `private.gasto_mes(mes)` y `private.gasto_campana(campana)`: mes calendario de Chile (America/Santiago). Security
--     invoker: la función (service_role) suma todo; un miembro, lo que ve.
--   * `public.estado_captura()` y `public.gasto_campana(campana)` para el Radar: security invoker (la RLS decide), sin
--     secretos, solo `authenticated` (y service_role).
--   * pg_net (`create extension if not exists`) y los 6 jobs de §7 con nombre (repetibles). Están siempre programados:
--     "apagados" porque disparar_captura mira captura_config y Vault antes de hacer nada. **Ningún secreto acá**:
--     Vault se llena a mano el día de activar (docs/captura-automatica.md §11, paso 7).
--
-- Lo existente no cambia: tablas, funciones, jobs y un bucket nuevos; ninguna fila existente se toca. Con la migración
-- aplicada y nada más, ningún job llama a nada y el Radar no cambia.

create extension if not exists pg_net with schema extensions;   -- no en public: el advisor (extension_in_public) lo marca

-- =====================================================================================
-- 1. captura_config (fila única)
-- =====================================================================================
create table public.captura_config (
  id                       boolean primary key default true,
  encendida                boolean not null default false,
  historias                boolean not null default true,
  posts                    boolean not null default true,
  perfiles_activos         boolean not null default true,
  perfiles_base            boolean not null default false,
  actor_historias          text not null default 'principal',
  tope_mes_usd             numeric(8, 2) not null default 20,
  tope_campana_usd         numeric(8, 2) not null default 6,
  tope_corrida_usd         numeric(8, 2) not null default 2,
  cierre_dias              smallint not null default 2,
  enfriar_horas            smallint not null default 6,
  guardar_imagen_historias boolean not null default true,
  dias_imagen              smallint not null default 180,
  ultimo_aviso             text,
  version                  integer not null default 1,
  updated_by               uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at               timestamptz not null default now(),
  constraint captura_config_fila_unica check (id),
  constraint captura_config_actor_historias check (actor_historias in ('principal', 'respaldo')),
  constraint captura_config_tope_mes check (tope_mes_usd between 0 and 500),
  constraint captura_config_tope_campana check (tope_campana_usd between 0 and 100),
  constraint captura_config_tope_corrida check (tope_corrida_usd between 0 and 50),
  constraint captura_config_cierre_dias check (cierre_dias between 0 and 14),
  constraint captura_config_enfriar_horas check (enfriar_horas between 1 and 48),
  constraint captura_config_dias_imagen check (dias_imagen between 30 and 730),
  -- un código (falta_vault, apify_fallo…), nunca un texto libre: no puede llevar un mensaje de Apify ni un secreto
  constraint captura_config_ultimo_aviso check (ultimo_aviso is null or ultimo_aviso ~ '^[a-z_]{1,40}$')
);
comment on table public.captura_config is
  'S98: la configuración de la captura automática (Apify). Fila única; nace apagada. La cambia solo un admin.';
comment on column public.captura_config.ultimo_aviso is
  'Código del último problema (falta_vault, …). Lo escriben la base y la función captura; no sube la versión.';
create index captura_config_updated_by_idx on public.captura_config (updated_by);

-- Firma y versión en un solo trigger: un cambio de verdad sube la versión y firma con quien guarda; si solo cambió
-- ultimo_aviso, nada (así el aviso que deja un job no hace fallar el guardado de un admin por versión vieja). En el
-- `on delete set null` de una cuenta borrada, updated_by queda en null (sin sesión no hay a quién poner).
create or replace function private.cambio_captura_config()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - array['ultimo_aviso', 'version', 'updated_by', 'updated_at'])
     = (to_jsonb(old) - array['ultimo_aviso', 'version', 'updated_by', 'updated_at']) then
    new.version := old.version;
    new.updated_at := old.updated_at;
    return new;
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  return new;
end;
$$;
revoke execute on function private.cambio_captura_config() from public, anon, authenticated;
comment on function private.cambio_captura_config() is
  'S98: trigger de captura_config. Versión y firma en cada cambio real; un cambio solo de ultimo_aviso no las toca.';

create trigger captura_config_cambio
  before update on public.captura_config
  for each row execute function private.cambio_captura_config();

insert into public.captura_config (id, updated_by) values (true, null);

-- =====================================================================================
-- 2. Corridas, reparto, historias y perfiles
-- =====================================================================================
create table public.capturas (
  id              bigint generated always as identity primary key,
  tipo            text not null,
  motivo          text not null,
  -- set null: si se borra la campaña, la corrida (y su costo) sigue contando en el gasto del mes
  campana_id      text references public.campanas (id) on delete set null,
  pedida_por      uuid references auth.users (id) on delete set null,
  actor           text,
  run_id          text unique,
  estado          text not null default 'pendiente',
  items_pedidos   integer not null default 0,
  items_recibidos integer,
  filas_escritas  integer,
  tope_usd        numeric(8, 2),
  costo_usd       numeric(10, 4),
  costo_final     boolean not null default false,
  error           text,
  creada          timestamptz not null default now(),
  terminada       timestamptz,
  detalle         jsonb not null default '{}'::jsonb,
  constraint capturas_tipo_valido check (tipo in ('posts', 'historias', 'perfiles')),
  constraint capturas_motivo_valido check (motivo in ('semanal', 'cierre', 'manual', 'diaria', 'base', 'prueba')),
  constraint capturas_estado_valido
    check (estado in ('pendiente', 'corriendo', 'terminada', 'fallida', 'sin_presupuesto', 'apagada', 'perdida')),
  constraint capturas_items_no_negativos
    check (items_pedidos >= 0 and coalesce(items_recibidos, 0) >= 0 and coalesce(filas_escritas, 0) >= 0),
  constraint capturas_tope_no_negativo check (tope_usd is null or tope_usd >= 0),
  constraint capturas_costo_no_negativo check (costo_usd is null or costo_usd >= 0),
  constraint capturas_error_corto check (error is null or char_length(error) <= 500),
  constraint capturas_detalle_objeto check (jsonb_typeof(detalle) = 'object')
);
comment on table public.capturas is
  'S98: cada corrida de la captura automática, con su costo. La escribe solo la función captura (service_role).';
comment on column public.capturas.campana_id is 'null si la corrida es de varias campañas (su costo va a capturas_reparto).';
comment on column public.capturas.error is 'Un mensaje limpio (sin datos de Apify ni del token), 500 caracteres como mucho.';
comment on column public.capturas.costo_final is 'false mientras el costo de Apify es preliminar (lo reconcilia captura-reconciliar).';
create index capturas_creada_idx on public.capturas (creada desc);
create index capturas_en_curso_idx on public.capturas (estado) where estado in ('pendiente', 'corriendo');
create index capturas_campana_creada_idx on public.capturas (campana_id, creada);
create index capturas_pedida_por_idx on public.capturas (pedida_por);

create table public.capturas_reparto (
  captura_id bigint not null references public.capturas (id) on delete cascade,
  campana_id text not null references public.campanas (id) on delete cascade,
  items      integer not null default 0,
  costo_usd  numeric(10, 4) not null default 0,
  primary key (captura_id, campana_id),
  constraint capturas_reparto_items_no_negativos check (items >= 0),
  constraint capturas_reparto_costo_no_negativo check (costo_usd >= 0)
);
comment on table public.capturas_reparto is
  'S98: el costo de una corrida de varias campañas (historias, perfiles), repartido por ítems entre ellas.';
create index capturas_reparto_campana_id_idx on public.capturas_reparto (campana_id);

create table public.historias_capturadas (
  id              bigint generated always as identity primary key,
  captura_id      bigint references public.capturas (id) on delete set null,
  campana_id      text not null references public.campanas (id) on delete cascade,
  persona_id      text not null references public.personas (id) on delete cascade,
  cuenta_id       bigint not null references public.cuentas (id) on delete cascade,
  story_id        text not null,
  publicada_en    timestamptz,
  vence_en        timestamptz,
  tipo            text,
  menciona_marca  boolean not null default false,
  hashtag_campana boolean not null default false,
  enlace_campana  boolean not null default false,
  pagada          boolean not null default false,
  imagen          text,
  pieza_id        bigint references public.piezas (id) on delete set null,
  creada          timestamptz not null default now(),
  constraint historias_capturadas_unica unique (cuenta_id, story_id),
  constraint historias_capturadas_tipo_valido check (tipo is null or tipo in ('imagen', 'video')),
  constraint historias_capturadas_story_id_corto check (char_length(story_id) between 1 and 100),
  -- la ruta en Storage empieza con su campaña: es lo que mira la política del bucket
  constraint historias_capturadas_imagen_de_su_campana
    check (imagen is null or (starts_with(imagen, campana_id || '/') and char_length(imagen) <= 300))
);
comment on table public.historias_capturadas is
  'S98: historias de Instagram que coinciden con una campaña activa del creador. Sin textos, sin las otras cuentas '
  'mencionadas, sin datos de quien la vio. Es una ayuda, no la prueba oficial.';
comment on column public.historias_capturadas.imagen is
  'Ruta en el bucket privado historias (<campana_id>/<persona_id>/<story_id>.jpg) o null.';
create index historias_capturadas_captura_id_idx on public.historias_capturadas (captura_id);
create index historias_capturadas_campana_idx on public.historias_capturadas (campana_id, publicada_en);
create index historias_capturadas_persona_id_idx on public.historias_capturadas (persona_id);
create index historias_capturadas_pieza_id_idx on public.historias_capturadas (pieza_id);

create table public.perfiles_metricas (
  id            bigint generated always as identity primary key,
  cuenta_id     bigint not null references public.cuentas (id) on delete cascade,
  fecha         date not null,
  seguidores    integer,
  siguiendo     integer,
  publicaciones integer,
  verificada    boolean,
  privada       boolean,
  fuente        text not null default 'apify',
  captura_id    bigint references public.capturas (id) on delete set null,
  creada        timestamptz not null default now(),
  constraint perfiles_metricas_unica unique (cuenta_id, fecha),
  constraint perfiles_metricas_fuente_valida check (fuente in ('apify')),
  constraint perfiles_metricas_no_negativos
    check (coalesce(seguidores, 0) >= 0 and coalesce(siguiendo, 0) >= 0 and coalesce(publicaciones, 0) >= 0)
);
comment on table public.perfiles_metricas is
  'S98: una lectura de perfil (seguidores, siguiendo, publicaciones) por cuenta y día. Es el historial de seguidores.';
create index perfiles_metricas_captura_id_idx on public.perfiles_metricas (captura_id);

-- =====================================================================================
-- 3. RLS y GRANT
-- =====================================================================================
alter table public.captura_config enable row level security;
alter table public.capturas enable row level security;
alter table public.capturas_reparto enable row level security;
alter table public.historias_capturadas enable row level security;
alter table public.perfiles_metricas enable row level security;

revoke all on table public.captura_config, public.capturas, public.capturas_reparto, public.historias_capturadas,
  public.perfiles_metricas from anon, authenticated, service_role;

-- captura_config: los miembros leen; un admin cambia lo de Ajustes (S102). ultimo_aviso, versión y firmas los pone la
-- base. La función (service_role) lee y deja ultimo_aviso. Nadie la crea ni la borra.
grant select on table public.captura_config to authenticated;
grant update (encendida, historias, posts, perfiles_activos, perfiles_base, actor_historias, tope_mes_usd,
  tope_campana_usd, tope_corrida_usd, cierre_dias, enfriar_horas, guardar_imagen_historias, dias_imagen)
  on table public.captura_config to authenticated;
grant select, update on table public.captura_config to service_role;

-- Lo demás lo escribe solo la función, con la clave secreta.
grant select on table public.capturas, public.capturas_reparto, public.historias_capturadas, public.perfiles_metricas
  to authenticated;
grant select, insert, update, delete on table public.capturas, public.capturas_reparto, public.historias_capturadas,
  public.perfiles_metricas to service_role;

create policy "captura_config: miembros leen"
  on public.captura_config for select to authenticated
  using ((select private.es_miembro()));
create policy "captura_config: solo admin edita"
  on public.captura_config for update to authenticated
  using ((select private.rol_actual()) = 'admin')
  with check ((select private.rol_actual()) = 'admin');

create policy "capturas: las sin campaña y las de campañas que ve"
  on public.capturas for select to authenticated
  using ((select private.es_miembro())
         and (campana_id is null
              or (select private.rol_actual()) = 'admin'
              or campana_id in (select private.campanas_visibles())));
create policy "capturas_reparto: quien ve la campaña"
  on public.capturas_reparto for select to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "historias_capturadas: quien ve la campaña"
  on public.historias_capturadas for select to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "perfiles_metricas: miembros leen"
  on public.perfiles_metricas for select to authenticated
  using ((select private.es_miembro()));

-- =====================================================================================
-- 4. Realtime: la vista espera su corrida
-- =====================================================================================
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'capturas'
  ) then
    alter publication supabase_realtime add table public.capturas;
  end if;
end;
$$;

-- =====================================================================================
-- 5. Storage: bucket privado `historias`
-- =====================================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('historias', 'historias', false, 2097152, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Solo leer, y solo quien ve la campaña del primer segmento de la ruta. Subir y borrar: la función con la clave
-- secreta (service_role no pasa por la RLS); sin política, nadie más.
create policy "historias: quien ve la campaña"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'historias'
    and (select private.es_miembro())
    and ((select private.rol_actual()) = 'admin'
         or (storage.foldername(name))[1] in (select private.campanas_visibles()))
  );

-- =====================================================================================
-- 6. Lo gastado (mes calendario de Chile)
-- =====================================================================================
-- Security invoker: la función captura (service_role) ve todas las corridas; un miembro, las que le deja la RLS.
create or replace function private.gasto_mes(p_mes date default null)
returns numeric
language sql
stable
set search_path = ''
as $$
  with m as (
    select date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Santiago')::date)::timestamp) as inicio
  )
  select coalesce(sum(k.costo_usd), 0)
  from public.capturas k, m
  where k.creada >= (m.inicio at time zone 'America/Santiago')
    and k.creada < ((m.inicio + interval '1 month') at time zone 'America/Santiago');
$$;
comment on function private.gasto_mes(date) is
  'S98: suma de capturas.costo_usd del mes calendario de Chile que contiene p_mes (null: el de hoy). Invoker.';

-- De una campaña, en el mes de hoy (Chile): sus corridas + su parte de las corridas de varias campañas.
create or replace function private.gasto_campana(p_campana text)
returns numeric
language sql
stable
set search_path = ''
as $$
  with m as (
    select date_trunc('month', (now() at time zone 'America/Santiago')::date::timestamp) as inicio
  ), r as (
    select (m.inicio at time zone 'America/Santiago') as desde,
           ((m.inicio + interval '1 month') at time zone 'America/Santiago') as hasta
    from m
  )
  select coalesce((select sum(k.costo_usd) from public.capturas k, r
                    where k.campana_id = p_campana and k.creada >= r.desde and k.creada < r.hasta), 0)
       + coalesce((select sum(x.costo_usd)
                     from public.capturas_reparto x
                     join public.capturas k on k.id = x.captura_id
                     cross join r
                    where x.campana_id = p_campana and k.campana_id is distinct from p_campana
                      and k.creada >= r.desde and k.creada < r.hasta), 0);
$$;
comment on function private.gasto_campana(text) is
  'S98: lo gastado este mes (Chile) en una campaña: sus corridas más su parte de capturas_reparto. Invoker.';

revoke execute on function private.gasto_mes(date), private.gasto_campana(text) from public, anon;
grant execute on function private.gasto_mes(date), private.gasto_campana(text) to authenticated, service_role;

-- =====================================================================================
-- 7. Para el Radar: estado_captura() y gasto_campana()
-- =====================================================================================
create or replace function public.estado_captura()
returns jsonb
language sql
stable
set search_path = ''
as $$
  with ultimas as (
    select distinct on (k.tipo) k.tipo,
           jsonb_build_object('id', k.id, 'motivo', k.motivo, 'estado', k.estado, 'campana_id', k.campana_id,
             'creada', k.creada, 'terminada', k.terminada, 'items_pedidos', k.items_pedidos,
             'items_recibidos', k.items_recibidos, 'costo_usd', k.costo_usd, 'costo_final', k.costo_final) as corrida
    from public.capturas k
    order by k.tipo, k.creada desc, k.id desc
  )
  select jsonb_build_object(
    'encendida', c.encendida,
    'tipos', jsonb_build_object('historias', c.historias, 'posts', c.posts,
                                'perfiles_activos', c.perfiles_activos, 'perfiles_base', c.perfiles_base),
    'actor_historias', c.actor_historias,
    'topes', jsonb_build_object('mes', c.tope_mes_usd, 'campana', c.tope_campana_usd, 'corrida', c.tope_corrida_usd),
    'cierre_dias', c.cierre_dias,
    'enfriar_horas', c.enfriar_horas,
    'guardar_imagen_historias', c.guardar_imagen_historias,
    'dias_imagen', c.dias_imagen,
    'gastado_mes', private.gasto_mes(null),
    'ultimas', jsonb_build_object(
      'posts', (select u.corrida from ultimas u where u.tipo = 'posts'),
      'historias', (select u.corrida from ultimas u where u.tipo = 'historias'),
      'perfiles', (select u.corrida from ultimas u where u.tipo = 'perfiles')
    ),
    'ultimo_aviso', c.ultimo_aviso,
    'version', c.version,
    'updated_at', c.updated_at
  )
  from public.captura_config c
  where c.id;
$$;
comment on function public.estado_captura() is
  'S98: lo que el Radar necesita de la captura (encendida, tipos, topes, gastado del mes, última corrida por tipo, '
  'ultimo_aviso), según lo que ve quien pregunta. Sin secretos. null si no es miembro.';

create or replace function public.gasto_campana(p_campana text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select private.gasto_campana(p_campana);
$$;
comment on function public.gasto_campana(text) is
  'S98: lo gastado este mes (Chile) en una campaña, según lo que ve quien pregunta (la RLS decide).';

revoke execute on function public.estado_captura(), public.gasto_campana(text) from public, anon;
grant execute on function public.estado_captura(), public.gasto_campana(text) to authenticated, service_role;

-- =====================================================================================
-- 8. Lo que llaman los jobs: private.disparar_captura(tipo)
-- =====================================================================================
create or replace function private.disparar_captura(p_tipo text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  c         public.captura_config;
  v_corre   boolean;
  v_url     text;
  v_secreto text;
begin
  if p_tipo is null
     or p_tipo not in ('historias', 'posts_semanal', 'posts_cierre', 'perfiles', 'reconciliar', 'limpiar') then
    raise exception 'Tipo de captura desconocido: %', coalesce(p_tipo, '(null)') using errcode = '22023';
  end if;

  select * into c from public.captura_config where id;
  v_corre := case p_tipo
    when 'limpiar' then true                         -- la retención corre aunque la captura esté apagada
    when 'historias' then c.encendida and c.historias
    when 'posts_semanal' then c.encendida and c.posts
    when 'posts_cierre' then c.encendida and c.posts
    when 'perfiles' then c.encendida and (c.perfiles_activos or c.perfiles_base)
    when 'reconciliar' then c.encendida
  end;
  if not coalesce(v_corre, false) then
    return null;
  end if;

  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'captura_url';
  select s.decrypted_secret into v_secreto from vault.decrypted_secrets s where s.name = 'captura_cron_secret';
  if nullif(btrim(v_url), '') is null or nullif(btrim(v_secreto), '') is null then
    -- Apagada (solo `limpiar` llega acá) no avisa: así, sin activar nada, el Radar no cambia.
    if c.encendida then
      update public.captura_config set ultimo_aviso = 'falta_vault'
      where id and ultimo_aviso is distinct from 'falta_vault';
    end if;
    return null;
  end if;

  update public.captura_config set ultimo_aviso = null where id and ultimo_aviso = 'falta_vault';
  return net.http_post(
    url := v_url,
    body := jsonb_build_object('accion', 'programada', 'tipo', p_tipo),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-radar-cron', v_secreto),
    timeout_milliseconds := 10000
  );
end;
$$;
comment on function private.disparar_captura(text) is
  'S98: la llaman los jobs captura-* de pg_cron. Apagada o tipo apagado: nada (salvo limpiar). Sin captura_url o '
  'captura_cron_secret en Vault: nada y ultimo_aviso = falta_vault. Si no, net.http_post a la función captura con '
  'x-radar-cron (nunca la clave secreta del proyecto).';
revoke execute on function private.disparar_captura(text) from public, anon, authenticated, service_role;

-- =====================================================================================
-- 9. Los 6 jobs (UTC). cron.schedule con nombre reemplaza el job si ya existe.
-- =====================================================================================
select cron.schedule('captura-historias', '0 23 * * *', 'select private.disparar_captura(''historias'')');
select cron.schedule('captura-posts-semanal', '0 10 * * 1', 'select private.disparar_captura(''posts_semanal'')');
select cron.schedule('captura-posts-cierre', '0 11 * * *', 'select private.disparar_captura(''posts_cierre'')');
select cron.schedule('captura-perfiles', '0 12 * * 1', 'select private.disparar_captura(''perfiles'')');
select cron.schedule('captura-reconciliar', '30 12 * * *', 'select private.disparar_captura(''reconciliar'')');
select cron.schedule('captura-limpiar', '0 4 * * 0', 'select private.disparar_captura(''limpiar'')');
