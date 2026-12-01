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

