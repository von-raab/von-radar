-- S88 · Mi día: las propuestas enviadas que esperan al cliente (migración esperando_cliente).
--
--   esperando_cliente()   por cada propuesta en 'enviada' que la persona ve (RLS de S81): propuesta_id, enviada_en (el
--                         created_at más viejo de sus enlaces de lista activos: sin revocar, sin vencer y con usos),
--                         ultima_respuesta (la más nueva de respuestas_cliente de sus enlaces de lista, desde el
--                         pulido v5 también los revocados o vencidos) y confirmada (alguno de esos enlaces tiene su
--                         confirmación). Sin enlaces activos, enviada_en en null.
--                         Security invoker: la RLS de propuestas, enlaces_publicos y respuestas_cliente decide.
--
-- Todo sintético: A admin, E dueña (equipo), R responsable de una propuesta ajena (equipo), X ajeno (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c8800000-0000-4000-8000-00000000000a', 'prueba88.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c8800000-0000-4000-8000-00000000000e', 'prueba88.duena@vonraab.com', 'authenticated', 'authenticated'),
  ('c8800000-0000-4000-8000-00000000000b', 'prueba88.resp@vonraab.com', 'authenticated', 'authenticated'),
  ('c8800000-0000-4000-8000-00000000000f', 'prueba88.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba88.admin@vonraab.com', 'admin', 'Admin Ochentaiocho'),
  ('prueba88.duena@vonraab.com', 'equipo', 'Duena Ochentaiocho'),
  ('prueba88.resp@vonraab.com', 'equipo', 'Resp Ochentaiocho'),
  ('prueba88.ajeno@vonraab.com', 'equipo', 'Ajeno Ochentaiocho');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c8800000-0000-4000-8000-00000000000a' when 'E' then 'c8800000-0000-4000-8000-00000000000e'
                 when 'R' then 'c8800000-0000-4000-8000-00000000000b' else 'c8800000-0000-4000-8000-00000000000f' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p88:p1', 'sintetica_881', 'sintetica_881', 'manual'),
  ('p88:p2', 'sintetica_882', 'sintetica_882', 'manual');

-- E arma sus propuestas (queda como dueña) y crea los enlaces de lista
set local role authenticated;
select pruebas.como('E');
insert into public.propuestas (id, nombre, estado, seleccion) overriding system value values
  (880001, 'Espera sin respuesta', 'enviada', '["p88:p1"]'),
  (880002, 'Con respuesta', 'enviada', '["p88:p1"]'),
  (880003, 'Solo enlaces que ya no sirven', 'enviada', '["p88:p1"]'),
  (880004, 'Borrador', 'borrador', '["p88:p1"]'),
  (880006, 'Confirmada por un enlace', 'enviada', '["p88:p1"]');
do $$
begin
  perform set_config('p88.e1a', (public.crear_enlace_publico('lista', 880001)->>'id'), true);
  perform set_config('p88.e1b', (public.crear_enlace_publico('lista', 880001)->>'id'), true);
  perform set_config('p88.e1rev', (public.crear_enlace_publico('lista', 880001)->>'id'), true);
  perform set_config('p88.e2', (public.crear_enlace_publico('lista', 880002)->>'id'), true);
  perform set_config('p88.e3rev', (public.crear_enlace_publico('lista', 880003)->>'id'), true);
  perform set_config('p88.e3venc', (public.crear_enlace_publico('lista', 880003)->>'id'), true);
  perform set_config('p88.e4', (public.crear_enlace_publico('lista', 880004)->>'id'), true);
  perform set_config('p88.e6', (public.crear_enlace_publico('lista', 880006)->>'id'), true);
end $$;
-- X arma una propuesta suya; R queda a cargo
select pruebas.como('X');
insert into public.propuestas (id, nombre, estado, seleccion) overriding system value values
  (880005, 'De otra persona', 'enviada', '["p88:p2"]');
insert into public.responsables (propuesta_id, user_id) values (880005, 'c8800000-0000-4000-8000-00000000000b');
do $$ begin perform set_config('p88.e5', (public.crear_enlace_publico('lista', 880005)->>'id'), true); end $$;
reset role;

-- Las fechas, como postgres: el revocado era el más viejo (no cuenta), el vencido también
update public.enlaces_publicos set created_at = now() - interval '9 days', revocado_en = now() - interval '1 day'
 where id = current_setting('p88.e1rev')::bigint;
update public.enlaces_publicos set created_at = now() - interval '5 days' where id = current_setting('p88.e1a')::bigint;
update public.enlaces_publicos set created_at = now() - interval '2 days' where id = current_setting('p88.e1b')::bigint;
update public.enlaces_publicos set created_at = now() - interval '4 days' where id = current_setting('p88.e2')::bigint;
update public.enlaces_publicos set revocado_en = now() where id = current_setting('p88.e3rev')::bigint;
update public.enlaces_publicos set created_at = now() - interval '40 days', expira_en = now() - interval '10 days'
 where id = current_setting('p88.e3venc')::bigint;
-- una respuesta en 880002 (hace 1 día) y una en el enlace revocado de 880001 (desde el pulido v5, cuenta)
insert into public.respuestas_cliente (enlace_id, propuesta_id, persona_id, decision, created_at, updated_at) values
  (current_setting('p88.e2')::bigint, 880002, 'p88:p1', 'si', now() - interval '1 day', now() - interval '1 day'),
  (current_setting('p88.e1rev')::bigint, 880001, 'p88:p1', 'no', now() - interval '3 days', now() - interval '3 days');
-- 880006: su enlace tiene confirmación (la propuesta sigue 'enviada', como si la hubieran vuelto a enviar)
insert into public.confirmaciones_cliente (enlace_id, propuesta_id) values (current_setting('p88.e6')::bigint, 880006);

-- =======================================================================================
-- 1. La función: existe, es security invoker, solo la ejecuta authenticated
-- =======================================================================================
select has_function('public', 'esperando_cliente', array[]::text[], 'existe esperando_cliente()');
select isnt_definer('public', 'esperando_cliente', array[]::text[], 'esperando_cliente es security invoker');
select ok(has_function_privilege('authenticated', 'public.esperando_cliente()', 'EXECUTE'), 'authenticated la ejecuta');
select ok(not has_function_privilege('anon', 'public.esperando_cliente()', 'EXECUTE'), 'anon no la ejecuta');
select is_empty($$
  select 1 from pg_proc p, aclexplode(p.proacl) a
   where p.oid = 'public.esperando_cliente()'::regprocedure and a.grantee = 0
$$, 'PUBLIC no la ejecuta');
select is(
  (select pg_get_function_result('public.esperando_cliente()'::regprocedure)),
  'TABLE(propuesta_id bigint, enviada_en timestamp with time zone, ultima_respuesta timestamp with time zone, confirmada boolean)',
  'columnas: propuesta_id, enviada_en, ultima_respuesta, confirmada');

-- =======================================================================================
-- 2. La dueña: lo suyo en 'enviada', con los enlaces activos
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
select is(
  (select array_agg(propuesta_id order by propuesta_id) from public.esperando_cliente() where propuesta_id between 880001 and 880006),
  array[880001, 880002, 880003, 880006]::bigint[], 'E: sus propuestas enviadas (no el borrador ni la ajena)');
select ok(
  (select enviada_en between now() - interval '5 days 1 minute' and now() - interval '4 days 23 hours'
     from public.esperando_cliente() where propuesta_id = 880001),
  '880001: enviada_en es el enlace activo más viejo (el revocado, de hace 9 días, no cuenta)');
-- pulido v5: lo que el cliente respondió cuenta aunque el enlace se haya revocado después
select ok(
  (select ultima_respuesta between now() - interval '3 days 1 minute' and now() - interval '2 days 23 hours'
     from public.esperando_cliente() where propuesta_id = 880001),
  '880001: la respuesta en el enlace revocado cuenta (pulido v5)');
select is((select confirmada from public.esperando_cliente() where propuesta_id = 880001), false, '880001: sin confirmar');
select ok(
  (select ultima_respuesta between now() - interval '1 day 1 minute' and now() - interval '23 hours'
     from public.esperando_cliente() where propuesta_id = 880002),
  '880002: la última respuesta del cliente');
select is((select enviada_en from public.esperando_cliente() where propuesta_id = 880003), null,
  '880003: con su enlace revocado y el otro vencido, no hay enviada_en');
select is((select confirmada from public.esperando_cliente() where propuesta_id = 880003), false,
  '880003: sin enlaces activos, sin confirmar');
select is((select confirmada from public.esperando_cliente() where propuesta_id = 880006), true, '880006: confirmada');

-- un enlace agotado tampoco cuenta
reset role;
update public.enlaces_publicos set max_usos = 1, usos = 1 where id = current_setting('p88.e2')::bigint;
set local role authenticated;
select pruebas.como('E');
select is((select enviada_en from public.esperando_cliente() where propuesta_id = 880002), null,
  '880002: con su único enlace sin usos, ya no hay enviada_en');
select isnt((select ultima_respuesta from public.esperando_cliente() where propuesta_id = 880002), null,
  '880002: pero su respuesta sigue contando (pulido v5)');

-- =======================================================================================
-- 3. RLS de S81: R ve la propuesta que tiene a cargo; X solo la suya; el admin todas
-- =======================================================================================
select pruebas.como('R');
select is(
  (select array_agg(propuesta_id order by propuesta_id) from public.esperando_cliente() where propuesta_id between 880001 and 880006),
  array[880005]::bigint[], 'R: solo la que tiene a cargo');
select pruebas.como('X');
select is(
  (select array_agg(propuesta_id order by propuesta_id) from public.esperando_cliente() where propuesta_id between 880001 and 880006),
  array[880005]::bigint[], 'X: solo la suya');
select pruebas.como('A');
select is(
  (select array_agg(propuesta_id order by propuesta_id) from public.esperando_cliente() where propuesta_id between 880001 and 880006),
  array[880001, 880002, 880003, 880005, 880006]::bigint[], 'el admin: todas las enviadas');
reset role;

-- sin membresía, nada
insert into auth.users (id, email, aud, role) values
  ('c8800000-0000-4000-8000-000000000009', 'prueba88.nadie@example.com', 'authenticated', 'authenticated');
set local role authenticated;
set local request.jwt.claims to '{"sub":"c8800000-0000-4000-8000-000000000009","role":"authenticated","aal":"aal1"}';
select is_empty($$ select 1 from public.esperando_cliente() where propuesta_id between 880001 and 880006 $$,
  'quien no es del equipo no ve ninguna');
reset role;

select * from finish();
rollback;
