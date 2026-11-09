-- S65 · H-seg 1 (decisión P4): cambiar la clave de alguien cierra sus sesiones abiertas.
--
-- `updateUserById` cambia la clave pero no garantiza que se caigan las sesiones que ya estaban abiertas: quien tenía
-- la clave vieja (o una pestaña olvidada en otro computador) seguía adentro renovando su token. La Edge Function
-- admin-usuarios, después de cambiar la clave, llama a esta función y borra todas las sesiones de esa cuenta; sus
-- refresh tokens se van en cascada (auth.refresh_tokens.session_id → auth.sessions on delete cascade). Al recargar,
-- la app le pregunta a Auth por la sesión (getUser), Auth responde session_not_found y vuelve a pedir entrar.
-- Ojo: el access token ya emitido sigue firmado hasta que vence (jwt_expiry, 1 h): eso no lo corta ninguna función.
--
--   * private.cerrar_sesiones(uuid): security definer (service_role no puede borrar en auth.sessions), con
--     search_path = '' y EXECUTE solo para service_role. Devuelve cuántas sesiones borró.
--   * public.cerrar_sesiones(uuid): la puerta por la Data API (el esquema private no está expuesto), security
--     invoker y también solo para service_role, que es el rol de la clave secreta de la Edge Function.

create or replace function private.cerrar_sesiones(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  delete from auth.sessions s where s.user_id = p_user_id;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function private.cerrar_sesiones(uuid) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.cerrar_sesiones(uuid) to service_role;
comment on function private.cerrar_sesiones(uuid) is
  'S65: borra todas las sesiones (y sus refresh tokens) de una cuenta. Solo service_role, por public.cerrar_sesiones.';

create or replace function public.cerrar_sesiones(p_user_id uuid)
returns integer
language sql
security invoker
set search_path = ''
as $$
  select private.cerrar_sesiones(p_user_id);
$$;
revoke execute on function public.cerrar_sesiones(uuid) from public, anon, authenticated;
grant execute on function public.cerrar_sesiones(uuid) to service_role;
comment on function public.cerrar_sesiones(uuid) is
  'S65: la RPC de la Edge Function admin-usuarios para cerrar las sesiones de una cuenta. Solo service_role.';
