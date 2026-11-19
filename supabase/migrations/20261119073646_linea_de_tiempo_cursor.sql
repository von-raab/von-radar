-- Revisión v5 · linea_de_tiempo pagina con un cursor completo (creado, clase, id), no solo con la hora.
--
-- Hasta acá "Ver más" pedía lo de antes de la hora (`creado < p_antes`) del último evento. Un lote (S83/S84: el estado
-- o el responsable de 100 creadores, agregar 300 a una campaña) escribe todas sus filas de historial en una sola
-- transacción, con el mismo `now()`: la primera página traía 50 y "Ver más" se saltaba el resto para siempre.
--
-- Ahora, además de p_antes, van la clase ('cambio' | 'nota') y el id del último evento de la página: sigue lo que va
-- después en el mismo orden de la RPC (creado desc, clase, id desc). Sin p_antes_id se comporta como antes.
--
-- Cambiar los argumentos exige borrarla y crearla de nuevo (dejar las dos haría ambigua la llamada de PostgREST), así
-- que vuelven sus permisos: desde 20261118121443_permisos_minimos nada nace con EXECUTE. Sigue security invoker: la
-- RLS de historial y notas (S85) decide qué filas ve quien llama. No toca datos. Producción no tiene ninguna versión
-- de linea_de_tiempo antes de la v5, así que no hay ventana con un Radar que la llame con la firma vieja.
drop function if exists public.linea_de_tiempo(text, text, timestamptz, integer, boolean);

create function public.linea_de_tiempo(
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
  v_persona text;
  v_campana text;
  v_propuesta bigint;
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_yo uuid := (select auth.uid());
  v_cursor boolean := p_antes is not null and p_antes_id is not null and p_antes_clase in ('cambio', 'nota');
begin
  case p_tipo
    when 'persona' then v_persona := p_id;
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
      where (h.persona_id = v_persona or h.campana_id = v_campana or h.propuesta_id = v_propuesta)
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
      where (n.persona_id = v_persona or n.campana_id = v_campana or n.propuesta_id = v_propuesta)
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
  'desc), con la ficha de cada evento. Paginada con el último de la página: p_antes (creado), p_antes_clase y '
  'p_antes_id (revisión v5: un lote deja muchas filas con la misma hora). Sin el sistema salvo p_sistema; sin las '
  'notas borradas de otros. Security invoker: la RLS decide.';
revoke execute on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint) from public, anon;
grant execute on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint) to authenticated;
