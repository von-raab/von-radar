-- Revisión v5.1 de S103 (docs/historia/slices/S103-deshacer-que-restaura.md, Notas de ejecución). Tres arreglos chicos:
--
-- 1. Vaciar el link de una pieza Por revisar o Aprobada (o publicada desde una de esas) responde VR014
--    falta_borrador. Antes, en una aprobada, la regla de C4 la pasaba a Por revisar sin link (un estado que S96 no deja
--    alcanzar: cambiar_estado_pieza pide el borrador) y el cliente la veía en su enlace para aprobar nada. En Pendiente
--    y Cambios pedidos se puede vaciar como siempre (pasar a Por revisar ya pide uno).
-- 2. C4: el link nuevo en una aprobada la vuelve a Por revisar y limpia revisado_por y revisado_en (eran el visto bueno
--    del link de antes). El Deshacer (volver_estado_pieza por_revisar → aprobada) la deja aprobada sin esa firma.
-- 3. restaurar_piezas_plan: una pieza que vuelve de la papelera sin publicación y se vincula a una que llegó mientras
--    tanto anota "publicada" en el Historial (con sin_aprobar si corresponde). Antes la marca 'restaurar' callaba el
--    Historial entero y quedaba «Publicada sin aprobar» sin que nada dijera que se publicó.
--
-- Solo se redefinen private.estado_plan y private.restaurar_piezas_plan (mismas firmas, mismos permisos). Lo
-- existente no cambia: una fila Por revisar o Aprobada que ya quedó sin link (por el camino de antes) sigue igual hasta
-- que alguien le ponga uno o cambie su estado.

-- =====================================================================================
-- 1 y 2. estado_plan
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
  -- Revisión v5.1: Por revisar y Aprobada (también publicada desde una de esas) no se quedan sin borrador: el cliente
  -- la vería en su enlace para aprobar nada. En Pendiente o Cambios pedidos se puede vaciar.
  if tg_op = 'UPDATE' and new.borrador_link is null and old.borrador_link is not null
     and (new.estado in ('por_revisar', 'aprobada')
          or (new.estado = 'publicada' and new.estado_previo in ('por_revisar', 'aprobada'))) then
    raise exception 'falta_borrador' using errcode = 'VR014',
      hint = 'Una pieza por revisar o aprobada necesita el link de su borrador: cámbialo por otro.';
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
    -- S103 (C4): un borrador nuevo en una aprobada vuelve a revisión (la aprobación era del link de antes), sin quién
    -- la aprobó ni cuándo: ese visto bueno no es de este link
    new.estado := 'por_revisar';
    new.revisado_por := null;
    new.revisado_en := null;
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
  'S87, S96, S103 y revisión v5.1: trigger de piezas_plan. Publicada o no según pieza_id (con estado_previo y sin_aprobar); el estado de aprobación solo desde las RPC; un link nuevo en una aprobada la vuelve a por_revisar sin revisado_por ni revisado_en; por revisar y aprobada no se quedan sin link (VR014 falta_borrador); lo restaurado de la papelera vuelve tal cual.';

-- =====================================================================================
-- 3. restaurar_piezas_plan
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
  v_nueva record;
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
      from pg_catalog.jsonb_populate_record(null::public.piezas_plan, v_p) r
    returning id, campana_id, persona_id, formato, red, pieza_id, extra into v_nueva;
    -- Revisión v5.1: si al volver se vinculó con una publicación que llegó mientras estaba en la papelera, eso es nuevo
    -- y va al Historial como en cualquier pieza que se vincula (con sin_aprobar si corresponde). La que vuelve con su
    -- misma publicación no anota nada: ya está en el Historial.
    if v_nueva.pieza_id is not null and v_nueva.pieza_id is distinct from (v_p ->> 'pieza_id')::bigint then
      perform private.anotar('pieza',
        pg_catalog.jsonb_build_object('plan_id', v_nueva.id, 'formato', v_nueva.formato, 'red', v_nueva.red,
                                      'cambio', 'publicada', 'pieza_id', v_nueva.pieza_id)
          || case when v_nueva.extra -> 'sin_aprobar' = 'true'::jsonb then '{"sin_aprobar": true}'::jsonb
                  else '{}'::jsonb end,
        v_nueva.persona_id, v_nueva.campana_id, null);
    end if;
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
  'S103 y revisión v5.1: devuelve piezas de la papelera con su mismo id y sus comentarios (todo o nada); si al volver se vincula con una publicación nueva, lo anota en el Historial. VR015 no_es_tuya | vencida | no_existe.';
