-- S83 · cambiar_personalidad_lote: poner o quitar UNA etiqueta de personalidad a muchos creadores en un paso.
--
-- Como cambiar_personalidad (bug #16), atómica sobre la lista que hay en la base y sin pisar las etiquetas que puso
-- otro miembro. Devuelve SOLO los ids que cambiaron: "Deshacer" del Radar vuelve atrás con esos, sin tocar a los que
-- ya la tenían (o no la tenían). Más de 500 ids → error VR010. EXECUTE solo para authenticated.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c8300000-0000-4000-8000-000000000001', 'prueba.ana.s83@vonraab.com', 'authenticated', 'authenticated'),
  ('c8300000-0000-4000-8000-000000000002', 'prueba.bea.s83@vonraab.com', 'authenticated', 'authenticated'),
  ('c8300000-0000-4000-8000-000000000003', 'prueba.sinacceso.s83@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba.ana.s83@vonraab.com', 'equipo'), ('prueba.bea.s83@vonraab.com', 'equipo');
insert into public.personas (id, usuario, usuario_norm, origen, personalidad) values
  ('s83:p1', 'ficticias83a', 'ficticias83a', 'import', '[]'),
  ('s83:p2', 'ficticias83b', 'ficticias83b', 'import', '["Serio"]'),
  ('s83:p3', 'ficticias83c', 'ficticias83c', 'import', '["gracioso", "Cercano"]');

select has_function('public', 'cambiar_personalidad_lote', array['text[]', 'text', 'boolean'],
  'existe cambiar_personalidad_lote(text[], text, boolean)');
select function_returns('public', 'cambiar_personalidad_lote', array['text[]', 'text', 'boolean'], 'text[]',
  'devuelve text[] (los ids que cambiaron)');

-- ---------------------------------------------------------------------------------------
-- un miembro pone y quita; vuelven solo los que cambiaron
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c8300000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.ana.s83@vonraab.com"}';
select is(
  (select array(select unnest(public.cambiar_personalidad_lote(array['s83:p1', 's83:p2', 's83:p3'], 'Gracioso', true)) order by 1)),
  array['s83:p1', 's83:p2'],
  'poner "Gracioso" a tres devuelve solo los dos que no la tenían (p3 la tiene en minúscula)'
);
reset role;
select results_eq(
  $$select id, personalidad from public.personas where id like 's83:%' order by id$$,
  $$values ('s83:p1', '["Gracioso"]'::jsonb), ('s83:p2', '["Serio", "Gracioso"]'::jsonb),
           ('s83:p3', '["gracioso", "Cercano"]'::jsonb)$$,
  'se suma al final, sin repetir y sin tocar las etiquetas que ya tenían'
);

-- otro miembro pone una mientras tanto: quitar la de Ana no la borra
set local role authenticated;
set local request.jwt.claims to '{"sub":"c8300000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.bea.s83@vonraab.com"}';
select is(public.cambiar_personalidad_lote(array['s83:p1'], 'Elegante', true), array['s83:p1'],
  'Bea pone "Elegante" a p1');
set local request.jwt.claims to '{"sub":"c8300000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.ana.s83@vonraab.com"}';
select is(
  (select array(select unnest(public.cambiar_personalidad_lote(array['s83:p1', 's83:p2', 's83:p3'], 'Gracioso', false)) order by 1)),
  array['s83:p1', 's83:p2'],
  'quitar (Deshacer de Ana) devuelve solo los que la tenían tal cual'
);
reset role;
select results_eq(
  $$select id, personalidad from public.personas where id like 's83:%' order by id$$,
  $$values ('s83:p1', '["Elegante"]'::jsonb), ('s83:p2', '["Serio"]'::jsonb),
           ('s83:p3', '["gracioso", "Cercano"]'::jsonb)$$,
  'quedan las etiquetas que puso otro miembro y las que ya estaban'
);
select is(
  (select updated_by::text from public.personas where id = 's83:p2'),
  'c8300000-0000-4000-8000-000000000001', 'la firma la pone la base (quien hizo el último cambio)'
);

set local role authenticated;
set local request.jwt.claims to '{"sub":"c8300000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.ana.s83@vonraab.com"}';
select is(public.cambiar_personalidad_lote(array['s83:p2'], 'Provocador', false), '{}'::text[],
  'quitar una que nadie tiene no cambia a nadie (lista vacía)');
select is(public.cambiar_personalidad_lote(array['s83:nadie'], 'Serio', true), '{}'::text[],
  'un creador que no existe no vuelve');
select is(public.cambiar_personalidad_lote('{}'::text[], 'Serio', true), '{}'::text[], 'sin ids, lista vacía');
select is(public.cambiar_personalidad_lote(array['s83:p1', 's83:p1'], '  Familiar ', true), array['s83:p1'],
  'un id repetido cambia una vez, y la etiqueta va sin espacios a los lados');
select throws_ok($$select public.cambiar_personalidad_lote(array['s83:p1'], '   ', true)$$, '22023', null::text,
  'una etiqueta vacía se rechaza');
select throws_ok($$select public.cambiar_personalidad_lote(array['s83:p1'], repeat('x', 31), true)$$, '22023', null::text,
  'una etiqueta de más de 30 se rechaza');
select throws_ok($$select public.cambiar_personalidad_lote(array['s83:p1'], 'Serio', null)$$, '22023', null::text,
  'sin decir si se pone o se quita, se rechaza');

-- el tope: 500 sí, 501 no
select lives_ok(
  $$select public.cambiar_personalidad_lote(array(select 's83:x' || g from generate_series(1, 500) g), 'Serio', true)$$,
  '500 ids pasan');
select throws_ok(
  $$select public.cambiar_personalidad_lote(array(select 's83:x' || g from generate_series(1, 501) g), 'Serio', true)$$,
  'VR010', 'demasiados', 'más de 500 ids: VR010 "demasiados"');
reset role;
select is((select personalidad from public.personas where id = 's83:p1'), '["Elegante", "Familiar"]'::jsonb,
  'el 500 sin creadores reales no tocó a nadie');

-- ---------------------------------------------------------------------------------------
-- sin membresía y anon
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c8300000-0000-4000-8000-000000000003","role":"authenticated","email":"prueba.sinacceso.s83@vonraab.com"}';
select is(public.cambiar_personalidad_lote(array['s83:p1', 's83:p2'], 'Serio', false), '{}'::text[],
  'sin membresía: no cambia a nadie');
reset role;
select is((select personalidad from public.personas where id = 's83:p2'), '["Serio"]'::jsonb,
  'sin membresía: la lista quedó como estaba');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok($$select public.cambiar_personalidad_lote(array['s83:p1'], 'Serio', true)$$, '42501', null::text,
  'anon: no puede llamar a cambiar_personalidad_lote');
reset role;

select ok(not has_function_privilege('anon', 'public.cambiar_personalidad_lote(text[], text, boolean)', 'execute'),
  'anon no tiene EXECUTE');
select ok(not has_function_privilege('public', 'public.cambiar_personalidad_lote(text[], text, boolean)', 'execute'),
  'PUBLIC no tiene EXECUTE');
select ok(has_function_privilege('authenticated', 'public.cambiar_personalidad_lote(text[], text, boolean)', 'execute'),
  'authenticated tiene EXECUTE');
select ok(
  (select prosecdef = false from pg_proc where oid = 'public.cambiar_personalidad_lote(text[], text, boolean)'::regprocedure),
  'es security invoker (aplica la RLS de miembros)'
);
select ok(
  (select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.cambiar_personalidad_lote(text[], text, boolean)'::regprocedure),
  'fija search_path vacío'
);

select * from finish();
rollback;
