-- S87 · Piezas comprometidas con fecha (docs/PRD-v5-trabajo-diario.md §4.1, docs/historia/slices/S87-piezas-comprometidas.md).
--
-- Hasta acá una pieza existía recién al publicarse (`piezas`, con link) y lo comprometido era un conteo por creador
-- (`campana_creadores.extra.piezas_por_formato`, S37). Sin una pieza con fecha antes de publicarse no hay "piezas cuya
-- fecha pasó sin publicar" (Mi día, S88), fecha en la tarjeta (S93), "publicada cuando aparece su post" (S94) ni
-- aprobación por pieza (S96). Desde acá:
--
--   * `piezas_plan`: una fila por pieza comprometida (campaña, creador, formato, red y fecha), `pendiente` hasta que
--     se vincula con su publicación (`pieza_id`) y queda `publicada`. S96 suma los estados de aprobación.
--   * Quién ve qué: como campana_creadores (S81). Admin todo; equipo, lo de las campañas que ve (importadas, creadas
--     por él o a su cargo). Una política por comando, todas `to authenticated`.
--   * El vínculo vive en la base, así sirve igual para el Radar, el importador y la captura (S99):
--       - al registrar una publicación con campaña (o al asignarle una), `private.vincular_pieza` busca la pieza
--         comprometida pendiente de esa campaña y esa persona (o de una fundida con ella: `private.misma_persona`),
--         de la misma red si la tiene, con formato compatible (`private.formato_de`: reel ↔ video, post ↔ carrusel ↔
--         foto, story, live) y la de fecha más cercana (sin fecha al final);
--       - si la publicación se borra (`on delete set null`) o sale de la campaña, la pieza vuelve a pendiente;
--       - al crear una pieza comprometida, `private.estado_plan` la vincula con una publicación de la campaña que
--         todavía no cumple ninguna (así "Armar las piezas" en una campaña con publicaciones ya registradas no deja
--         todo pendiente).
--     El estado lo decide la base (`private.estado_plan`): el cliente no lo escribe (sin GRANT de esa columna).
--   * Sin security definer: los triggers corren con el rol de quien escribe. Quien registra una publicación en una
--     campaña la ve (RLS de piezas, S81), así que ve y puede editar sus piezas comprometidas; el importador
--     (service_role) no pasa por la RLS. Por eso authenticated tiene UPDATE de `pieza_id` (con el chequeo de que la
--     publicación sea de la misma campaña) y EXECUTE de los helpers.
--   * Firmas: created_by y updated_by con la misma `private.firmar_cambio()` de siempre (respeta
--     `private.cuenta_borrada`).
--   * Realtime: en la publicación, sin `replica identity full` (un DELETE trae solo el id, como en S47).
--   * Historial (S85): el alta, la fecha y el estado de cada pieza comprometida quedan en la campaña y en su creador
--     (accion 'pieza', con `plan_id`), por private.anotar, como las piezas publicadas.
--
-- Lo existente no cambia: ninguna campaña tiene piezas comprometidas hasta que alguien las arma en el Radar.

-- =====================================================================================
-- 1. La tabla
-- =====================================================================================
create table public.piezas_plan (
  id         bigint generated always as identity primary key,
  campana_id text not null references public.campanas (id) on delete cascade,
  persona_id text not null references public.personas (id) on delete cascade,
  red        text,
  formato    text not null,
  fecha      date,
  estado     text not null default 'pendiente',
  pieza_id   bigint references public.piezas (id) on delete set null,
  orden      smallint,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint piezas_plan_pieza_unica unique (pieza_id),
  -- las cuatro llaves de cuentas.red (migración cuentas_red_valida), o sin decir
  constraint piezas_plan_red_valida check (red is null or red in ('INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET')),
  -- los formatos del brief (FORMATOS de src/calculo/brief.js; src/calculo/plan.test.js revisa que sean los mismos)
  constraint piezas_plan_formato_valido
    check (formato in ('Reel', 'Post', 'Carrusel', 'Story', 'Video TikTok', 'Live', 'Short')),
  constraint piezas_plan_estado_valido check (estado in ('pendiente', 'publicada')),
  constraint piezas_plan_publicada_con_pieza check ((estado = 'publicada') = (pieza_id is not null)),
  constraint piezas_plan_orden_valido check (orden is null or orden >= 0)
);
comment on table public.piezas_plan is
  'S87: las piezas comprometidas de cada creador en una campaña, con fecha. Se vinculan solas con su publicación.';
comment on column public.piezas_plan.fecha is 'La fecha comprometida (puede faltar).';
comment on column public.piezas_plan.estado is 'pendiente | publicada. Lo decide la base (private.estado_plan).';
comment on column public.piezas_plan.pieza_id is 'La publicación que la cumple (piezas.id). La pone la base.';

-- La vista de la campaña y Mi día (S88) leen por campaña y fecha; la ficha, por persona. pieza_id ya tiene el índice
-- de su unique. Las firmas llevan índice (regla de 01_estructura).
create index piezas_plan_campana_fecha_idx on public.piezas_plan (campana_id, fecha);
create index piezas_plan_persona_id_idx on public.piezas_plan (persona_id);
create index piezas_plan_created_by_idx on public.piezas_plan (created_by);
create index piezas_plan_updated_by_idx on public.piezas_plan (updated_by);

-- =====================================================================================
-- 2. Los helpers del vínculo (private: no se exponen en la Data API)
-- =====================================================================================
-- La familia de un formato del brief o de un tipo de publicación (el del link en el Radar, el del export): video,
-- post, story, live, o null si no se sabe (un link cualquiera). Una publicación sin familia cumple cualquier formato.
create or replace function private.formato_de(p_tipo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when t is null or t = '' then null
    when t ~ '(story|stories|historia)' then 'story'
    when t ~ '(reel|video|igtv|short|tiktok)' then 'video'
    when t ~ '(post|carrusel|carousel|foto|photo|image|imagen|album|sidecar)' then 'post'
    when t ~ '(live|vivo)' then 'live'
    else null
  end
  from (select lower(btrim(p_tipo)) as t) x;
$$;
comment on function private.formato_de(text) is
  'S87: la familia de un formato o tipo de publicación (video, post, story, live) o null. Para vincular piezas.';

-- ¿Son la misma persona para el Radar? La misma fila, o dos que se funden (la clave de fundirPersonas:
-- private.clave_usuario, S63, la misma de reporte_publico).
create or replace function private.misma_persona(p_a text, p_b text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_a = p_b or exists (
    select 1
    from public.personas x
    join public.personas y on private.clave_usuario(y.usuario, y.id) = private.clave_usuario(x.usuario, x.id)
    where x.id = p_a and y.id = p_b
  );
$$;
comment on function private.misma_persona(text, text) is
  'S87: true si las dos filas de personas son la misma persona para el Radar (misma clave de fusión).';

revoke execute on function private.formato_de(text), private.misma_persona(text, text) from public, anon;
-- Los triggers corren con el rol de quien escribe: el Radar (authenticated) y el importador (service_role).
grant execute on function private.formato_de(text), private.misma_persona(text, text) to authenticated, service_role;
grant execute on function private.clave_usuario(text, text) to authenticated, service_role;

-- =====================================================================================
-- 3. El estado lo decide la base (y una pieza nueva busca su publicación)
-- =====================================================================================
create or replace function private.estado_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Nueva: si ya hay una publicación de la campaña que no cumple ninguna pieza, es esta (la más cercana a su fecha).
  if tg_op = 'INSERT' and new.pieza_id is null then
    select x.id into new.pieza_id
    from public.piezas x
    where x.campana_id = new.campana_id
      and (x.persona_id = new.persona_id or private.misma_persona(new.persona_id, x.persona_id))
      and (new.red is null or x.red is null or x.red not in ('INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET') or x.red = new.red)
      and (private.formato_de(x.tipo) is null or private.formato_de(x.tipo) = private.formato_de(new.formato))
      and not exists (select 1 from public.piezas_plan q where q.pieza_id = x.id)
    order by (x.persona_id = new.persona_id) desc,
             (private.formato_de(x.tipo) is not null) desc,
             abs(coalesce(x.fecha, current_date) - coalesce(new.fecha, x.fecha, current_date)),
             x.id
    limit 1;
  end if;
  if new.pieza_id is not null and (tg_op = 'INSERT' or new.pieza_id is distinct from old.pieza_id) then
    if not exists (select 1 from public.piezas x where x.id = new.pieza_id and x.campana_id = new.campana_id) then
      raise exception 'La publicación no es de la campaña de esta pieza.' using errcode = '23514';
    end if;
    new.estado := 'publicada';
  elsif new.pieza_id is null and tg_op = 'UPDATE' and old.pieza_id is not null then
    new.estado := 'pendiente';   -- se borró su publicación o salió de la campaña
  end if;
  return new;
end;
$$;
revoke execute on function private.estado_plan() from public, anon, authenticated;
comment on function private.estado_plan() is
  'S87: trigger de piezas_plan. Pendiente o publicada según pieza_id; una nueva se vincula con una publicación libre.';

-- Los BEFORE corren en orden alfabético: _estado (vínculo y estado), _firma (created_by, updated_by), _updated_at.
create trigger piezas_plan_estado
  before insert or update on public.piezas_plan
  for each row execute function private.estado_plan();
create trigger piezas_plan_firma
  before insert or update on public.piezas_plan
  for each row execute function private.firmar_cambio();
create trigger piezas_plan_updated_at
  before update on public.piezas_plan
  for each row execute function private.tocar_updated_at();

-- =====================================================================================
-- 4. Al registrar una publicación, se vincula con su pieza comprometida
-- =====================================================================================
create or replace function private.vincular_pieza()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_plan bigint;
begin
  -- Salió de su campaña (a otra o a ninguna): la pieza que cumplía vuelve a pendiente (private.estado_plan).
  if tg_op = 'UPDATE' and new.campana_id is distinct from old.campana_id then
    update public.piezas_plan set pieza_id = null where pieza_id = new.id;
  end if;
  if new.campana_id is null or exists (select 1 from public.piezas_plan q where q.pieza_id = new.id) then
    return null;
  end if;
  select pp.id into v_plan
  from public.piezas_plan pp
  where pp.campana_id = new.campana_id
    and pp.pieza_id is null
    and (pp.persona_id = new.persona_id or private.misma_persona(pp.persona_id, new.persona_id))
    and (pp.red is null or new.red is null or new.red not in ('INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET') or pp.red = new.red)
    and (private.formato_de(new.tipo) is null or private.formato_de(pp.formato) = private.formato_de(new.tipo))
  order by (pp.persona_id = new.persona_id) desc,
           pp.fecha is null,
           abs(pp.fecha - coalesce(new.fecha, current_date)),
           pp.fecha, pp.orden nulls last, pp.id
  limit 1
  for update skip locked;
  if v_plan is not null then
    update public.piezas_plan set pieza_id = new.id where id = v_plan;
  end if;
  return null;
end;
$$;
revoke execute on function private.vincular_pieza() from public, anon, authenticated;
comment on function private.vincular_pieza() is
  'S87: trigger de piezas. Vincula una publicación con su pieza comprometida pendiente y la suelta si sale de la campaña.';

create trigger piezas_vincular_plan
  after insert or update of campana_id, link on public.piezas
  for each row execute function private.vincular_pieza();

-- =====================================================================================
-- 5. RLS y GRANT
-- =====================================================================================
alter table public.piezas_plan enable row level security;

revoke all on table public.piezas_plan from anon, authenticated, service_role;
grant select, insert, update, delete on table public.piezas_plan to service_role;
grant select, delete on table public.piezas_plan to authenticated;
-- El estado, las firmas y las fechas de registro los pone la base. pieza_id: lo escribe el vínculo, que corre con el
-- rol de quien registra la publicación (y la base revisa que sea de la misma campaña).
grant insert (campana_id, persona_id, red, formato, fecha, orden) on table public.piezas_plan to authenticated;
grant update (red, formato, fecha, orden, pieza_id) on table public.piezas_plan to authenticated;

create policy "piezas_plan: quien ve la campaña (leer)"
  on public.piezas_plan for select to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "piezas_plan: quien ve la campaña (agregar)"
  on public.piezas_plan for insert to authenticated
  with check ((select private.es_miembro())
              and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "piezas_plan: quien ve la campaña (editar)"
  on public.piezas_plan for update to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())))
  with check ((select private.es_miembro())
              and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "piezas_plan: quien ve la campaña (borrar)"
  on public.piezas_plan for delete to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));

-- =====================================================================================
-- 6. Realtime
-- =====================================================================================
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'piezas_plan'
  ) then
    alter publication supabase_realtime add table public.piezas_plan;
  end if;
end;
$$;

-- =====================================================================================
-- 7. Historial (S85): alta, fecha y estado
-- =====================================================================================
-- Como los demás triggers de historial: security definer (escribe en historial, que nadie más escribe), con
-- search_path vacío, y solo con lo que importa (el `when`): editar el orden o la red no se anota.
create or replace function private.historial_piezas_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base jsonb := jsonb_build_object('plan_id', new.id, 'formato', new.formato, 'red', new.red);
begin
  if tg_op = 'INSERT' then
    perform private.anotar('pieza', v_base || jsonb_build_object('cambio', 'comprometida', 'fecha', new.fecha),
      new.persona_id, new.campana_id, null);
    if new.estado = 'publicada' then
      perform private.anotar('pieza', v_base || jsonb_build_object('cambio', 'publicada', 'pieza_id', new.pieza_id),
        new.persona_id, new.campana_id, null);
    end if;
    return null;
  end if;
  if old.fecha is distinct from new.fecha then
    perform private.anotar('pieza', v_base || jsonb_build_object('cambio', 'fecha', 'antes', old.fecha, 'despues', new.fecha),
      new.persona_id, new.campana_id, null);
  end if;
  if old.estado is distinct from new.estado then
    perform private.anotar('pieza', v_base || jsonb_build_object('cambio', new.estado, 'pieza_id', coalesce(new.pieza_id, old.pieza_id)),
      new.persona_id, new.campana_id, null);
  end if;
  return null;
end;
$$;
revoke execute on function private.historial_piezas_plan() from public, anon, authenticated, service_role;
comment on function private.historial_piezas_plan() is
  'S87: trigger de historial de piezas_plan (alta, fecha y estado), con private.anotar de S85.';

create trigger piezas_plan_historial_alta
  after insert on public.piezas_plan
  for each row execute function private.historial_piezas_plan();
create trigger piezas_plan_historial
  after update on public.piezas_plan
  for each row
  when (old.fecha is distinct from new.fecha or old.estado is distinct from new.estado)
  execute function private.historial_piezas_plan();
