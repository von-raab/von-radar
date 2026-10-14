-- Identidad 2 de 5: alguien con sesión válida que NO está en `miembros`.
-- Pasó el login (o le quedó un token viejo) pero no es del equipo: ve la base
-- vacía y no puede escribir nada.

begin;
select plan(17);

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

select set_config('request.jwt.claims', json_build_object(
  'sub', '00000000-0000-4000-a000-000000000004',
  'role', 'authenticated',
  'email', 'fuera@ejemplo.test'
)::text, true);
set local role authenticated;

select is(private.rol_actual(), null, 'No tiene rol');
select is(private.es_miembro(), false, 'No es miembro');

-- Permiso de SELECT sí tiene (es `authenticated`), pero la RLS no le muestra
-- ni una fila: por eso lo que se espera es 0 y no -1.
select is(
  pg_temp.corre(format('select 1 from public.%I', t)), 0,
  'No ve nada de ' || t
)
from unnest(array[
  'miembros', 'personas', 'cuentas', 'contactos', 'ediciones',
  'campanas', 'campana_creadores', 'piezas', 'propuestas',
  'despachos', 'config_equipo', 'actividad'
]) as t;

select is(
  pg_temp.corre($$insert into public.personas (id, usuario_norm) values ('intruso', 'intruso')$$),
  -1, 'No puede agregar personas');

select is(
  pg_temp.corre($$insert into public.actividad (user_id, accion)
                  values ('00000000-0000-4000-a000-000000000004', 'curiosear')$$),
  -1, 'No puede ni anotar actividad');

select is(
  pg_temp.corre($$update public.personas set nombre = 'intruso' where id = 'per-001'$$),
  0, 'Su UPDATE no cambia ninguna fila');

select * from finish();
rollback;
