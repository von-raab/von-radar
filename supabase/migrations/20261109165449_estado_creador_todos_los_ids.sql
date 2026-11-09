-- S61 (H-bug 7) · guardar_estado_creador cambia todas las filas de una persona fundida.
--
-- Una persona fundida (src/calculo/personas.js, fundirPersonas) tiene varios ids y, en una campaña importada, una
-- fila de campana_creadores por cada uno. La versión de 20261103143612_cuentas_del_equipo_v2.sql cambiaba solo la
-- fila del primer id de p_persona_ids; si una importación cambia el orden de la fusión, el Radar lee otra fila y el
-- estado "vuelve atrás". Ahora el UPDATE cambia todas las filas de p_persona_ids en esa campaña (y solo ahí) y las
-- devuelve todas. Lo demás no cambia: security invoker (RLS de miembros de campana_creadores), solo extra.estado
-- (`extra || jsonb_build_object(...)`), mismos permisos. La firma es la misma: create or replace.
create or replace function public.guardar_estado_creador(p_campana_id text, p_persona_ids text[], p_estado text)
returns table (campana_id text, persona_id text, extra jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_estado is null or p_estado not in ('invitado', 'acepto', 'publico') then
    raise exception 'estado no válido' using errcode = '22023';
  end if;
  return query
  update public.campana_creadores cc
     set extra = cc.extra || pg_catalog.jsonb_build_object('estado', p_estado)
   where cc.campana_id = p_campana_id
     and cc.persona_id = any (p_persona_ids)
  returning cc.campana_id, cc.persona_id, cc.extra;
end;
$$;
revoke execute on function public.guardar_estado_creador(text, text[], text) from public, anon;
grant execute on function public.guardar_estado_creador(text, text[], text) to authenticated, service_role;
comment on function public.guardar_estado_creador(text, text[], text) is
  'S38/B, S61: cambia solo extra.estado (invitado | acepto | publico) de un creador en una campaña, en todas las filas de sus ids (persona fundida). RLS de miembros.';
