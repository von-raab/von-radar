-- Registro público desactivado: al Radar entra solo quien está en `miembros`.
--
-- El magic link crea el usuario en el primer ingreso, así que no alcanza con
-- cerrar el registro: hay que mirar el correo antes de crear nada. Eso lo hace
-- el Auth Hook "before user created", que se registra en `supabase/config.toml`
-- (local) y en el panel del proyecto (nube) apuntando a esta función.

create or replace function private.hook_registro_solo_miembros(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  correo text;
begin
  correo := lower(trim(event -> 'user' ->> 'email'));

  if correo is not null and exists (
    select 1 from public.miembros m where m.email = correo
  ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Este correo no está en la lista del equipo. Pídele acceso a un admin del Radar.'
    )
  );
end;
$$;

comment on function private.hook_registro_solo_miembros(jsonb) is
  'Auth Hook "before user created": deja entrar solo a los correos de `miembros`.';

revoke execute on function private.hook_registro_solo_miembros(jsonb) from public;
grant usage on schema private to supabase_auth_admin;
grant execute on function private.hook_registro_solo_miembros(jsonb) to supabase_auth_admin;

-- Cuando el usuario por fin existe, se enlaza con su fila de `miembros`, que es
-- lo que después consulta `private.rol_actual()` por `auth.uid()`.
create or replace function private.enlazar_miembro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.miembros
     set user_id = new.id
   where email = lower(new.email)
     and user_id is distinct from new.id;
  return new;
end;
$$;

revoke execute on function private.enlazar_miembro() from public;
grant execute on function private.enlazar_miembro() to supabase_auth_admin;

create trigger enlazar_miembro_al_crear_usuario
  after insert on auth.users
  for each row execute function private.enlazar_miembro();
