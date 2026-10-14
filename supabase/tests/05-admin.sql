-- Identidad 5 de 5: admin. Hace todo lo del editor y además maneja el equipo,
-- la configuración y la bitácora de actividad.

begin;
select plan(25);

create function pg_temp.corre(sql text) returns integer
language plpgsql as $$
declare n integer;
begin
  execute sql;
  get diagnostics n = row_count;
  return n;
exception when insufficient_privilege then
  return -1;
end;
$$;

-- La versión de la configuración de partida, para comparar después del guardado
-- (el seed ya la tocó una vez, así que el número exacto no sirve de referencia).
select set_config('radar.version_config',
  (select version::text from public.config_equipo where id), true);

select set_config('request.jwt.claims', json_build_object(
  'sub', '00000000-0000-4000-a000-000000000001',
  'role', 'authenticated',
  'email', 'admin@ejemplo.test'
)::text, true);
set local role authenticated;

select is(private.rol_actual(), 'admin', 'Su rol es admin');

-- ===== Lee todo =====

select cmp_ok(
  pg_temp.corre(format('select 1 from public.%I', t)), '>', 0,
  'Lee ' || t
)
from unnest(array[
  'miembros', 'personas', 'cuentas', 'contactos', 'ediciones', 'campanas',
  'campana_creadores', 'piezas', 'propuestas', 'despachos', 'config_equipo',
  'actividad'
]) as t;

select is(pg_temp.corre($$select 1 from public.miembros$$), 3,
  'Ve a todo el equipo, no solo a sí mismo');

-- ===== Maneja el equipo =====

select is(
  pg_temp.corre($$insert into public.miembros (email, nombre, rol)
                  values ('nueva@ejemplo.test', 'Nueva', 'editor')$$),
  1, 'Puede sumar a alguien al equipo');

select is(
  pg_temp.corre($$update public.miembros set rol = 'lector'
                   where email = 'nueva@ejemplo.test'$$),
  1, 'Puede cambiarle el rol');

select is(
  pg_temp.corre($$delete from public.miembros where email = 'nueva@ejemplo.test'$$),
  1, 'Puede sacarla del equipo');

-- ===== Maneja la configuración, que es una sola fila =====

select is(
  pg_temp.corre($$update public.config_equipo
                     set cfg = '{"moneda": "CLP", "tema_por_defecto": "oscuro"}'::jsonb
                   where id$$),
  1, 'Puede cambiar la configuración del equipo');

select is(
  (select version from public.config_equipo where id),
  current_setting('radar.version_config')::int + 1,
  'Y la versión de la configuración sube de a uno');

select is(
  pg_temp.corre($$insert into public.config_equipo (id) values (false)$$),
  -1, 'No hay forma de crear una segunda fila de configuración');

select is(
  pg_temp.corre($$delete from public.config_equipo$$),
  -1, 'Ni de borrar la que hay');

-- ===== Hace también el trabajo de editor =====

select is(
  pg_temp.corre($$insert into public.personas (id, usuario_norm, origen)
                  values ('per-998', 'creador998', 'manual')$$),
  1, 'Puede dar de alta una persona');

select is(
  pg_temp.corre($$update public.contactos set telefono = '+56 9 1111 1111'
                   where persona_id = 'per-001'$$),
  1, 'Puede corregir un contacto');

-- ===== Lo que no puede nadie =====

select is(
  pg_temp.corre($$update public.ediciones set campo = 'otro'$$),
  -1, 'Tampoco el admin corrige el historial de ediciones');

select is(
  pg_temp.corre($$delete from public.actividad$$),
  -1, 'Tampoco el admin borra la bitácora de actividad');

select * from finish();
rollback;
