-- S48 · errores_cliente: el registro de errores de la app. Inserta cualquier miembro, a su nombre; lee solo un
-- admin; nadie edita ni borra desde el navegador; la base corta en 100 por persona y hora.
--
--   anon                    → ni la ve (sin GRANT).
--   autenticado sin miembro → no inserta, 0 filas.
--   equipo                  → inserta a su nombre; no elige user_id ni creado; no lee, no edita, no borra.
--   admin                   → inserta y lee todo; tampoco edita ni borra.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c0000000-0000-4000-8000-000000000001', 'prueba.equipo.s48@vonraab.com', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000002', 'prueba.admin.s48@vonraab.com', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000003', 'prueba.sinacceso.s48@vonraab.com', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000004', 'prueba.bucle.s48@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba.equipo.s48@vonraab.com', 'equipo'),
  ('prueba.admin.s48@vonraab.com', 'admin'),
  ('prueba.bucle.s48@vonraab.com', 'equipo');

-- ---------------------------------------------------------------------------------------
-- La estructura y las restricciones
-- ---------------------------------------------------------------------------------------
select has_table('public', 'errores_cliente', 'existe errores_cliente (S48)');
select has_index('public', 'errores_cliente', 'errores_cliente_creado_idx', 'índice en errores_cliente.creado');
select col_default_is('public', 'errores_cliente', 'user_id', 'auth.uid()', 'user_id lo pone la base');
select col_not_null('public', 'errores_cliente', 'mensaje', 'el mensaje es obligatorio');

select throws_ok(sql, '23514', null::text, 'restricción: ' || que)
from (values
  ('el mensaje no puede estar vacío', $$insert into public.errores_cliente (mensaje) values ('')$$),
  ('el mensaje tiene como máximo 500 caracteres', $$insert into public.errores_cliente (mensaje) values (repeat('x', 501))$$),
  ('el archivo tiene como máximo 200 caracteres', $$insert into public.errores_cliente (mensaje, archivo) values ('m', repeat('a', 201))$$),
  ('el navegador tiene como máximo 200 caracteres', $$insert into public.errores_cliente (mensaje, navegador) values ('m', repeat('n', 201))$$),
  ('la línea no es negativa', $$insert into public.errores_cliente (mensaje, linea) values ('m', -1)$$),
  ('la vista es un nombre corto en minúsculas', $$insert into public.errores_cliente (mensaje, vista) values ('m', 'Una vista')$$),
  ('la versión es corta y sin espacios', $$insert into public.errores_cliente (mensaje, version) values ('m', '1.0 beta')$$)
) as v(que, sql);
select lives_ok(
  $$insert into public.errores_cliente (mensaje) values (repeat('x', 500))$$,
  'un mensaje de 500 caracteres entra'
);
delete from public.errores_cliente;

-- ---------------------------------------------------------------------------------------
-- anon: sin GRANT
-- ---------------------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.errores_cliente', '42501', null::text, 'anon: no lee errores_cliente');
select throws_ok($$insert into public.errores_cliente (mensaje) values ('m')$$, '42501', null::text, 'anon: no registra errores');
reset role;

-- ---------------------------------------------------------------------------------------
-- autenticado sin membresía: no registra ni lee
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000003","role":"authenticated","email":"prueba.sinacceso.s48@vonraab.com"}';
select throws_ok($$insert into public.errores_cliente (mensaje) values ('m')$$, '42501', null::text, 'sin membresía: no registra errores');
select is_empty('select 1 from public.errores_cliente', 'sin membresía: no ve errores');
reset role;

-- ---------------------------------------------------------------------------------------
-- equipo: registra a su nombre, no lee, no edita, no borra
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.equipo.s48@vonraab.com"}';
select lives_ok(
  $$insert into public.errores_cliente (mensaje, archivo, linea, vista, version, navegador)
    values ('TypeError: x is undefined', '/assets/main.js', 12, 'busca', '1.0-b', 'Chrome/130')$$,
  'equipo: registra un error'
);
select is_empty('select 1 from public.errores_cliente', 'equipo: no lee errores (ni los suyos)');
select throws_ok(sql, '42501', null::text, 'equipo: no puede ' || que)
from (values
  ('registrar a nombre de otro', $$insert into public.errores_cliente (user_id, mensaje) values ('c0000000-0000-4000-8000-000000000002', 'm')$$),
  ('elegir la fecha', $$insert into public.errores_cliente (creado, mensaje) values (now() - interval '30 days', 'm')$$),
  ('editar errores', $$update public.errores_cliente set mensaje = 'otro'$$),
  ('borrar errores', $$delete from public.errores_cliente$$)
) as v(que, sql);
reset role;

-- ---------------------------------------------------------------------------------------
-- admin: registra y lee todo; tampoco edita ni borra
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.admin.s48@vonraab.com"}';
select lives_ok($$insert into public.errores_cliente (mensaje, vista) values ('Error: otro', 'efic')$$, 'admin: registra un error');
select results_eq(
  'select user_id::text, mensaje, vista from public.errores_cliente order by id',
  $$values ('c0000000-0000-4000-8000-000000000001'::text, 'TypeError: x is undefined'::text, 'busca'::text),
           ('c0000000-0000-4000-8000-000000000002'::text, 'Error: otro'::text, 'efic'::text)$$,
  'admin: lee los dos, cada uno a nombre de quien lo registró'
);
select ok(
  (select bool_and(creado > now() - interval '1 minute') from public.errores_cliente),
  'admin: la fecha la puso la base'
);
select throws_ok(sql, '42501', null::text, 'admin: tampoco puede ' || que)
from (values
  ('editar errores', $$update public.errores_cliente set mensaje = 'otro'$$),
  ('borrar errores', $$delete from public.errores_cliente$$)
) as v(que, sql);
reset role;

-- ---------------------------------------------------------------------------------------
-- El tope de la base: 100 por persona en la última hora
-- ---------------------------------------------------------------------------------------
insert into public.errores_cliente (user_id, mensaje)
select 'c0000000-0000-4000-8000-000000000004', 'bucle ' || g from generate_series(1, 100) g;
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000004","role":"authenticated","email":"prueba.bucle.s48@vonraab.com"}';
select throws_ok(
  $$insert into public.errores_cliente (mensaje) values ('uno más')$$,
  'P0001', null::text, 'tope: el error 101 de la hora se rechaza'
);
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.equipo.s48@vonraab.com"}';
select lives_ok($$insert into public.errores_cliente (mensaje) values ('otro miembro')$$, 'tope: es por persona, los demás siguen');
reset role;
select ok(
  not has_function_privilege('authenticated', 'private.errores_cliente_tope()', 'EXECUTE'),
  'el trigger del tope no se puede llamar desde la API'
);

select * from finish();
rollback;
