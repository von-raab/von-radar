-- S16 · Login con Google: solo entran correos @vonraab.com que estén en `miembros`.
--
-- La barrera es el Auth Hook "before user created" (Postgres): Supabase Auth lo llama antes de
-- crear cualquier usuario, venga de Google, de un correo o del panel. Si devuelve un `error`, el
-- usuario no se crea. El parámetro `hd` del botón de Google es solo una ayuda de UI.
-- Doc: https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook
--
-- Se activa en `supabase/config.toml` ([auth.hook.before_user_created]) para local y CI, y en el
-- dashboard (Authentication → Hooks) para el proyecto real: ver docs/supabase.md.

-- =====================================================================================
-- 1. El hook
-- =====================================================================================
-- Sin `security definer` (lo que recomienda la doc de Auth Hooks): corre como
-- `supabase_auth_admin`, que recibe solo lo que necesita: usar `private`, ejecutar esta función
-- y leer `miembros` mediante su propia política.
create or replace function private.antes_de_crear_usuario(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  correo text := lower(trim(coalesce(event #>> '{user,email}', '')));
begin
  if correo ~ '^[^@[:space:]]+@vonraab\.com$'
     and exists (select 1 from public.miembros m where m.email = correo) then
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
  'Auth Hook before_user_created: deja crear solo cuentas @vonraab.com que estén en miembros.';

grant usage on schema private to supabase_auth_admin;
grant execute on function private.antes_de_crear_usuario(jsonb) to supabase_auth_admin;
revoke execute on function private.antes_de_crear_usuario(jsonb) from public, anon, authenticated;

grant select on table public.miembros to supabase_auth_admin;
create policy "miembros: Auth los lee para el hook de registro"
  on public.miembros for select to supabase_auth_admin
  using (true);

-- =====================================================================================
-- 2. Vincular miembros.user_id con auth.users
-- =====================================================================================
-- La autorización se consulta por `auth.uid()`, así que `miembros.user_id` tiene que quedar
-- lleno. Dos caminos, para que el orden no importe:
--   a) la persona entra por primera vez → se vincula su fila de `miembros`;
--   b) un admin agrega (o corrige) un correo que ya tiene usuario → se vincula al guardar.
-- Ambas funciones leen o escriben fuera de lo que el rol que las dispara puede tocar
-- (`auth.users` para el admin, `miembros` para Auth): por eso son `security definer`, en
-- `private`, con `search_path` vacío y sin EXECUTE para nadie (solo las llaman los triggers).

create or replace function private.vincular_miembro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.miembros m
     set user_id = new.id
   where m.email = lower(new.email)
     and m.user_id is null;
  return new;
end;
$$;

revoke execute on function private.vincular_miembro() from public, anon, authenticated;

create trigger vincular_miembro
  after insert on auth.users
  for each row execute function private.vincular_miembro();

create or replace function private.completar_user_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := lower(trim(new.email));
  if tg_op = 'UPDATE' and new.email is distinct from old.email then
    new.user_id := null;
  end if;
  if new.user_id is null then
    select u.id into new.user_id
      from auth.users u
     where lower(u.email) = new.email
     limit 1;
  end if;
  return new;
end;
$$;

revoke execute on function private.completar_user_id() from public, anon, authenticated;

create trigger completar_user_id
  before insert or update of email on public.miembros
  for each row execute function private.completar_user_id();
