-- S82 · "Mantener mi sesión iniciada".
--
-- 1. config_equipo.sesion_dias: cuántos días dura la sesión de quien entra con la casilla "Mantener mi sesión iniciada
--    en este equipo" marcada (pantalla de acceso). 30 por defecto, entre 1 y 90. La edita solo un admin en Ajustes →
--    Seguridad, igual que exigir_codigo_admins e inactividad_horas (S76): la política "config_equipo: solo admin edita"
--    decide quién; acá solo se habilita la columna. La app la lee al entrar y cierra la sesión del aparato cuando pasan
--    esos días ("Pasaron 30 días: vuelve a entrar.").
-- 2. private.limpiar_sesiones_viejas(): borra de auth.sessions las sesiones sin uso hace más de 30 días, para que no
--    se acumulen (sus refresh tokens se van en cascada). "Sin uso" es la última vez que la sesión renovó su token
--    (refreshed_at, que Auth guarda como timestamp sin zona, en UTC) o, si nunca renovó, cuándo se creó o actualizó.
--    Si el equipo eligió mantener las sesiones más de 30 días, espera esos días: una sesión mantenida que nadie abrió
--    en un mes no se corta antes de lo que promete Ajustes. Una sesión que se usa renueva su token cada hora, así que
--    nunca cae acá. Devuelve cuántas borró.
--    security definer (como private.cerrar_sesiones de S65: fuera del dueño nadie borra en auth.sessions), con
--    search_path = '' y EXECUTE solo para service_role. No tiene puerta en `public`: no se llama desde la API.
-- 3. pg_cron la corre cada día a las 03:40 UTC (job `limpiar-sesiones-viejas`), después de la limpieza de
--    errores_cliente de S69 (03:30).

alter table public.config_equipo
  add column sesion_dias integer not null default 30,
  add constraint config_equipo_sesion_dias_rango check (sesion_dias between 1 and 90);

comment on column public.config_equipo.sesion_dias is
  'S82: días que dura la sesión de quien entra con "Mantener mi sesión iniciada" marcada (1 a 90).';

grant update (sesion_dias) on table public.config_equipo to authenticated;

create or replace function private.limpiar_sesiones_viejas()
returns integer
language sql
security definer
set search_path = ''
as $$
  with tope as (
    select now() - make_interval(days => greatest(30, coalesce((select c.sesion_dias from public.config_equipo c where c.id), 30))) as hasta
  ),
  borradas as (
    delete from auth.sessions s
    using tope t
    where greatest(s.refreshed_at at time zone 'utc', s.updated_at, s.created_at) < t.hasta
    returning 1
  )
  select count(*)::integer from borradas;
$$;
comment on function private.limpiar_sesiones_viejas() is
  'S82: borra las sesiones de Auth sin uso hace más de 30 días (o de sesion_dias, si es mayor). La corre pg_cron cada día (limpiar-sesiones-viejas).';
revoke execute on function private.limpiar_sesiones_viejas() from public, anon, authenticated;
grant execute on function private.limpiar_sesiones_viejas() to service_role;

create extension if not exists pg_cron;

-- cron.schedule con nombre reemplaza el job si ya existe: la migración se puede volver a aplicar.
select cron.schedule('limpiar-sesiones-viejas', '40 3 * * *', 'select private.limpiar_sesiones_viejas()');
