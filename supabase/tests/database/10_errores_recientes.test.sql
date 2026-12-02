-- S69 · errores_cliente sin crecer para siempre y con alguien que la mire:
--   public.errores_recientes()       cuántos errores llegaron en las últimas 24 h. Solo un número (ni mensajes ni
--                                    usuarios), para cualquier miembro: la vigía diaria entra como `equipo` y avisa
--                                    si pasan de 20.
--   private.limpiar_errores_cliente() borra los de más de 90 días; la corre pg_cron cada día.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c6900000-0000-4000-8000-000000000001', 'prueba.equipo.s69@vonraab.com', 'authenticated', 'authenticated'),
  ('c6900000-0000-4000-8000-000000000002', 'prueba.sinacceso.s69@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba.equipo.s69@vonraab.com', 'equipo');

-- ---------------------------------------------------------------------------------------
-- errores_recientes(): solo conteos, solo miembros
-- ---------------------------------------------------------------------------------------
select has_function('public', 'errores_recientes', array[]::text[], 'existe public.errores_recientes()');
select function_returns('public', 'errores_recientes', array[]::text[], 'integer', 'devuelve solo un número');
select ok(not has_function_privilege('anon', 'public.errores_recientes()', 'EXECUTE'), 'anon no la ejecuta');
select ok(has_function_privilege('authenticated', 'public.errores_recientes()', 'EXECUTE'), 'authenticated la ejecuta');

create temp table antes as select count(*)::int as n from public.errores_cliente where creado > now() - interval '24 hours';
grant select on antes to authenticated;
insert into public.errores_cliente (user_id, mensaje, creado)
select 'c6900000-0000-4000-8000-000000000001', 'reciente ' || g, now() - (g || ' hours')::interval
from generate_series(1, 23) g;
insert into public.errores_cliente (user_id, mensaje, creado)
select 'c6900000-0000-4000-8000-000000000001', 'viejo ' || g, now() - interval '25 hours' - (g || ' days')::interval
from generate_series(1, 5) g;

set local role authenticated;
set local request.jwt.claims to '{"sub":"c6900000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.equipo.s69@vonraab.com"}';
select is_empty('select 1 from public.errores_cliente', 'equipo: sigue sin leer la tabla');
select is(public.errores_recientes(), (select n + 23 from antes), 'equipo: cuenta solo los de las últimas 24 h');
reset role;

set local role authenticated;
set local request.jwt.claims to '{"sub":"c6900000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.sinacceso.s69@vonraab.com"}';
select throws_ok('select public.errores_recientes()', '42501', null::text, 'sin membresía: no cuenta nada');
reset role;

-- ---------------------------------------------------------------------------------------
-- La limpieza: más de 90 días se borra, el resto queda
-- ---------------------------------------------------------------------------------------
insert into public.errores_cliente (user_id, mensaje, creado) values
  ('c6900000-0000-4000-8000-000000000001', 'de hace 91 días', now() - interval '91 days'),
  ('c6900000-0000-4000-8000-000000000001', 'de hace 200 días', now() - interval '200 days'),
  ('c6900000-0000-4000-8000-000000000001', 'de hace 89 días', now() - interval '89 days');
select has_function('private', 'limpiar_errores_cliente', array[]::text[], 'existe private.limpiar_errores_cliente()');
select ok(
  not has_function_privilege('authenticated', 'private.limpiar_errores_cliente()', 'EXECUTE')
  and not has_function_privilege('anon', 'private.limpiar_errores_cliente()', 'EXECUTE'),
  'la limpieza no se llama desde la API'
);
select cmp_ok(private.limpiar_errores_cliente(), '>=', 2, 'la limpieza borra los de más de 90 días');
select is_empty(
  $$select 1 from public.errores_cliente where creado < now() - interval '90 days'$$,
  'no queda ninguno de más de 90 días'
);
select ok(
  exists (select 1 from public.errores_cliente where mensaje = 'de hace 89 días')
  and (select count(*) from public.errores_cliente where mensaje like 'reciente %') = 23,
  'los de menos de 90 días quedan'
);

-- ---------------------------------------------------------------------------------------
-- pg_cron la corre cada día. Sin pg_cron en el Postgres (la base local de scripts/base-local.sh), y solo ahí, que
-- esté instalada queda en skip; el job se revisa igual, en el cron.job de mentira de supabase/tests/imitacion.sql.
-- ---------------------------------------------------------------------------------------
select case when exists (select 1 from pg_available_extensions where name = 'pg_cron')
  then has_extension('pg_cron', 'pg_cron está instalada')
  else skip('pg_cron no está disponible en este Postgres (base local de scripts/base-local.sh)', 1)
end;
select results_eq(
  $$select schedule, command from cron.job where jobname = 'limpiar-errores-cliente'$$,
  $$values ('30 3 * * *'::text, 'select private.limpiar_errores_cliente()'::text)$$,
  'la limpieza está programada cada día a las 03:30 UTC'
);

select * from finish();
rollback;
