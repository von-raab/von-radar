-- S84 · Acciones en lote en la campaña y responsable por creador (migración lote_en_campana).
--
--   campana_creadores.responsable   quién le escribe y sigue a ese creador en esa campaña (uuid de auth.users, on delete
--                                   set null). Un trigger exige que sea del equipo (VR004 si no); null = sin responsable.
--   guardar_estado_creadores        el estado de muchos creadores de una campaña en un paso: por grupo (los ids de una
--                                   persona fundida) hace lo de guardar_estado_creador y devuelve [{ids, antes, previos}]
--                                   (previos: el estado guardado de cada fila, desde el pulido v5). Atómica.
--                                   Un grupo puede traer su propio estado y `si` (Deshacer: solo si sigue como quedó).
--   asignar_creadores               el responsable de muchos creadores de una campaña; devuelve (persona_id, antes) de
--                                   las filas que cambió. Con p_revisar, solo las que todavía tienen p_era (Deshacer).
--   Las dos son security invoker: la RLS de S81 decide quién (admin; equipo en lo que ve).
--
-- Todo sintético: A admin, C crea, R responsable, X ajeno (equipo), D se va (equipo), N no es del equipo.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c8400000-0000-4000-8000-00000000000a', 'prueba84.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c8400000-0000-4000-8000-00000000000c', 'prueba84.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c8400000-0000-4000-8000-00000000000e', 'prueba84.resp@vonraab.com', 'authenticated', 'authenticated'),
  ('c8400000-0000-4000-8000-00000000000f', 'prueba84.ajeno@vonraab.com', 'authenticated', 'authenticated'),
  ('c8400000-0000-4000-8000-00000000000d', 'prueba84.sevan@vonraab.com', 'authenticated', 'authenticated'),
  ('c8400000-0000-4000-8000-000000000009', 'prueba84.nadie@example.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba84.admin@vonraab.com', 'admin', 'Admin Ochentaicuatro'),
  ('prueba84.crea@vonraab.com', 'equipo', 'Crea Ochentaicuatro'),
  ('prueba84.resp@vonraab.com', 'equipo', 'Resp Ochentaicuatro'),
  ('prueba84.ajeno@vonraab.com', 'equipo', 'Ajeno Ochentaicuatro'),
  ('prueba84.sevan@vonraab.com', 'equipo', 'Sevan Ochentaicuatro');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c8400000-0000-4000-8000-00000000000a' when 'C' then 'c8400000-0000-4000-8000-00000000000c'
                 when 'R' then 'c8400000-0000-4000-8000-00000000000e' else 'c8400000-0000-4000-8000-00000000000f' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon;
create function pruebas.estado(p_campana text, p_persona text) returns text language sql as $$
  select extra ->> 'estado' from public.campana_creadores where campana_id = p_campana and persona_id = p_persona;
$$;
create function pruebas.resp(p_campana text, p_persona text) returns uuid language sql as $$
  select responsable from public.campana_creadores where campana_id = p_campana and persona_id = p_persona;
$$;
grant execute on function pruebas.estado(text, text), pruebas.resp(text, text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p84:p1', 'sintetica_841', 'sintetica_841', 'manual'),
  ('p84:p2', 'sintetica_842', 'sintetica_842', 'manual'),
  ('p84:p3', 'sintetica_843', 'sintetica_843', 'manual'),
  ('p84:p4', 'sintetica_844', 'sintetica_844', 'manual'),
  ('p84:p5', 'sintetica_845', 'sintetica_845', 'manual'),
  ('p84:f1', 'Fundida84', 'fundida84', 'manual'),
  ('p84:f2', '@fundida84', 'fundida84', 'manual'),
  ('p84:i1', 'sintetica_84i1', 'sintetica_84i1', 'import');
insert into public.campanas (id, nombre, origen) values ('p84:imp', 'Importada 84', 'import');
insert into public.campana_creadores (campana_id, persona_id, activado, extra) values
  ('p84:imp', 'p84:i1', false, '{"estado":"invitado"}');

-- C crea su campaña (queda como responsable) y le suma creadores; R queda a cargo
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre) values ('p84:camp', 'Campaña 84');
insert into public.campana_creadores (campana_id, persona_id, piezas, activado, extra) values
  ('p84:camp', 'p84:p1', 1, false, '{"estado":"invitado","piezas_por_formato":{"Reel":1}}'),
  ('p84:camp', 'p84:p2', 1, false, '{"estado":"invitado"}'),
  ('p84:camp', 'p84:p3', 1, false, '{"estado":"acepto"}'),
  ('p84:camp', 'p84:p4', 1, true, '{}'),
  ('p84:camp', 'p84:p5', 1, false, '{"estado":"invitado"}'),
  ('p84:camp', 'p84:f1', 1, false, '{"estado":"invitado"}'),
  ('p84:camp', 'p84:f2', 1, false, '{"estado":"invitado"}');
insert into public.responsables (campana_id, user_id) values ('p84:camp', 'c8400000-0000-4000-8000-00000000000e');
reset role;

-- =======================================================================================
-- 1. La columna, el índice, el trigger y las funciones
-- =======================================================================================
select has_column('public', 'campana_creadores', 'responsable', 'campana_creadores tiene responsable');
select col_type_is('public', 'campana_creadores', 'responsable', 'uuid', 'responsable es uuid');
select col_is_null('public', 'campana_creadores', 'responsable', 'responsable acepta null (sin responsable)');
select is(
  (select c.confdeltype::text from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
   where c.conrelid = 'public.campana_creadores'::regclass and c.contype = 'f' and a.attname = 'responsable'
     and c.confrelid = 'auth.users'::regclass),
  'n', 'responsable apunta a auth.users con on delete set null');
select has_index('public', 'campana_creadores', 'campana_creadores_campana_responsable_idx', array['campana_id', 'responsable'],
  'índice (campana_id, responsable)');
select has_trigger('public', 'campana_creadores', 'campana_creadores_validar_responsable', 'existe el trigger que valida el responsable');
select has_function('private', 'validar_responsable_creador', array[]::text[], 'existe private.validar_responsable_creador()');
select ok(has_column_privilege('authenticated', 'public.campana_creadores', 'responsable', 'UPDATE'),
  'authenticated puede editar responsable (la RLS decide en qué filas)');
select ok(not has_column_privilege('anon', 'public.campana_creadores', 'responsable', 'SELECT'), 'anon no lee responsable');

select has_function('public', 'guardar_estado_creadores', array['text', 'jsonb', 'text'], 'existe guardar_estado_creadores');
select has_function('public', 'asignar_creadores', array['text', 'text[]', 'uuid', 'boolean', 'uuid'], 'existe asignar_creadores');
select ok(not (select p.prosecdef from pg_proc p where p.oid = 'public.guardar_estado_creadores(text, jsonb, text)'::regprocedure),
  'guardar_estado_creadores es security invoker');
select ok(not (select p.prosecdef from pg_proc p where p.oid = 'public.asignar_creadores(text, text[], uuid, boolean, uuid)'::regprocedure),
  'asignar_creadores es security invoker');
select is(
  (select array_to_string(p.proconfig, ',') from pg_proc p where p.oid = 'public.guardar_estado_creadores(text, jsonb, text)'::regprocedure),
  'search_path=""', 'guardar_estado_creadores fija search_path vacío');
select is(
  (select array_to_string(p.proconfig, ',') from pg_proc p where p.oid = 'public.asignar_creadores(text, text[], uuid, boolean, uuid)'::regprocedure),
  'search_path=""', 'asignar_creadores fija search_path vacío');
select ok(not has_function_privilege('anon', 'public.guardar_estado_creadores(text, jsonb, text)', 'EXECUTE'), 'anon no ejecuta guardar_estado_creadores');
select ok(not has_function_privilege('anon', 'public.asignar_creadores(text, text[], uuid, boolean, uuid)', 'EXECUTE'), 'anon no ejecuta asignar_creadores');
select ok(has_function_privilege('authenticated', 'public.guardar_estado_creadores(text, jsonb, text)', 'EXECUTE'), 'authenticated ejecuta guardar_estado_creadores');
select ok(has_function_privilege('authenticated', 'public.asignar_creadores(text, text[], uuid, boolean, uuid)', 'EXECUTE'), 'authenticated ejecuta asignar_creadores');
select ok(not exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
     where p.oid in ('public.guardar_estado_creadores(text, jsonb, text)'::regprocedure,
                     'public.asignar_creadores(text, text[], uuid, boolean, uuid)'::regprocedure) and a.grantee = 0),
  'PUBLIC no ejecuta ninguna de las dos');

-- =======================================================================================
-- 2. El estado en lote
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
select is(
  public.guardar_estado_creadores('p84:camp', '[["p84:p1"], ["p84:f1", "p84:f2"], ["p84:p3"]]', 'acepto'),
  '[{"ids": ["p84:p1"], "antes": "invitado", "previos": {"p84:p1": "invitado"}},
    {"ids": ["p84:f1", "p84:f2"], "antes": "invitado", "previos": {"p84:f1": "invitado", "p84:f2": "invitado"}}]'::jsonb,
  'quien creó la campaña: pasa a Aceptó a cada grupo y devuelve su estado de antes (el que ya estaba no vuelve)');
select results_eq(
  $$select persona_id, extra ->> 'estado' from public.campana_creadores
     where campana_id = 'p84:camp' and persona_id in ('p84:p1', 'p84:f1', 'p84:f2', 'p84:p3') order by persona_id$$,
  $$values ('p84:f1'::text, 'acepto'::text), ('p84:f2'::text, 'acepto'::text), ('p84:p1'::text, 'acepto'::text), ('p84:p3'::text, 'acepto'::text)$$,
  'la persona fundida cambia en todas sus filas');
select is((select extra -> 'piezas_por_formato' from public.campana_creadores where campana_id = 'p84:camp' and persona_id = 'p84:p1'),
  '{"Reel":1}'::jsonb, 'no toca lo demás del extra');
select is(public.guardar_estado_creadores('p84:camp', '[["p84:p4"]]', 'rechazo'),
  '[{"ids": ["p84:p4"], "antes": "publico", "previos": {"p84:p4": null}}]'::jsonb,
  'acepta «No aceptó»; sin estado guardado y publicado según el export, antes es publico');
select throws_ok($$select public.guardar_estado_creadores('p84:camp', '[["p84:p2"]]', 'no_acepto')$$,
  '22023', 'estado no válido', 'un estado que no existe se rechaza');
select throws_ok($$select public.guardar_estado_creadores('p84:camp', '{"ids": ["p84:p2"]}', 'acepto')$$,
  '22023', null, 'p_grupos tiene que ser una lista');

-- atomicidad: un grupo que no está en la campaña hace fallar a todos
select throws_ok($$select public.guardar_estado_creadores('p84:camp', '[["p84:p2"], ["p84:nadie"]]', 'publico')$$,
  'VR011', null, 'un grupo sin filas en la campaña: error');
select is(pruebas.estado('p84:camp', 'p84:p2'), 'invitado', 'y el otro grupo no cambió (atómica)');
select throws_ok(
  format($$select public.guardar_estado_creadores('p84:camp', %L, 'acepto')$$,
    (select jsonb_agg(jsonb_build_array('p84:x' || i)) from generate_series(1, 501) i)),
  'VR010', null, 'más de 500 grupos: demasiados');

-- Deshacer: cada grupo vuelve a su antes solo si sigue en el estado del lote
select pruebas.como('R');
select is(public.guardar_estado_creadores('p84:camp', '[["p84:p1"]]', 'publico'),
  '[{"ids": ["p84:p1"], "antes": "acepto", "previos": {"p84:p1": "acepto"}}]'::jsonb, 'el responsable de la campaña cambia el estado (otro, después del lote)');
select pruebas.como('C');
select is(
  public.guardar_estado_creadores('p84:camp',
    '[{"ids": ["p84:p1"], "estado": "invitado", "si": "acepto"}, {"ids": ["p84:f1", "p84:f2"], "estado": "invitado", "si": "acepto"}]',
    'invitado'),
  '[{"ids": ["p84:f1", "p84:f2"], "antes": "acepto", "previos": {"p84:f1": "acepto", "p84:f2": "acepto"}}]'::jsonb,
  'deshacer: la fundida vuelve a Invitado; a quien otro cambió después no se lo pisa');
select is(pruebas.estado('p84:camp', 'p84:p1'), 'publico', 'el cambio de la otra persona se queda');
select is(pruebas.estado('p84:camp', 'p84:f2'), 'invitado', 'la fundida volvió en todas sus filas');

-- un ajeno no ve la campaña: no cambia nada
select pruebas.como('X');
select throws_ok($$select public.guardar_estado_creadores('p84:camp', '[["p84:p2"]]', 'acepto')$$,
  'VR011', null, 'un ajeno no cambia el estado en una campaña que no ve');
-- el admin, en cualquiera; el equipo, en las importadas (las ve todas)
select pruebas.como('A');
select is(public.guardar_estado_creadores('p84:camp', '[["p84:p2"]]', 'acepto'),
  '[{"ids": ["p84:p2"], "antes": "invitado", "previos": {"p84:p2": "invitado"}}]'::jsonb, 'el admin cambia el estado');
select pruebas.como('X');
select is(public.guardar_estado_creadores('p84:imp', '[["p84:i1"]]', 'acepto'),
  '[{"ids": ["p84:i1"], "antes": "invitado", "previos": {"p84:i1": "invitado"}}]'::jsonb, 'el equipo cambia el estado en una importada');
reset role;
select is(pruebas.estado('p84:camp', 'p84:p5'), 'invitado', 'quien no estaba en ningún lote no cambió');

-- =======================================================================================
-- 3. El responsable de cada creador
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
select results_eq(
  $$select persona_id, antes from public.asignar_creadores('p84:camp', array['p84:p1', 'p84:f1', 'p84:f2', 'p84:nadie'],
      'c8400000-0000-4000-8000-00000000000e') order by persona_id$$,
  $$values ('p84:f1'::text, null::uuid), ('p84:f2'::text, null::uuid), ('p84:p1'::text, null::uuid)$$,
  'quien creó la campaña asigna a R; un id sin fila en la campaña no cuenta');
select is(pruebas.resp('p84:camp', 'p84:f2'), 'c8400000-0000-4000-8000-00000000000e'::uuid, 'quedó R');
select is_empty($$select * from public.asignar_creadores('p84:camp', array['p84:p1'], 'c8400000-0000-4000-8000-00000000000e')$$,
  'asignar a quien ya lo tiene no cambia nada');
select throws_ok(
  $$select * from public.asignar_creadores('p84:camp', array['p84:p2'], 'c8400000-0000-4000-8000-000000000009')$$,
  'VR004', 'esa persona no es del equipo', 'asignar a alguien que no es del equipo falla');
select throws_ok(
  $$update public.campana_creadores set responsable = 'c8400000-0000-4000-8000-000000000009'
     where campana_id = 'p84:camp' and persona_id = 'p84:p2'$$,
  'VR004', 'esa persona no es del equipo', 'tampoco con un UPDATE directo (el trigger)');
select lives_ok(
  $$update public.campana_creadores set responsable = 'c8400000-0000-4000-8000-00000000000c'
     where campana_id = 'p84:camp' and persona_id = 'p84:p2'$$,
  'un UPDATE directo a alguien del equipo pasa');
select throws_ok(
  $$select * from public.asignar_creadores('p84:camp', array(select 'p84:x' || i from generate_series(1, 2001) i), null)$$,
  'VR010', null, 'más de 2000 ids: demasiados');

-- R (responsable de la campaña) y el admin también; un ajeno no
select pruebas.como('R');
select results_eq(
  $$select persona_id, antes from public.asignar_creadores('p84:camp', array['p84:p3'], 'c8400000-0000-4000-8000-00000000000f')$$,
  $$values ('p84:p3'::text, null::uuid)$$, 'el responsable de la campaña asigna (a alguien del equipo que no ve la campaña)');
select pruebas.como('X');
select is_empty($$select * from public.asignar_creadores('p84:camp', array['p84:p5'], 'c8400000-0000-4000-8000-00000000000f')$$,
  'un ajeno no asigna en una campaña que no ve');
select pruebas.como('A');
select results_eq(
  $$select persona_id, antes from public.asignar_creadores('p84:camp', array['p84:p3'], null)$$,
  $$values ('p84:p3'::text, 'c8400000-0000-4000-8000-00000000000f'::uuid)$$, 'el admin deja sin responsable y vuelve el de antes');

-- Deshacer: solo las filas que siguen con el responsable del lote
select pruebas.como('C');
select results_eq(
  $$select persona_id, antes from public.asignar_creadores('p84:camp', array['p84:p1', 'p84:f1', 'p84:f2'],
      'c8400000-0000-4000-8000-00000000000c') order by persona_id$$,
  $$values ('p84:f1'::text, 'c8400000-0000-4000-8000-00000000000e'::uuid), ('p84:f2'::text, 'c8400000-0000-4000-8000-00000000000e'::uuid),
           ('p84:p1'::text, 'c8400000-0000-4000-8000-00000000000e'::uuid)$$,
  'C se asigna a los tres (el lote)');
select pruebas.como('R');
select lives_ok($$select * from public.asignar_creadores('p84:camp', array['p84:p1'], 'c8400000-0000-4000-8000-00000000000a')$$,
  'después otra persona cambia a uno');
select pruebas.como('C');
select results_eq(
  $$select persona_id, antes from public.asignar_creadores('p84:camp', array['p84:p1', 'p84:f1', 'p84:f2'],
      'c8400000-0000-4000-8000-00000000000e', true, 'c8400000-0000-4000-8000-00000000000c') order by persona_id$$,
  $$values ('p84:f1'::text, 'c8400000-0000-4000-8000-00000000000c'::uuid), ('p84:f2'::text, 'c8400000-0000-4000-8000-00000000000c'::uuid)$$,
  'deshacer (p_revisar): vuelve solo las filas que siguen con C');
select is(pruebas.resp('p84:camp', 'p84:p1'), 'c8400000-0000-4000-8000-00000000000a'::uuid, 'lo que cambió otra persona se queda');
reset role;

-- el historial anota el cambio de responsable (trigger de S85)
select ok(exists (select 1 from public.historial h where h.campana_id = 'p84:camp' and h.persona_id = 'p84:f1'
                   and h.accion = 'responsable'), 'el historial anota el cambio de responsable');

-- =======================================================================================
-- 4. Al eliminar a la persona asignada, sus creadores quedan sin responsable
-- =======================================================================================
set local role authenticated;
select pruebas.como('A');
select lives_ok($$select * from public.asignar_creadores('p84:camp', array['p84:p5'], 'c8400000-0000-4000-8000-00000000000d')$$,
  'el admin asigna a D');
reset role;
select is(pruebas.resp('p84:camp', 'p84:p5'), 'c8400000-0000-4000-8000-00000000000d'::uuid, 'D quedó a cargo de p5');
select set_config('request.jwt.claims', '', true);
select lives_ok($$delete from auth.users where id = 'c8400000-0000-4000-8000-00000000000d'$$,
  'eliminar la cuenta de D (como admin-usuarios: primero auth.users) no se traba en campana_creadores');
delete from public.miembros where email = 'prueba84.sevan@vonraab.com';
select is(pruebas.resp('p84:camp', 'p84:p5'), null, 'p5 quedó sin responsable (on delete set null)');
select is(pruebas.estado('p84:camp', 'p84:p5'), 'invitado', 'y lo demás de la fila no cambió');

select * from finish();
rollback;
