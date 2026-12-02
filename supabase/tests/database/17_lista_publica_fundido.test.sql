-- lista_publica junta a una persona fundida en un solo creador, como el Radar (bug #4 de la revisión del 2026-11-16;
-- migración lista_publica_fundidos).
--
-- La misma persona puede tener una fila por red: dos `personas` con el mismo usuario normalizado. El Radar las funde
-- (fundirPersonas, src/calculo/personas.js) y muestra un creador con los seguidores sumados, el tramo de esa suma, el
-- ER ponderado por seguidores (de las medidas) y las redes de las dos. La lista para el cliente leía una sola fila
-- (personas where id = <id elegido>) y su cuenta con más seguidores: el cliente veía otro creador. Ahora agrupa con
-- el mismo criterio que reporte_publico desde S63 (private.clave_usuario).
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e8400000-0000-4000-8000-000000000001', 'prueba84.lista@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba84.lista@vonraab.com', 'equipo');

insert into public.personas (id, usuario, usuario_norm, seg, er, tramo, extra) values
  -- ana: TikTok (la base: medida y con más seguidores) e Instagram, en dos filas
  ('prueba84:ana_tt', 'Sint84_Ana', 'sint84_ana', 900000, 0.08, 'Macro', '{}'),
  ('prueba84:ana_ig', '@sint84_ana', 'sint84_ana', 150000, 0.04, 'Macro', '{}'),
  -- bea: una medida (Instagram) y una ficha de scouting con más seguidores (YouTube): manda la medida
  ('prueba84:bea_ig', 'Sint84_Bea', 'sint84_bea', 20000, 0.05, 'Micro', '{}'),
  ('prueba84:bea_yt', 'sint84_bea', 'sint84_bea', 50000, 0.20, 'Micro', '{"sc": 1}'),
  -- otro: sin fundir, como siempre
  ('prueba84:otro', 'sint84_otro', 'sint84_otro', 800, 0.05, 'Nano', '{}');
insert into public.cuentas (persona_id, red, usuario, usuario_norm, seg, er, audiencia) values
  ('prueba84:ana_tt', 'TIK_TOK', 'sint84_ana', 'sint84_ana', 900000, 0.08, '{}'),
  ('prueba84:ana_ig', 'INSTA', 'sint84_ana', 'sint84_ana', 150000, 0.04,
   '{"edades":[0.05,0.20,0.45,0.20,0.10],"paises":[["Chile",0.81]],"muj":0.62}'),
  ('prueba84:bea_ig', 'INSTA', 'sint84_bea', 'sint84_bea', 20000, 0.05, '{}'),
  ('prueba84:bea_yt', 'YOUTUBE', 'sint84_bea', 'sint84_bea', 50000, 0.20, '{}'),
  ('prueba84:otro', 'INSTA', 'sint84_otro', 'sint84_otro', 800, 0.05, '{}');

insert into public.propuestas (id, nombre, estado, brief, seleccion) overriding system value values
  -- la selección del Radar lleva el id de la persona fundida (el de su base)
  (990841, 'Prueba 84 base', 'enviada', '{"porque":{"prueba84:ana_tt":"Su audiencia calza."}}',
   '["prueba84:ana_tt","prueba84:bea_ig","prueba84:otro"]'),
  -- una selección vieja con el id de la otra fila de ana, y una con los dos ids de ana
  (990842, 'Prueba 84 otra fila', 'enviada', '{}', '["prueba84:ana_ig"]'),
  (990843, 'Prueba 84 dos filas', 'enviada', '{}', '["prueba84:ana_ig","prueba84:otro","prueba84:ana_tt"]');
-- mejoras (lista-publica-fecha-chile): creadas de noche en Chile, cuando en UTC ya es el día siguiente. 01:30 UTC del
-- 17-11 son las 22:30 del 16-11 en Santiago (verano, UTC-3); 23:30 UTC del 15-06 son las 19:30 del 15-06 (invierno,
-- UTC-4) y 00:30 UTC del 16-06 son las 20:30 del 15-06.
insert into public.propuestas (id, nombre, estado, brief, seleccion, created_at) overriding system value values
  (990844, 'Prueba 84 de noche', 'enviada', '{}', '["prueba84:otro"]', '2026-11-17 01:30+00'),
  (990845, 'Prueba 84 de invierno', 'enviada', '{}', '["prueba84:otro"]', '2026-06-16 00:30+00');

-- S81: el equipo de esta prueba queda a cargo de sus propuestas (quién ve qué: 16_responsables.test.sql)
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990841, 990842, 990843, 990844, 990845) and m.email like 'prueba84.lista@%' and m.user_id is not null;

set local role authenticated;
select pruebas.claims('{"sub":"e8400000-0000-4000-8000-000000000001","role":"authenticated"}');
do $$
begin
  perform set_config('prueba.base', public.crear_enlace_publico('lista', 990841)->>'token', true);
  perform set_config('prueba.otra', public.crear_enlace_publico('lista', 990842)->>'token', true);
  perform set_config('prueba.dos', public.crear_enlace_publico('lista', 990843)->>'token', true);
  perform set_config('prueba.noche', public.crear_enlace_publico('lista', 990844)->>'token', true);
  perform set_config('prueba.invierno', public.crear_enlace_publico('lista', 990845)->>'token', true);
end $$;
reset role;

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select lives_ok($$select public.responder_lista(current_setting('prueba.base'), 'prueba84:ana_tt', 'si', 'Nos gusta')$$,
  'el cliente responde por el creador fundido con el id de la selección');
do $$
begin
  perform set_config('prueba.l1', public.lista_publica(current_setting('prueba.base'))::text, true);
  perform set_config('prueba.l2', public.lista_publica(current_setting('prueba.otra'))::text, true);
  perform set_config('prueba.l3', public.lista_publica(current_setting('prueba.dos'))::text, true);
end $$;
reset role;

-- =======================================================================================
-- 1. El fundido: un creador con lo mismo que muestra el Radar
-- =======================================================================================
select is(jsonb_array_length(current_setting('prueba.l1')::jsonb -> 'creadores'), 3, 'tres creadores, uno por persona');
select is(
  (current_setting('prueba.l1')::jsonb -> 'creadores' -> 0) - 'er',
  '{"id": "prueba84:ana_tt", "usuario": "Sint84_Ana", "red": "TIK_TOK", "redes": ["TIK_TOK", "INSTA"],
    "seguidores": 1050000, "tramo": "Celebrity",
    "audiencia": {"mujeres": 0.62, "pais": "Chile", "pais_pct": 0.81, "edad": "25-34"},
    "porque": "Su audiencia calza.", "decision": "si", "comentario": "Nos gusta"}'::jsonb,
  'ana: el usuario de la base, seguidores sumados, tramo de la suma, las dos redes (la de la base primero), la audiencia de la cuenta que la tiene, y su porqué y su respuesta');
select is(round((current_setting('prueba.l1')::jsonb -> 'creadores' -> 0 ->> 'er')::numeric, 6), round(78000 / 1050000.0, 6),
  'ana: ER ponderado por seguidores (0,08 × 900 mil + 0,04 × 150 mil) / 1,05 M');

select is(
  (current_setting('prueba.l1')::jsonb -> 'creadores' -> 1) - 'audiencia' - 'porque' - 'decision' - 'comentario',
  '{"id": "prueba84:bea_ig", "usuario": "Sint84_Bea", "red": "INSTA", "redes": ["INSTA", "YOUTUBE"],
    "seguidores": 70000, "tramo": "Micro", "er": 0.05}'::jsonb,
  'bea: con una ficha de scouting, la base es la medida (su red va primero) y el ER sale solo de la medida; los seguidores suman las dos cuentas');

select is(
  (current_setting('prueba.l1')::jsonb -> 'creadores' -> 2) - 'audiencia' - 'porque' - 'decision' - 'comentario',
  '{"id": "prueba84:otro", "usuario": "sint84_otro", "red": "INSTA", "redes": ["INSTA"], "seguidores": 800,
    "tramo": "Nano", "er": 0.05}'::jsonb,
  'quien no está fundido queda como antes (más la lista de redes)');

-- =======================================================================================
-- 2. La selección con otro id de la misma persona
-- =======================================================================================
select is(
  (current_setting('prueba.l2')::jsonb -> 'creadores' -> 0) - 'er' - 'porque' - 'decision' - 'comentario',
  (current_setting('prueba.l1')::jsonb -> 'creadores' -> 0) - 'er' - 'porque' - 'decision' - 'comentario' - 'id'
    || '{"id": "prueba84:ana_ig"}'::jsonb,
  'con el id de la otra fila: las mismas cifras, con el id de la selección (con él responde el cliente)');
select is(
  (select array(select x ->> 'id' from jsonb_array_elements(current_setting('prueba.l3')::jsonb -> 'creadores') x)),
  array['prueba84:ana_ig', 'prueba84:otro'],
  'con los dos ids de la misma persona: un solo creador (el primero de la selección), en el orden de la selección');
select is(
  (current_setting('prueba.l3')::jsonb -> 'creadores' -> 0 ->> 'seguidores')::int, 1050000,
  'y con las cifras de la persona fundida');

-- =======================================================================================
-- 3. La fecha de la propuesta es la de Chile, sea cual sea la zona de la sesión (Supabase corre en UTC)
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
set local timezone to 'UTC';
select is(public.lista_publica(current_setting('prueba.noche')) ->> 'fecha', '2026-11-16',
  'creada a las 22:30 de Chile (01:30 UTC del día siguiente): la fecha es la de Chile');
select is(public.lista_publica(current_setting('prueba.invierno')) ->> 'fecha', '2026-06-15',
  'en invierno (UTC-4) también: 20:30 de Chile es el mismo día');
set local timezone to 'Asia/Tokyo';
select is(public.lista_publica(current_setting('prueba.noche')) ->> 'fecha', '2026-11-16',
  'no depende de la zona de la sesión');
reset role;
select is(current_setting('prueba.l1')::jsonb ->> 'fecha',
  (select (created_at at time zone 'America/Santiago')::date::text from public.propuestas where id = 990841),
  'una creada ahora: su día en Chile');

-- =======================================================================================
-- 4. Lo demás no cambia
-- =======================================================================================
select ok(current_setting('prueba.l1') !~ 'prueba84:ana_ig', 'la otra fila de ana no aparece en la lista de la base');
select is_definer('public', 'lista_publica', array['text'], 'sigue siendo security definer');
select is((select proconfig from pg_proc where oid = 'public.lista_publica(text)'::regprocedure),
  array['search_path=""'], 'con search_path vacío');
select ok(has_function_privilege('anon', 'public.lista_publica(text)', 'EXECUTE'), 'anon la ejecuta');
select ok(has_function_privilege('authenticated', 'public.lista_publica(text)', 'EXECUTE'), 'authenticated la ejecuta');
select is_empty($$
  select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = 'public.lista_publica(text)'::regprocedure and a.grantee = 0
$$, 'PUBLIC no');

select * from finish();
rollback;
