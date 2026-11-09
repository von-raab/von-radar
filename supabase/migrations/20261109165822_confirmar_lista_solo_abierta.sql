-- S64 · H-seg 8 + H-bug 12 (base): confirmar_lista solo aprueba una propuesta abierta y no le sube la versión.
--
--   * Antes, el cliente aprobaba aunque la propuesta estuviera 'descartada'. Ahora solo pasa a 'aprobada' desde
--     'borrador' o 'enviada'. La confirmación igual queda registrada (el cliente no ve un error por algo que decidió
--     el equipo); la propuesta descartada sigue descartada.
--   * Antes, ese cambio pasaba por tocar_version y subía `version` (con updated_by null, porque lo hace anon). El
--     autoguardado del dueño guarda con la versión que leyó, así que después de una confirmación chocaba ("Alguien
--     más editó esta propuesta") aunque nadie del equipo hubiera tocado nada. Ahora confirmar_lista marca su cambio
--     con la variable de transacción `radar.cambio_del_cliente` y tocar_version, en propuestas, no sube la versión si
--     lo único que cambió es el estado (más la firma y la fecha, que ponen los triggers). El autoguardado no manda el
--     estado, así que tampoco lo pisa. updated_by queda null, como antes: dice que el cambio no fue del equipo.
--     La marca solo la pone esta RPC (por la Data API no se pueden fijar variables de sesión) y se limpia al tiro.

-- =====================================================================================
-- 1. tocar_version: el cambio de estado del cliente no sube la versión
-- =====================================================================================
create or replace function private.tocar_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new is not distinct from old then
    return new;
  end if;
  -- S64: la confirmación del cliente (confirmar_lista) cambia solo el estado de la propuesta, sin versión nueva.
  if tg_table_name = 'propuestas'
     and coalesce(pg_catalog.current_setting('radar.cambio_del_cliente', true), '') = 'si'
     and (pg_catalog.to_jsonb(new) - 'estado' - 'updated_by' - 'updated_at')
         = (pg_catalog.to_jsonb(old) - 'estado' - 'updated_by' - 'updated_at') then
    new.updated_at := now();
    return new;
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function private.tocar_version() from public, anon, authenticated;

-- =====================================================================================
-- 2. confirmar_lista: aprueba solo desde borrador o enviada
-- =====================================================================================
create or replace function public.confirmar_lista(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_en timestamptz;
begin
  select * into e from private.validar_enlace(p_token, 'lista');
  if e.id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;

  insert into public.confirmaciones_cliente (enlace_id, propuesta_id)
  values (e.id, e.propuesta_id)
  on conflict (enlace_id) do nothing
  returning created_at into v_en;

  if v_en is null then
    select c.created_at into v_en from public.confirmaciones_cliente c where c.enlace_id = e.id;
    return jsonb_build_object('confirmada_en', v_en);
  end if;

  perform private.usar_enlace(e.id);
  perform pg_catalog.set_config('radar.cambio_del_cliente', 'si', true);
  update public.propuestas set estado = 'aprobada'
   where id = e.propuesta_id and estado in ('borrador', 'enviada');
  perform pg_catalog.set_config('radar.cambio_del_cliente', '', true);
  return jsonb_build_object('confirmada_en', v_en);
end;
$$;
revoke execute on function public.confirmar_lista(text) from public, anon, authenticated, service_role;
grant execute on function public.confirmar_lista(text) to anon, authenticated;
comment on function public.confirmar_lista(text) is
  'S54 (pública): el cliente confirma la selección. S64: pasa a aprobada solo desde borrador o enviada, sin subir la versión.';
