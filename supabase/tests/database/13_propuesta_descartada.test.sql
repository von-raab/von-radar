-- S75 · Una propuesta descartada cierra su lista para el cliente (migración propuesta_descartada_cierra_lista).
--
--   * lista_publica devuelve solo {disponible: false}: ni el nombre ni los creadores de la selección. Una abierta
--     devuelve lo de siempre, con disponible: true.
--   * responder_lista y confirmar_lista lanzan 'lista_no_disponible' (P0001) y no guardan nada.
--   * Los permisos no cambian: anon y authenticated ejecutan, PUBLIC no.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e7500000-0000-4000-8000-000000000011', 'prueba75.lista@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba75.lista@vonraab.com', 'equipo');
insert into public.personas (id, usuario, usuario_norm) values ('prueba75:l1', 'sintetica_75l', 'sintetica_75l');
insert into public.propuestas (id, nombre, estado, seleccion) overriding system value values
  (990751, 'Prueba 75 enviada', 'enviada', '["prueba75:l1"]'),
  (990752, 'Prueba 75 descartada', 'enviada', '["prueba75:l1"]');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990751, 990752) and m.email like 'prueba75.lista@%' and m.user_id is not null;

set local role authenticated;
select pruebas.claims('{"sub":"e7500000-0000-4000-8000-000000000011","role":"authenticated"}');
do $$
begin
  perform set_config('prueba.abierta', public.crear_enlace_publico('lista', 990751)->>'token', true);
  perform set_config('prueba.descartada', public.crear_enlace_publico('lista', 990752)->>'token', true);
end $$;
-- el cliente alcanzó a responder antes de que el equipo la descartara
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select lives_ok($$select public.responder_lista(current_setting('prueba.descartada'), 'prueba75:l1', 'si', null)$$,
  'mientras está abierta, el cliente responde');
reset role;
update public.propuestas set estado = 'descartada' where id = 990752;

-- =======================================================================================
-- 1. lista_publica
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.lista_publica(current_setting('prueba.descartada')), '{"disponible": false}'::jsonb,
  'descartada: solo {disponible: false}, sin nombre ni creadores');
select is((public.lista_publica(current_setting('prueba.abierta'))->>'disponible')::boolean, true,
  'abierta: disponible');
select is(public.lista_publica(current_setting('prueba.abierta'))->>'nombre', 'Prueba 75 enviada',
  'abierta: con su nombre');
select is(jsonb_array_length(public.lista_publica(current_setting('prueba.abierta'))->'creadores'), 1,
  'abierta: con sus creadores');

-- =======================================================================================
-- 2. responder_lista y confirmar_lista
-- =======================================================================================
select throws_ok($$select public.responder_lista(current_setting('prueba.descartada'), 'prueba75:l1', 'no', null)$$,
  'P0001', 'lista_no_disponible', 'descartada: no se responde');
select throws_ok($$select public.confirmar_lista(current_setting('prueba.descartada'))$$,
  'P0001', 'lista_no_disponible', 'descartada: no se confirma');
select lives_ok($$select public.responder_lista(current_setting('prueba.abierta'), 'prueba75:l1', 'duda', null)$$,
  'abierta: se sigue respondiendo');
reset role;

select is((select decision from public.respuestas_cliente where propuesta_id = 990752), 'si',
  'la respuesta de antes queda como estaba');
select is((select count(*)::int from public.confirmaciones_cliente where propuesta_id = 990752), 0,
  'no queda confirmación de la descartada');
select is((select estado from public.propuestas where id = 990752), 'descartada', 'sigue descartada');

-- =======================================================================================
-- 3. Los permisos no cambian
-- =======================================================================================
select ok(has_function_privilege('anon', 'public.lista_publica(text)', 'execute'), 'anon ejecuta lista_publica');
select ok(has_function_privilege('anon', 'public.responder_lista(text, text, text, text)', 'execute'),
  'anon ejecuta responder_lista');
select ok(has_function_privilege('anon', 'public.confirmar_lista(text)', 'execute'), 'anon ejecuta confirmar_lista');
select ok(not exists (
  select 1 from pg_proc p, aclexplode(p.proacl) a
   where p.oid in ('public.lista_publica(text)'::regprocedure, 'public.responder_lista(text, text, text, text)'::regprocedure,
                   'public.confirmar_lista(text)'::regprocedure)
     and a.grantee = 0
), 'PUBLIC no ejecuta ninguna de las tres');
select is((select prosecdef from pg_proc where oid = 'public.lista_publica(text)'::regprocedure), true,
  'siguen security definer');
select ok((select bool_and(exists (select 1 from unnest(p.proconfig) c where c in ('search_path=""', 'search_path='))
                             and p.prosecdef)
             from pg_proc p
            where p.oid in ('public.lista_publica(text)'::regprocedure,
                            'public.responder_lista(text, text, text, text)'::regprocedure,
                            'public.confirmar_lista(text)'::regprocedure)),
  'las tres con search_path vacío');

select * from finish();
rollback;
