-- S18 · Ajuste de S16 (decisión del 2026-10-14): el login es con email y contraseña, sin Google.
--
-- Las cuentas las crea solo un admin (dashboard → Authentication → Add user) y el registro abierto está
-- cerrado (config.toml: [auth] enable_signup = false; en el proyecto real, desde el dashboard). El hook
-- "before user created" sigue frenando cualquier registro por la API pública de alguien que no esté en
-- `miembros` (por si el registro se reabriera por error). Ojo: la API admin (dashboard → Add user) NO pasa
-- por el hook (lo comprueba scripts/supabase-acceso-api.mjs): una cuenta creada así sin estar en `miembros`
-- existe pero no ve nada, porque la RLS exige membresía. Por eso el admin agrega primero a `miembros`.
--
-- Cambia solo la regla del hook: ya no exige @vonraab.com (esa exigencia venía del Workspace de Google).
-- La tabla `miembros` mantiene su propio CHECK de dominio (migración de S16): agregar a alguien de otro
-- dominio sería una decisión aparte.
-- Doc: https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook

create or replace function private.antes_de_crear_usuario(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  correo text := lower(trim(coalesce(event #>> '{user,email}', '')));
begin
  if correo <> '' and exists (select 1 from public.miembros m where m.email = correo) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Esta cuenta no tiene acceso al Radar. Pide a un admin de Von Raab que te agregue.'
    )
  );
end;
$$;

comment on function private.antes_de_crear_usuario(jsonb) is
  'Auth Hook before_user_created: deja crear solo cuentas cuyo correo esté en miembros.';

-- `create or replace` conserva los permisos de S16, pero se repiten para que queden a la vista.
grant execute on function private.antes_de_crear_usuario(jsonb) to supabase_auth_admin;
revoke execute on function private.antes_de_crear_usuario(jsonb) from public, anon, authenticated;
