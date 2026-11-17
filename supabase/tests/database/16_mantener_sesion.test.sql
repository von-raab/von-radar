-- S82 · "Mantener mi sesión iniciada".
--   config_equipo.sesion_dias          días que dura la sesión de quien entra con la casilla marcada (30; entre 1 y 90).
--                                      La edita solo un admin (Ajustes → Seguridad), como las otras dos de seguridad.
--   private.limpiar_sesiones_viejas()  borra de auth.sessions las sesiones sin uso hace más de 30 días (o más de
--                                      sesion_dias, si el equipo eligió más de 30) y devuelve cuántas. security
--                                      definer, search_path = '', EXECUTE solo para service_role. La corre pg_cron.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c8200000-0000-4000-8000-000000000001', 'prueba.admin.s82@vonraab.com', 'authenticated', 'authenticated'),
  ('c8200000-0000-4000-8000-000000000002', 'prueba.equipo.s82@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba.admin.s82@vonraab.com', 'admin'), ('prueba.equipo.s82@vonraab.com', 'equipo');

-- ---------------------------------------------------------------------------------------
-- config_equipo.sesion_dias
-- ---------------------------------------------------------------------------------------
select has_column('public', 'config_equipo', 'sesion_dias', 'config_equipo tiene sesion_dias');
select col_type_is('public', 'config_equipo', 'sesion_dias', 'integer', 'sesion_dias es un entero');
select col_not_null('public', 'config_equipo', 'sesion_dias', 'sesion_dias no es null');
select col_default_is('public', 'config_equipo', 'sesion_dias', '30', 'por defecto, 30 días');
select is((select c.sesion_dias from public.config_equipo c where c.id), 30, 'la fila del equipo queda en 30 días');

select throws_ok($$update public.config_equipo set sesion_dias = 0 where id$$, '23514', null::text, '0 días: no');
select throws_ok($$update public.config_equipo set sesion_dias = 91 where id$$, '23514', null::text, '91 días: no');
select lives_ok($$update public.config_equipo set sesion_dias = 1 where id$$, '1 día: sí');
select lives_ok($$update public.config_equipo set sesion_dias = 90 where id$$, '90 días: sí');
update public.config_equipo set sesion_dias = 30 where id;

select ok(has_column_privilege('authenticated', 'public.config_equipo', 'sesion_dias', 'UPDATE'),
  'authenticated puede intentar cambiar sesion_dias (la RLS decide: solo admin)');
select ok(not has_column_privilege('anon', 'public.config_equipo', 'sesion_dias', 'UPDATE'), 'anon no');

-- La RLS: un equipo la lee (la app la necesita al entrar) y no la cambia; un admin sí. Sin exigencia de código.
update public.config_equipo set exigir_codigo_admins = false where id;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c8200000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);
select is((select c.sesion_dias from public.config_equipo c where c.id), 30, 'un equipo lee sesion_dias');
select is_empty($$update public.config_equipo set sesion_dias = 60 where id returning 1$$, 'un equipo no cambia sesion_dias');
select set_config('request.jwt.claims',
  '{"sub":"c8200000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);
select isnt_empty($$update public.config_equipo set sesion_dias = 60 where id returning 1$$, 'un admin cambia sesion_dias');
reset role;
select set_config('request.jwt.claims', '', true);
update public.config_equipo set sesion_dias = 30 where id;

-- ---------------------------------------------------------------------------------------
-- private.limpiar_sesiones_viejas(): forma y permisos
-- ---------------------------------------------------------------------------------------
select has_function('private', 'limpiar_sesiones_viejas', array[]::text[], 'existe private.limpiar_sesiones_viejas()');
select function_returns('private', 'limpiar_sesiones_viejas', array[]::text[], 'integer', 'devuelve cuántas borró');
select is_definer('private', 'limpiar_sesiones_viejas', array[]::text[], 'es security definer (borra en auth.sessions)');
select ok(
  (select 'search_path=""' = any(p.proconfig) from pg_proc p where p.oid = 'private.limpiar_sesiones_viejas()'::regprocedure),
  'fija search_path vacío'
);
select ok(not has_function_privilege('anon', 'private.limpiar_sesiones_viejas()', 'EXECUTE'), 'anon no la ejecuta');
select ok(not has_function_privilege('authenticated', 'private.limpiar_sesiones_viejas()', 'EXECUTE'),
  'authenticated no la ejecuta');
select ok(has_function_privilege('service_role', 'private.limpiar_sesiones_viejas()', 'EXECUTE'), 'service_role sí');
select is_empty($$
  select 1 from pg_proc p, aclexplode(p.proacl) a
  where p.oid = 'private.limpiar_sesiones_viejas()'::regprocedure and a.grantee = 0
$$, 'PUBLIC no tiene EXECUTE');
select is_empty($$
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'limpiar_sesiones_viejas'
$$, 'no hay puerta por la Data API: no existe en public');

-- ---------------------------------------------------------------------------------------
-- Qué borra. refreshed_at es `timestamp` sin zona (UTC), como en Auth; lo demás, timestamptz.
-- ---------------------------------------------------------------------------------------
insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at) values
  -- sin uso hace 31 días (nunca renovó): se borra
  ('c8200000-0000-4000-8000-0000000000a1', 'c8200000-0000-4000-8000-000000000001',
   now() - interval '31 days', now() - interval '31 days', null),
  -- creada hace 200 días pero renovada ayer (alguien que la usa todos los días): queda
  ('c8200000-0000-4000-8000-0000000000a2', 'c8200000-0000-4000-8000-000000000001',
   now() - interval '200 days', now() - interval '200 days', (now() - interval '1 day') at time zone 'utc'),
  -- renovada por última vez hace 40 días: se borra
  ('c8200000-0000-4000-8000-0000000000a3', 'c8200000-0000-4000-8000-000000000002',
   now() - interval '90 days', now() - interval '90 days', (now() - interval '40 days') at time zone 'utc'),
  -- sin uso hace 29 días: queda
  ('c8200000-0000-4000-8000-0000000000a4', 'c8200000-0000-4000-8000-000000000002',
   now() - interval '29 days', now() - interval '29 days', null),
  -- recién creada: queda
  ('c8200000-0000-4000-8000-0000000000a5', 'c8200000-0000-4000-8000-000000000002', now(), now(), null),
  -- sin ninguna fecha (no debería existir): no se toca
  ('c8200000-0000-4000-8000-0000000000a6', 'c8200000-0000-4000-8000-000000000002', null, null, null);
insert into auth.refresh_tokens (token, user_id, session_id, revoked) values
  ('prueba-s82-a1', 'c8200000-0000-4000-8000-000000000001', 'c8200000-0000-4000-8000-0000000000a1', false),
  ('prueba-s82-a2', 'c8200000-0000-4000-8000-000000000001', 'c8200000-0000-4000-8000-0000000000a2', false);

select is((select private.limpiar_sesiones_viejas()), 2, 'borra las dos sesiones sin uso hace más de 30 días');
select results_eq(
  $$select right(s.id::text, 2) from auth.sessions s where s.id::text like 'c8200000-%' order by 1$$,
  $$values ('a2'), ('a4'), ('a5'), ('a6')$$,
  'quedan la renovada ayer, la de 29 días, la nueva y la sin fechas'
);
select results_eq(
  $$select token::text from auth.refresh_tokens where token like 'prueba-s82-%'$$,
  $$values ('prueba-s82-a2')$$,
  'los refresh tokens de las borradas se van con ellas'
);
select is((select private.limpiar_sesiones_viejas()), 0, 'correrla de nuevo no borra nada');

-- Si el equipo mantiene las sesiones más de 30 días, la limpieza espera esos días (no corta una sesión mantenida).
update public.config_equipo set sesion_dias = 90 where id;
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('c8200000-0000-4000-8000-0000000000b1', 'c8200000-0000-4000-8000-000000000001', now() - interval '60 days', now() - interval '60 days'),
  ('c8200000-0000-4000-8000-0000000000b2', 'c8200000-0000-4000-8000-000000000001', now() - interval '91 days', now() - interval '91 days');
select is((select private.limpiar_sesiones_viejas()), 1, 'con 90 días, borra solo la de 91');
select ok(exists (select 1 from auth.sessions s where s.id = 'c8200000-0000-4000-8000-0000000000b1'), 'la de 60 días queda');
-- Con menos de 30 días en la configuración, la limpieza sigue en 30: lo demás lo corta la app en cada aparato.
update public.config_equipo set sesion_dias = 7 where id;
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('c8200000-0000-4000-8000-0000000000b3', 'c8200000-0000-4000-8000-000000000001', now() - interval '10 days', now() - interval '10 days');
select is((select private.limpiar_sesiones_viejas()), 1, 'con 7 días, borra la de 60 (más de 30) y deja la de 10');
select ok(exists (select 1 from auth.sessions s where s.id = 'c8200000-0000-4000-8000-0000000000b3'), 'la de 10 días queda');

-- ---------------------------------------------------------------------------------------
-- pg_cron la corre cada día. Sin pg_cron en el Postgres (la base local de scripts/base-local.sh), y solo ahí, que
-- esté instalada queda en skip; el job se revisa igual, en el cron.job de mentira de supabase/tests/imitacion.sql.
-- ---------------------------------------------------------------------------------------
select case when exists (select 1 from pg_available_extensions where name = 'pg_cron')
  then has_extension('pg_cron', 'pg_cron está instalada')
  else skip('pg_cron no está disponible en este Postgres (base local de scripts/base-local.sh)', 1)
end;
select results_eq(
  $$select schedule, command from cron.job where jobname = 'limpiar-sesiones-viejas'$$,
  $$values ('40 3 * * *'::text, 'select private.limpiar_sesiones_viejas()'::text)$$,
  'la limpieza de sesiones está programada cada día a las 03:40 UTC'
);

select * from finish();
rollback;
