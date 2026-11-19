-- Pulido de la base de la v5 (migración pulido_base_v5): lo que la revisión de S83–S91 dejó dudoso.
--
--   1. guardar_estado_creadores devuelve, por grupo, el estado GUARDADO de cada fila antes del lote (`previos`, null si
--      no tenía: el estado se derivaba del export) y Deshacer con `previos` lo deja igual: sin estado guardado si así
--      estaba. Así un import que después marca activado=true lo vuelve a pasar a «Publicó».
--   2. quitar_agregados: Deshacer de «Agregar a campaña…» quita solo los que siguen sin tocar y dice por qué quedan
--      los demás (publicaciones, plan, formulario, responsable, estado, cambios, permiso).
--   3. esperando_cliente: la última respuesta y la confirmación cuentan de cualquier enlace de lista de la propuesta
--      (también los revocados o vencidos).
--   4. notas: una nota borrada la ven solo su autor y un admin (los que pueden devolverla, S85).
--   5. personas_clave_usuario_idx (índice de la clave de fusión) y private.familia: los triggers de piezas_plan ya no
--      llaman private.misma_persona por cada publicación de la campaña.
--   6. reporte_publico: las piezas por formato de un creador invitado desde el Radar salen de sus piezas comprometidas
--      (piezas_plan) cuando las tiene. Misma firma y misma forma.
--   7. quitar_creador se lleva las piezas comprometidas del creador; quitar_de_campana devuelve además esas filas (para
--      que Deshacer las vuelva a crear).
--
-- Todo sintético: A admin, C crea la campaña (equipo), X ajeno (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c9900000-0000-4000-8000-00000000000a', 'prueba99.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c9900000-0000-4000-8000-00000000000c', 'prueba99.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c9900000-0000-4000-8000-00000000000f', 'prueba99.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba99.admin@vonraab.com', 'admin', 'Admin Pulido'),
  ('prueba99.crea@vonraab.com', 'equipo', 'Crea Pulido'),
  ('prueba99.ajeno@vonraab.com', 'equipo', 'Ajeno Pulido');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c9900000-0000-4000-8000-00000000000a' when 'C' then 'c9900000-0000-4000-8000-00000000000c'
                 else 'c9900000-0000-4000-8000-00000000000f' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon;
create function pruebas.extra(p_campana text, p_persona text) returns jsonb language sql as $$
  select extra from public.campana_creadores where campana_id = p_campana and persona_id = p_persona;
$$;
grant execute on function pruebas.extra(text, text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p99:e1', 'sintetica_99e1', 'sintetica_99e1', 'manual'),
  ('p99:e2', 'sintetica_99e2', 'sintetica_99e2', 'manual'),
  ('p99:f1', 'Fundida99', 'fundida99', 'manual'),
  ('p99:f2', '@fundida99', 'fundida99', 'manual'),
  ('p99:a1', 'sintetica_99a1', 'sintetica_99a1', 'manual'),
  ('p99:a2', 'sintetica_99a2', 'sintetica_99a2', 'manual'),
  ('p99:a3', 'sintetica_99a3', 'sintetica_99a3', 'manual'),
  ('p99:a4', 'sintetica_99a4', 'sintetica_99a4', 'manual'),
  ('p99:a5', 'sintetica_99a5', 'sintetica_99a5', 'manual'),
  ('p99:a6', 'sintetica_99a6', 'sintetica_99a6', 'manual'),
  ('p99:a7', 'sintetica_99a7', 'sintetica_99a7', 'manual'),
  ('p99:a8', 'sintetica_99a8', 'sintetica_99a8', 'manual'),
  ('p99:q1', 'sintetica_99q1', 'sintetica_99q1', 'manual'),
  ('p99:g1', 'Gemela99', 'gemela99', 'manual'),
  ('p99:g2', '@gemela99', 'gemela99', 'manual'),
  ('p99:r1', 'sintetica_99r1', 'sintetica_99r1', 'manual'),
  ('p99:r2', 'sintetica_99r2', 'sintetica_99r2', 'manual'),
  ('p99:r3', 'Rfundida99', 'rfundida99', 'manual'),
  ('p99:r4', '@rfundida99', 'rfundida99', 'manual');

-- C arma su campaña: e1 sin estado guardado (Invitado por activado=false), e2 con «Invitado» guardado y la fundida
-- con una fila de cada tipo
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre) values ('p99:camp', 'Campaña 99');
insert into public.campana_creadores (campana_id, persona_id, piezas, activado, extra) values
  ('p99:camp', 'p99:e1', 1, false, '{"piezas_por_formato":{"Reel":1}}'),
  ('p99:camp', 'p99:e2', 1, false, '{"estado":"invitado"}'),
  ('p99:camp', 'p99:f1', 1, false, '{"estado":"invitado"}'),
  ('p99:camp', 'p99:f2', 1, false, '{}');
reset role;

-- =======================================================================================
-- 1. Deshacer «Cambiar estado a…» vuelve a «sin estado guardado»
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
select is(
  public.guardar_estado_creadores('p99:camp', '[["p99:e1"], ["p99:e2"], ["p99:f1", "p99:f2"]]', 'acepto'),
  '[{"ids": ["p99:e1"], "antes": "invitado", "previos": {"p99:e1": null}},
    {"ids": ["p99:e2"], "antes": "invitado", "previos": {"p99:e2": "invitado"}},
    {"ids": ["p99:f1", "p99:f2"], "antes": "invitado", "previos": {"p99:f1": "invitado", "p99:f2": null}}]'::jsonb,
  'el lote devuelve también el estado guardado de cada fila antes (null: no tenía)');
select is(pruebas.extra('p99:camp', 'p99:e1') ->> 'estado', 'acepto', 'e1 quedó en Aceptó');

select is(
  public.guardar_estado_creadores('p99:camp',
    '[{"ids": ["p99:e1"], "estado": "invitado", "si": "acepto", "previos": {"p99:e1": null}},
      {"ids": ["p99:e2"], "estado": "invitado", "si": "acepto", "previos": {"p99:e2": "invitado"}},
      {"ids": ["p99:f1", "p99:f2"], "estado": "invitado", "si": "acepto", "previos": {"p99:f1": "invitado", "p99:f2": null}}]',
    'invitado'),
  '[{"ids": ["p99:e1"], "antes": "acepto", "previos": {"p99:e1": "acepto"}},
    {"ids": ["p99:e2"], "antes": "acepto", "previos": {"p99:e2": "acepto"}},
    {"ids": ["p99:f1", "p99:f2"], "antes": "acepto", "previos": {"p99:f1": "acepto", "p99:f2": "acepto"}}]'::jsonb,
  'Deshacer con previos: los tres grupos vuelven');
select ok(not (pruebas.extra('p99:camp', 'p99:e1') ? 'estado'), 'e1 vuelve a no tener estado guardado (como antes del lote)');
select is(pruebas.extra('p99:camp', 'p99:e1') -> 'piezas_por_formato', '{"Reel":1}'::jsonb, 'sin tocar lo demás del extra');
select is(pruebas.extra('p99:camp', 'p99:e2') ->> 'estado', 'invitado', 'e2 vuelve a su «Invitado» guardado');
select is(pruebas.extra('p99:camp', 'p99:f1') ->> 'estado', 'invitado', 'la fundida: la fila que lo tenía guardado, igual');
select ok(not (pruebas.extra('p99:camp', 'p99:f2') ? 'estado'), 'la fundida: la que no lo tenía, sin estado guardado');
reset role;
-- el import marca que publicó: e1, sin estado guardado, se ve «Publicó» de nuevo
update public.campana_creadores set activado = true where campana_id = 'p99:camp' and persona_id = 'p99:e1';
set local role authenticated;
select pruebas.como('C');
select is(public.guardar_estado_creadores('p99:camp', '[["p99:e1"]]', 'publico'), '[]'::jsonb,
  'después del import, e1 ya se ve «Publicó» (marcarlo no cambia nada)');

-- Deshacer con previos tampoco pisa lo que otra persona cambió después
select is(public.guardar_estado_creadores('p99:camp', '[["p99:e2"]]', 'acepto'),
  '[{"ids": ["p99:e2"], "antes": "invitado", "previos": {"p99:e2": "invitado"}}]'::jsonb, 'otro lote sobre e2');
select is(public.guardar_estado_creadores('p99:camp', '[["p99:e2"]]', 'rechazo'),
  '[{"ids": ["p99:e2"], "antes": "acepto", "previos": {"p99:e2": "acepto"}}]'::jsonb, 'otra persona lo cambia después');
select is(
  public.guardar_estado_creadores('p99:camp', '[{"ids": ["p99:e2"], "si": "acepto", "previos": {"p99:e2": null}}]', 'acepto'),
  '[]'::jsonb, 'Deshacer del primero ya no lo toca');
select is(pruebas.extra('p99:camp', 'p99:e2') ->> 'estado', 'rechazo', 'queda como lo dejó la otra persona');
-- el formato de antes ({ids, estado, si}) sigue andando: el Radar desplegado antes que esta migración
select is(
  public.guardar_estado_creadores('p99:camp', '[{"ids": ["p99:e2"], "estado": "invitado", "si": "rechazo"}]', 'invitado'),
  '[{"ids": ["p99:e2"], "antes": "rechazo", "previos": {"p99:e2": "rechazo"}}]'::jsonb, 'el Deshacer de antes, sin previos, sigue igual');
select throws_ok(
  $$select public.guardar_estado_creadores('p99:camp', '[{"ids": ["p99:e2"], "si": "invitado", "previos": {"p99:e2": "no_vale"}}]', 'acepto')$$,
  '22023', null, 'un estado no válido en previos se rechaza');
reset role;

-- =======================================================================================
-- 2. Deshacer «Agregar a campaña…»: solo los que siguen sin tocar
-- =======================================================================================
select has_function('public', 'quitar_agregados', array['text', 'text[]'], 'existe quitar_agregados');
select isnt_definer('public', 'quitar_agregados', array['text', 'text[]'], 'quitar_agregados es security invoker');
select is(
  (select array_to_string(p.proconfig, ',') from pg_proc p where p.oid = 'public.quitar_agregados(text, text[])'::regprocedure),
  'search_path=""', 'quitar_agregados fija search_path vacío');
select ok(has_function_privilege('authenticated', 'public.quitar_agregados(text, text[])', 'EXECUTE'), 'authenticated la ejecuta');
select ok(not has_function_privilege('anon', 'public.quitar_agregados(text, text[])', 'EXECUTE'), 'anon no');
select is_empty($$select 1 from pg_proc p, aclexplode(p.proacl) a
  where p.oid = 'public.quitar_agregados(text, text[])'::regprocedure and a.grantee = 0$$, 'PUBLIC no');

-- C agrega ocho en lote (como «Agregar a campaña…»); después se trabaja sobre siete de ellos
set local role authenticated;
select pruebas.como('C');
insert into public.campana_creadores (campana_id, persona_id, piezas, activado, publico, extra)
select 'p99:camp', 'p99:a' || i, 1, false, false, '{"redes_seguir":[],"piezas_por_formato":{},"canje":null}'
  from generate_series(1, 8) i;
reset role;
-- se agregaron hace un rato (en una transacción now() no avanza; sin triggers, para que updated_at no vuelva a now())
set local session_replication_role = replica;
update public.campana_creadores set created_at = now() - interval '1 hour', updated_at = now() - interval '1 hour'
 where campana_id = 'p99:camp' and persona_id like 'p99:a%';
set local session_replication_role = origin;
set local role authenticated;
select pruebas.como('C');
select public.guardar_estado_creadores('p99:camp', '[["p99:a2"]]', 'acepto');
select * from public.asignar_creadores('p99:camp', array['p99:a3'], 'c9900000-0000-4000-8000-00000000000f');
insert into public.piezas_plan (campana_id, persona_id, formato) values ('p99:camp', 'p99:a4', 'Reel');
insert into public.piezas (persona_id, campana_id, red, tipo, link) values
  ('p99:a5', 'p99:camp', 'INSTA', 'reel', 'https://example.com/p99/a5');
do $$ begin perform public.crear_enlace_publico('formulario', p_campana_id => 'p99:camp', p_persona_id => 'p99:a6'); end $$;
update public.campana_creadores set piezas = 3 where campana_id = 'p99:camp' and persona_id = 'p99:a7';

-- un ajeno no ve la campaña: no quita nada
select pruebas.como('X');
select results_eq(
  $$select persona_id, motivo from public.quitar_agregados('p99:camp', array['p99:a1']) order by persona_id$$,
  $$values ('p99:a1'::text, 'no_esta'::text)$$, 'ajeno: no ve la fila, no la quita');
select pruebas.como('C');
select results_eq(
  $$select persona_id, motivo from public.quitar_agregados('p99:camp',
      array['p99:a1', 'p99:a2', 'p99:a3', 'p99:a4', 'p99:a5', 'p99:a6', 'p99:a7', 'p99:a8', 'p99:nadie']) order by persona_id$$,
  $$values ('p99:a1'::text, null::text), ('p99:a2', 'estado'), ('p99:a3', 'responsable'), ('p99:a4', 'plan'),
           ('p99:a5', 'publicaciones'), ('p99:a6', 'formulario'), ('p99:a7', 'cambios'), ('p99:a8', null), ('p99:nadie', 'no_esta')$$,
  'quita a1 y a8 (sin tocar) y dice por qué quedan los demás');
reset role;
select is(
  (select array_agg(persona_id order by persona_id) from public.campana_creadores where campana_id = 'p99:camp' and persona_id like 'p99:a%'),
  array['p99:a2', 'p99:a3', 'p99:a4', 'p99:a5', 'p99:a6', 'p99:a7'], 'los tocados siguen en la campaña');
select throws_ok($$select * from public.quitar_agregados('p99:camp', null)$$, '22023', null, 'sin ids: error');
select throws_ok(
  format($$select * from public.quitar_agregados('p99:camp', %L)$$, (select array_agg('p99:x' || i) from generate_series(1, 2001) i)),
  'VR010', null, 'más de 2000 ids: demasiados');

-- =======================================================================================
-- 3. esperando_cliente: la respuesta en un enlace revocado o vencido cuenta
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.propuestas (id, nombre, estado, seleccion) overriding system value values
  (990001, 'Respondió en un enlace revocado', 'enviada', '["p99:e1"]'),
  (990002, 'Confirmó en un enlace vencido', 'enviada', '["p99:e1"]');
do $$
begin
  perform set_config('p99.viejo', (public.crear_enlace_publico('lista', 990001)->>'id'), true);
  perform set_config('p99.nuevo', (public.crear_enlace_publico('lista', 990001)->>'id'), true);
  perform set_config('p99.venc', (public.crear_enlace_publico('lista', 990002)->>'id'), true);
  perform set_config('p99.activo2', (public.crear_enlace_publico('lista', 990002)->>'id'), true);
end $$;
reset role;
update public.enlaces_publicos set created_at = now() - interval '8 days', revocado_en = now() - interval '2 days'
 where id = current_setting('p99.viejo')::bigint;
update public.enlaces_publicos set created_at = now() - interval '40 days', expira_en = now() - interval '5 days'
 where id = current_setting('p99.venc')::bigint;
insert into public.respuestas_cliente (enlace_id, propuesta_id, persona_id, decision, created_at, updated_at) values
  (current_setting('p99.viejo')::bigint, 990001, 'p99:e1', 'si', now() - interval '3 days', now() - interval '3 days');
insert into public.confirmaciones_cliente (enlace_id, propuesta_id) values (current_setting('p99.venc')::bigint, 990002);
set local role authenticated;
select pruebas.como('C');
select ok(
  (select ultima_respuesta between now() - interval '3 days 1 minute' and now() - interval '2 days 23 hours'
     from public.esperando_cliente() where propuesta_id = 990001),
  'la respuesta en el enlace que después se revocó cuenta');
select isnt((select enviada_en from public.esperando_cliente() where propuesta_id = 990001), null,
  'enviada_en sigue siendo el enlace activo');
select is((select confirmada from public.esperando_cliente() where propuesta_id = 990002), true,
  'la confirmación en un enlace vencido cuenta');
select pruebas.como('X');
select is_empty($$select 1 from public.esperando_cliente() where propuesta_id in (990001, 990002)$$,
  'un ajeno sigue sin verlas');
reset role;

-- =======================================================================================
-- 4. notas: una borrada la ven solo su autor y un admin
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.notas (persona_id, texto) values ('p99:e1', 'Nota sintética de C');
update public.notas set borrada_en = now() where persona_id = 'p99:e1';
select is((select count(*)::int from public.notas where persona_id = 'p99:e1'), 1, 'su autor ve su nota borrada (para devolverla)');
select pruebas.como('X');
select is((select count(*)::int from public.notas where persona_id = 'p99:e1'), 0, 'otro del equipo no ve la nota borrada');
select pruebas.como('A');
select is((select count(*)::int from public.notas where persona_id = 'p99:e1'), 1, 'un admin sí (también puede devolverla)');
update public.notas set borrada_en = null where persona_id = 'p99:e1';
select pruebas.como('X');
select is((select count(*)::int from public.notas where persona_id = 'p99:e1'), 1, 'devuelta, la ve todo el equipo otra vez');
select pruebas.como('A');
update public.notas set borrada_en = now() where persona_id = 'p99:e1';
select pruebas.como('C');
update public.notas set borrada_en = null where persona_id = 'p99:e1';
select is((select borrada_en from public.notas where persona_id = 'p99:e1'), null, 'la que borró un admin, su autor la devuelve');
reset role;
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'notas' and cmd = 'SELECT'), 1,
  'notas sigue con una sola política de SELECT');
select ok(
  (select bool_and(roles = '{authenticated}') from pg_policies where schemaname = 'public' and tablename = 'notas'),
  'todas las políticas de notas son to authenticated');

-- =======================================================================================
-- 5. El índice de la clave de fusión y private.familia
-- =======================================================================================
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'personas'
                    and indexname = 'personas_clave_usuario_idx' and indexdef like '%private.clave_usuario(usuario, id)%'),
  'personas tiene el índice de la clave de fusión');
select has_function('private', 'familia', array['text'], 'existe private.familia(text)');
select is((select array_agg(x order by x) from unnest(private.familia('p99:g1')) x), array['p99:g1', 'p99:g2'],
  'familia: las filas que el Radar funde con esa');
select is(private.familia('p99:e1'), array['p99:e1'], 'familia de alguien sin fundir: solo ella');
select is(private.familia('p99:nadie'), array['p99:nadie'], 'familia de un id que no existe: ese id');
select ok(not has_function_privilege('anon', 'private.familia(text)', 'EXECUTE'), 'anon no ejecuta private.familia');
select is_empty($$select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = 'private.familia(text)'::regprocedure and a.grantee = 0$$,
  'PUBLIC no ejecuta private.familia');
select ok(pg_get_functiondef('private.estado_plan()'::regprocedure) !~ 'misma_persona', 'estado_plan ya no llama misma_persona');
select ok(pg_get_functiondef('private.vincular_pieza()'::regprocedure) !~ 'misma_persona', 'vincular_pieza tampoco');
-- y el vínculo con una fundida sigue andando, en los dos sentidos
insert into public.campanas (id, nombre) values ('p99:gc', 'Gemelas 99');
insert into public.campana_creadores (campana_id, persona_id, piezas, activado, extra) values ('p99:gc', 'p99:g1', 1, false, '{}');
insert into public.piezas_plan (campana_id, persona_id, formato) values ('p99:gc', 'p99:g1', 'Reel');
insert into public.piezas (persona_id, campana_id, red, tipo, link) values ('p99:g2', 'p99:gc', 'INSTA', 'reel', 'https://example.com/p99/g2');
select is((select estado from public.piezas_plan where campana_id = 'p99:gc'), 'publicada',
  'la publicación de la otra fila de la fundida cumple la pieza comprometida');
insert into public.piezas (persona_id, campana_id, red, tipo, link) values ('p99:g2', 'p99:gc', 'INSTA', 'story', 'https://example.com/p99/g2s');
insert into public.piezas_plan (campana_id, persona_id, formato) values ('p99:gc', 'p99:g1', 'Story');
select is((select estado from public.piezas_plan where campana_id = 'p99:gc' and formato = 'Story'), 'publicada',
  'una pieza comprometida nueva encuentra la publicación libre de la fundida');

-- =======================================================================================
-- 6. reporte_publico: lo comprometido del plan
-- =======================================================================================
insert into public.campanas (id, nombre, origen) values ('p99:rc', 'Reporte 99', 'radar');
insert into public.campana_creadores (campana_id, persona_id, piezas, activado, extra) values
  ('p99:rc', 'p99:r1', 1, false, '{"estado":"acepto","piezas_por_formato":{"Reel":1}}'),
  ('p99:rc', 'p99:r2', 2, false, '{"estado":"acepto","piezas_por_formato":{"Reel":2}}'),
  ('p99:rc', 'p99:r3', 1, false, '{"estado":"acepto","piezas_por_formato":{"Story":1}}'),
  ('p99:rc', 'p99:r4', 0, false, '{}');
insert into public.piezas_plan (campana_id, persona_id, formato) values
  ('p99:rc', 'p99:r1', 'Reel'), ('p99:rc', 'p99:r1', 'Reel'), ('p99:rc', 'p99:r1', 'Story'),
  ('p99:rc', 'p99:r4', 'Post');
set local role authenticated;
select pruebas.como('C');
do $$ begin perform set_config('p99.token', public.crear_enlace_publico('reporte', p_campana_id => 'p99:rc')->>'token', true); end $$;
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
do $$ begin perform set_config('p99.r', public.reporte_publico(current_setting('p99.token'))::text, true); end $$;
reset role;
select is(
  (select x -> 'piezas_por_formato' from jsonb_array_elements(current_setting('p99.r')::jsonb -> 'creadores') x
    where x ->> 'usuario' = 'sintetica_99r1'),
  '{"Reel": 2, "Story": 1}'::jsonb, 'con piezas comprometidas, sus piezas por formato salen del plan');
select is(
  (select x -> 'piezas_por_formato' from jsonb_array_elements(current_setting('p99.r')::jsonb -> 'creadores') x
    where x ->> 'usuario' = 'sintetica_99r2'),
  '{"Reel": 2}'::jsonb, 'sin plan, lo de su invitación, como antes');
select is(
  (select x -> 'piezas_por_formato' from jsonb_array_elements(current_setting('p99.r')::jsonb -> 'creadores') x
    where lower(ltrim(x ->> 'usuario', '@')) = 'rfundida99'),
  '{"Post": 1}'::jsonb, 'la fundida: el plan de cualquiera de sus filas');
select is(
  (select array(select jsonb_object_keys(current_setting('p99.r')::jsonb -> 'creadores' -> 0) order by 1)),
  array['activado', 'emv', 'estado', 'impresiones', 'n', 'piezas', 'piezas_por_formato', 'redes', 'seg', 'usuario'],
  'cada creador sigue con las mismas llaves');
select ok(has_function_privilege('anon', 'public.reporte_publico(text)', 'EXECUTE'), 'anon sigue ejecutando reporte_publico');
select ok(current_setting('p99.r') !~ 'p99:', 'sin ids de la base');

-- =======================================================================================
-- 7. Quitar a un creador se lleva sus piezas comprometidas
-- =======================================================================================
select has_function('public', 'quitar_de_campana', array['text', 'text[]'], 'existe quitar_de_campana');
select isnt_definer('public', 'quitar_de_campana', array['text', 'text[]'], 'quitar_de_campana es security invoker');
select is(
  (select array_to_string(p.proconfig, ',') from pg_proc p where p.oid = 'public.quitar_de_campana(text, text[])'::regprocedure),
  'search_path=""', 'quitar_de_campana fija search_path vacío');
select ok(has_function_privilege('authenticated', 'public.quitar_de_campana(text, text[])', 'EXECUTE'), 'authenticated la ejecuta');
select ok(not has_function_privilege('anon', 'public.quitar_de_campana(text, text[])', 'EXECUTE'), 'anon no');
select is_empty($$select 1 from pg_proc p, aclexplode(p.proacl) a
  where p.oid = 'public.quitar_de_campana(text, text[])'::regprocedure and a.grantee = 0$$, 'PUBLIC no');

set local role authenticated;
select pruebas.como('C');
insert into public.campana_creadores (campana_id, persona_id, piezas, activado, extra) values
  ('p99:camp', 'p99:q1', 1, false, '{"estado":"acepto"}');
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden) values
  ('p99:camp', 'p99:q1', 'INSTA', 'Reel', '2026-12-01', 0), ('p99:camp', 'p99:q1', null, 'Story', null, 1);
-- la fundida f1/f2: su plan está en f2
insert into public.piezas_plan (campana_id, persona_id, formato) values ('p99:camp', 'p99:f2', 'Post');
do $$ begin perform set_config('p99.q', public.quitar_de_campana('p99:camp', array['p99:q1'])::text, true); end $$;
select is(jsonb_array_length(current_setting('p99.q')::jsonb -> 'filas'), 1, 'devuelve la fila quitada');
select is(current_setting('p99.q')::jsonb -> 'filas' -> 0 ->> 'persona_id', 'p99:q1', 'entera, como quitar_creador');
select is(
  (select jsonb_agg(x - 'id' order by x ->> 'orden') from jsonb_array_elements(current_setting('p99.q')::jsonb -> 'plan') x),
  '[{"campana_id": "p99:camp", "persona_id": "p99:q1", "red": "INSTA", "formato": "Reel", "fecha": "2026-12-01", "orden": 0},
    {"campana_id": "p99:camp", "persona_id": "p99:q1", "red": null, "formato": "Story", "fecha": null, "orden": 1}]'::jsonb,
  'y sus piezas comprometidas, con lo que hace falta para volver a crearlas');
select is((select count(*)::int from public.piezas_plan where campana_id = 'p99:camp' and persona_id = 'p99:q1'), 0,
  'sus piezas comprometidas se fueron con él');
-- quitar_creador (el Radar de antes) también se las lleva, con todos los ids de la fundida
select is((select count(*)::int from public.quitar_creador('p99:camp', array['p99:f1', 'p99:f2'])), 2, 'quitar_creador quita la fundida');
select is((select count(*)::int from public.piezas_plan where campana_id = 'p99:camp' and persona_id in ('p99:f1', 'p99:f2')), 0,
  'y su plan, aunque esté en la otra fila');
-- con publicaciones no se quita ni se toca el plan
select throws_ok($$select public.quitar_de_campana('p99:camp', array['p99:a5'])$$, 'VR002', null,
  'con publicaciones: no (como quitar_creador)');
select pruebas.como('X');
select is(public.quitar_de_campana('p99:camp', array['p99:a4']), '{"filas": [], "plan": []}'::jsonb,
  'un ajeno no quita nada (no ve la fila; el Radar lo lee como falta de permiso)');
reset role;
select is((select count(*)::int from public.piezas_plan where campana_id = 'p99:camp' and persona_id = 'p99:a4'), 1,
  'y el plan de ese creador sigue');

select * from finish();
rollback;
