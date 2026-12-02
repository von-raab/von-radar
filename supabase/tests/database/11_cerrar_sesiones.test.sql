-- S65 · H-seg 1 (decisión P4): cambiar la clave de alguien cierra sus sesiones abiertas.
--   private.cerrar_sesiones(uuid)  borra las filas de auth.sessions de esa cuenta (y, en cascada, sus refresh tokens).
--                                  security definer, search_path = '', EXECUTE solo para service_role.
--   public.cerrar_sesiones(uuid)   la puerta por la Data API para la Edge Function admin-usuarios (clave secreta):
--                                  security invoker, también solo service_role. Nadie más la ejecuta.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c6500000-0000-4000-8000-000000000001', 'prueba.s65.a@vonraab.com', 'authenticated', 'authenticated'),
  ('c6500000-0000-4000-8000-000000000002', 'prueba.s65.b@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba.s65.a@vonraab.com', 'admin');
insert into auth.sessions (id, user_id) values
  ('c6500000-0000-4000-8000-0000000000a1', 'c6500000-0000-4000-8000-000000000001'),
  ('c6500000-0000-4000-8000-0000000000a2', 'c6500000-0000-4000-8000-000000000001'),
  ('c6500000-0000-4000-8000-0000000000b1', 'c6500000-0000-4000-8000-000000000002');
insert into auth.refresh_tokens (token, user_id, session_id, revoked) values
  ('prueba-s65-a1', 'c6500000-0000-4000-8000-000000000001', 'c6500000-0000-4000-8000-0000000000a1', false),
  ('prueba-s65-a2', 'c6500000-0000-4000-8000-000000000001', 'c6500000-0000-4000-8000-0000000000a2', false),
  ('prueba-s65-b1', 'c6500000-0000-4000-8000-000000000002', 'c6500000-0000-4000-8000-0000000000b1', false);

-- ---------------------------------------------------------------------------------------
-- Forma y permisos
-- ---------------------------------------------------------------------------------------
select has_function('private', 'cerrar_sesiones', array['uuid'], 'existe private.cerrar_sesiones(uuid)');
select is_definer('private', 'cerrar_sesiones', array['uuid'], 'private.cerrar_sesiones es security definer');
select ok(
  (select 'search_path=""' = any(p.proconfig) from pg_proc p where p.oid = 'private.cerrar_sesiones(uuid)'::regprocedure),
  'private.cerrar_sesiones fija search_path vacío'
);
select has_function('public', 'cerrar_sesiones', array['uuid'], 'existe public.cerrar_sesiones(uuid), la de la RPC');
select isnt_definer('public', 'cerrar_sesiones', array['uuid'], 'public.cerrar_sesiones es security invoker');

select ok(not has_function_privilege('authenticated', 'private.cerrar_sesiones(uuid)', 'EXECUTE'),
  'authenticated no ejecuta private.cerrar_sesiones');
select ok(not has_function_privilege('anon', 'private.cerrar_sesiones(uuid)', 'EXECUTE'),
  'anon no ejecuta private.cerrar_sesiones');
select ok(not has_function_privilege('authenticated', 'public.cerrar_sesiones(uuid)', 'EXECUTE'),
  'authenticated no ejecuta public.cerrar_sesiones');
select ok(not has_function_privilege('anon', 'public.cerrar_sesiones(uuid)', 'EXECUTE'),
  'anon no ejecuta public.cerrar_sesiones');
select ok(has_function_privilege('service_role', 'public.cerrar_sesiones(uuid)', 'EXECUTE')
          and has_function_privilege('service_role', 'private.cerrar_sesiones(uuid)', 'EXECUTE'),
  'service_role (la Edge Function con la clave secreta) las ejecuta');
select is_empty($$
  select 1 from pg_proc p, aclexplode(p.proacl) a
  where p.oid in ('private.cerrar_sesiones(uuid)'::regprocedure, 'public.cerrar_sesiones(uuid)'::regprocedure)
    and a.grantee = 0 and a.privilege_type = 'EXECUTE'
$$, 'PUBLIC no ejecuta ninguna de las dos');

-- ---------------------------------------------------------------------------------------
-- Un admin con sesión (authenticated) no puede cerrarle las sesiones a nadie por la API
-- ---------------------------------------------------------------------------------------
set local role authenticated;
select pruebas.claims('{"sub":"c6500000-0000-4000-8000-000000000001","role":"authenticated","session_id":"c6500000-0000-4000-8000-0000000000a1","email":"prueba.s65.a@vonraab.com"}');
select throws_ok(
  $$select public.cerrar_sesiones('c6500000-0000-4000-8000-000000000002')$$,
  '42501', null, 'authenticated (aunque sea admin): sin permiso'
);
select throws_ok(
  $$select private.cerrar_sesiones('c6500000-0000-4000-8000-000000000002')$$,
  '42501', null, 'authenticated tampoco llama a la de private'
);
reset role;

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok(
  $$select public.cerrar_sesiones('c6500000-0000-4000-8000-000000000002')$$,
  '42501', null, 'anon: sin permiso'
);
reset role;

select is((select count(*)::int from auth.sessions where user_id = 'c6500000-0000-4000-8000-000000000002'), 1,
  'nada de eso borró sesiones');

-- ---------------------------------------------------------------------------------------
-- service_role: borra todas las sesiones de esa cuenta y solo esas
-- ---------------------------------------------------------------------------------------
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
select is(public.cerrar_sesiones('c6500000-0000-4000-8000-000000000001'), 2, 'service_role: cierra las 2 sesiones de la cuenta');
select is(public.cerrar_sesiones('c6500000-0000-4000-8000-000000000001'), 0, 'otra vez: ya no queda ninguna');
reset role;

select is((select count(*)::int from auth.sessions where user_id = 'c6500000-0000-4000-8000-000000000001'), 0,
  'la cuenta quedó sin sesiones');
select is((select count(*)::int from auth.refresh_tokens where session_id in
  ('c6500000-0000-4000-8000-0000000000a1', 'c6500000-0000-4000-8000-0000000000a2')), 0,
  'y sin refresh tokens: no puede renovar el acceso');
select is((select count(*)::int from auth.sessions where user_id = 'c6500000-0000-4000-8000-000000000002'), 1,
  'la sesión de otra cuenta sigue');
select is((select count(*)::int from auth.refresh_tokens where token = 'prueba-s65-b1'), 1,
  'y su refresh token también');

select * from finish();
rollback;
