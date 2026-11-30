-- S101 · Captura automática: perfiles y seguidores (docs/captura-automatica.md §5.4 y §9; docs/historia/slices/S101).
--
-- La función `captura` (con la clave secreta, service_role) escribe una fila de `perfiles_metricas` por cuenta y día
-- (la tabla es de S98) y, si la lectura es más nueva que lo que había, `cuentas.seg` con `extra.seg_fuente = 'apify'` y
-- `extra.seg_fecha` (el día de la lectura). Después llama a esto, para que la persona quede al día:
--
--   * `private.recalcular_seg_persona(persona)`: `personas.seg` = la suma de las `cuentas.seg` de esa persona y su
--     `tramo` con los mismos cortes de `tramoDe` (src/calculo/personas.js): desde 10.000 Micro, desde 100.000 Macro,
--     desde 1.000.000 Celebrity; si no, Nano. Sin cuentas, no toca nada; si ya está igual, no escribe (no sube la
--     versión). Devuelve si cambió. Security invoker (la llama service_role, que puede escribir personas), search_path
--     vacío, sin EXECUTE para anon ni authenticated.
--   * `public.recalcular_seg_personas(personas[])`: lo mismo para varias, por la API (PostgREST no expone `private`).
--     Devuelve cuántas cambiaron. **Solo service_role**: ni anon ni authenticated (ni un admin desde el navegador).
--
-- Nada más: ni tablas, ni columnas, ni políticas nuevas. Ninguna fila existente se toca al aplicarla (las funciones se
-- llaman solo desde la función `captura`, que sigue apagada sin APIFY_TOKEN).

create or replace function private.recalcular_seg_persona(p_persona text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_seg   bigint;
  v_tramo text;
  v_n     integer;
begin
  select coalesce(sum(c.seg), 0), count(*) into v_seg, v_n
    from public.cuentas c where c.persona_id = p_persona;
  if v_n = 0 then
    return false;
  end if;
  v_seg := least(v_seg, 2147483647);
  v_tramo := case when v_seg >= 1000000 then 'Celebrity' when v_seg >= 100000 then 'Macro'
                  when v_seg >= 10000 then 'Micro' else 'Nano' end;
  update public.personas p
     set seg = v_seg::integer, tramo = v_tramo
   where p.id = p_persona
     and (p.seg is distinct from v_seg::integer or p.tramo is distinct from v_tramo);
  return found;
end;
$$;
comment on function private.recalcular_seg_persona(text) is
  'S101: personas.seg = la suma de sus cuentas y su tramo (cortes de tramoDe). Sin cuentas o ya al día, no escribe.';

create or replace function public.recalcular_seg_personas(p_personas text[])
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id text;
  v_n  integer := 0;
begin
  for v_id in select distinct x from unnest(coalesce(p_personas, '{}'::text[])) x where x is not null loop
    if private.recalcular_seg_persona(v_id) then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;
comment on function public.recalcular_seg_personas(text[]) is
  'S101: recalcular_seg_persona para varias personas; devuelve cuántas cambiaron. Solo service_role (la función captura).';

revoke execute on function private.recalcular_seg_persona(text) from public, anon, authenticated;
revoke execute on function public.recalcular_seg_personas(text[]) from public, anon, authenticated;
grant execute on function private.recalcular_seg_persona(text) to service_role;
grant execute on function public.recalcular_seg_personas(text[]) to service_role;
