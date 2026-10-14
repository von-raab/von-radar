-- Quién puede leer y escribir qué. Tres reglas, y de ahí sale todo lo demás:
--   * lector: lee el trabajo del equipo, no toca nada y no ve datos personales;
--   * editor: además escribe;
--   * admin: además maneja la lista del equipo, la configuración y la actividad.
--
-- Las funciones de ayuda van en `private`, que no está expuesto en la API.
-- Son `security definer` a propósito: así leen `miembros` sin chocar con la RLS
-- de esa misma tabla (el dueño de la tabla no pasa por sus políticas, y por eso
-- `miembros` nunca debe ir con `force row level security`).

-- ===== Helpers =====

create or replace function private.rol_actual()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.rol
  from public.miembros m
  where m.user_id = (select auth.uid());
$$;

comment on function private.rol_actual() is
  'Rol del usuario de la sesión: admin, editor, lector o null si no es del equipo.';

create or replace function private.es_miembro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.miembros m where m.user_id = (select auth.uid())
  );
$$;

revoke execute on function private.rol_actual() from public;
revoke execute on function private.es_miembro() from public;
revoke execute on function private.tocar_updated_at() from public;
revoke execute on function private.tocar_version() from public;

-- Las políticas se evalúan con los permisos de quien consulta, así que el rol
-- `authenticated` necesita poder ejecutarlas. `anon` no.
grant usage on schema private to authenticated;
grant execute on function private.rol_actual() to authenticated;
grant execute on function private.es_miembro() to authenticated;
grant execute on function private.tocar_updated_at() to authenticated;
grant execute on function private.tocar_version() to authenticated;

-- ===== RLS en todas las tablas =====

alter table public.miembros          enable row level security;
alter table public.personas          enable row level security;
alter table public.cuentas           enable row level security;
alter table public.contactos         enable row level security;
alter table public.ediciones         enable row level security;
alter table public.campanas          enable row level security;
alter table public.campana_creadores enable row level security;
alter table public.piezas            enable row level security;
alter table public.propuestas        enable row level security;
alter table public.despachos         enable row level security;
alter table public.config_equipo     enable row level security;
alter table public.actividad         enable row level security;

-- ===== miembros: cada uno se ve a sí mismo; el resto, solo admin =====

create policy "miembros: me veo a mí, o soy admin" on public.miembros
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.rol_actual()) = 'admin');

create policy "miembros: agrega admin" on public.miembros
  for insert to authenticated
  with check ((select private.rol_actual()) = 'admin');

create policy "miembros: edita admin" on public.miembros
  for update to authenticated
  using ((select private.rol_actual()) = 'admin')
  with check ((select private.rol_actual()) = 'admin');

create policy "miembros: borra admin" on public.miembros
  for delete to authenticated
  using ((select private.rol_actual()) = 'admin');

-- ===== Creadores y campañas: lee el equipo, escribe editor/admin =====

create policy "personas: lee el equipo" on public.personas
  for select to authenticated using ((select private.es_miembro()));
create policy "personas: agrega editor" on public.personas
  for insert to authenticated
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "personas: edita editor" on public.personas
  for update to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'))
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "personas: borra editor" on public.personas
  for delete to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));

create policy "cuentas: lee el equipo" on public.cuentas
  for select to authenticated using ((select private.es_miembro()));
create policy "cuentas: agrega editor" on public.cuentas
  for insert to authenticated
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "cuentas: edita editor" on public.cuentas
  for update to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'))
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "cuentas: borra editor" on public.cuentas
  for delete to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));

create policy "campanas: lee el equipo" on public.campanas
  for select to authenticated using ((select private.es_miembro()));
create policy "campanas: agrega editor" on public.campanas
  for insert to authenticated
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "campanas: edita editor" on public.campanas
  for update to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'))
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "campanas: borra editor" on public.campanas
  for delete to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));

create policy "campana_creadores: lee el equipo" on public.campana_creadores
  for select to authenticated using ((select private.es_miembro()));
create policy "campana_creadores: agrega editor" on public.campana_creadores
  for insert to authenticated
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "campana_creadores: edita editor" on public.campana_creadores
  for update to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'))
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "campana_creadores: borra editor" on public.campana_creadores
  for delete to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));

create policy "piezas: lee el equipo" on public.piezas
  for select to authenticated using ((select private.es_miembro()));
create policy "piezas: agrega editor" on public.piezas
  for insert to authenticated
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "piezas: edita editor" on public.piezas
  for update to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'))
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "piezas: borra editor" on public.piezas
  for delete to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));

-- ===== Propuestas: el equipo las ve todas; escribe editor/admin =====
-- `owner` queda para saber de quién es, pero el trabajo es compartido (S19).

create policy "propuestas: lee el equipo" on public.propuestas
  for select to authenticated using ((select private.es_miembro()));
create policy "propuestas: agrega editor, a su nombre" on public.propuestas
  for insert to authenticated
  with check (
    (select private.rol_actual()) in ('admin', 'editor')
    and owner = (select auth.uid())
  );
create policy "propuestas: edita editor" on public.propuestas
  for update to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'))
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "propuestas: borra editor" on public.propuestas
  for delete to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));

-- ===== Ediciones: historial, se agrega y no se pisa =====

create policy "ediciones: lee el equipo" on public.ediciones
  for select to authenticated using ((select private.es_miembro()));
create policy "ediciones: agrega editor, a su nombre" on public.ediciones
  for insert to authenticated
  with check (
    (select private.rol_actual()) in ('admin', 'editor')
    and autor = (select auth.uid())
  );
-- A propósito sin UPDATE ni DELETE: el historial no se corrige, se agrega.

-- ===== Datos personales: contactos y despachos, solo admin/editor =====

create policy "contactos: lee admin/editor" on public.contactos
  for select to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));
create policy "contactos: agrega editor" on public.contactos
  for insert to authenticated
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "contactos: edita editor" on public.contactos
  for update to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'))
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "contactos: borra editor" on public.contactos
  for delete to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));

create policy "despachos: lee admin/editor" on public.despachos
  for select to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));
create policy "despachos: agrega editor" on public.despachos
  for insert to authenticated
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "despachos: edita editor" on public.despachos
  for update to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'))
  with check ((select private.rol_actual()) in ('admin', 'editor'));
create policy "despachos: borra editor" on public.despachos
  for delete to authenticated
  using ((select private.rol_actual()) in ('admin', 'editor'));

-- ===== Configuración del equipo: la lee todo el equipo, la cambia admin =====
-- (el PRD §4 dice "lee: miembros; escribe: admin"; la fila es única, así que
--  no hay políticas de INSERT ni DELETE.)

create policy "config: lee el equipo" on public.config_equipo
  for select to authenticated using ((select private.es_miembro()));
create policy "config: cambia admin" on public.config_equipo
  for update to authenticated
  using ((select private.rol_actual()) = 'admin')
  with check ((select private.rol_actual()) = 'admin');

-- ===== Actividad: cada uno anota lo suyo; la lee admin =====

create policy "actividad: anoto lo mío" on public.actividad
  for insert to authenticated
  with check (
    (select private.es_miembro())
    and user_id = (select auth.uid())
  );
create policy "actividad: lee admin" on public.actividad
  for select to authenticated
  using ((select private.rol_actual()) = 'admin');
-- A propósito sin UPDATE ni DELETE: es una bitácora.

-- ===== Exposición en la Data API =====
--
-- Por omisión, un proyecto de Supabase le da permisos sobre `public` a `anon` y
-- a `authenticated` apenas se crea una tabla. Acá partimos de cero: se revoca
-- todo (lo que existe hoy y lo que se cree después) y abajo se da, tabla por
-- tabla, solo lo que esa tabla necesita.
--
-- `anon` no toca nada. `authenticated` recibe lo justo, y la RLS decide el
-- resto: son dos candados distintos, y hay cosas —corregir el historial de
-- `ediciones`, borrar `actividad`— que directamente no tienen permiso, aunque
-- alguna política se escribiera mal más adelante.
--
-- `service_role` queda intacto a propósito: es el rol de la clave secreta, que
-- usa el importador (S17) desde fuera del navegador.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all routines in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on routines from anon, authenticated;

grant select, insert, update, delete on
  public.miembros,
  public.personas,
  public.cuentas,
  public.contactos,
  public.campanas,
  public.campana_creadores,
  public.piezas,
  public.propuestas,
  public.despachos
  to authenticated;

grant select, insert on public.ediciones, public.actividad to authenticated;
grant select, update on public.config_equipo to authenticated;
