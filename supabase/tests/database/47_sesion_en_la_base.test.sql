-- S118 · La sesión vive en la base: cerrada o vieja, no lee.
--   private.es_miembro() exige, además de la fila en miembros (y aal2 a quien tiene código, S76), que la sesión del JWT
--   (`session_id`) siga en auth.sessions, sea de ese usuario, no haya pasado su not_after y no tenga más de sesion_dias
--   días (Ajustes → Seguridad, 30 por defecto) desde que se creó. Cerrar una sesión corta al tiro, con el mismo JWT.
--
-- Todo sintético: E equipo, O otra persona del equipo, A admin con código activo.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1180000-0000-4000-8000-00000000000e', 'prueba118.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c1180000-0000-4000-8000-00000000000f', 'prueba118.otra@vonraab.com', 'authenticated', 'authenticated'),
  ('c1180000-0000-4000-8000-00000000000a', 'prueba118.admin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba118.equipo@vonraab.com', 'equipo'),
  ('prueba118.otra@vonraab.com', 'equipo'),
  ('prueba118.admin@vonraab.com', 'admin');
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values
  ('c1180000-0000-4000-8000-0000000000fa', 'c1180000-0000-4000-8000-00000000000a', 'prueba', 'totp', 'verified', now(), now());
insert into auth.sessions (id, user_id, created_at, updated_at, not_after) values
  ('c1180000-0000-4000-8000-0000000000e1', 'c1180000-0000-4000-8000-00000000000e', now(), now(), null),
  ('c1180000-0000-4000-8000-0000000000e2', 'c1180000-0000-4000-8000-00000000000e',
   now() - interval '31 days', now() - interval '31 days', null),
  ('c1180000-0000-4000-8000-0000000000e3', 'c1180000-0000-4000-8000-00000000000e',
   now(), now(), now() - interval '1 minute'),
  ('c1180000-0000-4000-8000-0000000000f1', 'c1180000-0000-4000-8000-00000000000f', now(), now(), null),
  ('c1180000-0000-4000-8000-0000000000a1', 'c1180000-0000-4000-8000-00000000000a', now(), now(), null);
insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p118:p1', 'sintetica_1181', 'sintetica_1181', 'manual');
update public.config_equipo set sesion_dias = 30 where id;

-- Entrar como E (o quien sea) con esa sesión; p_sesion tal cual en el JWT.
create function pruebas.como(p_sub text, p_sesion text, p_aal text default 'aal1') returns text language sql as $$
  select pruebas.claims(json_build_object('sub', p_sub, 'role', 'authenticated', 'aal', p_aal,
    'session_id', p_sesion)::text) $$;
grant execute on function pruebas.como(text, text, text) to authenticated;
create function pruebas.lee() returns integer language sql as $$
  select count(*)::int from public.personas where id = 'p118:p1' $$;
grant execute on function pruebas.lee() to authenticated;

-- =======================================================================================
-- 1. Forma: la misma de siempre
-- =======================================================================================
select is_definer('private', 'es_miembro', array[]::text[], 'es_miembro sigue siendo security definer');
select ok((select 'search_path=""' = any(p.proconfig) from pg_proc p where p.oid = 'private.es_miembro()'::regprocedure),
  'es_miembro fija search_path vacío');
select ok(has_function_privilege('authenticated', 'private.es_miembro()', 'EXECUTE'), 'authenticated la ejecuta');
select ok(not has_function_privilege('anon', 'private.es_miembro()', 'EXECUTE'), 'anon no');

-- =======================================================================================
-- 2. Con su sesión lee; con la de otro, una vieja o una vencida, no
-- =======================================================================================
set local role authenticated;
select pruebas.como('c1180000-0000-4000-8000-00000000000e', 'c1180000-0000-4000-8000-0000000000e1');
select is(private.es_miembro(), true, 'con su sesión: es_miembro() es true');
select is(pruebas.lee(), 1, 'con su sesión: lee personas');
select is(private.rol_actual(), 'equipo', 'con su sesión: rol_actual() es equipo');

select pruebas.como('c1180000-0000-4000-8000-00000000000e', 'c1180000-0000-4000-8000-0000000000f1');
select is(private.es_miembro(), false, 'con la sesión de otro usuario: no es miembro');
select is(pruebas.lee(), 0, 'con la sesión de otro usuario: 0 filas');

select pruebas.como('c1180000-0000-4000-8000-00000000000e', 'c1180000-0000-4000-8000-0000000000e2');
select is(pruebas.lee(), 0, 'sesión creada hace sesion_dias + 1 días: 0 filas');
select is(private.rol_actual(), null::text, 'sesión vieja: rol_actual() es null');
reset role;
update public.config_equipo set sesion_dias = 90 where id;
set local role authenticated;
select is(pruebas.lee(), 1, 'con sesion_dias = 90, la misma sesión lee');
reset role;
update public.config_equipo set sesion_dias = 30 where id;
set local role authenticated;

select pruebas.como('c1180000-0000-4000-8000-00000000000e', 'c1180000-0000-4000-8000-0000000000e3');
select is(pruebas.lee(), 0, 'not_after vencido: 0 filas');

-- =======================================================================================
-- 3. Un JWT sin session_id, vacío o que no es uuid: 0 filas y sin error
-- =======================================================================================
select set_config('request.jwt.claims',
  '{"sub":"c1180000-0000-4000-8000-00000000000e","role":"authenticated","aal":"aal1"}', true);
select is(private.es_miembro(), false, 'sin session_id: no es miembro');
select is(pruebas.lee(), 0, 'sin session_id: 0 filas');
select pruebas.como('c1180000-0000-4000-8000-00000000000e', '');
select lives_ok($$select pruebas.lee()$$, 'session_id vacío: sin error');
select is(pruebas.lee(), 0, 'session_id vacío: 0 filas');
select pruebas.como('c1180000-0000-4000-8000-00000000000e', 'no-es-un-uuid');
select lives_ok($$select pruebas.lee()$$, 'session_id que no es uuid: sin error');
select is(pruebas.lee(), 0, 'session_id que no es uuid: 0 filas');

-- =======================================================================================
-- 4. Un admin con código sigue necesitando aal2 (S76), ahora además con su sesión
-- =======================================================================================
select pruebas.como('c1180000-0000-4000-8000-00000000000a', 'c1180000-0000-4000-8000-0000000000a1', 'aal1');
select is(private.es_miembro(), false, 'admin con código, aal1: no es miembro');
select pruebas.como('c1180000-0000-4000-8000-00000000000a', 'c1180000-0000-4000-8000-0000000000a1', 'aal2');
select is(private.es_miembro(), true, 'admin con código, aal2 y su sesión: es miembro');
select pruebas.como('c1180000-0000-4000-8000-00000000000a', 'c1180000-0000-4000-8000-0000000000e1', 'aal2');
select is(private.es_miembro(), false, 'admin con aal2 pero la sesión de otro: no es miembro');

-- =======================================================================================
-- 5. Cerrar la sesión corta al tiro, con el mismo JWT
-- =======================================================================================
select pruebas.como('c1180000-0000-4000-8000-00000000000e', 'c1180000-0000-4000-8000-0000000000e1');
select is(pruebas.lee(), 1, 'antes de cerrar: lee');
reset role;
select is(private.cerrar_sesiones('c1180000-0000-4000-8000-00000000000e'), 3, 'cerrar_sesiones borra sus 3 sesiones');
set local role authenticated;
select is(private.es_miembro(), false, 'cerrada: el mismo JWT ya no es miembro');
select is(pruebas.lee(), 0, 'cerrada: el mismo JWT lee 0 filas, sin esperar que venza');
reset role;

select * from finish();
rollback;
