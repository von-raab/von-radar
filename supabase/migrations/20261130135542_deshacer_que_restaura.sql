-- S103 · Deshacer que restaura (docs/PRD-v5-1-arreglos.md §2.1 y §5.1–5.2; docs/historia/slices/S103-deshacer-que-restaura.md).
--
-- C1 (alta). Quitar una pieza comprometida (o a un creador, que se lleva sus piezas) y Deshacer perdía lo de la
-- aprobación (S96/S97): estado, borrador, revisión y los comentarios, también los del cliente (se borran en cascada).
--   * private.piezas_quitadas, la papelera: la fila entera de piezas_plan y sus comentarios, quién la quitó y cuándo.
--     La llena un trigger BEFORE DELETE de piezas_plan (private.a_la_papelera, security definer): solo entran las filas
--     que la RLS de quien borra dejó borrar, nunca algo inventado. Sin sesión (importador, SQL) no guarda nada.
--     Nadie de afuera la lee ni la escribe (private, sin GRANT, con RLS y sin políticas).
--   * quitar_piezas_plan(p_ids) (invoker, reemplaza el delete directo de "Quitar"): borra y devuelve (id, papelera).
--   * quitar_de_campana devuelve además `papelera` (los ids de las piezas que se llevó). `plan` sigue igual, para el
--     Radar de antes en la ventana (vuelve a crear las piezas como antes: pendientes y vacías).
--   * restaurar_piezas_plan(p_papelera) (public, security definer → private): las devuelve con el MISMO id, con su
--     estado, estado_previo, borrador, revisión, extra y orden, y sus comentarios con su id, autor, origen, interno,
--     acción y fecha. Usa la marca radar.estado_pieza = 'restaurar': estado_plan la acepta tal cual (no recalcula
--     sin_aprobar ni estado_previo), el comentario con acción pasa y el historial no anota nada (Deshacer deja el
--     Historial como estaba). Si su publicación ya no está libre, vuelve a como estaba antes de publicarse. Solo lo
--     que quitó quien llama, dentro de 24 h y si sigue viendo la campaña; si no, VR015 con el motivo (no_es_tuya,
--     vencida, no_existe). Todo o nada. Quién la creó (created_by) queda como quien la devuelve: lo firma la base.
--   * pg_cron `limpiar-piezas-quitadas` (cada día, 04:20 UTC) borra lo de más de 7 días.
-- C2. private.vincular_pieza elige primero la pieza aprobada, después la por revisar, y recién después la fecha más
--     cercana. (La búsqueda inversa de estado_plan al insertar elige entre publicaciones para una sola pieza: el estado
--     de la pieza no ordena nada ahí.)
-- C4. estado_plan: cambiar el link de una pieza aprobada la vuelve a por_revisar (queda en el Historial). En las otras,
--     el link se cambia como siempre. Deshacer: el link de antes y volver_estado_pieza(por_revisar → aprobada).
-- C5. asignar_creadores con p_revisar (el Deshacer) pone la marca radar.deshacer: private.avisos_asignacion no avisa al
--     de antes y le descuenta al que la recibió por error esa asignación de su aviso sin leer (lo borra si era todo).
--     El trigger campana_creadores_avisos ahora también corre al volver a "sin responsable" (para descontar).
--
-- Lo existente no cambia: la papelera nace vacía; las firmas de las funciones son las mismas (quitar_de_campana suma
-- una clave a su JSON) y las dos RPC nuevas nacen con su GRANT a authenticated.

-- =====================================================================================
-- 1. La papelera
-- =====================================================================================
create table private.piezas_quitadas (
  id          bigint generated always as identity primary key,
  plan_id     bigint not null,
  campana_id  text not null,
  pieza       jsonb not null,
  comentarios jsonb not null default '[]'::jsonb,
  quien       uuid not null,
  cuando      timestamptz not null default now(),
  constraint piezas_quitadas_pieza_objeto check (jsonb_typeof(pieza) = 'object'),
  constraint piezas_quitadas_comentarios_lista check (jsonb_typeof(comentarios) = 'array')
);
comment on table private.piezas_quitadas is
  'S103: la papelera de piezas_plan (la fila entera y sus comentarios) para que Deshacer las devuelva idénticas. 7 días.';
comment on column private.piezas_quitadas.plan_id is 'El id que tenía en piezas_plan (vuelve con ese mismo).';
comment on column private.piezas_quitadas.quien is 'Quién la quitó: solo esa persona la devuelve (24 h).';

-- "lo que quité yo hace poco" (papelera_de), la pieza y la limpieza por fecha
create index piezas_quitadas_quien_cuando_idx on private.piezas_quitadas (quien, cuando);
create index piezas_quitadas_plan_id_idx on private.piezas_quitadas (plan_id);
create index piezas_quitadas_cuando_idx on private.piezas_quitadas (cuando);

alter table private.piezas_quitadas enable row level security;
revoke all on table private.piezas_quitadas from public, anon, authenticated;

-- Antes de borrar una pieza comprometida, a la papelera (con sus comentarios: el cascade los borra después).
create or replace function private.a_la_papelera()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quien uuid := (select auth.uid());
begin
  if v_quien is null then
    return old;   -- sin sesión (importador, SQL): nadie podría devolverla
  end if;
  insert into private.piezas_quitadas (plan_id, campana_id, pieza, comentarios, quien)
  values (old.id, old.campana_id, pg_catalog.to_jsonb(old),
          coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(c) order by c.id)
                      from public.pieza_comentarios c where c.pieza_plan_id = old.id), '[]'::jsonb),
          v_quien);
  return old;
end;
$$;
revoke execute on function private.a_la_papelera() from public, anon, authenticated, service_role;
comment on function private.a_la_papelera() is
  'S103: trigger BEFORE DELETE de piezas_plan. Guarda la fila entera y sus comentarios en private.piezas_quitadas.';

create trigger piezas_plan_papelera
  before delete on public.piezas_plan
  for each row execute function private.a_la_papelera();

-- Los ids de papelera de lo que quien llama acaba de quitar (en esta transacción), por id de pieza.
create or replace function private.papelera_de(p_plan_ids bigint[])
returns table (plan_id bigint, papelera bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select q.plan_id, max(q.id)
    from private.piezas_quitadas q
   where q.plan_id = any (p_plan_ids) and q.quien = (select auth.uid()) and q.cuando = now()
   group by q.plan_id;
$$;
revoke execute on function private.papelera_de(bigint[]) from public, anon;
grant execute on function private.papelera_de(bigint[]) to authenticated;
comment on function private.papelera_de(bigint[]) is
  'S103: los ids de papelera de las piezas que quien llama quitó en esta transacción (solo las suyas).';

-- =====================================================================================
-- 2. Quitar piezas: quitar_piezas_plan y quitar_de_campana
-- =====================================================================================
create function public.quitar_piezas_plan(p_ids bigint[])
returns table (id bigint, papelera bigint)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_fuera bigint[];
begin
  if p_ids is null or pg_catalog.cardinality(p_ids) = 0 then
    raise exception 'faltan las piezas' using errcode = '22023';
  end if;
  with fuera as (
    delete from public.piezas_plan pp where pp.id = any (p_ids) returning pp.id
  )
  select coalesce(array_agg(f.id), '{}') into v_fuera from fuera f;
  return query select d.plan_id, d.papelera from private.papelera_de(v_fuera) d order by d.plan_id;
end;
$$;
revoke execute on function public.quitar_piezas_plan(bigint[]) from public, anon;
grant execute on function public.quitar_piezas_plan(bigint[]) to authenticated;
comment on function public.quitar_piezas_plan(bigint[]) is
  'S103: borra piezas comprometidas (las que la RLS deja) y devuelve (id, papelera) de cada una, para Deshacer con restaurar_piezas_plan. Security invoker.';

create or replace function public.quitar_de_campana(p_campana_id text, p_persona_ids text[])
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_plan jsonb;
  v_filas jsonb;
  v_papelera jsonb;
begin
  if p_campana_id is null or p_persona_ids is null or pg_catalog.cardinality(p_persona_ids) = 0 then
    raise exception 'faltan la campaña o los creadores' using errcode = '22023';
  end if;
  -- las filas del creador y sus piezas comprometidas quedan tomadas: lo que se devuelve es lo que se borra
  perform 1 from public.campana_creadores cc
    where cc.campana_id = p_campana_id and cc.persona_id = any (p_persona_ids)
    for update;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', q.id, 'campana_id', q.campana_id, 'persona_id', q.persona_id, 'red', q.red, 'formato', q.formato,
           'fecha', q.fecha, 'orden', q.orden) order by q.persona_id, q.orden nulls last, q.id), '[]'::jsonb)
    into v_plan
    from (select pp.id, pp.campana_id, pp.persona_id, pp.red, pp.formato, pp.fecha, pp.orden
            from public.piezas_plan pp
           where pp.campana_id = p_campana_id and pp.persona_id = any (p_persona_ids)
             for update) q;
  -- quitar_creador borra sus piezas: el trigger las deja en la papelera
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f)), '[]'::jsonb)
    into v_filas
    from public.quitar_creador(p_campana_id, p_persona_ids) f;
  if pg_catalog.jsonb_array_length(v_filas) = 0 then
    v_plan := '[]'::jsonb;   -- no se quitó nada (no la ve o no puede): su plan tampoco se tocó
  end if;
  select coalesce(pg_catalog.jsonb_agg(d.papelera order by d.plan_id), '[]'::jsonb)
    into v_papelera
    from private.papelera_de(array(select (x ->> 'id')::bigint from pg_catalog.jsonb_array_elements(v_plan) x)) d;
  return pg_catalog.jsonb_build_object('filas', v_filas, 'plan', v_plan, 'papelera', v_papelera);
end;
$$;
comment on function public.quitar_de_campana(text, text[]) is
  'Pulido v5 y S103: quitar_creador que devuelve además las piezas comprometidas que se llevó: {filas: [campana_creadores enteras], plan: [{id, campana_id, persona_id, red, formato, fecha, orden}], papelera: [ids]}. Deshacer vuelve a crear las filas y devuelve las piezas con restaurar_piezas_plan(papelera). Mismos errores que quitar_creador (VR002, VR003). Security invoker.';

-- =====================================================================================
-- 3. Restaurar: restaurar_piezas_plan
-- =====================================================================================
create or replace function private.restaurar_piezas_plan(p_papelera bigint[])
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_quien uuid := (select auth.uid());
  v_admin boolean;
  q record;
  v_p jsonb;
  v_pieza_id bigint;
  v_ids bigint[] := '{}';
begin
  if p_papelera is null or pg_catalog.cardinality(p_papelera) = 0 then
    raise exception 'no_existe' using errcode = 'VR015';
  end if;
  if v_quien is null or not (select private.es_miembro()) then
    raise exception 'no_es_tuya' using errcode = 'VR015';
  end if;
  v_admin := (select private.rol_actual()) = 'admin';
  if exists (select 1 from unnest(p_papelera) x (id)
              where not exists (select 1 from private.piezas_quitadas pq where pq.id = x.id)) then
    raise exception 'no_existe' using errcode = 'VR015';
  end if;

  perform pg_catalog.set_config('radar.estado_pieza', 'restaurar', true);
  for q in select * from private.piezas_quitadas pq where pq.id = any (p_papelera) order by pq.id for update loop
    if q.quien is distinct from v_quien then
      raise exception 'no_es_tuya' using errcode = 'VR015';
    end if;
    if q.cuando < now() - interval '24 hours' then
      raise exception 'vencida' using errcode = 'VR015';
    end if;
    v_p := q.pieza;
    if not exists (select 1 from public.campanas c where c.id = q.campana_id)
       or not exists (select 1 from public.personas x where x.id = v_p ->> 'persona_id')
       or exists (select 1 from public.piezas_plan pp where pp.id = q.plan_id) then
      raise exception 'no_existe' using errcode = 'VR015';
    end if;
    -- lo que pide la RLS de piezas_plan para agregar: quien llama sigue viendo la campaña
    if not (v_admin or q.campana_id in (select private.campanas_visibles())) then
      raise exception 'no_es_tuya' using errcode = 'VR015';
    end if;
    -- su publicación: si ya no está, cambió de campaña o la tomó otra pieza, vuelve a como estaba antes de publicarse
    v_pieza_id := (v_p ->> 'pieza_id')::bigint;
    if v_pieza_id is not null and (
         not exists (select 1 from public.piezas x where x.id = v_pieza_id and x.campana_id = q.campana_id)
         or exists (select 1 from public.piezas_plan pp where pp.pieza_id = v_pieza_id)) then
      v_p := v_p || pg_catalog.jsonb_build_object('pieza_id', null,
               'estado', coalesce(v_p ->> 'estado_previo', 'pendiente'), 'estado_previo', null,
               'extra', coalesce(v_p -> 'extra', '{}'::jsonb) - 'sin_aprobar');
    end if;
    insert into public.piezas_plan (id, campana_id, persona_id, red, formato, fecha, estado, pieza_id, orden,
                                    created_at, borrador_link, revisado_por, revisado_en, estado_previo, extra)
    overriding system value
    select r.id, r.campana_id, r.persona_id, r.red, r.formato, r.fecha, r.estado, r.pieza_id, r.orden,
           coalesce(r.created_at, now()), r.borrador_link,
           case when exists (select 1 from auth.users u where u.id = r.revisado_por) then r.revisado_por end,
           r.revisado_en, r.estado_previo, coalesce(r.extra, '{}'::jsonb)
      from pg_catalog.jsonb_populate_record(null::public.piezas_plan, v_p) r;
    insert into public.pieza_comentarios (id, pieza_plan_id, campana_id, autor, origen, interno, texto, accion, creado)
    overriding system value
    select c.id, q.plan_id, q.campana_id,
           case when exists (select 1 from auth.users u where u.id = c.autor) then c.autor end,
           c.origen, c.interno, c.texto, c.accion, c.creado
      from pg_catalog.jsonb_populate_recordset(null::public.pieza_comentarios, q.comentarios) c
     where not exists (select 1 from public.pieza_comentarios x where x.id = c.id)
     order by c.id;
    delete from private.piezas_quitadas pq where pq.id = q.id;
    v_ids := v_ids || q.plan_id;
  end loop;
  perform pg_catalog.set_config('radar.estado_pieza', '', true);

  return coalesce((select pg_catalog.jsonb_agg(private.pieza_aprobacion_json(x.id, null) -> 'pieza' order by x.id)
                     from unnest(v_ids) x (id)), '[]'::jsonb);
end;
$$;
revoke execute on function private.restaurar_piezas_plan(bigint[]) from public, anon, authenticated, service_role;
comment on function private.restaurar_piezas_plan(bigint[]) is
  'S103: devuelve piezas de la papelera con su mismo id y sus comentarios (todo o nada). VR015 no_es_tuya | vencida | no_existe.';

create function public.restaurar_piezas_plan(p_papelera bigint[])
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select private.restaurar_piezas_plan(p_papelera);
$$;
revoke execute on function public.restaurar_piezas_plan(bigint[]) from public, anon;
grant execute on function public.restaurar_piezas_plan(bigint[]) to authenticated;
comment on function public.restaurar_piezas_plan(bigint[]) is
  'S103: el Deshacer de quitar piezas comprometidas (quitar_piezas_plan, quitar_de_campana): las devuelve idénticas, con el mismo id, estado, borrador, revisión y comentarios. Solo quien las quitó, dentro de 24 h y si sigue viendo la campaña (VR015). Devuelve las piezas con las columnas de la carga.';

-- La limpieza (pg_cron)
create or replace function private.limpiar_piezas_quitadas()
returns integer
language sql
security definer
set search_path = ''
as $$
  with b as (delete from private.piezas_quitadas where cuando < now() - interval '7 days' returning 1)
  select count(*)::integer from b;
$$;
revoke execute on function private.limpiar_piezas_quitadas() from public, anon, authenticated, service_role;
comment on function private.limpiar_piezas_quitadas() is
  'S103: borra de la papelera lo de más de 7 días. La corre pg_cron (limpiar-piezas-quitadas).';

create extension if not exists pg_cron;
-- cron.schedule con nombre reemplaza el job si ya existe.
select cron.schedule('limpiar-piezas-quitadas', '20 4 * * *', 'select private.limpiar_piezas_quitadas()');

-- =====================================================================================
-- 4. estado_plan: lo que vuelve de la papelera (C1) y el link de una aprobada (C4)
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
  -- S103: lo que devuelve restaurar_piezas_plan con su publicación vuelve tal cual estaba (ya revisó la publicación)
  if tg_op = 'INSERT' and v_marca = 'restaurar' and new.pieza_id is not null then
    return new;
  end if;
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
  elsif tg_op = 'UPDATE' and old.estado = 'aprobada' and new.estado = 'aprobada'
        and new.borrador_link is distinct from old.borrador_link then
    -- S103 (C4): un borrador nuevo en una aprobada vuelve a revisión (la aprobación era del link de antes)
    new.estado := 'por_revisar';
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
  'S87, S96 y S103: trigger de piezas_plan. Publicada o no según pieza_id (con estado_previo y sin_aprobar); el estado de aprobación solo desde las RPC; un link nuevo en una aprobada la vuelve a por_revisar; lo restaurado de la papelera vuelve tal cual.';

-- Un comentario con acción solo lo crean las RPC del flujo… y restaurar_piezas_plan (vuelve el que estaba).
create or replace function private.antes_pieza_comentario()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_marca text := coalesce(pg_catalog.current_setting('radar.estado_pieza', true), '');
begin
  select pp.campana_id into new.campana_id from public.piezas_plan pp where pp.id = new.pieza_plan_id;
  if new.campana_id is null then
    raise exception 'no_existe' using errcode = 'VR014';
  end if;
  if new.accion is not null and v_marca is distinct from new.pieza_plan_id::text and v_marca <> 'restaurar' then
    raise exception 'directo' using errcode = 'VR014',
      hint = 'Un comentario con acción lo deja cambiar_estado_pieza.';
  end if;
  return new;
end;
$$;
revoke execute on function private.antes_pieza_comentario() from public, anon, authenticated;
comment on function private.antes_pieza_comentario() is
  'S96 y S103: trigger de pieza_comentarios. Pone la campaña de la pieza y no deja crear comentarios con acción fuera del flujo (ni de restaurar_piezas_plan).';

-- El Historial (S85) no anota lo que devuelve restaurar_piezas_plan: Deshacer lo deja como estaba.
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
    if coalesce(pg_catalog.current_setting('radar.estado_pieza', true), '') = 'restaurar' then
      return null;   -- S103: vuelve la que estaba (ya está en el Historial)
    end if;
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
  if coalesce(pg_catalog.current_setting('radar.estado_pieza', true), '') = 'restaurar' then
    return null;   -- S103: vuelve el que estaba (ya está en el Historial)
  end if;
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
  'S96 y S103: trigger de historial de pieza_comentarios (cambio comentario; sin el texto si es interno), con private.anotar. Lo que devuelve restaurar_piezas_plan no se anota.';

-- =====================================================================================
-- 5. C2: vincular primero con la pieza aprobada
-- =====================================================================================
create or replace function private.vincular_pieza()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_plan bigint;
  v_familia text[];
begin
  -- Salió de su campaña (a otra o a ninguna): la pieza que cumplía vuelve a pendiente (private.estado_plan).
  if tg_op = 'UPDATE' and new.campana_id is distinct from old.campana_id then
    update public.piezas_plan set pieza_id = null where pieza_id = new.id;
  end if;
  if new.campana_id is null or exists (select 1 from public.piezas_plan q where q.pieza_id = new.id) then
    return null;
  end if;
  v_familia := private.familia(new.persona_id);
  select pp.id into v_plan
  from public.piezas_plan pp
  where pp.campana_id = new.campana_id
    and pp.pieza_id is null
    and pp.persona_id = any (v_familia)
    and (pp.red is null or new.red is null or new.red not in ('INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET') or pp.red = new.red)
    and (private.formato_de(new.tipo) is null or private.formato_de(pp.formato) = private.formato_de(new.tipo))
  order by (pp.persona_id = new.persona_id) desc,
           (pp.estado = 'aprobada') desc,      -- S103 (C2): lo aprobado es lo que se publica
           (pp.estado = 'por_revisar') desc,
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
  'S87 y S103: trigger de piezas. Vincula una publicación con su pieza comprometida pendiente (primero la aprobada, después la por revisar, después la fecha más cercana) y la suelta si sale de la campaña.';

-- =====================================================================================
-- 6. C5: deshacer "Asignar a…" no avisa
-- =====================================================================================
create or replace function public.asignar_creadores(p_campana text, p_personas text[], p_user uuid,
  p_revisar boolean default false, p_era uuid default null)
returns table (persona_id text, antes uuid)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_campana is null or p_personas is null or pg_catalog.cardinality(p_personas) = 0 then
    raise exception 'faltan la campaña o los creadores' using errcode = '22023';
  end if;
  if pg_catalog.cardinality(p_personas) > 2000 then
    raise exception 'demasiados' using errcode = 'VR010';
  end if;
  if p_user is not null and not (select private.es_del_equipo(p_user)) then
    raise exception 'esa persona no es del equipo' using errcode = 'VR004';
  end if;
  -- S103: el Deshacer no avisa (private.avisos_asignacion mira la marca)
  perform pg_catalog.set_config('radar.deshacer', case when coalesce(p_revisar, false) then 'si' else '' end, true);
  return query
  with tomadas as (
    select cc.campana_id, cc.persona_id, cc.responsable as antes
      from public.campana_creadores cc
     where cc.campana_id = p_campana and cc.persona_id = any (p_personas)
       and cc.responsable is distinct from p_user
       and (not coalesce(p_revisar, false) or cc.responsable is not distinct from p_era)
       for update
  )
  update public.campana_creadores cc
     set responsable = p_user
    from tomadas t
   where cc.campana_id = t.campana_id and cc.persona_id = t.persona_id
  returning cc.persona_id, t.antes;
  perform pg_catalog.set_config('radar.deshacer', '', true);
end;
$$;
comment on function public.asignar_creadores(text, text[], uuid, boolean, uuid) is
  'S84 y S103: pone p_user (null = sin responsable; si no, alguien del equipo: VR004) como responsable de las filas de esos persona_id en la campaña y devuelve (persona_id, antes) de las que cambiaron. Con p_revisar, solo las que todavía tienen p_era (Deshacer), sin avisar y descontando el aviso sin leer de p_era. Hasta 2000 ids (VR010). RLS de S81.';

create or replace function private.avisos_asignacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'responsables' then
    perform private.avisar(array[new.user_id], 'asignacion',
      jsonb_build_object('que', case when new.campana_id is not null then 'campana' else 'propuesta' end),
      null, new.campana_id, new.propuesta_id);
  elsif tg_table_name = 'campana_creadores' then
    if coalesce(pg_catalog.current_setting('radar.deshacer', true), '') = 'si' then
      -- S103 (C5): Deshacer "Asignar a…". Al de antes no se le avisa (siempre fue suyo); al que la recibió por error
      -- se le descuenta del aviso sin leer (agrupado por campaña) y, si era todo, se borra.
      if old.responsable is not null and old.responsable is distinct from (select auth.uid()) then
        delete from public.avisos a
         where a.para = old.responsable and a.tipo = 'asignacion' and a.detalle ->> 'que' = 'creadores'
           and a.campana_id = new.campana_id and a.propuesta_id is null and a.leido_en is null
           and coalesce((a.detalle ->> 'n')::integer, 1) <= 1;
        update public.avisos a
           set detalle = a.detalle || jsonb_build_object('n', (a.detalle ->> 'n')::integer - 1)
         where a.para = old.responsable and a.tipo = 'asignacion' and a.detalle ->> 'que' = 'creadores'
           and a.campana_id = new.campana_id and a.propuesta_id is null and a.leido_en is null
           and (a.detalle ->> 'n')::integer > 1;
      end if;
      return null;
    end if;
    if new.responsable is null then
      return null;
    end if;
    perform private.avisar(array[new.responsable], 'asignacion', '{"que": "creadores"}'::jsonb,
      new.persona_id, new.campana_id, null);
  else
    perform private.avisar(array[new.responsable], 'asignacion', jsonb_build_object('que', 'paso', 'paso_id', new.id),
      null, new.campana_id, null);
  end if;
  return null;
end;
$$;
revoke execute on function private.avisos_asignacion() from public, anon, authenticated, service_role;
comment on function private.avisos_asignacion() is
  'S92 y S103: trigger de avisos de asignación (campaña o propuesta, creadores agrupados, paso). Deshacer "Asignar a…" (radar.deshacer) no avisa y descuenta el aviso sin leer de quien la recibió por error.';

-- Ahora también corre al volver a "sin responsable" (el Deshacer descuenta el aviso de quien la tenía por error).
drop trigger campana_creadores_avisos on public.campana_creadores;
create trigger campana_creadores_avisos
  after update of responsable on public.campana_creadores
  for each row
  when (new.responsable is distinct from old.responsable)
  execute function private.avisos_asignacion();
