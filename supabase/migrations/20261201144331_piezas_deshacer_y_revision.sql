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

