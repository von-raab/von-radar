-- S83 · cambiar_personalidad_lote: poner o quitar UNA etiqueta de personalidad a muchos creadores en un paso.
--
-- La barra de los elegidos de Creadores y Scouting (solo en B) etiqueta hasta 500 creadores con un clic. Es la misma
-- regla de cambiar_personalidad (bug #16), sobre la lista que hay en la base y en un solo UPDATE (con otro UPDATE
-- concurrente sobre la misma fila, Postgres espera y vuelve a evaluar la condición sobre la fila nueva), así que no se
-- borra lo que otro miembro etiquetó. Devuelve SOLO los ids que cambiaron: "Deshacer" vuelve atrás con esos, sin tocar
-- a los que ya la tenían (al poner) o no la tenían (al quitar).
--
-- - security invoker: la aplican la RLS de personas ("miembros editan sus columnas") y el grant de columnas
--   (update (personalidad, foto)). Sin membresía, 0 filas: devuelve la lista vacía. La firma la pone el trigger.
-- - Misma validación de la etiqueta: sin espacios a los lados, 1 a 30 caracteres. Poner no repite una que ya está sin
--   importar mayúsculas; quitar saca esa etiqueta tal cual (todas sus apariciones).
-- - Más de 500 ids: VR010 "demasiados" (el Radar no lo ofrece; es el tope de la barra).
-- - EXECUTE solo para authenticated (desde permisos_minimos una función nueva no nace con EXECUTE para nadie).
-- Solo agrega la función: no cambia tablas ni políticas.
create function public.cambiar_personalidad_lote(p_ids text[], p_etiqueta text, p_poner boolean)
returns text[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v text := pg_catalog.btrim(p_etiqueta);
  cambiados text[];
begin
  if v is null or v = '' or p_poner is null or (p_poner and pg_catalog.char_length(v) > 30) then
    raise exception 'etiqueta no válida' using errcode = '22023';
  end if;
  if pg_catalog.cardinality(p_ids) > 500 then
    raise exception 'demasiados' using errcode = 'VR010';
  end if;
  with cambio as (
    update public.personas p
       set personalidad = case when p_poner then p.personalidad || pg_catalog.jsonb_build_array(v)
                               else p.personalidad - v end
     where p.id = any (p_ids)
       and case
             when p_poner then not exists (select 1 from pg_catalog.jsonb_array_elements_text(p.personalidad) as e(x)
                                            where pg_catalog.lower(e.x) = pg_catalog.lower(v))
             else p.personalidad ? v
           end
    returning p.id
  )
  select coalesce(pg_catalog.array_agg(c.id order by c.id), '{}') into cambiados from cambio c;
  return cambiados;
end;
$$;
revoke execute on function public.cambiar_personalidad_lote(text[], text, boolean) from public, anon;
grant execute on function public.cambiar_personalidad_lote(text[], text, boolean) to authenticated;
comment on function public.cambiar_personalidad_lote(text[], text, boolean) is
  'S83: pone (p_poner) o quita una etiqueta de personas.personalidad a varios creadores (hasta 500, si no VR010) sobre la lista que hay en la base. Devuelve solo los ids que cambiaron. RLS de miembros.';
