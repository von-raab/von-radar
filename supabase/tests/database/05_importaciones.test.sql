-- S33 · importaciones: la bitácora del importador. La lee solo un admin; la escribe solo el importador
-- (service_role, con la clave secreta). Desde el navegador (authenticated) no se escribe nunca.
--
--   anon                    → ni la ve (sin GRANT).
--   autenticado sin miembro → 0 filas, no escribe.
--   equipo                  → 0 filas (ni siquiera sabe que hay cargas), no escribe.
--   admin                   → las lee todas; tampoco escribe.
--   service_role            → escribe una fila por corrida y la lee.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('b0000000-0000-4000-8000-000000000001', 'prueba.equipo.s33@vonraab.com', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000002', 'prueba.admin.s33@vonraab.com', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000003', 'prueba.sinacceso.s33@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba.equipo.s33@vonraab.com', 'equipo'),
  ('prueba.admin.s33@vonraab.com', 'admin');

-- Dos corridas (como postgres, igual que lo haría el importador): una buena y una que no cuadró.
insert into public.importaciones (fuente, inicio, fin, filas, cuentas, ok, detalle) values
  ('json', now() - interval '2 hours', now() - interval '2 hours' + interval '90 seconds', 1235, 1275, true,
   '{"plan":{"personas":{"json":1235,"crea":1235,"actualiza":0,"igual":0}}}'),
  ('lefty-fotos', now() - interval '1 hour', now() - interval '1 hour' + interval '30 seconds', 40, 38, false,
   '{"subidas":30,"fallidas":8}');

-- ---------------------------------------------------------------------------------------
-- La estructura y las restricciones
-- ---------------------------------------------------------------------------------------
select throws_ok(
  $$insert into public.importaciones (fuente, inicio, fin, ok) values ('json', now(), now() - interval '1 second', true)$$,
  '23514', null::text, 'una corrida no puede terminar antes de empezar'
);
select throws_ok(
  $$insert into public.importaciones (fuente, inicio, fin, ok, detalle) values ('json', now(), now(), true, '[]')$$,
  '23514', null::text, 'el detalle tiene que ser un objeto'
);
select throws_ok(
  $$insert into public.importaciones (fuente, inicio, fin, ok) values ('Fuente con espacios', now(), now(), true)$$,
  '23514', null::text, 'la fuente es un nombre corto en minúsculas'
);
select throws_ok(
  $$insert into public.importaciones (fuente, inicio, fin, ok, filas) values ('json', now(), now(), true, -1)$$,
  '23514', null::text, 'las filas no pueden ser negativas'
);

-- ---------------------------------------------------------------------------------------
-- anon: sin GRANT
-- ---------------------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.importaciones', '42501', 'permission denied for table importaciones', 'anon: no puede leer importaciones');
reset role;

-- ---------------------------------------------------------------------------------------
-- autenticado sin membresía: 0 filas y no escribe
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000003","role":"authenticated","email":"prueba.sinacceso.s33@vonraab.com"}';
select is_empty('select 1 from public.importaciones', 'sin membresía: no ve importaciones');
select throws_ok(
  $$insert into public.importaciones (fuente, inicio, fin, ok) values ('json', now(), now(), true)$$,
  '42501', null::text, 'sin membresía: no puede registrar una corrida'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- equipo: 0 filas y no escribe
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.equipo.s33@vonraab.com"}';
select is_empty('select 1 from public.importaciones', 'equipo: no lee importaciones');
select throws_ok(sql, '42501', null::text, 'equipo: no puede ' || que)
from (values
  ('registrar una corrida', $$insert into public.importaciones (fuente, inicio, fin, ok) values ('json', now(), now(), true)$$),
  ('cambiar una corrida', $$update public.importaciones set ok = true$$),
  ('borrar corridas', $$delete from public.importaciones$$)
) as v(que, sql);
reset role;

-- ---------------------------------------------------------------------------------------
-- admin: lee todas las corridas; tampoco escribe (eso es del importador)
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.admin.s33@vonraab.com"}';
select results_eq(
  'select count(*)::int from public.importaciones', array[2],
  'admin: ve las dos corridas'
);
select results_eq(
  'select fuente, filas, cuentas, ok from public.importaciones order by inicio desc',
  $$values ('lefty-fotos'::text, 40, 38, false), ('json'::text, 1235, 1275, true)$$,
  'admin: ve fuente, filas, cuentas y si terminó bien, de la más reciente a la más vieja'
);
select throws_ok(sql, '42501', null::text, 'admin: tampoco puede ' || que)
from (values
  ('registrar una corrida', $$insert into public.importaciones (fuente, inicio, fin, ok) values ('json', now(), now(), true)$$),
  ('cambiar una corrida', $$update public.importaciones set ok = true$$),
  ('borrar corridas', $$delete from public.importaciones$$)
) as v(que, sql);
reset role;

-- ---------------------------------------------------------------------------------------
-- service_role: el importador escribe una fila por corrida
-- ---------------------------------------------------------------------------------------
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
select lives_ok(
  $$insert into public.importaciones (fuente, inicio, fin, filas, cuentas, ok, detalle)
    values ('json', now() - interval '10 seconds', now(), 0, 0, true, '{"plan":{}}')$$,
  'service_role: registra una corrida'
);
select results_eq('select count(*)::int from public.importaciones', array[3], 'service_role: lee las tres corridas');
reset role;

select * from finish();
rollback;
