-- Identidad 3 de 5: lector. Ve el trabajo del equipo, no escribe nada y —esto
-- es lo que importa— no ve los datos personales (`contactos`, `despachos`).

begin;
select plan(24);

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
  'sub', '00000000-0000-4000-a000-000000000003',
  'role', 'authenticated',
  'email', 'lector@ejemplo.test'
)::text, true);
set local role authenticated;

select is(private.rol_actual(), 'lector', 'Su rol es lector');

-- ===== Lo que sí ve =====

select cmp_ok(
  pg_temp.corre(format('select 1 from public.%I', t)), '>', 0,
  'Lee ' || t
)
from unnest(array[
  'personas', 'cuentas', 'ediciones', 'campanas', 'campana_creadores',
  'piezas', 'propuestas', 'config_equipo'
]) as t;

select is(
  pg_temp.corre($$select 1 from public.miembros$$), 1,
  'De `miembros` se ve solo a sí mismo');

-- ===== Lo que no ve =====

select is(
  pg_temp.corre($$select 1 from public.contactos$$), 0,
  'No ve ni un contacto (datos personales)');

select is(
  pg_temp.corre($$select 1 from public.despachos$$), 0,
  'No ve ni un despacho (datos personales)');

select is(
  pg_temp.corre($$select 1 from public.actividad$$), 0,
  'No ve la actividad del equipo');

-- ===== Lo que no puede escribir =====

select is(
  pg_temp.corre($$insert into public.personas (id, usuario_norm) values ('cuela', 'cuela')$$),
  -1, 'No puede agregar personas');

select is(
  pg_temp.corre($$insert into public.contactos (persona_id, rut)
                  values ('per-002', '9.999.999-9')$$),
  -1, 'No puede agregar contactos');

select is(
  pg_temp.corre($$insert into public.ediciones (persona_id, campo, valor, autor)
                  values ('per-001', 'nombre', '"otro"'::jsonb,
                          '00000000-0000-4000-a000-000000000003')$$),
  -1, 'No puede dejar ediciones');

select is(
  pg_temp.corre($$insert into public.propuestas (nombre, owner)
                  values ('mía', '00000000-0000-4000-a000-000000000003')$$),
  -1, 'No puede crear propuestas');

select is(
  pg_temp.corre($$insert into public.miembros (email, rol)
                  values ('yo@ejemplo.test', 'admin')$$),
  -1, 'No puede sumarse al equipo');

-- Un UPDATE suyo no revienta: simplemente no encuentra ninguna fila que tocar.
select is(
  pg_temp.corre($$update public.personas set nombre = 'pisado' where id = 'per-001'$$),
  0, 'Su UPDATE sobre personas no cambia ninguna fila');

select is(
  (select nombre from public.personas where id = 'per-001'),
  'Creador de prueba 001',
  'Y la persona quedó igual que antes');

select is(
  pg_temp.corre($$update public.config_equipo set cfg = '{}'::jsonb where id$$),
  0, 'Su UPDATE sobre la configuración no cambia ninguna fila');

select is(
  pg_temp.corre($$delete from public.piezas$$), 0,
  'Su DELETE no borra ninguna pieza');

-- ===== Lo único que sí escribe: su propia actividad =====

select is(
  pg_temp.corre($$insert into public.actividad (user_id, accion)
                  values ('00000000-0000-4000-a000-000000000003', 'buscar')$$),
  1, 'Puede anotar su propia actividad');

select is(
  pg_temp.corre($$insert into public.actividad (user_id, accion)
                  values ('00000000-0000-4000-a000-000000000001', 'buscar')$$),
  -1, 'No puede anotar actividad a nombre de otro');

select * from finish();
rollback;
