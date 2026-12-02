-- S77 · Renovar un enlace en el mismo enlace (migración renovar_enlace).
--
--   * renovar_enlace(id, dias) corre expira_en del enlace a now() + dias (máximo 90, y nunca más allá de los 366
--     días de la vigencia de la tabla): el token sigue sirviendo y las respuestas y la confirmación del cliente,
--     que son por enlace, se conservan. Antes "Renovar" creaba otro enlace y revocaba el viejo: el cliente perdía lo
--     que había respondido.
--   * Solo quien lo creó o un admin (como revocar); solo lista y reporte (el formulario vence con la campaña); un
--     enlace desactivado no se renueva. anon no la ejecuta.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e7700000-0000-4000-8000-000000000011', 'prueba77.ren.a@vonraab.com', 'authenticated', 'authenticated'),
  ('e7700000-0000-4000-8000-000000000012', 'prueba77.ren.b@vonraab.com', 'authenticated', 'authenticated'),
  ('e7700000-0000-4000-8000-000000000013', 'prueba77.ren.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('e7700000-0000-4000-8000-000000000014', 'prueba77.ren.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba77.ren.a@vonraab.com', 'equipo'),
  ('prueba77.ren.b@vonraab.com', 'equipo'),
  ('prueba77.ren.admin@vonraab.com', 'admin');
insert into public.personas (id, usuario, usuario_norm) values ('prueba77r:p1', 'sintetica_77r', 'sintetica_77r');
insert into public.propuestas (id, nombre, estado, seleccion) overriding system value values
  (990775, 'Prueba 77 renovar', 'enviada', '["prueba77r:p1"]');
insert into public.campanas (id, nombre, tipo, origen) values ('prueba77r:camp', 'Campaña 77 renovar', 'campana', 'radar');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba77r:%' and m.email like 'prueba77.ren.%' and m.user_id is not null;
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990775) and m.email like 'prueba77.ren.%' and m.user_id is not null;

-- =======================================================================================
-- 1. Permisos y forma
-- =======================================================================================
select has_function('public', 'renovar_enlace', array['bigint', 'integer'], 'existe renovar_enlace(bigint, integer)');
select is_definer('public', 'renovar_enlace', array['bigint', 'integer'], 'renovar_enlace es security definer');
select ok(
  (select p.proconfig && array['search_path=""', 'search_path='] from pg_proc p
    where p.oid = 'public.renovar_enlace(bigint, integer)'::regprocedure),
  'renovar_enlace fija search_path vacío'
);
select ok(has_function_privilege('authenticated', 'public.renovar_enlace(bigint, integer)', 'EXECUTE'),
  'authenticated ejecuta renovar_enlace');
select ok(not has_function_privilege('anon', 'public.renovar_enlace(bigint, integer)', 'EXECUTE'),
  'anon no ejecuta renovar_enlace');
select ok(not has_function_privilege('public', 'public.renovar_enlace(bigint, integer)', 'EXECUTE'),
  'public no ejecuta renovar_enlace');

-- =======================================================================================
-- 2. El creador renueva: misma fila, mismo token, respuestas conservadas
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000011","role":"authenticated"}';
do $$
declare r jsonb;
begin
  r := public.crear_enlace_publico('lista', 990775, p_expira_en => now() + interval '2 days');
  perform set_config('prueba.lista', r->>'token', true);
  perform set_config('prueba.lista_id', r->>'id', true);
  r := public.crear_enlace_publico('reporte', p_campana_id => 'prueba77r:camp', p_expira_en => now() + interval '2 days');
  perform set_config('prueba.reporte_id', r->>'id', true);
  r := public.crear_enlace_publico('formulario', p_campana_id => 'prueba77r:camp', p_persona_id => 'prueba77r:p1',
    p_expira_en => now() + interval '2 days', p_max_usos => 3);
  perform set_config('prueba.form_id', r->>'id', true);
end $$;
reset role;

-- el cliente ya respondió por ese enlace
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select lives_ok($$select public.responder_lista(current_setting('prueba.lista'), 'prueba77r:p1', 'si', 'me gusta')$$,
  'el cliente responde por el enlace');
reset role;

set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000011","role":"authenticated"}';
select is(
  public.renovar_enlace(current_setting('prueba.lista_id')::bigint, 30),
  jsonb_build_object('id', current_setting('prueba.lista_id')::bigint, 'expira_en', now() + interval '30 days'),
  'el creador renueva a 30 días y la RPC devuelve {id, expira_en}'
);
reset role;
select is(
  (select expira_en from public.enlaces_publicos where id = current_setting('prueba.lista_id')::bigint),
  now() + interval '30 days', 'expira_en queda a 30 días'
);
select is(
  (select count(*) from public.enlaces_publicos where propuesta_id = 990775),
  1::bigint, 'no se creó otro enlace'
);
select is(
  (select revocado_en from public.enlaces_publicos where id = current_setting('prueba.lista_id')::bigint),
  null::timestamptz, 'el enlace sigue activo'
);
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(
  public.enlace_publico_estado(current_setting('prueba.lista'), 'lista')->>'valido', 'true',
  'el mismo token sigue abriendo'
);
select is(
  (select x->>'decision' from jsonb_array_elements(public.lista_publica(current_setting('prueba.lista'))->'creadores') x),
  'si', 'el cliente sigue viendo su respuesta'
);
reset role;

-- =======================================================================================
-- 3. Topes: 90 días y los 366 de la vigencia del enlace
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000011","role":"authenticated"}';
select is(
  (public.renovar_enlace(current_setting('prueba.lista_id')::bigint, 200)->>'expira_en')::timestamptz,
  now() + interval '90 days', 'más de 90 días queda en 90'
);
select throws_ok(
  $$select public.renovar_enlace(current_setting('prueba.lista_id')::bigint, 0)$$,
  '22023', null::text, '0 días no se acepta'
);
select throws_ok(
  $$select public.renovar_enlace(current_setting('prueba.lista_id')::bigint, null)$$,
  '22023', null::text, 'sin días no se acepta'
);
reset role;
-- un enlace creado hace 300 días: la vigencia de la tabla (366 días desde created_at) manda
update public.enlaces_publicos set created_at = now() - interval '300 days', expira_en = now() + interval '2 days'
 where id = current_setting('prueba.reporte_id')::bigint;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000011","role":"authenticated"}';
select is(
  (public.renovar_enlace(current_setting('prueba.reporte_id')::bigint, 90)->>'expira_en')::timestamptz,
  now() + interval '66 days', 'un enlace viejo no pasa de los 366 días desde que se creó'
);
reset role;
update public.enlaces_publicos set created_at = now() - interval '366 days', expira_en = now()
 where id = current_setting('prueba.reporte_id')::bigint;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000011","role":"authenticated"}';
select throws_ok(
  $$select public.renovar_enlace(current_setting('prueba.reporte_id')::bigint, 7)$$,
  '22023', null::text, 'un enlace que ya cumplió los 366 días no se renueva: hay que crear otro'
);
reset role;

-- =======================================================================================
-- 4. Quién: otro equipo no; un admin sí; anon y quien no es miembro, no
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000012","role":"authenticated"}';
select throws_ok(
  $$select public.renovar_enlace(current_setting('prueba.lista_id')::bigint, 7)$$,
  '42501', null::text, 'otro miembro equipo no renueva el enlace que no creó'
);
reset role;
select is(
  (select expira_en from public.enlaces_publicos where id = current_setting('prueba.lista_id')::bigint),
  now() + interval '90 days', 'y la fecha no cambió'
);
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000013","role":"authenticated"}';
select is(
  (public.renovar_enlace(current_setting('prueba.lista_id')::bigint, 7)->>'expira_en')::timestamptz,
  now() + interval '7 days', 'un admin renueva el de otro'
);
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000014","role":"authenticated"}';
select throws_ok(
  $$select public.renovar_enlace(current_setting('prueba.lista_id')::bigint, 7)$$,
  '42501', null::text, 'quien no es miembro no renueva'
);
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok(
  $$select public.renovar_enlace(current_setting('prueba.lista_id')::bigint, 7)$$,
  '42501', null::text, 'anon no renueva'
);
reset role;

-- =======================================================================================
-- 5. Qué: ni el formulario, ni un enlace desactivado, ni uno que no existe
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000011","role":"authenticated"}';
select throws_ok(
  $$select public.renovar_enlace(current_setting('prueba.form_id')::bigint, 7)$$,
  '22023', null::text, 'el formulario no se renueva: vence con la campaña'
);
select throws_ok(
  $$select public.renovar_enlace(-1, 7)$$,
  'P0002', null::text, 'un enlace que no existe'
);
reset role;
select is(
  (select expira_en from public.enlaces_publicos where id = current_setting('prueba.form_id')::bigint),
  now() + interval '2 days', 'la fecha del formulario no cambió'
);
update public.enlaces_publicos set revocado_en = now() where id = current_setting('prueba.lista_id')::bigint;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000011","role":"authenticated"}';
select throws_ok(
  $$select public.renovar_enlace(current_setting('prueba.lista_id')::bigint, 7)$$,
  '22023', null::text, 'un enlace desactivado no se renueva'
);
reset role;

select * from finish();
rollback;
