-- S96 · Aprobación de contenido: el flujo del equipo (docs/PRD-v5-trabajo-diario.md, decisión U11;
-- docs/historia/slices/S96-aprobacion-equipo.md).
--
-- Cada pieza comprometida (piezas_plan, S87) de una campaña que pide aprobación (`campanas.extra.aprobacion`, S95)
-- pasa por Pendiente → Por revisar → Cambios pedidos (con comentario) → Aprobada → Publicada, con comentarios del
-- equipo que pueden ser internos o para el cliente (S97 le muestra al cliente solo los que no son internos).
--
--   * piezas_plan suma los estados `por_revisar`, `cambios` y `aprobada`, y las columnas `borrador_link` (http/https,
--     hasta 500), `revisado_por` y `revisado_en` (quién pidió cambios o aprobó y cuándo: los pone la base),
--     `estado_previo` (el estado antes de publicarse: al desvincular la publicación vuelve a ese) y `extra`
--     (`sin_aprobar`: se publicó sin estar aprobada en una campaña que pedía aprobación).
--   * El estado de aprobación se cambia solo con las RPC (security invoker, con la RLS de quien llama):
--       - `cambiar_estado_pieza(p_id, p_estado, p_comentario, p_interno)`: las transiciones válidas son las de
--         `private.transicion_pieza(de, a)`; pendiente → por_revisar exige el borrador; por_revisar → cambios exige
--         comentario (queda como comentario con `accion = 'cambios'`); aprobada → por_revisar (reabrir) también.
--       - `volver_estado_pieza(p_id, p_desde, p_hacia, p_comentario_id)`: el Deshacer del Radar. Vuelve atrás una
--         transición (la inversa de una válida) solo si la pieza sigue en `p_desde` (nadie la movió después) y borra el
--         comentario que trajo, si es de quien deshace.
--     Las dos dejan una marca local de la transacción (`radar.estado_pieza`) que el trigger exige: un UPDATE directo
--     del estado desde la API (authenticated tiene el privilegio de la columna porque las RPC son invoker) se rechaza.
--     `publicada` la sigue poniendo solo el vínculo de S87.
--   * Los errores del flujo son VR014 (VR013 ya es el tope de favoritos, S91), con el motivo como mensaje
--     (`falta_borrador`, `falta_comentario`, `transicion`, `movida`, `no_existe`, `publicada`, `largo`, `directo`).
--   * `pieza_comentarios`: los comentarios de cada pieza. `campana_id` es una copia para la RLS (la pone un trigger),
--     `autor` null es el cliente (S97). Quién ve: la RLS de S81 por campaña. El equipo crea con autor = auth.uid() y
--     origen 'equipo'; nadie edita; borra su autor. Realtime (sin replica identity full).
--   * Historial (S85): los cambios de estado ya los anota historial_piezas_plan (ahora con `sin_aprobar`); los
--     comentarios se anotan como cambio 'comentario', sin el texto si es interno.
--
-- Lo existente no cambia: las piezas están pendientes o publicadas, y una campaña sin `extra.aprobacion` no marca nada.

-- =====================================================================================
-- 1. piezas_plan: estados y columnas nuevas
-- =====================================================================================
alter table public.piezas_plan
  add column borrador_link text,
  add column revisado_por  uuid references auth.users (id) on delete set null,
  add column revisado_en   timestamptz,
  add column estado_previo text,
  add column extra         jsonb not null default '{}'::jsonb;

alter table public.piezas_plan drop constraint piezas_plan_estado_valido;
alter table public.piezas_plan
  add constraint piezas_plan_estado_valido
    check (estado in ('pendiente', 'por_revisar', 'cambios', 'aprobada', 'publicada')),
  add constraint piezas_plan_estado_previo_valido
    check (estado_previo is null or estado_previo in ('pendiente', 'por_revisar', 'cambios', 'aprobada')),
  add constraint piezas_plan_borrador_valido
    check (borrador_link is null or (borrador_link ~* '^https?://[^[:space:]]+$' and length(borrador_link) <= 500)),
  add constraint piezas_plan_extra_objeto check (jsonb_typeof(extra) = 'object');

comment on column public.piezas_plan.estado is
  'pendiente | por_revisar | cambios | aprobada | publicada. Publicada la pone el vínculo; lo demás, cambiar_estado_pieza.';
comment on column public.piezas_plan.borrador_link is 'S96: el link del borrador (Drive, WeTransfer, Frame.io…), http/https.';
comment on column public.piezas_plan.revisado_por is 'S96: quién pidió cambios o aprobó por última vez (lo pone la base).';
comment on column public.piezas_plan.revisado_en is 'S96: cuándo se pidieron cambios o se aprobó por última vez (lo pone la base).';
comment on column public.piezas_plan.estado_previo is 'S96: el estado antes de publicarse; al desvincular, vuelve a ese.';
comment on column public.piezas_plan.extra is 'S96: sin_aprobar = true si se publicó sin aprobar en una campaña con aprobación.';

create index piezas_plan_revisado_por_idx on public.piezas_plan (revisado_por);

-- El cliente escribe el borrador; el estado, solo a través de las RPC (el trigger lo revisa).
grant update (borrador_link, estado) on table public.piezas_plan to authenticated;
grant insert (borrador_link) on table public.piezas_plan to authenticated;

-- =====================================================================================
-- 2. Las transiciones válidas
-- =====================================================================================
create or replace function private.transicion_pieza(p_de text, p_a text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce((p_de, p_a) in (
    ('pendiente', 'por_revisar'),
    ('por_revisar', 'cambios'),
    ('por_revisar', 'aprobada'),
    ('cambios', 'por_revisar'),
    ('aprobada', 'por_revisar')
  ), false);
$$;
comment on function private.transicion_pieza(text, text) is
  'S96: true si una pieza comprometida puede pasar del estado p_de al p_a (publicada no: la pone el vínculo).';
revoke execute on function private.transicion_pieza(text, text) from public, anon;
grant execute on function private.transicion_pieza(text, text) to authenticated, service_role;

-- =====================================================================================
-- 3. El estado lo decide la base: el vínculo (S87) y la marca de las RPC
-- =====================================================================================
create or replace function private.estado_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_familia text[];
  v_marca text := coalesce(pg_catalog.current_setting('radar.estado_pieza', true), '');
begin
  -- Nueva: si ya hay una publicación de la campaña que no cumple ninguna pieza, es esta (la más cercana a su fecha).
  if tg_op = 'INSERT' and new.pieza_id is null then
    v_familia := private.familia(new.persona_id);
    select x.id into new.pieza_id
    from public.piezas x
    where x.campana_id = new.campana_id
      and x.persona_id = any (v_familia)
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
    -- S96: el estado de antes de publicarse (al desvincular vuelve a ese) y, si la campaña pide aprobación y no
    -- estaba aprobada, igual se vincula (manda lo que pasó) pero queda marcada sin aprobar.
    if tg_op = 'INSERT' then
      new.estado_previo := case when new.estado in ('pendiente', 'por_revisar', 'cambios', 'aprobada') then new.estado else 'pendiente' end;
    elsif old.pieza_id is null then
      new.estado_previo := old.estado;
    end if;
    if exists (select 1 from public.campanas c where c.id = new.campana_id and c.extra -> 'aprobacion' = 'true'::jsonb)
       and coalesce(new.estado_previo, 'pendiente') <> 'aprobada' then
      new.extra := coalesce(new.extra, '{}'::jsonb) || '{"sin_aprobar": true}'::jsonb;
    else
      new.extra := coalesce(new.extra, '{}'::jsonb) - 'sin_aprobar';
    end if;
    new.estado := 'publicada';
  elsif new.pieza_id is null and tg_op = 'UPDATE' and old.pieza_id is not null then
    -- se borró su publicación o salió de la campaña: vuelve a como estaba antes de publicarse
    new.estado := coalesce(old.estado_previo, 'pendiente');
    new.estado_previo := null;
    new.extra := coalesce(new.extra, '{}'::jsonb) - 'sin_aprobar';
  elsif tg_op = 'UPDATE' and new.estado is distinct from old.estado then
    -- S96: el estado de aprobación cambia solo desde cambiar_estado_pieza (o volver_estado_pieza, al deshacer)
    if not ((v_marca = new.id::text and private.transicion_pieza(old.estado, new.estado))
            or (v_marca = 'vuelta:' || new.id::text and private.transicion_pieza(new.estado, old.estado))) then
      raise exception 'directo' using errcode = 'VR014',
        hint = 'El estado de una pieza se cambia con cambiar_estado_pieza.';
    end if;
    if v_marca = new.id::text and new.estado in ('cambios', 'aprobada') then
      new.revisado_por := (select auth.uid());
      new.revisado_en := now();
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.estado_plan() from public, anon, authenticated;
comment on function private.estado_plan() is
  'S87 y S96: trigger de piezas_plan. Publicada o no según pieza_id (con estado_previo y sin_aprobar); el estado de aprobación solo desde las RPC.';

-- =====================================================================================
-- 4. Los comentarios
-- =====================================================================================
create table public.pieza_comentarios (
  id            bigint generated always as identity primary key,
  pieza_plan_id bigint not null references public.piezas_plan (id) on delete cascade,
  campana_id    text not null references public.campanas (id) on delete cascade,
  autor         uuid default auth.uid() references auth.users (id) on delete set null,
  origen        text not null default 'equipo',
  interno       boolean not null default true,
  texto         text not null,
  accion        text,
  creado        timestamptz not null default now(),
  constraint pieza_comentarios_origen_valido check (origen in ('equipo', 'cliente')),
  constraint pieza_comentarios_texto_valido check (length(btrim(texto)) between 1 and 2000),
  constraint pieza_comentarios_accion_valida check (accion is null or accion in ('cambios', 'aprobada')),
  -- lo que escribe el cliente lo ve el cliente
  constraint pieza_comentarios_cliente_no_interno check (origen = 'equipo' or not interno)
);
comment on table public.pieza_comentarios is
  'S96: los comentarios de cada pieza comprometida, internos (solo el equipo) o con el cliente (S97 los muestra).';
comment on column public.pieza_comentarios.campana_id is 'Copia de la campaña de la pieza, para la RLS (la pone un trigger).';
comment on column public.pieza_comentarios.autor is 'Quién lo escribió; null es el cliente (S97).';
comment on column public.pieza_comentarios.accion is 'cambios | aprobada | null: el comentario que acompañó ese cambio de estado.';

create index pieza_comentarios_pieza_creado_idx on public.pieza_comentarios (pieza_plan_id, creado);
create index pieza_comentarios_campana_id_idx on public.pieza_comentarios (campana_id);
create index pieza_comentarios_autor_idx on public.pieza_comentarios (autor);

-- La campaña la pone la base (la de su pieza); un comentario con acción solo lo crean las RPC del flujo.
create or replace function private.antes_pieza_comentario()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select pp.campana_id into new.campana_id from public.piezas_plan pp where pp.id = new.pieza_plan_id;
  if new.campana_id is null then
    raise exception 'no_existe' using errcode = 'VR014';
  end if;
  if new.accion is not null
     and coalesce(pg_catalog.current_setting('radar.estado_pieza', true), '') is distinct from new.pieza_plan_id::text then
    raise exception 'directo' using errcode = 'VR014',
      hint = 'Un comentario con acción lo deja cambiar_estado_pieza.';
  end if;
  return new;
end;
$$;
revoke execute on function private.antes_pieza_comentario() from public, anon, authenticated;
comment on function private.antes_pieza_comentario() is
  'S96: trigger de pieza_comentarios. Pone la campaña de la pieza y no deja crear comentarios con acción fuera del flujo.';

create trigger pieza_comentarios_antes
  before insert on public.pieza_comentarios
  for each row execute function private.antes_pieza_comentario();

alter table public.pieza_comentarios enable row level security;

revoke all on table public.pieza_comentarios from anon, authenticated, service_role;
grant select, insert, update, delete on table public.pieza_comentarios to service_role;
grant select (id, pieza_plan_id, campana_id, autor, origen, interno, texto, accion, creado), delete
  on table public.pieza_comentarios to authenticated;
-- accion: solo pasa si la pone cambiar_estado_pieza (el trigger lo revisa)
grant insert (pieza_plan_id, interno, texto, accion) on table public.pieza_comentarios to authenticated;

create policy "pieza_comentarios: quien ve la campaña (leer)"
  on public.pieza_comentarios for select to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "pieza_comentarios: el equipo comenta lo que ve (agregar)"
  on public.pieza_comentarios for insert to authenticated
  with check ((select private.es_miembro())
              and autor = (select auth.uid()) and origen = 'equipo'
              and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "pieza_comentarios: su autor lo borra (borrar)"
  on public.pieza_comentarios for delete to authenticated
  using ((select private.es_miembro())
         and autor = (select auth.uid())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pieza_comentarios'
  ) then
    alter publication supabase_realtime add table public.pieza_comentarios;
  end if;
end;
$$;

-- =====================================================================================
-- 5. Las RPC del flujo (security invoker: la RLS de quien llama)
-- =====================================================================================
-- Lo que devuelven las dos: la pieza con las columnas de la carga del Radar y el comentario creado (o null).
create or replace function private.pieza_aprobacion_json(p_id bigint, p_comentario bigint)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'pieza', (select pg_catalog.jsonb_build_object(
                'id', pp.id, 'campana_id', pp.campana_id, 'persona_id', pp.persona_id, 'red', pp.red,
                'formato', pp.formato, 'fecha', pp.fecha, 'estado', pp.estado, 'pieza_id', pp.pieza_id,
                'orden', pp.orden, 'borrador_link', pp.borrador_link, 'revisado_por', pp.revisado_por,
                'revisado_en', pp.revisado_en, 'estado_previo', pp.estado_previo, 'extra', pp.extra,
                'created_by', pp.created_by, 'updated_by', pp.updated_by, 'updated_at', pp.updated_at)
              from public.piezas_plan pp where pp.id = p_id),
    'comentario', (select pg_catalog.jsonb_build_object(
                     'id', c.id, 'pieza_plan_id', c.pieza_plan_id, 'campana_id', c.campana_id, 'autor', c.autor,
                     'origen', c.origen, 'interno', c.interno, 'texto', c.texto, 'accion', c.accion, 'creado', c.creado)
                   from public.pieza_comentarios c where c.id = p_comentario));
$$;
revoke execute on function private.pieza_aprobacion_json(bigint, bigint) from public, anon;
grant execute on function private.pieza_aprobacion_json(bigint, bigint) to authenticated;

create or replace function public.cambiar_estado_pieza(
  p_id bigint,
  p_estado text,
  p_comentario text default null,
  p_interno boolean default false
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_de text;
  v_link text;
  v_texto text := nullif(btrim(coalesce(p_comentario, '')), '');
  v_comentario bigint;
begin
  select pp.estado, pp.borrador_link into v_de, v_link
    from public.piezas_plan pp where pp.id = p_id
    for update;
  if not found then
    raise exception 'no_existe' using errcode = 'VR014';
  end if;
  if p_estado = 'publicada' or v_de = 'publicada' then
    raise exception 'publicada' using errcode = 'VR014';
  end if;
  if not private.transicion_pieza(v_de, p_estado) then
    raise exception 'transicion' using errcode = 'VR014', detail = v_de || ' → ' || coalesce(p_estado, '');
  end if;
  if p_estado = 'por_revisar' and v_link is null then
    raise exception 'falta_borrador' using errcode = 'VR014';
  end if;
  if v_texto is null and (p_estado = 'cambios' or (v_de = 'aprobada' and p_estado = 'por_revisar')) then
    raise exception 'falta_comentario' using errcode = 'VR014';
  end if;
  if length(v_texto) > 2000 then
    raise exception 'largo' using errcode = 'VR014';
  end if;

  perform pg_catalog.set_config('radar.estado_pieza', p_id::text, true);
  update public.piezas_plan set estado = p_estado where id = p_id;
  if v_texto is not null then
    insert into public.pieza_comentarios (pieza_plan_id, texto, interno, accion)
      values (p_id, v_texto, coalesce(p_interno, false),
              case p_estado when 'cambios' then 'cambios' when 'aprobada' then 'aprobada' end)
      returning id into v_comentario;
  end if;
  perform pg_catalog.set_config('radar.estado_pieza', '', true);
  return private.pieza_aprobacion_json(p_id, v_comentario);
end;
$$;
comment on function public.cambiar_estado_pieza(bigint, text, text, boolean) is
  'S96: cambia el estado de aprobación de una pieza comprometida (transiciones de private.transicion_pieza), con el comentario que lo acompaña. VR014 con el motivo. Security invoker.';
revoke execute on function public.cambiar_estado_pieza(bigint, text, text, boolean) from public, anon;
grant execute on function public.cambiar_estado_pieza(bigint, text, text, boolean) to authenticated;

create or replace function public.volver_estado_pieza(
  p_id bigint,
  p_desde text,
  p_hacia text,
  p_comentario_id bigint default null
)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_ahora text;
begin
  select pp.estado into v_ahora from public.piezas_plan pp where pp.id = p_id for update;
  if not found then
    raise exception 'no_existe' using errcode = 'VR014';
  end if;
  if v_ahora is distinct from p_desde then
    raise exception 'movida' using errcode = 'VR014';
  end if;
  if not private.transicion_pieza(p_hacia, p_desde) then
    raise exception 'transicion' using errcode = 'VR014', detail = coalesce(p_desde, '') || ' → ' || coalesce(p_hacia, '');
  end if;
  perform pg_catalog.set_config('radar.estado_pieza', 'vuelta:' || p_id::text, true);
  update public.piezas_plan set estado = p_hacia where id = p_id;
  perform pg_catalog.set_config('radar.estado_pieza', '', true);
  if p_comentario_id is not null then
    -- solo el que trajo ese cambio, y si es de quien deshace (la RLS de borrar también lo exige)
    delete from public.pieza_comentarios c
     where c.id = p_comentario_id and c.pieza_plan_id = p_id and c.autor = (select auth.uid());
  end if;
  return private.pieza_aprobacion_json(p_id, null);
end;
$$;
comment on function public.volver_estado_pieza(bigint, text, text, bigint) is
  'S96: el Deshacer de un cambio de estado de aprobación: vuelve de p_desde a p_hacia solo si nadie la movió después (VR014 movida) y borra el comentario que trajo, si es de quien deshace. Security invoker.';
revoke execute on function public.volver_estado_pieza(bigint, text, text, bigint) from public, anon;
grant execute on function public.volver_estado_pieza(bigint, text, text, bigint) to authenticated;

-- =====================================================================================
-- 6. Historial (S85): el estado (con sin_aprobar) y los comentarios
-- =====================================================================================
create or replace function private.historial_piezas_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base jsonb := jsonb_build_object('plan_id', new.id, 'formato', new.formato, 'red', new.red);
  v_marca jsonb := case when new.estado = 'publicada' and new.extra -> 'sin_aprobar' = 'true'::jsonb
                        then '{"sin_aprobar": true}'::jsonb else '{}'::jsonb end;
begin
  if tg_op = 'INSERT' then
    perform private.anotar('pieza', v_base || jsonb_build_object('cambio', 'comprometida', 'fecha', new.fecha),
      new.persona_id, new.campana_id, null);
    if new.estado = 'publicada' then
      perform private.anotar('pieza', v_base || jsonb_build_object('cambio', 'publicada', 'pieza_id', new.pieza_id) || v_marca,
        new.persona_id, new.campana_id, null);
    end if;
    return null;
  end if;
  if old.fecha is distinct from new.fecha then
    perform private.anotar('pieza', v_base || jsonb_build_object('cambio', 'fecha', 'antes', old.fecha, 'despues', new.fecha),
      new.persona_id, new.campana_id, null);
  end if;
  if old.estado is distinct from new.estado then
    perform private.anotar('pieza',
      v_base || jsonb_build_object('cambio', new.estado, 'pieza_id', coalesce(new.pieza_id, old.pieza_id)) || v_marca,
      new.persona_id, new.campana_id, null);
  end if;
  return null;
end;
$$;
revoke execute on function private.historial_piezas_plan() from public, anon, authenticated, service_role;

create or replace function private.historial_pieza_comentario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pp record;
begin
  select pp.id, pp.formato, pp.red, pp.persona_id, pp.campana_id into v_pp
    from public.piezas_plan pp where pp.id = new.pieza_plan_id;
  if not found then
    return null;
  end if;
  -- el texto de un comentario interno no va al historial: solo que alguien comentó
  perform private.anotar('pieza',
    jsonb_build_object('plan_id', v_pp.id, 'formato', v_pp.formato, 'red', v_pp.red, 'cambio', 'comentario',
                       'comentario_id', new.id, 'interno', new.interno, 'origen', new.origen, 'accion', new.accion)
      || case when new.interno then '{}'::jsonb else jsonb_build_object('texto', left(new.texto, 140)) end,
    v_pp.persona_id, v_pp.campana_id, null,
    case when new.origen = 'cliente' then 'cliente' end);
  return null;
end;
$$;
revoke execute on function private.historial_pieza_comentario() from public, anon, authenticated, service_role;
comment on function private.historial_pieza_comentario() is
  'S96: trigger de historial de pieza_comentarios (cambio comentario; sin el texto si es interno), con private.anotar.';

create trigger pieza_comentarios_historial
  after insert on public.pieza_comentarios
  for each row execute function private.historial_pieza_comentario();
