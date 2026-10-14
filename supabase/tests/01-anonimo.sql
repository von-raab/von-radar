-- Identidad 1 de 5: anónimo (la publishable key sin sesión).
-- No tiene que poder leer ni escribir absolutamente nada.

begin;
select plan(18);

-- Devuelve cuántas filas tocó la consulta, o -1 si la base la rechazó por
-- permisos. Así se distingue "no tiene permiso" (-1) de "la RLS no le mostró
-- nada" (0), que son dos defensas distintas.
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

select is_empty($$
  select table_name || ': ' || privilege_type
    from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public'
$$, 'anon no tiene ningún permiso sobre las tablas de public');

select ok(
  not has_function_privilege('anon', 'private.rol_actual()', 'execute'),
  'anon no puede ejecutar private.rol_actual()'
);

set local role anon;

select is(
  pg_temp.corre(format('select 1 from public.%I', t)), -1,
  'anon no puede leer ' || t
)
from unnest(array[
  'miembros', 'personas', 'cuentas', 'contactos', 'ediciones',
  'campanas', 'campana_creadores', 'piezas', 'propuestas',
  'despachos', 'config_equipo', 'actividad'
]) as t;

select is(
  pg_temp.corre($$insert into public.personas (id, usuario_norm) values ('intruso', 'intruso')$$),
  -1, 'anon no puede agregar personas');

select is(
  pg_temp.corre($$update public.personas set nombre = 'intruso'$$),
  -1, 'anon no puede editar personas');

select is(
  pg_temp.corre($$delete from public.contactos$$),
  -1, 'anon no puede borrar contactos');

select is(
  pg_temp.corre($$select 1 from public.contactos$$),
  -1, 'anon no ve los datos personales');

select * from finish();
rollback;
