-- S86 · Historial en pantalla: linea_de_tiempo devuelve también de qué ficha es cada evento.
--
-- La pantalla del Historial (S86) dice "pasó a @ana de Invitado a Aceptó en «Verano»": en la ficha del creador
-- necesita saber de qué campaña es un cambio, y en la campaña, de qué creador. La RPC de S85 no lo devolvía. Esta
-- migración la vuelve a crear igual, con tres columnas más al final: persona_id, campana_id y propuesta_id (las de
-- historial y de notas). Cambiar lo que devuelve una función exige borrarla y crearla de nuevo (create or replace no
-- puede), así que también vuelven sus permisos: desde 20261118121443_permisos_minimos nada nace con EXECUTE.
--
-- Sigue security invoker: la RLS de historial y notas (S85) decide qué filas ve quien llama. No toca datos.
drop function if exists public.linea_de_tiempo(text, text, timestamptz, integer, boolean);

create function public.linea_de_tiempo(
  p_tipo text,
  p_id text,
  p_antes timestamptz default null,
  p_limite integer default 50,
  p_sistema boolean default false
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
        and (p_antes is null or h.creado < p_antes)
      order by h.creado desc, h.id desc
      limit v_limite)
    union all
    (select 'nota'::text, n.id, n.autor, 'equipo'::text, 'nota'::text, '{}'::jsonb, n.texto, n.menciones, n.creado,
            n.editada_en, false, n.borrada_en, n.persona_id, n.campana_id, n.propuesta_id
       from public.notas n
      where (n.persona_id = v_persona or n.campana_id = v_campana or n.propuesta_id = v_propuesta)
        and (n.borrada_en is null or n.autor = v_yo)
        and (p_antes is null or n.creado < p_antes)
      order by n.creado desc, n.id desc
      limit v_limite)
  ) t
  order by t.creado desc, t.clase, t.id desc
  limit v_limite;
end;
$$;
comment on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean) is
  'S85/S86: notas y cambios de una ficha (persona, campana o propuesta), más nuevos primero, paginado por creado, con '
  'la ficha de cada evento (persona_id, campana_id, propuesta_id). Sin el sistema salvo p_sistema; sin las notas '
  'borradas de otros. Security invoker: la RLS decide.';
revoke execute on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean) from public, anon;
grant execute on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean) to authenticated;
