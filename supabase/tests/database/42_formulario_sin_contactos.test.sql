-- S110 · El formulario no copia a contactos (SB-06; docs/PRD-v5-2.md §2.1, decisión del dueño del 2026-12-01).
--
--   * enviar_formulario con "Sí", teléfono y dirección guarda la respuesta en respuestas_formulario y no crea ni
--     cambia filas de contactos: ni la del creador que no tenía contacto, ni la de uno que lo tenía a medias. Lo que
--     el equipo usa para despachar a esa campaña se lee de la respuesta ("Descargar envíos").
--   * Lo ya copiado no se toca: un contacto con teléfono y dirección sigue igual después de otro envío.
--   * Las respuestas no se borran nunca: authenticated no tiene DELETE sobre respuestas_formulario, no hay política
--     de borrar y ningún job de pg_cron la nombra.
--   * Misma firma, mismos permisos (anon, authenticated y service_role ejecutan; nadie más).
--
-- Todo sintético, con sus propios usuarios: no depende del seed. Solo conteos y valores inventados.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e1100000-0000-4000-8000-000000000001', 'prueba110.a@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba110.a@vonraab.com', 'equipo');
insert into public.campanas (id, nombre, cliente, desde, hasta, origen, extra) values
  ('prueba110:camp', 'Campaña 110', 'Marca Sintética', '2026-11-01', '2026-12-20', 'radar', '{}');
insert into public.personas (id, usuario, usuario_norm) values
  ('prueba110:sin', 'sintetica_110a', 'sintetica_110a'),
  ('prueba110:medio', 'sintetica_110b', 'sintetica_110b'),
  ('prueba110:lleno', 'sintetica_110c', 'sintetica_110c');
insert into public.campana_creadores (campana_id, persona_id, extra) values
  ('prueba110:camp', 'prueba110:sin', '{"estado":"invitado"}'),
  ('prueba110:camp', 'prueba110:medio', '{"estado":"invitado"}'),
  ('prueba110:camp', 'prueba110:lleno', '{"estado":"invitado"}');
-- uno con el contacto a medias (sin dirección) y otro con todo, como lo dejó el formulario antes de S110
insert into public.contactos (persona_id, telefono) values ('prueba110:medio', '+56 9 5555 1100');
insert into public.contactos (persona_id, telefono, direccion) values
  ('prueba110:lleno', '+56 9 5555 1101', 'Calle Copiada 1, Providencia, Metropolitana de Santiago');
insert into public.responsables (campana_id, user_id)
  select 'prueba110:camp', m.user_id from public.miembros m where m.email = 'prueba110.a@vonraab.com' and m.user_id is not null;

set local role authenticated;
select pruebas.claims('{"sub":"e1100000-0000-4000-8000-000000000001","role":"authenticated"}');
do $$
begin
  perform set_config('prueba.sin', public.crear_enlace_publico('formulario', p_campana_id => 'prueba110:camp', p_persona_id => 'prueba110:sin')->>'token', true);
  perform set_config('prueba.medio', public.crear_enlace_publico('formulario', p_campana_id => 'prueba110:camp', p_persona_id => 'prueba110:medio')->>'token', true);
  perform set_config('prueba.lleno', public.crear_enlace_publico('formulario', p_campana_id => 'prueba110:camp', p_persona_id => 'prueba110:lleno')->>'token', true);
end $$;
reset role;

-- La foto de contactos antes de los envíos: todas las filas, con sus valores (de esta prueba y del resto de la base).
create temp table antes on commit drop as
  select persona_id, rut, telefono, direccion, email, tarifa, extra from public.contactos;

-- =======================================================================================
-- 1. Tres envíos con "Sí", teléfono y dirección
-- =======================================================================================
create temp table envio (d jsonb) on commit drop;
insert into envio values ('{"nombre":"Persona Cientodiez","region":"13","comuna":"13123","calle":"Calle Ficticia",
  "numero":"110","depto":"Depto 1","telefono":"9 5555 0110","consiente":true}');
grant select on envio to anon;

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.enviar_formulario(current_setting('prueba.sin'), true, (select d from envio)),
  '{"ok":true}'::jsonb, 'sin contacto: recibido');
select is(public.enviar_formulario(current_setting('prueba.medio'), true, (select d from envio)),
  '{"ok":true}'::jsonb, 'con el contacto a medias: recibido');
select is(public.enviar_formulario(current_setting('prueba.lleno'), true, (select d from envio)),
  '{"ok":true}'::jsonb, 'con el contacto lleno: recibido');
reset role;

-- =======================================================================================
-- 2. contactos: las mismas filas y los mismos valores
-- =======================================================================================
select is((select count(*)::int from public.contactos), (select count(*)::int from antes),
  'contactos tiene las mismas filas que antes (SB-06: 0 nuevas)');
select is_empty($$select 1 from public.contactos where persona_id = 'prueba110:sin'$$,
  'el creador sin contacto sigue sin fila en contactos');
select set_eq($$select persona_id, rut, telefono, direccion, email, tarifa, extra from public.contactos$$,
  $$select persona_id, rut, telefono, direccion, email, tarifa, extra from antes$$,
  'ninguna fila de contactos cambió (SB-06: 0 cambiadas; la dirección vacía no se completa)');
select results_eq(
  $$select telefono, direccion from public.contactos where persona_id = 'prueba110:lleno'$$,
  $$values ('+56 9 5555 1101'::text, 'Calle Copiada 1, Providencia, Metropolitana de Santiago'::text)$$,
  'lo ya copiado no se toca');

-- =======================================================================================
-- 3. La respuesta sí queda, con lo que se usa para despachar a esta campaña
-- =======================================================================================
select is((select count(*)::int from public.respuestas_formulario where campana_id = 'prueba110:camp' and acepta), 3,
  'las tres respuestas quedan en respuestas_formulario');
select results_eq(
  $$select distinct telefono, direccion, numero, depto, comuna, region from public.respuestas_formulario
     where campana_id = 'prueba110:camp'$$,
  $$values ('+56 9 5555 0110'::text, 'Calle Ficticia'::text, '110'::text, 'Depto 1'::text, 'Providencia'::text,
    'Metropolitana de Santiago'::text)$$,
  'con el teléfono y la dirección de la respuesta');
select is((select count(*)::int from public.campana_creadores where campana_id = 'prueba110:camp' and extra->>'estado' = 'acepto'), 3,
  'los tres pasan a acepto, como antes');

-- =======================================================================================
-- 4. Las respuestas no se borran: sin DELETE, sin política de borrar y sin job
-- =======================================================================================
select ok(not has_table_privilege('authenticated', 'public.respuestas_formulario', 'DELETE'),
  'authenticated no tiene DELETE sobre respuestas_formulario');
select ok(not has_table_privilege('anon', 'public.respuestas_formulario', 'DELETE'), 'anon tampoco');
select is_empty($$select 1 from pg_policies where schemaname = 'public' and tablename = 'respuestas_formulario'
  and cmd in ('DELETE', 'ALL')$$, 'ninguna política de borrar en respuestas_formulario');
select is_empty($$select 1 from cron.job where command ilike '%respuestas_formulario%'$$,
  'ningún job de pg_cron nombra respuestas_formulario');
select ok(obj_description('public.respuestas_formulario'::regclass, 'pg_class') ~ 'no se borran',
  'el comentario de la tabla dice que no se borran');

-- =======================================================================================
-- 5. La misma firma y los mismos permisos
-- =======================================================================================
select function_returns('public', 'enviar_formulario', array['text', 'boolean', 'jsonb'], 'jsonb',
  'enviar_formulario(text, boolean, jsonb) devuelve jsonb');
select is_definer('public', 'enviar_formulario', array['text', 'boolean', 'jsonb'], 'sigue security definer');
select ok(has_function_privilege('anon', 'public.enviar_formulario(text, boolean, jsonb)', 'EXECUTE'), 'anon la ejecuta');
select ok(has_function_privilege('authenticated', 'public.enviar_formulario(text, boolean, jsonb)', 'EXECUTE'),
  'authenticated la ejecuta');
select is_empty($$select 1 from information_schema.routine_privileges
  where routine_schema = 'public' and routine_name = 'enviar_formulario' and privilege_type = 'EXECUTE'
    and grantee not in ('anon', 'authenticated', 'service_role', 'postgres')$$,
  'nadie más la ejecuta (ni PUBLIC)');
select is((select proconfig from pg_proc where oid = 'public.enviar_formulario(text, boolean, jsonb)'::regprocedure),
  array['search_path=""'], 'con search_path vacío');
select ok(obj_description('public.enviar_formulario(text, boolean, jsonb)'::regprocedure, 'pg_proc') ~ 'no copia a contactos',
  'el comentario de la función dice que no copia a contactos');

select * from finish();
rollback;
