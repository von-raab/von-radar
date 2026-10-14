-- Identidad 4 de 5: editor. Es quien hace el trabajo del día: edita creadores,
-- campañas y propuestas, y sí ve los datos personales. Lo que no toca es el
-- equipo (`miembros`), la configuración ni la actividad de los demás.

begin;
select plan(32);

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
  'sub', '00000000-0000-4000-a000-000000000002',
  'role', 'authenticated',
  'email', 'editor@ejemplo.test'
)::text, true);
set local role authenticated;

select is(private.rol_actual(), 'editor', 'Su rol es editor');

-- ===== Lee todo el trabajo, incluidos los datos personales =====

select cmp_ok(
  pg_temp.corre(format('select 1 from public.%I', t)), '>', 0,
  'Lee ' || t
)
from unnest(array[
  'personas', 'cuentas', 'contactos', 'ediciones', 'campanas',
  'campana_creadores', 'piezas', 'propuestas', 'despachos', 'config_equipo'
]) as t;

select is(pg_temp.corre($$select 1 from public.miembros$$), 1,
  'De `miembros` se ve solo a sí mismo');

select is(pg_temp.corre($$select 1 from public.actividad$$), 0,
  'No ve la actividad del equipo: eso es de admin');

-- ===== Escribe el trabajo =====

select is(
  pg_temp.corre($$insert into public.personas (id, usuario_norm, nombre, origen)
                  values ('per-999', 'creador999', 'Alta a mano', 'manual')$$),
  1, 'Puede dar de alta una persona');

select is(
  pg_temp.corre($$insert into public.cuentas (persona_id, red, usuario, usuario_norm, seg)
                  values ('per-999', 'INSTA', '@creador999', 'creador999', 1234)$$),
  1, 'Puede agregarle una cuenta');

select is(
  pg_temp.corre($$insert into public.contactos (persona_id, rut, telefono)
                  values ('per-999', '12.345.678-5', '+56 9 0000 9999')$$),
  1, 'Puede cargarle el contacto');

select is(
  pg_temp.corre($$update public.personas set nombre = 'Alta a mano (corregida)'
                   where id = 'per-999'$$),
  1, 'Puede editar una persona');

-- El control de concurrencia: cada guardado sube `version`.
select is(
  (select version from public.personas where id = 'per-999'), 2,
  'Al editar, la versión sube de 1 a 2');

-- El trigger manda: aunque el cliente mande una fecha cualquiera, updated_at
-- queda con la hora del guardado.
select is(
  pg_temp.corre($$update public.personas set updated_at = '2000-01-01'
                   where id = 'per-999'$$),
  1, 'Puede guardar aunque mande una fecha inventada');

select ok(
  (select updated_at > '2020-01-01'::timestamptz from public.personas where id = 'per-999'),
  'Y el trigger le pisa updated_at con la hora real');

select is(
  pg_temp.corre($$delete from public.personas where id = 'per-999'$$),
  1, 'Puede borrar lo que dio de alta');

-- ===== Historial y propuestas: siempre a su nombre =====

select is(
  pg_temp.corre($$insert into public.ediciones (persona_id, campo, valor, autor)
                  values ('per-003', 'tramo', '"Macro"'::jsonb,
                          '00000000-0000-4000-a000-000000000002')$$),
  1, 'Puede dejar una edición a su nombre');

select is(
  pg_temp.corre($$insert into public.ediciones (persona_id, campo, valor, autor)
                  values ('per-003', 'tramo', '"Nano"'::jsonb,
                          '00000000-0000-4000-a000-000000000001')$$),
  -1, 'No puede firmar una edición con el nombre de otro');

select is(
  pg_temp.corre($$update public.ediciones set campo = 'otro'$$),
  -1, 'No puede corregir el historial: se agrega, no se pisa');

select is(
  pg_temp.corre($$insert into public.propuestas (nombre, owner)
                  values ('Scouting de prueba', '00000000-0000-4000-a000-000000000002')$$),
  1, 'Puede crear una propuesta suya');

select is(
  pg_temp.corre($$insert into public.propuestas (nombre, owner)
                  values ('Ajena', '00000000-0000-4000-a000-000000000001')$$),
  -1, 'No puede crear una propuesta a nombre de otro');

-- El trabajo es compartido: las propuestas de otros también se editan (S19).
select is(
  pg_temp.corre($$update public.propuestas set estado = 'aprobada'
                   where id = '00000000-0000-4000-b000-000000000002'$$),
  1, 'Puede seguir una propuesta que empezó otro');

-- ===== Lo que no le toca =====

select is(
  pg_temp.corre($$insert into public.miembros (email, rol)
                  values ('colado@ejemplo.test', 'admin')$$),
  -1, 'No puede sumar gente al equipo');

select is(
  pg_temp.corre($$update public.miembros set rol = 'admin'
                   where email = 'editor@ejemplo.test'$$),
  0, 'No puede ascenderse a admin');

select is(
  (select rol from public.miembros where email = 'editor@ejemplo.test'), 'editor',
  'Y sigue siendo editor');

select is(
  pg_temp.corre($$update public.config_equipo set cfg = '{"pwned": true}'::jsonb where id$$),
  0, 'No puede cambiar la configuración del equipo');

select is(
  pg_temp.corre($$delete from public.actividad$$),
  -1, 'No puede borrar la bitácora de actividad');

select * from finish();
rollback;
