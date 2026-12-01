-- S111 · Piezas: Deshacer sin borrar trabajo y aprobar lo que se vio (docs/PRD-v5-2.md §2.2 y §5.2–§5.4;
-- docs/slices/S111-piezas-deshacer-y-revision.md; hallazgos BUG-1, BUG-2 y BUG-4 de docs/auditoria-2026-12-01.md).
--
-- BUG-1. Deshacer "Armar las piezas comprometidas" o "Agregar pieza" borraba con quitar_piezas_plan todas las piezas
--   que había creado, también las que después el cliente aprobó, alguien comentó o ya se publicaron.
--   * quitar_piezas_creadas(p_ids) (nueva; public → private, security definer): toma las piezas con candado (for
--     update: revisar_pieza, comentar y vincular esperan) y quita solo las que siguen como se crearon: pendientes, sin
--     borrador, sin comentarios y sin publicación vinculada. Devuelve (id, motivo) por cada id: null = quitada; si no,
--     por qué se queda (publicada, revision —por revisar, cambios pedidos o aprobada—, comentarios, borrador) o
--     no_esta (ya no está o quien llama no ve la campaña: no quita nada ahí). Definer porque revisa todos los
--     comentarios de la pieza; el permiso es el mismo de la RLS de borrar de piezas_plan (miembro, y admin o que vea
--     la campaña), revisado adentro. Sin sesión o sin ser miembro: 42501. Hasta 2000 ids (VR010).
--
-- BUG-2. El cliente aprobaba un borrador que no vio: si el equipo cambiaba el link con su página abierta, Aprobar
--   aprobaba el link nuevo.
--   * revisar_pieza(p_token, p_pieza, p_decision, p_borrador, p_comentario): p_borrador es el borrador_link que la
--     página le mostró. Si la pieza tiene otro, 'borrador_cambio' (P0001, como pieza_no_por_revisar) y nada cambia.
--     revisar_pieza llegó con la v5 y no está en producción: la firma de cuatro argumentos se borra (no queda vieja).
--
-- BUG-4. Deshacer devolvía una pieza a una campaña de la que su creador ya había salido (invisible en el Radar, pero
--   contaba en cruzar_publicaciones y la veía el cliente).
--   * private.restaurar_piezas_plan: antes de devolver una pieza exige que su creador (cualquiera de sus ids,
--     private.familia) siga en la campaña; si no, VR015 'sin_creador' (el mismo código de sus otros motivos). Todo o
--     nada, como siempre. Misma firma y mismos permisos.
--
-- Compatibilidad en la ventana: las tres llegan con la v5 (ninguna está en producción). Nada más cambia de permisos.

-- =====================================================================================
-- BUG-1. quitar_piezas_creadas
-- =====================================================================================
create function private.quitar_piezas_creadas(p_ids bigint[])
returns table (id bigint, motivo text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_quien uuid := (select auth.uid());
  v_admin boolean;
  v_motivos jsonb;
begin
  if p_ids is null or pg_catalog.cardinality(p_ids) = 0 then
    raise exception 'faltan las piezas' using errcode = '22023';
  end if;
  if pg_catalog.cardinality(p_ids) > 2000 then
    raise exception 'demasiados' using errcode = 'VR010';
  end if;
  if v_quien is null or not (select private.es_miembro()) then
    raise exception 'sin permiso' using errcode = '42501';
  end if;
  v_admin := (select private.rol_actual()) = 'admin';

  -- el candado: lo que se revisa abajo no cambia entre medio (revisar_pieza toma la misma fila; un comentario nuevo
  -- espera por la llave foránea)
  perform 1 from public.piezas_plan pp
    where pp.id = any (p_ids)
      and (v_admin or pp.campana_id in (select private.campanas_visibles()))
    order by pp.id
    for update;

  -- por qué se queda cada una (null = sigue como se creó: se quita), en este orden
  select coalesce(pg_catalog.jsonb_object_agg(x.id::text, x.motivo), '{}'::jsonb)
    into v_motivos
    from (
      select u.id,
             case
               when pp.id is null then 'no_esta'
               when pp.pieza_id is not null then 'publicada'
               when pp.estado <> 'pendiente' then 'revision'
               when exists (select 1 from public.pieza_comentarios c where c.pieza_plan_id = pp.id) then 'comentarios'
               when pp.borrador_link is not null then 'borrador'
             end as motivo
        from (select distinct t.id from pg_catalog.unnest(p_ids) as t(id) where t.id is not null) u
        left join public.piezas_plan pp
          on pp.id = u.id and (v_admin or pp.campana_id in (select private.campanas_visibles()))
    ) x;

  -- el trigger de la papelera (S103) las guarda igual, a nombre de quien llama
  delete from public.piezas_plan pp
   where pp.id in (select m.key::bigint from pg_catalog.jsonb_each_text(v_motivos) as m(key, value) where m.value is null);

  return query
  select m.key::bigint, m.value
    from pg_catalog.jsonb_each_text(v_motivos) as m(key, value)
   order by m.key::bigint;
end;
$$;
revoke execute on function private.quitar_piezas_creadas(bigint[]) from public, anon, authenticated, service_role;
comment on function private.quitar_piezas_creadas(bigint[]) is
  'S111 (BUG-1): el Deshacer de armar o agregar piezas comprometidas. Quita solo las que siguen como se crearon (pendientes, sin borrador, sin comentarios, sin publicación) y devuelve (id, motivo): null = quitada; si no, publicada | revision | comentarios | borrador | no_esta.';

create function public.quitar_piezas_creadas(p_ids bigint[])
returns table (id bigint, motivo text)
language sql
volatile
security definer
set search_path = ''
as $$
  select q.id, q.motivo from private.quitar_piezas_creadas(p_ids) q;
$$;
revoke execute on function public.quitar_piezas_creadas(bigint[]) from public, anon, service_role;
grant execute on function public.quitar_piezas_creadas(bigint[]) to authenticated;
comment on function public.quitar_piezas_creadas(bigint[]) is
  'S111 (BUG-1): Deshacer "Armar las piezas comprometidas" y "Agregar pieza": quita solo las piezas que siguen como se crearon y dice por qué se quedan las demás: (id, motivo), motivo null = quitada; publicada | revision | comentarios | borrador | no_esta. Permiso: el de borrar de piezas_plan. Hasta 2000 (VR010).';

-- =====================================================================================
-- BUG-2. revisar_pieza con el borrador que vio el cliente
-- =====================================================================================
drop function public.revisar_pieza(text, bigint, text, text);

create function public.revisar_pieza(
  p_token text,
  p_pieza bigint,
  p_decision text,
  p_borrador text,
  p_comentario text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_texto text := nullif(btrim(coalesce(p_comentario, '')), '');
  v_n integer;
  v_estado text;
  v_link text;
  v_com public.pieza_comentarios;
begin
  select * into e from private.validar_enlace(p_token, 'revision');
  if e.id is null or e.campana_id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;
  -- 60 decisiones por enlace por minuto (como responder_lista). Un error deshace también el +1.
  update public.enlaces_publicos x
     set respuestas_desde = case when x.respuestas_desde is null or x.respuestas_desde <= now() - interval '1 minute'
                                 then now() else x.respuestas_desde end,
         respuestas_en_minuto = case when x.respuestas_desde is null or x.respuestas_desde <= now() - interval '1 minute'
                                     then 1 else x.respuestas_en_minuto + 1 end
   where x.id = e.id
  returning x.respuestas_en_minuto into v_n;
  if v_n > 60 then
    raise exception 'demasiadas_respuestas' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.campanas c where c.id = e.campana_id and c.archivada_en is null) then
    raise exception 'revision_no_disponible' using errcode = 'P0001';
  end if;
  if p_decision is null or p_decision not in ('aprobada', 'cambios') then
    raise exception 'decision_no_valida' using errcode = 'P0001';
  end if;
  if p_decision = 'cambios' and v_texto is null then
    raise exception 'falta_comentario' using errcode = 'P0001';
  end if;
  if length(v_texto) > 1000 then
    raise exception 'comentario_largo' using errcode = 'P0001';
  end if;

  select pp.estado, pp.borrador_link into v_estado, v_link
    from public.piezas_plan pp
   where pp.id = p_pieza and pp.campana_id = e.campana_id
     for update;
  if not found then
    raise exception 'pieza_ajena' using errcode = 'P0001';
  end if;
  if v_estado <> 'por_revisar' then
    raise exception 'pieza_no_por_revisar' using errcode = 'P0001';
  end if;
  -- S111 (BUG-2): se decide sobre el borrador que el cliente vio; si el equipo lo cambió, no se toca nada
  if v_link is distinct from p_borrador then
    raise exception 'borrador_cambio' using errcode = 'P0001';
  end if;
  perform private.usar_enlace(e.id);

  -- La marca de S96 (el trigger de piezas_plan acepta la transición) y la del cliente (historial y avisos).
  perform pg_catalog.set_config('radar.estado_pieza', p_pieza::text, true);
  perform pg_catalog.set_config('radar.cambio_del_cliente', 'si', true);
  update public.piezas_plan set estado = p_decision where id = p_pieza;
  if v_texto is not null then
    insert into public.pieza_comentarios (pieza_plan_id, texto, interno, origen, accion, autor)
      values (p_pieza, v_texto, false, 'cliente', p_decision, null)
      returning * into v_com;
  end if;
  perform pg_catalog.set_config('radar.estado_pieza', '', true);
  perform pg_catalog.set_config('radar.cambio_del_cliente', '', true);

  return jsonb_build_object('id', p_pieza, 'estado', p_decision,
    'comentario', case when v_com.id is null then null
                       else jsonb_build_object('texto', v_com.texto, 'origen', v_com.origen, 'creado', v_com.creado) end);
end;
$$;
revoke execute on function public.revisar_pieza(text, bigint, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.revisar_pieza(text, bigint, text, text, text) to anon, authenticated;
comment on function public.revisar_pieza(text, bigint, text, text, text) is
  'S97 y S111 (pública): el cliente aprueba o pide cambios (con comentario, hasta 1.000) en una pieza por revisar de la campaña de su enlace, sobre el borrador que vio (p_borrador; si cambió, borrador_cambio). 60 por minuto. Errores P0001 con el código como mensaje. La ejecuta anon.';

-- =====================================================================================
-- BUG-4. restaurar_piezas_plan: el creador tiene que seguir en la campaña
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
    -- S111 (BUG-4): su creador (cualquiera de sus ids) sigue en la campaña; si salió, la pieza quedaría invisible en el
    -- Radar pero contaría en el cruce y la vería el cliente
    if not exists (select 1 from public.campana_creadores cc
                    where cc.campana_id = q.campana_id
                      and cc.persona_id = any (private.familia(v_p ->> 'persona_id'))) then
      raise exception 'sin_creador' using errcode = 'VR015';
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
  'S103, revisión v5.1 y S111: devuelve piezas de la papelera con su mismo id y sus comentarios (todo o nada), solo si su creador sigue en la campaña; si al volver se vincula con una publicación nueva, lo anota en el Historial. VR015 no_es_tuya | vencida | no_existe | sin_creador.';
