-- Bug #16 · cambiar_personalidad: poner o quitar UNA etiqueta de personalidad, atómico en la base.
--
-- Hasta ahora el Radar guardaba la personalidad mandando la lista entera que tenía en memoria (un PATCH de
-- personas.personalidad). personas no está en vivo ni tiene versión que se exija: si otro miembro etiquetó al mismo
-- creador después de esa carga, su etiqueta se borraba sin aviso, y "Deshacer" de quitar una etiqueta volvía a la
-- lista completa de antes. Ahora se manda solo la etiqueta y si se pone o se quita; la base la agrega o la saca de la
-- lista que hay en ese momento, en un solo UPDATE (con otro UPDATE concurrente sobre la misma fila, Postgres espera y
-- vuelve a calcular sobre la fila nueva), y devuelve la fila con la lista resultante.
--
-- - security invoker: la aplican la RLS de personas ("miembros editan sus columnas") y el grant de columnas
--   (update (personalidad, foto)), como el PATCH de antes. La firma (updated_by) la sigue poniendo el trigger.
-- - Poner: sin espacios a los lados, 1 a 30 caracteres (PERS_LARGO del Radar); una que ya está, sin importar
--   mayúsculas, no se repite. Quitar: saca esa etiqueta (todas sus apariciones); si no está, no cambia nada.
-- - Devuelve setof personas para que el Radar pida las columnas de la carga (.select(COLUMNAS_CARGA.personas)).
-- Solo agrega la función: no cambia tablas ni políticas. "Importar mis datos" sigue mandando la lista entera (trae
-- la personalidad de un archivo, no de una etiqueta).
create or replace function public.cambiar_personalidad(p_persona_id text, p_etiqueta text, p_poner boolean)
returns setof public.personas
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v text := pg_catalog.btrim(p_etiqueta);
begin
  if v is null or v = '' or p_poner is null or (p_poner and pg_catalog.char_length(v) > 30) then
    raise exception 'etiqueta no válida' using errcode = '22023';
  end if;
  return query
  update public.personas p
     set personalidad = case
       when not p_poner then p.personalidad - p_etiqueta
       when exists (select 1 from pg_catalog.jsonb_array_elements_text(p.personalidad) as e(x)
                     where pg_catalog.lower(e.x) = pg_catalog.lower(v)) then p.personalidad
       else p.personalidad || pg_catalog.jsonb_build_array(v)
     end
   where p.id = p_persona_id
  returning p.*;
end;
$$;
revoke execute on function public.cambiar_personalidad(text, text, boolean) from public, anon;
grant execute on function public.cambiar_personalidad(text, text, boolean) to authenticated, service_role;
comment on function public.cambiar_personalidad(text, text, boolean) is
  'Bug #16: pone (p_poner) o quita una etiqueta de personas.personalidad sobre la lista que hay en la base, sin pisar las de otros miembros. Devuelve la fila. RLS de miembros.';
