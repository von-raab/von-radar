-- S76 · Segundo factor para admins y sesiones.
--
-- 1. config_equipo suma dos valores que edita solo un admin (Ajustes → Seguridad, en B):
--    * exigir_codigo_admins: "Exigir código a los admins" (por defecto sí). Con esto encendido, un admin entra con su
--      clave y un código de 6 dígitos (TOTP de Supabase Auth, sesión aal2), y la Edge Function admin-usuarios exige aal2.
--    * inactividad_horas: horas sin uso (sin clics ni teclas) antes de que el Radar cierre la sesión de ese aparato.
--      12 por defecto, entre 1 y 72.
-- 2. private.es_miembro() — lo que usan todas las políticas de miembros (contactos, campañas, propuestas, Storage,
--    Realtime y las RPC) — exige una sesión aal2 a quien tiene un código activo (un factor TOTP verificado en
--    auth.mfa_factors). Es lo que promete el manual: con el código activado, la clave sola no sirve para nada, ni
--    por la Data API. Sin código, como siempre. Un JWT sin `aal` cuenta como aal1. Un factor sin verificar (un QR que
--    nadie confirmó) no cuenta. Sigue stable y security definer (lee auth.mfa_factors), con search_path vacío: en
--    las políticas va como `(select private.es_miembro())`, una vez por consulta.
-- 3. private.rol_actual() — el rol que usan todas las políticas de "solo admin" — es null si es_miembro() es false, y
--    cuenta como 'equipo' a un admin cuya sesión no es aal2 mientras la exigencia esté encendida. Así la clave sola de
--    un admin no alcanza para nada de admin por la Data API (configuración, miembros, actividad, importaciones,
--    errores…): la UI le pide el código antes de entrar, y la base también. Con la exigencia apagada y sin código,
--    como antes. Nadie se queda afuera: otro admin le quita el código a quien perdió el teléfono (admin-usuarios,
--    quitar_factor), y si es el único admin, quien administra Supabase lo hace desde el SQL Editor (docs/runbook.md §2).
--    La fila propia de `miembros` se ve igual con aal1 (su política mira user_id): la app la necesita para saber que
--    tiene que pedir el código.
-- 4. actividad: los tipos admin_* (las acciones de admin-usuarios, que se ven en Auditoría) solo los escribe la Edge
--    Function con la clave secreta; un miembro no puede inventarlos desde la API.
-- 5. La fila existente de config_equipo queda con la exigencia APAGADA (el default de la columna sigue en true). Si la
--    migración la encendiera, entre el db push y el deploy del frontend ningún admin podría administrar (sesiones
--    aal1, sin pantalla para activar el código). Después del deploy cada admin activa su código en Mi cuenta y un
--    admin enciende "Exigir código a los admins" en Ajustes → Seguridad (docs/runbook.md §2 y §9).

alter table public.config_equipo
  add column exigir_codigo_admins boolean not null default true,
  add column inactividad_horas integer not null default 12,
  add constraint config_equipo_inactividad_rango check (inactividad_horas between 1 and 72);

comment on column public.config_equipo.exigir_codigo_admins is
  'S76: "Exigir código a los admins". Encendido, un admin necesita una sesión aal2 (clave + código) para ser admin.';
comment on column public.config_equipo.inactividad_horas is
  'S76: horas sin clics ni teclas en el Radar antes de cerrar la sesión de ese aparato (1 a 72).';

-- La RLS ("config_equipo: solo admin edita") decide quién; acá solo se habilitan las columnas.
grant update (exigir_codigo_admins, inactividad_horas) on table public.config_equipo to authenticated;

-- Hasta que todos los admins tengan su código, la exigencia queda apagada: se enciende desde Ajustes → Seguridad.
update public.config_equipo set exigir_codigo_admins = false where id;

create or replace function private.es_miembro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.miembros m
    where m.user_id = (select auth.uid())
  )
  and (
    coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
    or not exists (
      select 1
      from auth.mfa_factors f
      where f.user_id = (select auth.uid()) and f.status = 'verified'
    )
  );
$$;

comment on function private.es_miembro() is
  'true si el usuario de la sesión está en miembros. S76: con un código activo (factor verificado en '
  'auth.mfa_factors), solo con una sesión aal2; la clave sola no es miembro.';

create or replace function private.rol_actual()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when m.rol = 'admin'
     and coalesce((select c.exigir_codigo_admins from public.config_equipo c where c.id), true)
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') is distinct from 'aal2'
    then 'equipo'
    else m.rol
  end
  from public.miembros m
  where m.user_id = (select auth.uid())
    and (select private.es_miembro());
$$;

comment on function private.rol_actual() is
  'Rol (equipo|admin) del usuario de la sesión según miembros; null si no es miembro (S76: tampoco con la clave sola '
  'de quien tiene código). S76: con config_equipo.exigir_codigo_admins encendido, un admin sin sesión aal2 cuenta '
  'como equipo.';

drop policy "actividad: cada miembro registra lo suyo" on public.actividad;
create policy "actividad: cada miembro registra lo suyo"
  on public.actividad for insert to authenticated
  with check ((select private.es_miembro()) and user_id = (select auth.uid()) and tipo not like 'admin\_%');
