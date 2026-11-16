-- Bug #16 · cambiar_personalidad pone o quita UNA etiqueta sobre la lista que hay en la base.
--
-- Antes el Radar mandaba la lista entera que tenía en memoria (personas no está en vivo ni tiene versión): si otro
-- miembro etiquetó al mismo creador después de esa carga, su etiqueta se borraba sin aviso. La RPC es atómica (un
-- solo UPDATE, que bajo un UPDATE concurrente vuelve a leer la fila) y devuelve la fila con la lista resultante.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1600000-0000-4000-8000-000000000001', 'prueba.ana.b16@vonraab.com', 'authenticated', 'authenticated'),
  ('c1600000-0000-4000-8000-000000000002', 'prueba.bea.b16@vonraab.com', 'authenticated', 'authenticated'),
  ('c1600000-0000-4000-8000-000000000003', 'prueba.sinacceso.b16@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba.ana.b16@vonraab.com', 'equipo'), ('prueba.bea.b16@vonraab.com', 'equipo');
insert into public.personas (id, usuario, usuario_norm, origen, personalidad) values
  ('b16:p1', 'ficticiab16', 'ficticiab16', 'import', '[]'),
  ('b16:p2', 'otrab16', 'otrab16', 'import', '["Serio", "Cercano"]');

-- ---------------------------------------------------------------------------------------
-- dos miembros etiquetan al mismo creador sin ver lo del otro
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c1600000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.bea.b16@vonraab.com"}';
select results_eq(
  $$select personalidad from public.cambiar_personalidad('b16:p1', 'Gracioso', true)$$,
  $$values ('["Gracioso"]'::jsonb)$$,
  'Bea pone "Gracioso" y recibe la lista que quedó'
);
set local request.jwt.claims to '{"sub":"c1600000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.ana.b16@vonraab.com"}';
select results_eq(
  $$select personalidad from public.cambiar_personalidad('b16:p1', 'Serio', true)$$,
  $$values ('["Gracioso", "Serio"]'::jsonb)$$,
  'Ana, que cargó antes, pone "Serio": la de Bea se conserva'
);
select results_eq(
  $$select personalidad from public.cambiar_personalidad('b16:p1', 'serio', true)$$,
  $$values ('["Gracioso", "Serio"]'::jsonb)$$,
  'poner una que ya está (sin importar mayúsculas) no la repite'
);
select results_eq(
  $$select personalidad from public.cambiar_personalidad('b16:p2', 'Serio', false)$$,
  $$values ('["Cercano"]'::jsonb)$$,
  'quitar saca solo esa'
);
set local request.jwt.claims to '{"sub":"c1600000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.bea.b16@vonraab.com"}';
select results_eq(
  $$select personalidad from public.cambiar_personalidad('b16:p2', 'Gracioso', true)$$,
  $$values ('["Cercano", "Gracioso"]'::jsonb)$$,
  'Bea pone otra mientras tanto'
);
set local request.jwt.claims to '{"sub":"c1600000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.ana.b16@vonraab.com"}';
select results_eq(
  $$select personalidad from public.cambiar_personalidad('b16:p2', 'Serio', true)$$,
  $$values ('["Cercano", "Gracioso", "Serio"]'::jsonb)$$,
  '"Deshacer" de Ana vuelve a poner solo la que quitó: la de Bea queda'
);
select results_eq(
  $$select personalidad from public.cambiar_personalidad('b16:p2', 'Provocador', false)$$,
  $$values ('["Cercano", "Gracioso", "Serio"]'::jsonb)$$,
  'quitar una que no está no cambia nada'
);
select is(
  (select updated_by::text from public.personas where id = 'b16:p2'),
  'c1600000-0000-4000-8000-000000000001', 'la firma sigue siendo de la base (quien hizo el último cambio)'
);
select throws_ok($$select * from public.cambiar_personalidad('b16:p1', '   ', true)$$, '22023', null::text,
  'una etiqueta vacía se rechaza');
select throws_ok($$select * from public.cambiar_personalidad('b16:p1', repeat('x', 31), true)$$, '22023', null::text,
  'una etiqueta de más de 30 se rechaza');
select is_empty($$select * from public.cambiar_personalidad('b16:nadie', 'Serio', true)$$,
  'un creador que no existe no devuelve nada');
reset role;

-- ---------------------------------------------------------------------------------------
-- sin membresía y anon
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c1600000-0000-4000-8000-000000000003","role":"authenticated","email":"prueba.sinacceso.b16@vonraab.com"}';
select is_empty($$select * from public.cambiar_personalidad('b16:p1', 'Elegante', true)$$, 'sin membresía: no toca nada');
reset role;
select is((select personalidad from public.personas where id = 'b16:p1'), '["Gracioso", "Serio"]'::jsonb,
  'sin membresía: la lista quedó como estaba');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok($$select * from public.cambiar_personalidad('b16:p1', 'Elegante', true)$$, '42501', null::text,
  'anon: no puede llamar a cambiar_personalidad');
reset role;

select ok(
  (select prosecdef = false from pg_proc where oid = 'public.cambiar_personalidad(text, text, boolean)'::regprocedure),
  'cambiar_personalidad es security invoker (aplica la RLS de miembros)'
);
select ok(
  (select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.cambiar_personalidad(text, text, boolean)'::regprocedure),
  'cambiar_personalidad fija search_path vacío'
);

select * from finish();
rollback;
