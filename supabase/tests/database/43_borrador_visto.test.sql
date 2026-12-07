-- S111 · Piezas: Deshacer sin borrar trabajo y aprobar lo que se vio (migración piezas_deshacer_y_revision;
-- docs/slices/S111-piezas-deshacer-y-revision.md, PRD v5.2 §2.2 y §5.2–§5.4).
--
--   BUG-1  quitar_piezas_creadas  el Deshacer de "Armar las piezas comprometidas" y "Agregar pieza": quita solo las
--                             que siguen como se crearon (pendientes, sin borrador, sin comentarios, sin publicación) y
--                             dice por qué se quedan las demás. Quien no ve la campaña no quita nada.
--   BUG-2  revisar_pieza      recibe el borrador_link que el cliente vio: si la pieza tiene otro, borrador_cambio y no
--                             cambia nada. La firma de cuatro argumentos ya no existe.
--   BUG-4  restaurar_piezas_plan  no devuelve una pieza si su creador ya salió de la campaña (VR015 sin_creador).
--
-- Todo sintético: C crea la campaña (equipo), X no la ve (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1110000-0000-4000-8000-00000000000c', 'prueba111.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c1110000-0000-4000-8000-00000000000f', 'prueba111.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba111.crea@vonraab.com', 'equipo', 'Crea Cientoonce'),
  ('prueba111.ajeno@vonraab.com', 'equipo', 'Ajeno Cientoonce');
update public.config_equipo set exigir_codigo_admins = false where id;

\ir _como.psql
create function pruebas.como(p_quien text) returns void language sql as $$
  select case p_quien when 'anon' then pruebas.claims('{"role":"anon"}') else pruebas.como_sub(case p_quien
    when 'C' then 'c1110000-0000-4000-8000-00000000000c' else 'c1110000-0000-4000-8000-00000000000f' end) end $$;
grant execute on function pruebas.como(text) to authenticated, anon;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert, update on pruebas.fichas to authenticated, anon;
create function pruebas.v(p_clave text) returns text language sql stable as $$
  select valor from pruebas.fichas where clave = p_clave $$;
create function pruebas.id(p_clave text) returns bigint language sql stable as $$
  select valor::bigint from pruebas.fichas where clave = p_clave $$;
create function pruebas.ids(p_clave text) returns bigint[] language sql stable as $$
  select valor::bigint[] from pruebas.fichas where clave = p_clave $$;
grant execute on function pruebas.v(text), pruebas.id(text), pruebas.ids(text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p111:p1', 'sintetica_1111', 'sintetica_1111', 'manual'),
  ('p111:p2', 'sintetica_1112', 'sintetica_1112', 'manual'),
  ('p111:p3', 'sintetica_1113', 'sintetica_1113', 'manual'),
  ('p111:p4', 'sintetica_1114', 'sintetica_1114', 'manual'),
  ('p111:p5', 'sintetica_1115', 'sintetica_1115', 'manual'),
  -- la misma persona que p4 en otra red (el Radar la funde con p4: private.familia)
  ('p111:p4b', '@Sintetica_1114', 'sintetica_1114', 'manual');

-- =======================================================================================
-- 1. Estructura y permisos
-- =======================================================================================
-- BUG-1
select has_function('public', 'quitar_piezas_creadas', array['bigint[]'], 'BUG-1: existe quitar_piezas_creadas(bigint[])');
select ok(has_function_privilege('authenticated', 'public.quitar_piezas_creadas(bigint[])', 'EXECUTE'),
  'authenticated ejecuta quitar_piezas_creadas');
select ok(not has_function_privilege('anon', 'public.quitar_piezas_creadas(bigint[])', 'EXECUTE'), 'anon no');
select ok(not has_function_privilege('authenticated', 'private.quitar_piezas_creadas(bigint[])', 'EXECUTE'),
  'la de private solo se llama por la de public');
select is_empty($$
  select p.oid::regprocedure::text from pg_proc p
   where p.oid in ('public.quitar_piezas_creadas(bigint[])'::regprocedure,
                   'private.quitar_piezas_creadas(bigint[])'::regprocedure)
     and (not p.prosecdef or not 'search_path=""' = any(p.proconfig))
$$, 'las dos quitar_piezas_creadas son security definer con search_path vacío');

-- BUG-2
select has_function('public', 'revisar_pieza', array['text', 'bigint', 'text', 'text', 'text'],
  'BUG-2: existe revisar_pieza(token, pieza, decisión, borrador, comentario)');
select hasnt_function('public', 'revisar_pieza', array['text', 'bigint', 'text', 'text'],
  'BUG-2: la firma vieja (sin el borrador visto) ya no existe');
select ok(has_function_privilege('anon', 'public.revisar_pieza(text, bigint, text, text, text)', 'EXECUTE'),
  'anon ejecuta revisar_pieza');
select ok(has_function_privilege('authenticated', 'public.revisar_pieza(text, bigint, text, text, text)', 'EXECUTE'),
  'authenticated también');
select ok(not has_function_privilege('service_role', 'public.revisar_pieza(text, bigint, text, text, text)', 'EXECUTE'),
  'service_role no (como antes: solo anon y authenticated)');
select ok((select p.prosecdef and 'search_path=""' = any(p.proconfig) from pg_proc p
            where p.oid = 'public.revisar_pieza(text, bigint, text, text, text)'::regprocedure),
  'revisar_pieza sigue security definer con search_path vacío');

-- =======================================================================================
-- 2. Las fichas: una campaña con aprobación, cinco creadores con una pieza cada uno
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre, cliente, origen, extra)
  values ('p111:camp', 'Campaña 111', 'Marca Sintética 111', 'radar', '{"aprobacion": true}');
insert into public.campana_creadores (campana_id, persona_id) values
  ('p111:camp', 'p111:p1'), ('p111:camp', 'p111:p2'), ('p111:camp', 'p111:p3'), ('p111:camp', 'p111:p4'),
  ('p111:camp', 'p111:p5');
-- "Armar las piezas comprometidas": cuatro piezas, una por creador
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden) values
  ('p111:camp', 'p111:p1', 'INSTA', 'Reel', '2027-05-10', 0),
  ('p111:camp', 'p111:p2', 'INSTA', 'Reel', '2027-05-11', 0),
  ('p111:camp', 'p111:p3', 'INSTA', 'Reel', '2027-05-12', 0),
  ('p111:camp', 'p111:p4', 'INSTA', 'Reel', '2027-05-13', 0),
  ('p111:camp', 'p111:p5', 'INSTA', 'Reel', '2027-05-14', 0);
insert into pruebas.fichas select 'p' || right(persona_id, 1), id::text from public.piezas_plan where campana_id = 'p111:camp';
insert into pruebas.fichas values ('armadas',
  array[pruebas.id('p1'), pruebas.id('p2'), pruebas.id('p3'), pruebas.id('p4')]::text);

-- =======================================================================================
-- 3. BUG-1: Deshacer "Armar" quita solo lo que sigue como se creó
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
-- p1: el cliente la aprobó
update public.piezas_plan set borrador_link = 'https://example.com/111/p1' where id = pruebas.id('p1');
select public.cambiar_estado_pieza(pruebas.id('p1'), 'por_revisar');
select public.cambiar_estado_pieza(pruebas.id('p1'), 'aprobada');
-- p2: tiene un comentario (interno, del equipo)
insert into public.pieza_comentarios (pieza_plan_id, texto, interno) values (pruebas.id('p2'), 'Ojo con el audio', true);
-- p3: llegó su publicación
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('p111:p3', 'p111:camp', 'INSTA', 'reel', '2027-05-12', 'https://example.com/111/pub-p3');
select is((select estado from public.piezas_plan where id = pruebas.id('p3')), 'publicada', 'p3 quedó publicada');

-- X no ve la campaña: no quita nada
select pruebas.como('X');
select is((select count(*)::int from public.quitar_piezas_creadas(pruebas.ids('armadas')) q where q.motivo is null), 0,
  'BUG-1: quien no ve la campaña no quita ninguna');
select pruebas.como('C');
select is((select count(*)::int from public.piezas_plan where id = any (pruebas.ids('armadas'))), 4,
  'las cuatro siguen ahí');

select results_eq(
  $$select id, motivo from public.quitar_piezas_creadas(pruebas.ids('armadas')) order by id$$,
  $$values (pruebas.id('p1'), 'revision'::text), (pruebas.id('p2'), 'comentarios'::text),
           (pruebas.id('p3'), 'publicada'::text), (pruebas.id('p4'), null::text)$$,
  'BUG-1: quita 1 (p4, como se creó) y dice que quedan 3: aprobada, con comentarios y publicada');
select set_eq($$select id from public.piezas_plan where id = any (pruebas.ids('armadas'))$$,
  $$values (pruebas.id('p1')), (pruebas.id('p2')), (pruebas.id('p3'))$$, 'las tres con trabajo siguen en la campaña');
select is((select estado from public.piezas_plan where id = pruebas.id('p1')), 'aprobada', 'p1 sigue aprobada');
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('p2')), 1,
  'p2 conserva su comentario');
select results_eq(
  $$select id, motivo from public.quitar_piezas_creadas(array[pruebas.id('p4')]) order by id$$,
  $$values (pruebas.id('p4'), 'no_esta'::text)$$, 'otra vez: la que ya no está dice no_esta');
select throws_ok($$select * from public.quitar_piezas_creadas('{}'::bigint[])$$, '22023', null::text, 'sin ids: no');

-- Una pendiente con borrador también se queda
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden)
  values ('p111:camp', 'p111:p4', 'INSTA', 'Story', '2027-05-20', 1);
insert into pruebas.fichas select 'story4', id::text from public.piezas_plan where persona_id = 'p111:p4' and formato = 'Story';
update public.piezas_plan set borrador_link = 'https://example.com/111/story4' where id = pruebas.id('story4');
select results_eq($$select motivo from public.quitar_piezas_creadas(array[pruebas.id('story4')])$$,
  $$values ('borrador'::text)$$, 'una pendiente que ya tiene borrador se queda (borrador)');
reset role;

-- =======================================================================================
-- 4. BUG-2: aprobar lo que se vio
-- =======================================================================================
update public.piezas_plan set borrador_link = 'https://example.com/111/corte-a' where id = pruebas.id('p5');
select public.cambiar_estado_pieza(pruebas.id('p5'), 'por_revisar');
insert into pruebas.fichas values ('token', public.crear_enlace_publico('revision', p_campana_id => 'p111:camp') ->> 'token');
-- el cliente abre su página y ve el corte A; mientras, el equipo pega el corte B
update public.piezas_plan set borrador_link = 'https://example.com/111/corte-b' where id = pruebas.id('p5');
reset role;

set local role anon;
select pruebas.como('anon');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('p5'), 'aprobada',
                     'https://example.com/111/corte-a')$$,
  'P0001', 'borrador_cambio', 'BUG-2: aprobar con el link de antes responde borrador_cambio');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('p5'), 'cambios',
                     'https://example.com/111/corte-a', 'Más luz')$$,
  'P0001', 'borrador_cambio', 'pedir cambios con el link de antes, tampoco');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('p5'), 'aprobada', null)$$,
  'P0001', 'borrador_cambio', 'sin decir qué link vio, tampoco');
reset role;
select results_eq(
  $$select estado, borrador_link, revisado_en is null from public.piezas_plan where id = pruebas.id('p5')$$,
  $$values ('por_revisar'::text, 'https://example.com/111/corte-b'::text, true)$$,
  'la pieza no cambió: sigue por revisar con el corte B y sin revisión');
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('p5')), 0,
  'y no quedó el comentario');
select is((select respuestas_en_minuto from public.enlaces_publicos where token_hash = private.hash_token(pruebas.v('token'))),
  0, 'ni cuenta como decisión (el error deshace el +1)');

set local role anon;
select pruebas.como('anon');
select is(public.revisar_pieza(pruebas.v('token'), pruebas.id('p5'), 'aprobada', 'https://example.com/111/corte-b') ->> 'estado',
  'aprobada', 'con el link de hoy, aprueba');
reset role;
select is((select estado from public.piezas_plan where id = pruebas.id('p5')), 'aprobada', 'y queda aprobada');

-- =======================================================================================
-- 5. BUG-4: Deshacer no devuelve una pieza si su creador salió de la campaña
-- =======================================================================================
select ok((select p.prosecdef and 'search_path=""' = any(p.proconfig) from pg_proc p
            where p.oid = 'private.restaurar_piezas_plan(bigint[])'::regprocedure),
  'restaurar_piezas_plan sigue security definer con search_path vacío');
set local role authenticated;
select pruebas.como('C');
insert into pruebas.fichas select 'papelera_story4', array_agg(q.papelera)::text
  from public.quitar_piezas_plan(array[pruebas.id('story4')]) q;
select public.quitar_de_campana('p111:camp', array['p111:p4']);
select throws_ok($$select public.restaurar_piezas_plan(pruebas.ids('papelera_story4'))$$,
  'VR015', 'sin_creador', 'BUG-4: el creador ya no está en la campaña: VR015 sin_creador');
select is((select count(*)::int from public.piezas_plan where id = pruebas.id('story4')), 0, 'y la pieza no vuelve');
-- Si vuelve a la campaña, aunque sea con otra de sus filas (la misma persona en otra red), la pieza sí vuelve
insert into public.campana_creadores (campana_id, persona_id) values ('p111:camp', 'p111:p4b');
select is((select count(*)::int from jsonb_array_elements(public.restaurar_piezas_plan(pruebas.ids('papelera_story4')))), 1,
  'con el creador de vuelta (cualquiera de sus ids), Deshacer la devuelve');
reset role;

select * from finish();
rollback;
