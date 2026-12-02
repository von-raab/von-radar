-- S19 · Trabajo compartido: cada guardado queda con su autor y su fecha, y los pone la base.
--
--   propuestas, campanas, personas y cuentas → `updated_by` (quién guardó por última vez) y, salvo
--     propuestas (que ya tiene `owner`), `created_by` (quién la creó). El cliente no los puede fijar
--     ni cambiar: un trigger los toma de auth.uid().
--   ediciones → `creado` lo pone la base aunque el cliente mande otra fecha (el autor ya lo exige la RLS).
--   La concurrencia de S16 sigue igual: guardar con la versión vieja no afecta ninguna fila.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('b0000000-0000-4000-8000-000000000001', 'prueba19.a@vonraab.com', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-000000000002', 'prueba19.b@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba19.a@vonraab.com', 'equipo'),
  ('prueba19.b@vonraab.com', 'equipo');
insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba19:importada', 'importada19', 'importada19', 'import');
insert into public.cuentas (persona_id, red, usuario, usuario_norm) values
  ('prueba19:importada', 'INSTA', 'importada19', 'importada19');

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_column('public', t, 'updated_by', t || ' tiene updated_by')
from unnest(array['propuestas', 'campanas', 'personas', 'cuentas']) as t;
select has_column('public', t, 'created_by', t || ' tiene created_by')
from unnest(array['campanas', 'personas', 'cuentas']) as t;
select col_is_fk('public', t, 'updated_by', t || '.updated_by apunta a auth.users')
from unnest(array['propuestas', 'campanas', 'personas', 'cuentas']) as t;

-- =======================================================================================
-- 2. Lo que carga el importador (service_role, sin auth.uid()) no queda a nombre de nadie
-- =======================================================================================
select is(
  (select created_by from public.personas where id = 'prueba19:importada'), null,
  'una persona cargada por el importador no tiene autor'
);

-- =======================================================================================
-- 3. A crea: la base firma con A aunque el cliente mande otro autor
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000001","role":"authenticated"}';

insert into public.propuestas (owner, nombre) values ('b0000000-0000-4000-8000-000000000001', 'P19');
select is(
  (select updated_by from public.propuestas where nombre = 'P19'),
  'b0000000-0000-4000-8000-000000000001'::uuid,
  'al crear una propuesta, updated_by es quien la crea'
);

insert into public.campanas (id, nombre, created_by, updated_by)
values ('prueba19:camp', 'Campaña 19', 'b0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002');
select is(
  (select array[created_by, updated_by] from public.campanas where id = 'prueba19:camp'),
  array['b0000000-0000-4000-8000-000000000001'::uuid, 'b0000000-0000-4000-8000-000000000001'::uuid],
  'al crear una campaña la firma la pone la base: el cliente no puede ponerla a nombre de otro'
);

insert into public.personas (id, usuario, usuario_norm, origen) values ('man:prueba19', 'prueba19', 'prueba19', 'manual');
insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('man:prueba19', 'INSTA', 'prueba19', 'prueba19');
select is(
  (select created_by from public.personas where id = 'man:prueba19'),
  'b0000000-0000-4000-8000-000000000001'::uuid,
  'un alta manual queda a nombre de quien la hizo'
);
select is(
  (select created_by from public.cuentas where persona_id = 'man:prueba19'),
  'b0000000-0000-4000-8000-000000000001'::uuid,
  'la cuenta de un alta manual queda a nombre de quien la hizo'
);

insert into public.ediciones (persona_id, campo, valor, autor, creado)
values ('prueba19:importada', 'nom', '"Otro nombre"', 'b0000000-0000-4000-8000-000000000001', '2000-01-01');
select is(
  (select creado > now() - interval '1 minute' from public.ediciones where persona_id = 'prueba19:importada'),
  true,
  'la fecha de una edición la pone la base, no el cliente'
);

-- =======================================================================================
-- 4. B edita lo de A: updated_by pasa a B y created_by no cambia
-- =======================================================================================
-- S81: B edita lo de A porque A lo dejó como responsable (sin eso, B ni lo ve: 16_responsables.test.sql).
insert into public.responsables (propuesta_id, user_id)
  select p.id, 'b0000000-0000-4000-8000-000000000002' from public.propuestas p where p.nombre = 'P19';
insert into public.responsables (campana_id, user_id) values ('prueba19:camp', 'b0000000-0000-4000-8000-000000000002');
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}';

update public.propuestas set nombre = 'P19 de B' where nombre = 'P19' and version = 1;
select is(
  (select array[owner, updated_by] from public.propuestas where nombre = 'P19 de B'),
  array['b0000000-0000-4000-8000-000000000001'::uuid, 'b0000000-0000-4000-8000-000000000002'::uuid],
  'B edita la propuesta de A: el dueño sigue siendo A y la última edición es de B'
);

update public.campanas set nombre = 'Campaña 19 de B' where id = 'prueba19:camp';
select is(
  (select array[created_by, updated_by] from public.campanas where id = 'prueba19:camp'),
  array['b0000000-0000-4000-8000-000000000001'::uuid, 'b0000000-0000-4000-8000-000000000002'::uuid],
  'B edita la campaña de A: created_by sigue en A y updated_by pasa a B'
);

update public.personas set personalidad = '["Cercano"]' where id = 'prueba19:importada';
select is(
  (select array[created_by, updated_by] from public.personas where id = 'prueba19:importada'),
  array[null, 'b0000000-0000-4000-8000-000000000002'::uuid],
  'la personalidad queda firmada por quien la puso'
);

update public.cuentas set audiencia_manual = '{"n":"1"}' where persona_id = 'prueba19:importada';
select is(
  (select updated_by from public.cuentas where persona_id = 'prueba19:importada'),
  'b0000000-0000-4000-8000-000000000002'::uuid,
  'la audiencia manual queda firmada por quien la guardó'
);

-- =======================================================================================
-- 5. Concurrencia: guardar con la versión vieja no toca nada
-- =======================================================================================
update public.propuestas set nombre = 'pisada' where nombre = 'P19 de B' and version = 1;
select is(
  (select count(*)::int from public.propuestas where nombre = 'pisada'), 0,
  'guardar con la versión leída antes del cambio de otro no pisa nada'
);
select is(
  (select version from public.propuestas where nombre = 'P19 de B'), 2,
  'la versión subió una vez'
);

select * from finish();
rollback;
