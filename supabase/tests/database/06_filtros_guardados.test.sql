-- S42 · filtros_guardados: los filtros de Creadores que guarda cada miembro.
--
--   * Estructura: la tabla, el dueño con su FK, nombre no vacío, filtros objeto, único (owner, nombre),
--     el índice en owner y updated_at que se mueve solo.
--   * RLS por dueño: anon nada; sin membresía, nada; cada miembro lee, crea, edita y borra solo los suyos;
--     otro miembro (ni un admin) no ve ni toca los ajenos; nadie guarda a nombre de otro ni cambia el dueño.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('d0000000-0000-4000-8000-000000000001', 'prueba42.a@vonraab.com', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000002', 'prueba42.b@vonraab.com', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000003', 'prueba42.sin@vonraab.com', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-000000000004', 'prueba42.admin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba42.a@vonraab.com', 'equipo'),
  ('prueba42.b@vonraab.com', 'equipo'),
  ('prueba42.admin@vonraab.com', 'admin');
-- uno de A puesto por la clave secreta (como lo dejaría el service_role)
insert into public.filtros_guardados (owner, nombre, filtros) values
  ('d0000000-0000-4000-8000-000000000001', 'Micro TikTok', '{"red":["TIK_TOK"],"tramo":["Micro"]}');

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_table('public', 'filtros_guardados', 'existe filtros_guardados');
select col_is_pk('public', 'filtros_guardados', 'id', 'filtros_guardados.id es la clave');
select col_is_fk('public', 'filtros_guardados', 'owner', 'filtros_guardados.owner apunta a auth.users');
select col_not_null('public', 'filtros_guardados', 'owner', 'filtros_guardados.owner es obligatorio');
select col_default_is('public', 'filtros_guardados', 'owner', 'auth.uid()', 'el dueño lo pone la base');
select col_type_is('public', 'filtros_guardados', 'filtros', 'jsonb', 'filtros_guardados.filtros es jsonb');
select col_is_unique('public', 'filtros_guardados', array['owner', 'nombre'], 'un nombre por persona');
select has_index('public', 'filtros_guardados', 'filtros_guardados_owner_idx', 'índice en owner');
select has_trigger('public', 'filtros_guardados', 'filtros_guardados_updated_at', 'updated_at se mueve solo');
select throws_ok(
  $$insert into public.filtros_guardados (owner, nombre) values ('d0000000-0000-4000-8000-000000000001', '   ')$$,
  '23514', null::text, 'un filtro sin nombre no entra'
);
select throws_ok(
  $$insert into public.filtros_guardados (owner, nombre, filtros) values ('d0000000-0000-4000-8000-000000000001', 'Lista', '[1,2]')$$,
  '23514', null::text, 'filtros tiene que ser un objeto'
);
select throws_ok(
  $$insert into public.filtros_guardados (owner, nombre) values ('d0000000-0000-4000-8000-000000000001', 'Micro TikTok')$$,
  '23505', null::text, 'el mismo nombre dos veces para la misma persona no entra'
);

-- =======================================================================================
-- 2. anon: nada
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.filtros_guardados', '42501', null::text, 'anon: no puede leer filtros_guardados');
select throws_ok(
  $$insert into public.filtros_guardados (nombre) values ('anon')$$,
  '42501', null::text, 'anon: no puede guardar filtros'
);
select throws_ok($$delete from public.filtros_guardados$$, '42501', null::text, 'anon: no puede borrar filtros');
reset role;

-- =======================================================================================
-- 3. Autenticado sin membresía: ve 0 filas y no escribe
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is_empty('select 1 from public.filtros_guardados', 'sin membresía: no ve filtros');
select throws_ok(
  $$insert into public.filtros_guardados (nombre) values ('sin')$$,
  '42501', null::text, 'sin membresía: no puede guardar filtros, ni a su nombre'
);
reset role;

-- =======================================================================================
-- 4. Miembro A: lee, crea, renombra, cambia y borra los suyos
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}';

select results_eq('select nombre from public.filtros_guardados', array['Micro TikTok'], 'A ve el suyo');
select lives_ok(
  $$insert into public.filtros_guardados (nombre, filtros) values ('Providencia', '{"comuna":"Providencia"}')$$,
  'A guarda un filtro sin decir de quién es'
);
select is(
  (select owner from public.filtros_guardados where nombre = 'Providencia'),
  'd0000000-0000-4000-8000-000000000001'::uuid, 'y queda a su nombre'
);
select throws_ok(
  $$insert into public.filtros_guardados (owner, nombre) values ('d0000000-0000-4000-8000-000000000002', 'Regalo')$$,
  '42501', null::text, 'A no puede guardar a nombre de B'
);
select isnt_empty(
  $$update public.filtros_guardados set nombre = 'Providencia y Ñuñoa' where nombre = 'Providencia' returning 1$$,
  'A renombra el suyo'
);
select isnt_empty(
  $$update public.filtros_guardados set filtros = '{"comuna":"Ñuñoa"}' where nombre = 'Providencia y Ñuñoa' returning 1$$,
  'A cambia los filtros del suyo'
);
select throws_ok(
  $$update public.filtros_guardados set owner = 'd0000000-0000-4000-8000-000000000002' where nombre = 'Micro TikTok'$$,
  '42501', null::text, 'A no puede pasarle su filtro a B'
);
select isnt_empty(
  $$delete from public.filtros_guardados where nombre = 'Providencia y Ñuñoa' returning 1$$,
  'A borra el suyo'
);
reset role;

-- =======================================================================================
-- 5. Miembro B: no ve, no edita ni borra los de A; el mismo nombre sí puede usarlo para el suyo
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}';

select is_empty('select 1 from public.filtros_guardados', 'B no ve los filtros de A');
select is_empty(
  $$update public.filtros_guardados set nombre = 'Mío' where nombre = 'Micro TikTok' returning 1$$,
  'B no puede renombrar el de A'
);
select is_empty($$delete from public.filtros_guardados returning 1$$, 'B no puede borrar el de A');
select lives_ok(
  $$insert into public.filtros_guardados (nombre) values ('Micro TikTok')$$,
  'B usa el mismo nombre para el suyo'
);
select results_eq('select count(*)::int from public.filtros_guardados', array[1], 'B ve solo el suyo');
reset role;

-- =======================================================================================
-- 6. Un admin tampoco ve los de otros
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"d0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select is_empty('select 1 from public.filtros_guardados', 'un admin no ve los filtros de otros');
select is_empty($$delete from public.filtros_guardados returning 1$$, 'ni los borra');
reset role;

select results_eq(
  $$select count(*)::int from public.filtros_guardados where nombre = 'Micro TikTok'$$,
  array[2], 'el de A sigue intacto y el de B existe'
);

-- =======================================================================================
-- 7. updated_at se mueve al editar
-- =======================================================================================
update public.filtros_guardados set updated_at = '2000-01-01' where owner = 'd0000000-0000-4000-8000-000000000001';
select is(
  (select updated_at > '2000-01-02' from public.filtros_guardados where owner = 'd0000000-0000-4000-8000-000000000001'),
  true, 'el trigger pone updated_at en ahora'
);

select * from finish();
rollback;
