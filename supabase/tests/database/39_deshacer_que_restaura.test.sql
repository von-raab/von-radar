-- S103 · Deshacer que restaura (migración deshacer_que_restaura; docs/historia/slices/S103-deshacer-que-restaura.md).
--
--   C1  la papelera     quitar una pieza comprometida (quitar_piezas_plan) o a un creador con sus piezas
--                       (quitar_de_campana) guarda la fila entera y sus comentarios en private.piezas_quitadas; Deshacer
--                       (restaurar_piezas_plan) la devuelve con el mismo id, estado, borrador, revisión, extra y
--                       comentarios, sin marcar sin_aprobar. Solo quien la quitó, dentro de 24 h (VR015 con el motivo).
--                       pg_cron limpia lo de más de 7 días.
--   C2  el vínculo      una publicación se vincula primero con la pieza aprobada (después, por revisar) y recién
--                       después por cercanía de fecha.
--   C4  el borrador     cambiar el link de una pieza aprobada la vuelve a Por revisar.
--   C5  los avisos      deshacer "Asignar a…" no avisa al de antes y se lleva el aviso sin leer del que lo recibió.
--
-- Todo sintético: C crea la campaña (equipo), X ajeno (equipo), R y S, responsables (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1030000-0000-4000-8000-00000000000c', 'prueba103.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c1030000-0000-4000-8000-00000000000f', 'prueba103.ajeno@vonraab.com', 'authenticated', 'authenticated'),
  ('c1030000-0000-4000-8000-000000000001', 'prueba103.erre@vonraab.com', 'authenticated', 'authenticated'),
  ('c1030000-0000-4000-8000-000000000002', 'prueba103.ese@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba103.crea@vonraab.com', 'equipo', 'Crea Cientotres'),
  ('prueba103.ajeno@vonraab.com', 'equipo', 'Ajeno Cientotres'),
  ('prueba103.erre@vonraab.com', 'equipo', 'Erre Cientotres'),
  ('prueba103.ese@vonraab.com', 'equipo', 'Ese Cientotres');
update public.config_equipo set exigir_codigo_admins = false where id;

\ir _como.psql
create function pruebas.uid(p_quien text) returns uuid language sql immutable as $$
  select (case p_quien when 'C' then 'c1030000-0000-4000-8000-00000000000c' when 'X' then 'c1030000-0000-4000-8000-00000000000f'
    when 'R' then 'c1030000-0000-4000-8000-000000000001' else 'c1030000-0000-4000-8000-000000000002' end)::uuid $$;
create function pruebas.como(p_quien text) returns void language sql as $$
  select pruebas.como_sub(pruebas.uid(p_quien)::text) $$;
grant execute on function pruebas.uid(text), pruebas.como(text) to authenticated, anon;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert, update on pruebas.fichas to authenticated, anon;
create function pruebas.id(p_clave text) returns bigint language sql stable as $$
  select valor::bigint from pruebas.fichas where clave = p_clave $$;
create function pruebas.ids(p_clave text) returns bigint[] language sql stable as $$
  select valor::bigint[] from pruebas.fichas where clave = p_clave $$;
grant execute on function pruebas.id(text), pruebas.ids(text) to authenticated, anon;
-- Cómo está una pieza y sus comentarios, sin lo que firma la base al volver a escribirla (quién y cuándo la tocó).
create function pruebas.foto(p_id bigint) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'pieza', (select to_jsonb(pp) - 'updated_at' - 'updated_by' - 'created_by' from public.piezas_plan pp where pp.id = p_id),
    'comentarios', coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from public.pieza_comentarios c
                              where c.pieza_plan_id = p_id), '[]'::jsonb)) $$;
grant execute on function pruebas.foto(bigint) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p103:p1', 'sintetica_1031', 'sintetica_1031', 'manual'),
  ('p103:p2', 'sintetica_1032', 'sintetica_1032', 'manual'),
  ('p103:p3', 'sintetica_1033', 'sintetica_1033', 'manual'),
  ('p103:p4', 'sintetica_1034', 'sintetica_1034', 'manual');

-- =======================================================================================
-- 1. Estructura y permisos
-- =======================================================================================
select has_table('private', 'piezas_quitadas', 'existe la papelera private.piezas_quitadas');
select col_is_pk('private', 'piezas_quitadas', 'id', 'la papelera tiene id');
select ok((select a.attidentity = 'a' from pg_attribute a
            where a.attrelid = 'private.piezas_quitadas'::regclass and a.attname = 'id'), 'su id es identity');
select has_index('private', 'piezas_quitadas', 'piezas_quitadas_quien_cuando_idx', 'índice (quien, cuando)');
select ok(not has_table_privilege('authenticated', 'private.piezas_quitadas', 'SELECT, INSERT, UPDATE, DELETE'),
  'authenticated no lee ni escribe la papelera');
select ok(not has_table_privilege('anon', 'private.piezas_quitadas', 'SELECT, INSERT, UPDATE, DELETE'),
  'anon tampoco');
select ok((select c.relrowsecurity from pg_class c where c.oid = 'private.piezas_quitadas'::regclass),
  'la papelera tiene RLS (sin políticas: nadie de afuera)');

select ok(has_function_privilege('authenticated', 'public.quitar_piezas_plan(bigint[])', 'EXECUTE'),
  'authenticated ejecuta quitar_piezas_plan');
select ok(not has_function_privilege('anon', 'public.quitar_piezas_plan(bigint[])', 'EXECUTE'), 'anon no');
select ok(not (select p.prosecdef from pg_proc p where p.oid = 'public.quitar_piezas_plan(bigint[])'::regprocedure),
  'quitar_piezas_plan es security invoker (la RLS de borrar de quien llama)');
select ok(has_function_privilege('authenticated', 'public.restaurar_piezas_plan(bigint[])', 'EXECUTE'),
  'authenticated ejecuta restaurar_piezas_plan');
select ok(not has_function_privilege('anon', 'public.restaurar_piezas_plan(bigint[])', 'EXECUTE'), 'anon no');
select ok(not has_function_privilege('authenticated', 'private.restaurar_piezas_plan(bigint[])', 'EXECUTE'),
  'la de private solo se llama por la de public');
select is_empty($$
  select p.oid::regprocedure::text from pg_proc p
   where p.oid in ('public.restaurar_piezas_plan(bigint[])'::regprocedure, 'private.restaurar_piezas_plan(bigint[])'::regprocedure,
                   'private.a_la_papelera()'::regprocedure, 'private.papelera_de(bigint[])'::regprocedure,
                   'private.limpiar_piezas_quitadas()'::regprocedure)
     and (not p.prosecdef or not 'search_path=""' = any(p.proconfig))
$$, 'restaurar, el trigger de la papelera y sus ayudas son security definer con search_path vacío');
select ok(not has_function_privilege('authenticated', 'private.limpiar_piezas_quitadas()', 'EXECUTE'),
  'limpiar la papelera: nadie de afuera');
select results_eq(
  $$select schedule, command from cron.job where jobname = 'limpiar-piezas-quitadas'$$,
  $$values ('20 4 * * *'::text, 'select private.limpiar_piezas_quitadas()'::text)$$,
  'pg_cron limpia la papelera cada día a las 04:20 UTC');

-- =======================================================================================
-- 2. C1: quitar una pieza y deshacer la devuelve idéntica
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre, origen, extra) values ('p103:camp', 'Campaña 103', 'radar', '{"aprobacion": true}');
insert into public.campana_creadores (campana_id, persona_id) values
  ('p103:camp', 'p103:p1'), ('p103:camp', 'p103:p2'), ('p103:camp', 'p103:p3'), ('p103:camp', 'p103:p4');
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden) values
  ('p103:camp', 'p103:p1', 'INSTA', 'Reel', '2027-05-10', 0),
  ('p103:camp', 'p103:p1', 'INSTA', 'Story', '2027-05-12', 1),
  ('p103:camp', 'p103:p2', 'INSTA', 'Reel', '2027-05-15', 0);
insert into pruebas.fichas select 'reel', id::text from public.piezas_plan where persona_id = 'p103:p1' and formato = 'Reel';
insert into pruebas.fichas select 'story', id::text from public.piezas_plan where persona_id = 'p103:p1' and formato = 'Story';
insert into pruebas.fichas select 'p2', id::text from public.piezas_plan where persona_id = 'p103:p2';

-- El Reel: borrador, a revisión, aprobado con un comentario interno, y un comentario del cliente.
update public.piezas_plan set borrador_link = 'https://example.com/103/reel' where id = pruebas.id('reel');
select public.cambiar_estado_pieza(pruebas.id('reel'), 'por_revisar');
select public.cambiar_estado_pieza(pruebas.id('reel'), 'aprobada', 'Listo para subir', true);
reset role;
insert into public.pieza_comentarios (pieza_plan_id, texto, interno, origen, autor)
  values (pruebas.id('reel'), 'Perfecto, se ve muy bien', false, 'cliente', null);
update public.piezas_plan set extra = extra || '{"nota": "sintética"}' where id = pruebas.id('reel');
insert into pruebas.fichas values ('foto_reel', pruebas.foto(pruebas.id('reel'))::text);
select is(jsonb_array_length((pruebas.foto(pruebas.id('reel')) -> 'comentarios')), 2, 'el Reel tiene 2 comentarios (uno del cliente)');

set local role authenticated;
select pruebas.como('C');
insert into pruebas.fichas select 'papelera_reel', array_agg(q.papelera)::text
  from public.quitar_piezas_plan(array[pruebas.id('reel')]) q;
select is((select count(*)::int from public.piezas_plan where id = pruebas.id('reel')), 0, 'quitar la borra');
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('reel')), 0,
  'y sus comentarios se van con ella');
select is(cardinality(pruebas.ids('papelera_reel')), 1, 'quitar devuelve el id de la papelera');
select throws_ok($$select * from private.piezas_quitadas$$, '42501', null::text, 'la papelera no se lee por la API');
select throws_ok($$insert into private.piezas_quitadas (pieza, campana_id) values ('{}', 'p103:camp')$$,
  '42501', null::text, 'ni se escribe por la API (no hay cómo meter comentarios inventados)');

select pruebas.como('X');
select throws_ok($$select public.restaurar_piezas_plan(pruebas.ids('papelera_reel'))$$,
  'VR015', 'no_es_tuya', 'otro usuario no la devuelve');

select pruebas.como('C');
select is((select count(*)::int from jsonb_array_elements(public.restaurar_piezas_plan(pruebas.ids('papelera_reel')))),
  1, 'Deshacer devuelve la pieza (y la RPC la entrega con las columnas de la carga)');
select is(pruebas.foto(pruebas.id('reel')), (select valor::jsonb from pruebas.fichas where clave = 'foto_reel'),
  'la pieza vuelve idéntica: mismo id, estado, borrador, revisión, extra y los 2 comentarios con su autor y fecha');
select is((select extra ? 'sin_aprobar' from public.piezas_plan where id = pruebas.id('reel')), false,
  'sin marca de publicada sin aprobar');
select throws_ok($$select public.restaurar_piezas_plan(pruebas.ids('papelera_reel'))$$,
  'VR015', 'no_existe', 'deshacer dos veces: ya no está en la papelera');
select throws_ok($$select public.restaurar_piezas_plan(array[-1]::bigint[])$$,
  'VR015', 'no_existe', 'un id que no existe');

-- Pasadas 24 h ya no se devuelve.
insert into pruebas.fichas select 'papelera_story', array_agg(q.papelera)::text
  from public.quitar_piezas_plan(array[pruebas.id('story')]) q;
reset role;
update private.piezas_quitadas set cuando = now() - interval '25 hours' where id = any (pruebas.ids('papelera_story'));
set local role authenticated;
select pruebas.como('C');
select throws_ok($$select public.restaurar_piezas_plan(pruebas.ids('papelera_story'))$$,
  'VR015', 'vencida', 'pasadas 24 horas: no');

-- Una publicada (aprobada antes de publicarse) vuelve publicada, vinculada y sin la alarma de sin aprobar.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('p103:p1', 'p103:camp', 'INSTA', 'reel', '2027-05-10', 'https://example.com/103/pub-reel');
select results_eq(
  $$select estado, estado_previo, extra ? 'sin_aprobar' from public.piezas_plan where id = pruebas.id('reel')$$,
  $$values ('publicada'::text, 'aprobada'::text, false)$$, 'el Reel aprobado se publica sin marca');
insert into pruebas.fichas values ('foto_reel_pub', pruebas.foto(pruebas.id('reel'))::text);
insert into pruebas.fichas select 'papelera_pub', array_agg(q.papelera)::text
  from public.quitar_piezas_plan(array[pruebas.id('reel')]) q;
select public.restaurar_piezas_plan(pruebas.ids('papelera_pub'));
select is(pruebas.foto(pruebas.id('reel')), (select valor::jsonb from pruebas.fichas where clave = 'foto_reel_pub'),
  'una publicada vuelve igual: publicada, con su publicación y estado_previo, sin sin_aprobar');

-- Si su publicación se borró mientras tanto, vuelve como estaba antes de publicarse.
insert into pruebas.fichas select 'papelera_pub2', array_agg(q.papelera)::text
  from public.quitar_piezas_plan(array[pruebas.id('reel')]) q;
delete from public.piezas where link = 'https://example.com/103/pub-reel';
select public.restaurar_piezas_plan(pruebas.ids('papelera_pub2'));
select results_eq(
  $$select estado, pieza_id, estado_previo, extra ? 'sin_aprobar' from public.piezas_plan where id = pruebas.id('reel')$$,
  $$values ('aprobada'::text, null::bigint, null::text, false)$$,
  'sin su publicación, vuelve aprobada (lo que era antes de publicarse)');
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('reel')), 2,
  'con sus 2 comentarios');

-- =======================================================================================
-- 3. C1: quitar a un creador (quitar_de_campana) y deshacer devuelve sus piezas
-- =======================================================================================
update public.piezas_plan set borrador_link = 'https://example.com/103/p2' where id = pruebas.id('p2');
select public.cambiar_estado_pieza(pruebas.id('p2'), 'por_revisar');
insert into public.pieza_comentarios (pieza_plan_id, texto, interno) values (pruebas.id('p2'), 'Ojo con el audio', true);
insert into pruebas.fichas values ('foto_p2', pruebas.foto(pruebas.id('p2'))::text);
insert into pruebas.fichas select 'quitado_p2', (public.quitar_de_campana('p103:camp', array['p103:p2']))::text;
select is((select (valor::jsonb -> 'plan' -> 0 ->> 'id')::bigint from pruebas.fichas where clave = 'quitado_p2'), pruebas.id('p2'),
  'quitar_de_campana dice qué piezas se llevó');
select is((select jsonb_array_length(valor::jsonb -> 'papelera') from pruebas.fichas where clave = 'quitado_p2'), 1,
  'y sus ids de papelera');
select is((select count(*)::int from public.piezas_plan where persona_id = 'p103:p2'), 0, 'sus piezas se fueron con él');
-- Deshacer: primero vuelve su fila (restaurarCreadores), después sus piezas por la papelera.
insert into public.campana_creadores (campana_id, persona_id) values ('p103:camp', 'p103:p2');
select public.restaurar_piezas_plan((select array(select jsonb_array_elements_text(valor::jsonb -> 'papelera'))::bigint[]
  from pruebas.fichas where clave = 'quitado_p2'));
select is(pruebas.foto(pruebas.id('p2')), (select valor::jsonb from pruebas.fichas where clave = 'foto_p2'),
  'su pieza vuelve igual: por revisar, con su borrador y su comentario interno');

-- =======================================================================================
-- 4. C2: la publicación va primero a la pieza aprobada
-- =======================================================================================
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden) values
  ('p103:camp', 'p103:p3', 'INSTA', 'Reel', '2026-12-05', 0),
  ('p103:camp', 'p103:p3', 'INSTA', 'Reel', '2026-12-12', 1);
insert into pruebas.fichas select 'c2_a', id::text from public.piezas_plan where persona_id = 'p103:p3' and fecha = '2026-12-05';
insert into pruebas.fichas select 'c2_b', id::text from public.piezas_plan where persona_id = 'p103:p3' and fecha = '2026-12-12';
update public.piezas_plan set borrador_link = 'https://example.com/103/c2' where id = pruebas.id('c2_a');
select public.cambiar_estado_pieza(pruebas.id('c2_a'), 'por_revisar');
select public.cambiar_estado_pieza(pruebas.id('c2_a'), 'aprobada');
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('p103:p3', 'p103:camp', 'INSTA', 'reel', '2026-12-10', 'https://example.com/103/pub-c2');
select results_eq(
  $$select id, estado, extra ? 'sin_aprobar' from public.piezas_plan where persona_id = 'p103:p3' order by fecha$$,
  $$values (pruebas.id('c2_a'), 'publicada'::text, false), (pruebas.id('c2_b'), 'pendiente'::text, false)$$,
  'A (aprobada, 5/12) queda publicada y B (pendiente, 12/12) sigue pendiente, aunque B estaba más cerca');

-- =======================================================================================
-- 5. C4: cambiar el link de una aprobada la vuelve a Por revisar
-- =======================================================================================
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden)
  values ('p103:camp', 'p103:p4', 'INSTA', 'Post', '2027-06-01', 0);
insert into pruebas.fichas select 'c4', id::text from public.piezas_plan where persona_id = 'p103:p4';
update public.piezas_plan set borrador_link = 'https://example.com/103/corte-a' where id = pruebas.id('c4');
select public.cambiar_estado_pieza(pruebas.id('c4'), 'por_revisar');
update public.piezas_plan set borrador_link = 'https://example.com/103/corte-a2' where id = pruebas.id('c4');
select is((select estado from public.piezas_plan where id = pruebas.id('c4')), 'por_revisar',
  'en Por revisar el link se cambia como siempre');
select public.cambiar_estado_pieza(pruebas.id('c4'), 'aprobada');
update public.piezas_plan set borrador_link = 'https://example.com/103/corte-b' where id = pruebas.id('c4');
select results_eq(
  $$select estado, borrador_link from public.piezas_plan where id = pruebas.id('c4')$$,
  $$values ('por_revisar'::text, 'https://example.com/103/corte-b'::text)$$,
  'cambiar el link de una aprobada la vuelve a Por revisar');
-- Deshacer: el link de antes y de vuelta a aprobada
update public.piezas_plan set borrador_link = 'https://example.com/103/corte-a2' where id = pruebas.id('c4');
select public.volver_estado_pieza(pruebas.id('c4'), 'por_revisar', 'aprobada');
select results_eq(
  $$select estado, borrador_link from public.piezas_plan where id = pruebas.id('c4')$$,
  $$values ('aprobada'::text, 'https://example.com/103/corte-a2'::text)$$,
  'Deshacer devuelve el link y la deja aprobada otra vez');

-- =======================================================================================
-- 6. C5: deshacer "Asignar a…" no deja avisos
-- =======================================================================================
select pruebas.como('C');
select * from public.asignar_creadores('p103:camp', array['p103:p1', 'p103:p3'], pruebas.uid('R'));
reset role;
update public.avisos set leido_en = now() where para = pruebas.uid('R');
insert into pruebas.fichas select 'avisos_r', count(*)::text from public.avisos where para = pruebas.uid('R');
set local role authenticated;
select pruebas.como('C');
-- S ya tenía un aviso sin leer por otro creador de la campaña
select * from public.asignar_creadores('p103:camp', array['p103:p4'], pruebas.uid('S'));
-- La asignación por error y su Deshacer
select * from public.asignar_creadores('p103:camp', array['p103:p1', 'p103:p3'], pruebas.uid('S'));
reset role;
select is((select (detalle ->> 'n')::int from public.avisos where para = pruebas.uid('S') and leido_en is null), 3,
  'S recibió la asignación por error (agrupada con la de antes: 3)');
set local role authenticated;
select pruebas.como('C');
select * from public.asignar_creadores('p103:camp', array['p103:p1', 'p103:p3'], pruebas.uid('R'), true, pruebas.uid('S'));
reset role;
select is((select count(*)::int from public.avisos where para = pruebas.uid('R')),
  (select valor::int from pruebas.fichas where clave = 'avisos_r'), 'R no recibe un aviso nuevo por algo que siempre fue suyo');
select is((select count(*)::int from public.avisos where para = pruebas.uid('R') and leido_en is null), 0,
  'R: 0 sin leer');
select is((select (detalle ->> 'n')::int from public.avisos where para = pruebas.uid('S') and leido_en is null), 1,
  'S se queda solo con el aviso de lo que sí es suyo');
-- Sin otro aviso, el de la asignación deshecha se va entero
set local role authenticated;
select pruebas.como('C');
select * from public.asignar_creadores('p103:camp', array['p103:p4'], null);
reset role;
delete from public.avisos where para = pruebas.uid('S');
set local role authenticated;
select pruebas.como('C');
select * from public.asignar_creadores('p103:camp', array['p103:p4'], pruebas.uid('S'));
select * from public.asignar_creadores('p103:camp', array['p103:p4'], null, true, pruebas.uid('S'));
reset role;
select is((select count(*)::int from public.avisos where para = pruebas.uid('S') and leido_en is null), 0,
  'deshacer a "sin responsable": S queda con 0 sin leer');
select is((select responsable from public.campana_creadores where campana_id = 'p103:camp' and persona_id = 'p103:p4'), null::uuid,
  'y el creador vuelve a quedar sin responsable');

-- =======================================================================================
-- 7. La limpieza: lo de más de 7 días
-- =======================================================================================
update private.piezas_quitadas set cuando = now() - interval '8 days' where id = any (pruebas.ids('papelera_story'));
select is(private.limpiar_piezas_quitadas(), 1, 'limpiar borra lo de más de 7 días');
select is((select count(*)::int from private.piezas_quitadas where id = any (pruebas.ids('papelera_story'))), 0,
  'y ya no está');

select * from finish();
rollback;
