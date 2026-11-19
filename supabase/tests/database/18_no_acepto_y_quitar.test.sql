-- 2026-11-17 · "No aceptó" y "Quitar de la campaña" (migración no_acepto_y_quitar).
--
--   guardar_estado_creador   acepta 'rechazo' (No aceptó) además de invitado, acepto y publico.
--   enviar_formulario        un "no" deja 'rechazo' y un "sí" deja 'acepto', en todas las filas de la persona fundida,
--                            salvo que alguna ya esté en Publicó (por el estado o, sin estado, porque el export dice
--                            que publicó): ahí el estado no cambia. La respuesta se anota siempre.
--   quitar_creador           borra las filas de una persona en una campaña armada en el Radar y las devuelve enteras
--                            (para Deshacer). No deja si tiene publicaciones en la campaña (VR002) ni en una campaña
--                            del export (VR003). Security invoker: la RLS decide quién.
--   RLS de borrar            admin todo; equipo, las campañas que creó o tiene a cargo (ya no las importadas que no
--                            tiene asignadas: la próxima importación volvería a poner la fila).
--   reporte_publico          no manda a quien no aceptó y no tiene nada medido.
--
-- Todo sintético: A admin, C crea, R responsable, X ajeno (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1800000-0000-4000-8000-00000000000a', 'prueba18.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c1800000-0000-4000-8000-00000000000c', 'prueba18.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c1800000-0000-4000-8000-00000000000e', 'prueba18.resp@vonraab.com', 'authenticated', 'authenticated'),
  ('c1800000-0000-4000-8000-00000000000f', 'prueba18.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba18.admin@vonraab.com', 'admin', 'Admin Dieciocho'),
  ('prueba18.crea@vonraab.com', 'equipo', 'Crea Dieciocho'),
  ('prueba18.resp@vonraab.com', 'equipo', 'Resp Dieciocho'),
  ('prueba18.ajeno@vonraab.com', 'equipo', 'Ajeno Dieciocho');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c1800000-0000-4000-8000-00000000000a' when 'C' then 'c1800000-0000-4000-8000-00000000000c'
                 when 'R' then 'c1800000-0000-4000-8000-00000000000e' else 'c1800000-0000-4000-8000-00000000000f' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert, update on pruebas.fichas to authenticated, anon;
-- el estado guardado de una fila (null si no tiene)
create function pruebas.estado(p_campana text, p_persona text) returns text language sql as $$
  select extra ->> 'estado' from public.campana_creadores where campana_id = p_campana and persona_id = p_persona;
$$;
create function pruebas.respuesta(p_campana text, p_persona text) returns text language sql as $$
  select extra -> 'formulario' ->> 'respuesta' from public.campana_creadores where campana_id = p_campana and persona_id = p_persona;
$$;
grant execute on function pruebas.estado(text, text), pruebas.respuesta(text, text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p18:p1', 'sintetica_181', 'sintetica_181', 'manual'),
  ('p18:p2', 'sintetica_182', 'sintetica_182', 'manual'),
  ('p18:p3', 'sintetica_183', 'sintetica_183', 'manual'),
  ('p18:p4', 'sintetica_184', 'sintetica_184', 'manual'),
  ('p18:p5', 'sintetica_185', 'sintetica_185', 'manual'),
  ('p18:p6', 'sintetica_186', 'sintetica_186', 'manual'),
  ('p18:p7', 'sintetica_187', 'sintetica_187', 'manual'),
  ('p18:p8', 'sintetica_188', 'sintetica_188', 'manual'),
  ('p18:p9', 'Sintetica_189', 'sintetica_189', 'manual'),
  ('p18:p9b', '@sintetica_189', 'sintetica_189', 'manual'),
  ('p18:r1', 'sintetica_18r1', 'sintetica_18r1', 'manual'),
  ('p18:r2', 'sintetica_18r2', 'sintetica_18r2', 'manual'),
  ('p18:r3', 'sintetica_18r3', 'sintetica_18r3', 'manual'),
  ('p18:r4', 'sintetica_18r4', 'sintetica_18r4', 'manual');
-- dos personas fundidas en una campaña importada (mismo usuario normalizado), con una fila por id
insert into public.personas (id, usuario, usuario_norm, seg, origen) values
  ('p18:f1', 'FundidaDieciocho', 'fundidadieciocho', 50000, 'import'),
  ('p18:f2', '@fundidadieciocho', 'fundidadieciocho', 30000, 'import'),
  ('p18:g1', 'OtraFundida18', 'otrafundida18', 40000, 'import'),
  ('p18:g2', 'otrafundida18/', 'otrafundida18', 20000, 'import');
insert into public.campanas (id, nombre, origen) values ('p18:imp', 'Importada 18', 'import');
insert into public.campana_creadores (campana_id, persona_id, activado, extra) values
  ('p18:imp', 'p18:f1', true, '{"estado":"publico"}'),
  ('p18:imp', 'p18:f2', false, '{"estado":"acepto"}'),
  ('p18:imp', 'p18:g1', false, '{"estado":"invitado"}'),
  ('p18:imp', 'p18:g2', false, '{"estado":"acepto"}'),
  ('p18:imp', 'p18:p1', false, '{}');

-- C crea sus campañas (queda como responsable) y les suma creadores; R queda a cargo de 'p18:camp'
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre) values ('p18:camp', 'Campaña 18'), ('p18:rep', 'Reporte 18');
insert into public.campana_creadores (campana_id, persona_id, piezas, activado, impresiones, emv, extra) values
  ('p18:camp', 'p18:p1', 2, false, null, null, '{"estado":"invitado","piezas_por_formato":{"Reel":2}}'),
  ('p18:camp', 'p18:p2', 1, false, null, null, '{"estado":"invitado"}'),
  ('p18:camp', 'p18:p3', 1, false, null, null, '{"estado":"acepto"}'),
  ('p18:camp', 'p18:p4', 1, false, null, null, '{"estado":"publico"}'),
  ('p18:camp', 'p18:p5', 1, true, null, null, '{}'),
  ('p18:camp', 'p18:p6', 3, false, null, null, '{"estado":"invitado","canje":5000,"piezas_por_formato":{"Reel":3}}'),
  ('p18:camp', 'p18:p7', 1, false, null, null, '{"estado":"publico"}'),
  ('p18:camp', 'p18:p8', 1, false, 300, null, '{"estado":"acepto"}'),
  ('p18:camp', 'p18:p9', 1, false, null, null, '{"estado":"invitado"}'),
  ('p18:camp', 'p18:p9b', 1, false, null, null, '{"estado":"invitado"}'),
  ('p18:rep', 'p18:r1', 1, false, null, null, '{"estado":"invitado"}'),
  ('p18:rep', 'p18:r2', 2, false, null, null, '{"estado":"rechazo","piezas_por_formato":{"Reel":2}}'),
  ('p18:rep', 'p18:r3', 0, true, 700, 9000, '{"estado":"rechazo"}'),
  ('p18:rep', 'p18:r4', 1, false, null, null, '{"estado":"rechazo"}');
insert into public.piezas (persona_id, campana_id, link) values
  ('p18:p7', 'p18:camp', 'https://example.com/18/p7'),
  ('p18:r4', 'p18:rep', 'https://example.com/18/r4');
insert into public.responsables (campana_id, user_id) values ('p18:camp', 'c1800000-0000-4000-8000-00000000000e');
insert into pruebas.fichas
  select 'f' || x.id, public.crear_enlace_publico('formulario', p_campana_id => x.c, p_persona_id => x.id, p_max_usos => 3)->>'token'
    from (values ('p18:camp', 'p18:p2'), ('p18:camp', 'p18:p3'), ('p18:camp', 'p18:p4'), ('p18:camp', 'p18:p5'),
                 ('p18:imp', 'p18:f2'), ('p18:imp', 'p18:g1')) as x(c, id);
insert into pruebas.fichas select 'reporte', public.crear_enlace_publico('reporte', p_campana_id => 'p18:rep')->>'token';
reset role;

-- =======================================================================================
-- 1. guardar_estado_creador acepta "No aceptó"
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
select results_eq(
  $$select persona_id, extra ->> 'estado', extra -> 'piezas_por_formato' from public.guardar_estado_creador('p18:camp', array['p18:p1'], 'rechazo')$$,
  $$values ('p18:p1'::text, 'rechazo'::text, '{"Reel":2}'::jsonb)$$,
  'equipo: guardar_estado_creador deja "No aceptó" (rechazo) y no toca lo demás del extra');
select results_eq(
  $$select persona_id, extra ->> 'estado' from public.guardar_estado_creador('p18:camp', array['p18:p1'], 'invitado')$$,
  $$values ('p18:p1'::text, 'invitado'::text)$$,
  'y se vuelve atrás con la misma función (Deshacer)');
select throws_ok(
  $$select * from public.guardar_estado_creador('p18:camp', array['p18:p1'], 'no_acepto')$$,
  '22023', 'estado no válido', 'un estado que no existe sigue rechazado');
select is(pruebas.estado('p18:imp', 'p18:p1'), null, 'la misma persona en otra campaña no cambia');
reset role;
select ok(not (select p.prosecdef from pg_proc p where p.oid = 'public.guardar_estado_creador(text, text[], text)'::regprocedure),
  'guardar_estado_creador sigue siendo security invoker (la RLS de S81 decide)');

-- =======================================================================================
-- 2. enviar_formulario: un "no" deja "No aceptó"; Publicó no se pisa
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.enviar_formulario((select valor from pruebas.fichas where clave = 'fp18:p2'), false, null) ->> 'ok', 'true',
  'anon: el "no" de un invitado entra');
select is(public.enviar_formulario((select valor from pruebas.fichas where clave = 'fp18:p3'), false, null) ->> 'ok', 'true',
  'anon: el "no" de quien había aceptado entra');
select is(public.enviar_formulario((select valor from pruebas.fichas where clave = 'fp18:p4'), false, null) ->> 'ok', 'true',
  'anon: el "no" de quien ya publicó entra');
select is(public.enviar_formulario((select valor from pruebas.fichas where clave = 'fp18:p5'), false, null) ->> 'ok', 'true',
  'anon: el "no" de quien el export da por publicado entra');
reset role;
select is(pruebas.estado('p18:camp', 'p18:p2'), 'rechazo', 'invitado + "no" → No aceptó');
select is(pruebas.estado('p18:camp', 'p18:p3'), 'rechazo', 'aceptó + "no" → No aceptó (la última palabra del creador)');
select is(pruebas.estado('p18:camp', 'p18:p4'), 'publico', 'publicó + "no" → sigue en Publicó');
select is(pruebas.estado('p18:camp', 'p18:p5'), null, 'sin estado y publicado según el export + "no" → no cambia');
select results_eq(
  $$select pruebas.respuesta('p18:camp', x) from unnest(array['p18:p2', 'p18:p3', 'p18:p4', 'p18:p5']) x$$,
  $$values ('no'::text), ('no'::text), ('no'::text), ('no'::text)$$,
  'la respuesta "no" se anota siempre');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(
  public.enviar_formulario((select valor from pruebas.fichas where clave = 'fp18:p2'), true,
    '{"nombre":"Persona Sintética","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"18","telefono":"+56 9 1800 0018","consiente":true}') ->> 'ok',
  'true', 'anon: después dice que sí');
reset role;
select is(pruebas.estado('p18:camp', 'p18:p2'), 'acepto', 'No aceptó + "sí" → Aceptó');
select is(pruebas.respuesta('p18:camp', 'p18:p2'), 'si', 'y la respuesta es la última');

-- persona fundida: el estado cambia en todas sus filas o en ninguna
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.enviar_formulario((select valor from pruebas.fichas where clave = 'fp18:f2'), false, null) ->> 'ok', 'true',
  'anon: el "no" de una fundida con una fila en Publicó entra');
select is(public.enviar_formulario((select valor from pruebas.fichas where clave = 'fp18:g1'), false, null) ->> 'ok', 'true',
  'anon: el "no" de una fundida sin nada publicado entra');
reset role;
select results_eq(
  $$select persona_id, extra ->> 'estado', extra -> 'formulario' ->> 'respuesta' from public.campana_creadores
     where campana_id = 'p18:imp' and persona_id in ('p18:f1', 'p18:f2', 'p18:g1', 'p18:g2') order by persona_id$$,
  $$values ('p18:f1'::text, 'publico'::text, 'no'::text), ('p18:f2'::text, 'acepto'::text, 'no'::text),
           ('p18:g1'::text, 'rechazo'::text, 'no'::text), ('p18:g2'::text, 'rechazo'::text, 'no'::text)$$,
  'fundida: con una fila en Publicó no cambia ninguna; sin eso, todas quedan en No aceptó');
select is(pruebas.estado('p18:imp', 'p18:p1'), null, 'otra persona de la campaña no cambia');

-- =======================================================================================
-- 3. quitar_creador
-- =======================================================================================
select ok(not (select p.prosecdef from pg_proc p where p.oid = 'public.quitar_creador(text, text[])'::regprocedure),
  'quitar_creador es security invoker');
select is(
  (select array_to_string(p.proconfig, ',') from pg_proc p where p.oid = 'public.quitar_creador(text, text[])'::regprocedure),
  'search_path=""', 'quitar_creador fija search_path vacío');
select ok(not has_function_privilege('anon', 'public.quitar_creador(text, text[])', 'EXECUTE'), 'anon no ejecuta quitar_creador');
select ok(not exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
     where p.oid = 'public.quitar_creador(text, text[])'::regprocedure and a.grantee = 0),
  'PUBLIC no ejecuta quitar_creador');

set local role authenticated;
select pruebas.como('X');
select is_empty($$select * from public.quitar_creador('p18:camp', array['p18:p6'])$$,
  'un ajeno no quita a nadie de una campaña que no es suya');
select pruebas.como('C');
select throws_ok($$select * from public.quitar_creador('p18:camp', array['p18:p7'])$$,
  'VR002', null::text, 'con publicaciones registradas en la campaña: no se quita');
select throws_ok($$select * from public.quitar_creador('p18:camp', array['p18:p8'])$$,
  'VR002', null::text, 'con impresiones medidas en su fila: no se quita');
select throws_ok($$select * from public.quitar_creador('p18:imp', array['p18:p1'])$$,
  'VR003', null::text, 'en una campaña del export: no se quita (la importación lo volvería a poner)');
select throws_ok($$select * from public.quitar_creador('p18:camp', array[]::text[])$$,
  '22023', null::text, 'sin ids: error');
reset role;
select is((select count(*)::int from public.campana_creadores where campana_id = 'p18:camp' and persona_id in ('p18:p6', 'p18:p7', 'p18:p8')),
  3, 'lo que no se pudo quitar sigue ahí');
create table pruebas.antes as select * from public.campana_creadores where campana_id = 'p18:camp' and persona_id = 'p18:p6';

-- R (responsable) quita a p6: vuelve la fila entera; Deshacer la vuelve a crear tal como estaba
set local role authenticated;
select pruebas.como('R');
insert into pruebas.fichas
  select 'quitada', (select to_jsonb(q) from public.quitar_creador('p18:camp', array['p18:p6']) q)::text;
reset role;
select is((select count(*)::int from public.campana_creadores where campana_id = 'p18:camp' and persona_id = 'p18:p6'), 0,
  'un responsable quita a un creador sin publicaciones');
select is((select valor::jsonb - 'updated_by' from pruebas.fichas where clave = 'quitada'),
  (select to_jsonb(a) - 'updated_by' from pruebas.antes a), 'quitar_creador devuelve la fila entera, tal como estaba');
set local role authenticated;
select pruebas.como('R');
select lives_ok($$
  insert into public.campana_creadores (campana_id, persona_id, piezas, activado, publico, impresiones, emv, extra, created_at, updated_at)
  select campana_id, persona_id, piezas, activado, publico, impresiones, emv, extra, created_at, updated_at
    from jsonb_populate_record(null::public.campana_creadores, (select valor::jsonb from pruebas.fichas where clave = 'quitada'))$$,
  'Deshacer: quien la quitó la vuelve a crear');
select throws_ok($$
  insert into public.campana_creadores (campana_id, persona_id, extra) values ('p18:camp', 'p18:p6', '{}')$$,
  '23505', null::text, 'si ya está de vuelta, otro Deshacer choca (y el Radar dice que no se pudo)');
reset role;
select is(
  (select to_jsonb(c) - 'updated_by' from public.campana_creadores c where campana_id = 'p18:camp' and persona_id = 'p18:p6'),
  (select to_jsonb(a) - 'updated_by' from pruebas.antes a), 'la fila vuelve igual: estado, piezas, canje y fechas');

-- una persona fundida: todos sus ids de una vez
set local role authenticated;
select pruebas.como('C');
select is((select count(*)::int from public.quitar_creador('p18:camp', array['p18:p9', 'p18:p9b'])), 2,
  'una persona fundida sale con todas sus filas de la campaña');
select pruebas.como('A');
select is((select count(*)::int from public.quitar_creador('p18:camp', array['p18:p3'])), 1,
  'el admin quita en cualquier campaña');
reset role;

-- =======================================================================================
-- 4. RLS de borrar campana_creadores
-- =======================================================================================
set local role authenticated;
select pruebas.como('X');
select is_empty($$delete from public.campana_creadores where campana_id = 'p18:imp' returning 1$$,
  'equipo: no borra filas de una campaña del export que no tiene a cargo');
select pruebas.como('C');
select is_empty($$delete from public.campana_creadores where campana_id = 'p18:imp' returning 1$$,
  'equipo: tampoco quien creó otra campaña');
select is((select count(*)::int from public.campana_creadores where campana_id = 'p18:imp'), 5,
  'pero sigue viéndolas y editándolas (S81): solo cambia borrar');
select pruebas.como('A');
insert into public.responsables (campana_id, user_id) values ('p18:imp', 'c1800000-0000-4000-8000-00000000000f');
select pruebas.como('X');
select isnt_empty($$delete from public.campana_creadores where campana_id = 'p18:imp' and persona_id = 'p18:p1' returning 1$$,
  'equipo: con la campaña del export a cargo, sí borra');
select pruebas.como('C');
select isnt_empty($$delete from public.campana_creadores where campana_id = 'p18:camp' and persona_id = 'p18:p2' returning 1$$,
  'equipo: borra en la campaña que creó');
select pruebas.como('A');
select isnt_empty($$delete from public.campana_creadores where campana_id = 'p18:imp' and persona_id = 'p18:g1' returning 1$$,
  'admin: borra en cualquiera');
reset role;

-- =======================================================================================
-- 5. reporte_publico no manda a quien no aceptó y no tiene nada medido
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
insert into pruebas.fichas select 'rep', public.reporte_publico((select valor from pruebas.fichas where clave = 'reporte'))::text;
reset role;
select results_eq(
  $$select x ->> 'usuario', x ->> 'estado' from jsonb_array_elements((select valor::jsonb -> 'creadores' from pruebas.fichas where clave = 'rep')) x
     order by 1$$,
  $$values ('sintetica_18r1'::text, 'invitado'::text), ('sintetica_18r3'::text, 'rechazo'::text), ('sintetica_18r4'::text, 'rechazo'::text)$$,
  'el reporte público trae al invitado y a quienes no aceptaron con algo medido o una pieza; no al que no aceptó sin nada');
select is(
  (select jsonb_agg(x ->> 'n' order by (x ->> 'n')::int) from jsonb_array_elements((select valor::jsonb -> 'creadores' from pruebas.fichas where clave = 'rep')) x),
  '["1", "2", "3"]'::jsonb, 'los números de creador siguen corridos (sin huecos que delaten a alguien)');
select is(
  (select jsonb_array_length(valor::jsonb -> 'piezas') from pruebas.fichas where clave = 'rep'), 1,
  'las piezas de la campaña siguen todas');

select * from finish();
rollback;
