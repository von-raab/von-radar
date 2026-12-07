-- v5.1 · S108 (C3) · linea_de_tiempo de un creador lee el Historial de toda su familia.
--
-- Un creador fundido son varias filas de `personas` con la misma clave de usuario (las `ig:` y `tt:` de alguien): el
-- Radar las muestra como una persona con un solo id, pero las notas y los cambios quedan en la fila con que se
-- guardaron. Hasta acá, con `p_tipo = 'persona'` la línea de tiempo filtraba por un solo `persona_id`: la ficha no
-- mostraba lo anotado con el otro id, y si el id de la persona cambiaba (antes de S108 la base de la fusión era la de
-- más seguidores) el Historial salía vacío. Ahora lee `private.familia(p_id)` (pulido v5, con índice en la clave),
-- como ya lo hacen la campaña y el reporte público.
--
-- Misma firma (create or replace: el Radar no cambia la llamada) y mismos permisos. Sigue security invoker: la RLS de
-- historial y notas decide qué filas ve quien llama, y private.familia es invoker y ya tiene EXECUTE para
-- authenticated. Campañas y propuestas, igual que antes. No toca datos.
create or replace function public.linea_de_tiempo(
  p_tipo text,
  p_id text,
  p_antes timestamptz default null,
  p_limite integer default 50,
  p_sistema boolean default false,
  p_antes_clase text default null,
  p_antes_id bigint default null
)
returns table (clase text, id bigint, actor uuid, origen text, accion text, detalle jsonb, texto text,
               menciones uuid[], creado timestamptz, editada_en timestamptz, recuperado boolean, borrada_en timestamptz,
               persona_id text, campana_id text, propuesta_id bigint)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_familia text[];
  v_campana text;
  v_propuesta bigint;
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_yo uuid := (select auth.uid());
  v_cursor boolean := p_antes is not null and p_antes_id is not null and p_antes_clase in ('cambio', 'nota');
begin
  case p_tipo
    -- C3: la familia del creador (él incluido); sin otra fila con su usuario, solo él
    when 'persona' then v_familia := private.familia(p_id);
    when 'campana' then v_campana := p_id;
    when 'propuesta' then v_propuesta := p_id::bigint;
    else raise exception 'tipo de ficha desconocido (persona, campana o propuesta)' using errcode = '22023';
  end case;

  return query
  select t.* from (
    (select 'cambio'::text as clase, h.id, h.actor, h.origen, h.accion, h.detalle, null::text as texto,
            null::uuid[] as menciones, h.creado, null::timestamptz as editada_en, h.recuperado,
            null::timestamptz as borrada_en, h.persona_id, h.campana_id, h.propuesta_id
       from public.historial h
      where (h.persona_id = any (v_familia) or h.campana_id = v_campana or h.propuesta_id = v_propuesta)
        and (p_sistema or h.origen <> 'sistema')
        and (p_antes is null
             or h.creado < p_antes
             -- a la misma hora van primero los cambios ('cambio' < 'nota') y, entre ellos, el id mayor
             or (v_cursor and h.creado = p_antes and p_antes_clase = 'cambio' and h.id < p_antes_id))
      order by h.creado desc, h.id desc
      limit v_limite)
    union all
    (select 'nota'::text, n.id, n.autor, 'equipo'::text, 'nota'::text, '{}'::jsonb, n.texto, n.menciones, n.creado,
            n.editada_en, false, n.borrada_en, n.persona_id, n.campana_id, n.propuesta_id
       from public.notas n
      where (n.persona_id = any (v_familia) or n.campana_id = v_campana or n.propuesta_id = v_propuesta)
        and (n.borrada_en is null or n.autor = v_yo)
        and (p_antes is null
             or n.creado < p_antes
             or (v_cursor and n.creado = p_antes and (p_antes_clase = 'cambio' or n.id < p_antes_id)))
      order by n.creado desc, n.id desc
      limit v_limite)
  ) t
  order by t.creado desc, t.clase, t.id desc
  limit v_limite;
end;
$$;
comment on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint) is
  'S85/S86: notas y cambios de una ficha (persona, campana o propuesta), más nuevos primero (creado desc, clase, id '
  'desc), con la ficha de cada evento. De una persona, los de toda su familia (S108: private.familia, las filas que el '
  'Radar funde). Paginada con el último de la página: p_antes (creado), p_antes_clase y p_antes_id. Sin el sistema '
  'salvo p_sistema; sin las notas borradas de otros. Security invoker: la RLS decide.';
revoke execute on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint) from public, anon;
grant execute on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint) to authenticated;
