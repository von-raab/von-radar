-- S94 · Cruce con el export al importar (migración cruzar_publicaciones).
--
--   public.cruzar_publicaciones(p_campana)  security invoker: con la sesión de un miembro, la RLS limita lo que ve y
--                                           cambia; el importador la llama como service_role.
--     1. Asigna su campaña a una publicación sin campaña cuando su creador está en la campaña (Aceptó o Publicó), la
--        fecha es del período (desde a hasta + días de gracia) y su texto usa un hashtag de la campaña o menciona una
--        cuenta de la marca, con UNA sola campaña (con dos, "dudosa"). El trigger de S87 deja publicada la pieza
--        comprometida.
--     2. Revisa las piezas de campaña: extra.chequeo = {divulga, hashtag, mencion, revisado}; null si no se sabe.
--     3. Devuelve por campaña {asignadas, publicadas, dudosas, vencidas_sin_post, sin_divulgacion, sin_hashtag,
--        sin_mencion, asignadas_ids}.
--
-- Todo sintético: A admin, C crea las campañas (equipo), X ajeno (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c9400000-0000-4000-8000-00000000000a', 'prueba94.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c9400000-0000-4000-8000-00000000000c', 'prueba94.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c9400000-0000-4000-8000-00000000000f', 'prueba94.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba94.admin@vonraab.com', 'admin', 'Admin Noventaycuatro'),
  ('prueba94.crea@vonraab.com', 'equipo', 'Crea Noventaycuatro'),
  ('prueba94.ajeno@vonraab.com', 'equipo', 'Ajeno Noventaycuatro');
update public.config_equipo set exigir_codigo_admins = false, cfg = '{}'::jsonb where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c9400000-0000-4000-8000-00000000000a' when 'C' then 'c9400000-0000-4000-8000-00000000000c'
                 else 'c9400000-0000-4000-8000-00000000000f' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert, update on pruebas.fichas to authenticated, anon;
-- La foto de lo que el cruce puede cambiar (para ver que una segunda corrida no cambia nada).
create function pruebas.foto() returns text language sql as $$
  select md5(coalesce((select string_agg(format('%s|%s|%s', id, campana_id, extra), ',' order by id)
                         from public.piezas where persona_id like 'prueba94:%'), '')
          || coalesce((select string_agg(format('%s|%s|%s', id, estado, pieza_id), ',' order by id)
                         from public.piezas_plan where persona_id like 'prueba94:%'), ''));
$$;
grant execute on function pruebas.foto() to authenticated;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba94:p1', 'sintetica_941', 'sintetica_941', 'manual'),
  ('prueba94:p2', 'sintetica_942', 'sintetica_942', 'manual'),
  ('prueba94:p3', 'sintetica_943', 'sintetica_943', 'manual'),
  ('prueba94:p4', 'sintetica_944', 'sintetica_944', 'manual'),
  ('prueba94:p5', 'sintetica_945', 'sintetica_945', 'manual'),
  ('prueba94:p6', 'sintetica_946', 'sintetica_946', 'manual');

-- =======================================================================================
-- 1. La función
-- =======================================================================================
select has_function('public', 'cruzar_publicaciones', array['text'], 'existe cruzar_publicaciones(text)');
select ok(not (select prosecdef from pg_proc where oid = 'public.cruzar_publicaciones(text)'::regprocedure),
  'es security invoker: la RLS de quien la llama limita lo que ve y cambia');
select ok((select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.cruzar_publicaciones(text)'::regprocedure),
  'search_path vacío');
select ok(not has_function_privilege('anon', 'public.cruzar_publicaciones(text)', 'EXECUTE'), 'anon no la llama');
select ok(has_function_privilege('authenticated', 'public.cruzar_publicaciones(text)', 'EXECUTE'), 'el equipo la llama');
select ok(has_function_privilege('service_role', 'public.cruzar_publicaciones(text)', 'EXECUTE'), 'el importador la llama');
select ok(not has_function_privilege('anon', 'private.chequeo_pieza(jsonb, jsonb, text[])', 'EXECUTE'),
  'anon no llama el helper del chequeo');
select is(private.etiqueta(' #Colaboración '), 'colaboracion', 'una etiqueta se compara sin #, tildes ni mayúsculas');
select is(private.etiqueta('skin care'), 'skincare', 'ni espacios (la keyword "skin care" calza con #skincare)');

-- =======================================================================================
-- 2. Las campañas, armadas por C (equipo)
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre, origen, desde, hasta, extra) values
  ('prueba94:camp', 'Campaña 94', 'radar', '2026-08-01', '2026-08-31',
   '{"keywords": ["sintetico"], "cuentas_marca": ["cuenta_ficticia"]}'),
  ('prueba94:otra', 'Otra 94', 'radar', '2026-08-01', '2026-08-31', '{"keywords": ["Sintético"]}');
insert into public.campana_creadores (campana_id, persona_id, extra) values
  ('prueba94:camp', 'prueba94:p1', '{"estado": "acepto"}'),
  ('prueba94:camp', 'prueba94:p2', '{"estado": "acepto"}'),
  ('prueba94:camp', 'prueba94:p3', '{"estado": "publico"}'),
  ('prueba94:camp', 'prueba94:p4', '{"estado": "acepto"}'),
  ('prueba94:camp', 'prueba94:p5', '{"estado": "invitado"}'),
  ('prueba94:otra', 'prueba94:p4', '{"estado": "acepto"}');
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha) values
  ('prueba94:camp', 'prueba94:p1', 'INSTA', 'Reel', '2026-08-10'),
  ('prueba94:camp', 'prueba94:p2', 'INSTA', 'Reel', '2026-08-05');

-- X arma la suya, que C no ve.
select pruebas.como('X');
insert into public.campanas (id, nombre, origen, desde, hasta, extra) values
  ('prueba94:ajena', 'Ajena 94', 'radar', '2026-10-01', '2026-10-31', '{"keywords": ["ajena"]}');
insert into public.campana_creadores (campana_id, persona_id, extra) values
  ('prueba94:ajena', 'prueba94:p6', '{"estado": "acepto"}');
reset role;

-- Lo que trae el importador (sin campaña), con su texto. Y una pieza de campaña registrada a mano, sin texto.
insert into public.piezas (persona_id, red, tipo, fecha, link, extra) values
  -- p1, con el hashtag de la campaña: se asigna y su Reel comprometido queda publicado
  ('prueba94:p1', 'INSTA', 'IG_VIDEO', '2026-08-11', 'https://example.com/94/p1-a',
   '{"texto": {"hashtags": ["sintetico", "prueba"], "menciones": [], "divulga": false}}'),
  -- p1, con la mención de la marca, un día después del término: entra por el día de gracia
  ('prueba94:p1', 'INSTA', 'IG_VIDEO', '2026-09-01', 'https://example.com/94/p1-b',
   '{"texto": {"hashtags": [], "menciones": ["cuenta_ficticia"], "divulga": true}}'),
  -- p1, tres días después: fuera del período y de la gracia
  ('prueba94:p1', 'INSTA', 'IG_VIDEO', '2026-09-03', 'https://example.com/94/p1-c',
   '{"texto": {"hashtags": ["sintetico"], "menciones": [], "divulga": false}}'),
  -- p3, sin texto: no hay cómo saber que es de la campaña
  ('prueba94:p3', 'INSTA', 'IG_VIDEO', '2026-08-12', 'https://example.com/94/p3-a', '{}'),
  -- p4, con el hashtag de las dos campañas en que está: dudosa
  ('prueba94:p4', 'INSTA', 'IG_VIDEO', '2026-08-12', 'https://example.com/94/p4-a',
   '{"texto": {"hashtags": ["sintetico"], "menciones": [], "divulga": false}}'),
  -- p5 sigue "Invitado": no se le asigna aunque calce
  ('prueba94:p5', 'INSTA', 'IG_VIDEO', '2026-08-12', 'https://example.com/94/p5-a',
   '{"texto": {"hashtags": ["sintetico"], "menciones": [], "divulga": false}}'),
  -- p6, de la campaña de X
  ('prueba94:p6', 'INSTA', 'IG_VIDEO', '2026-10-05', 'https://example.com/94/p6-a',
   '{"texto": {"hashtags": ["ajena"], "menciones": [], "divulga": false}}');
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link, extra) values
  ('prueba94:p3', 'prueba94:camp', 'INSTA', 'reel', '2026-08-20', 'https://example.com/94/p3-radar', '{"origen": "radar"}');
insert into pruebas.fichas select 'p1a', id::text from public.piezas where link = 'https://example.com/94/p1-a';
insert into pruebas.fichas select 'p1b', id::text from public.piezas where link = 'https://example.com/94/p1-b';

-- =======================================================================================
-- 3. RLS: un equipo solo cruza lo que ve
-- =======================================================================================
set local role authenticated;
select pruebas.como('X');
insert into pruebas.fichas select 'x', public.cruzar_publicaciones()::text;
select ok(not ((select valor::jsonb from pruebas.fichas where clave = 'x')->'campanas' ? 'prueba94:camp'),
  'un ajeno no ve la campaña de C en el resumen');
select is(((select valor::jsonb from pruebas.fichas where clave = 'x')->'campanas'->'prueba94:ajena'->>'asignadas')::int, 1,
  'un ajeno cruza su propia campaña');
select pruebas.como('C');
select is((select count(*)::int from public.piezas where persona_id = 'prueba94:p1' and campana_id is not null), 0,
  'lo que corrió el ajeno no tocó las publicaciones de la campaña de C');

-- =======================================================================================
-- 4. La corrida de C
-- =======================================================================================
insert into pruebas.fichas select 'r1', public.cruzar_publicaciones()::text;
select is((select campana_id from public.piezas where link = 'https://example.com/94/p1-a'), 'prueba94:camp',
  'asigna con el hashtag de la campaña');
select is((select campana_id from public.piezas where link = 'https://example.com/94/p1-b'), 'prueba94:camp',
  'asigna con la mención de la marca, dentro de los días de gracia');
select is((select campana_id from public.piezas where link = 'https://example.com/94/p1-c'), null,
  'fuera del período y de la gracia, no');
select is((select campana_id from public.piezas where link = 'https://example.com/94/p3-a'), null, 'no asigna sin texto');
select is((select campana_id from public.piezas where link = 'https://example.com/94/p4-a'), null,
  'con dos campañas que calzan, no asigna (dudosa)');
select is((select campana_id from public.piezas where link = 'https://example.com/94/p5-a'), null,
  'a un creador que sigue Invitado, no');
select results_eq(
  $$select estado, pieza_id from public.piezas_plan where persona_id = 'prueba94:p1'$$,
  $$select 'publicada'::text, valor::bigint from pruebas.fichas where clave = 'p1a'$$,
  'el Reel comprometido de p1 quedó publicado con su post (el vínculo de S87)');
select is((select estado from public.piezas_plan where persona_id = 'prueba94:p2'), 'pendiente', 'el de p2 sigue pendiente');

select is((select (extra->'chequeo') - 'revisado' from public.piezas where link = 'https://example.com/94/p1-a'),
  '{"divulga": false, "hashtag": true, "mencion": false}'::jsonb, 'p1-a: sin #ad y sin mención, con el hashtag');
select is((select (extra->'chequeo') - 'revisado' from public.piezas where link = 'https://example.com/94/p1-b'),
  '{"divulga": true, "hashtag": false, "mencion": true}'::jsonb, 'p1-b: declara la publicidad y menciona la marca');
select is((select extra->'chequeo'->>'revisado' from public.piezas where link = 'https://example.com/94/p1-a'),
  ((now() at time zone 'America/Santiago')::date)::text, 'revisado: la fecha de hoy en Chile');
select ok((select not (extra ? 'chequeo') from public.piezas where link = 'https://example.com/94/p3-radar'),
  'una pieza sin texto no lleva chequeo: nunca falso por falta de datos');
select is((select extra->>'origen' from public.piezas where link = 'https://example.com/94/p1-a'), null,
  'el resto de extra queda igual');

select is((select valor::jsonb from pruebas.fichas where clave = 'r1')->'campanas'->'prueba94:camp',
  jsonb_build_object('asignadas', 2, 'publicadas', 1, 'dudosas', 1, 'vencidas_sin_post', 1, 'sin_divulgacion', 1,
    'sin_hashtag', 1, 'sin_mencion', 1,
    'asignadas_ids', (select jsonb_agg(valor::bigint order by valor::bigint) from pruebas.fichas where clave in ('p1a', 'p1b'))),
  'el resumen de la campaña: asignadas, publicadas, dudosas, vencidas sin post y lo que falta');
select is(((select valor::jsonb from pruebas.fichas where clave = 'r1')->'campanas'->'prueba94:otra'->>'dudosas')::int, 1,
  'la dudosa se cuenta también en la otra campaña');
select is((select valor::jsonb from pruebas.fichas where clave = 'r1')->>'fecha',
  ((now() at time zone 'America/Santiago')::date)::text, 'con la fecha de hoy');

-- =======================================================================================
-- 5. Idempotente: correrla dos veces da lo mismo
-- =======================================================================================
insert into pruebas.fichas select 'foto1', pruebas.foto();
insert into pruebas.fichas select 'r2', public.cruzar_publicaciones()::text;
select is(pruebas.foto(), (select valor from pruebas.fichas where clave = 'foto1'),
  'una segunda corrida no cambia ninguna pieza ni pieza comprometida');
select is(((select valor::jsonb from pruebas.fichas where clave = 'r2')->'campanas'->'prueba94:camp')
    - 'asignadas' - 'publicadas' - 'asignadas_ids',
  ((select valor::jsonb from pruebas.fichas where clave = 'r1')->'campanas'->'prueba94:camp')
    - 'asignadas' - 'publicadas' - 'asignadas_ids',
  'y cuenta lo mismo (vencidas, dudosas, lo que falta)');
select is(((select valor::jsonb from pruebas.fichas where clave = 'r2')->'campanas'->'prueba94:camp'->>'asignadas')::int, 0,
  'sin nada nuevo que asignar');

-- =======================================================================================
-- 6. Solo una campaña (el botón "Revisar publicaciones") y Ajustes
-- =======================================================================================
insert into pruebas.fichas select 'r3', public.cruzar_publicaciones('prueba94:otra')::text;
select is((select array_agg(k) from jsonb_object_keys((select valor::jsonb from pruebas.fichas where clave = 'r3')->'campanas') k),
  array['prueba94:otra'], 'con una campaña, solo esa');

reset role;
update public.config_equipo set cfg = '{"dias_gracia_post": 3, "divulgacion": ["publi"]}'::jsonb where id;
set local role authenticated;
select pruebas.como('C');
insert into pruebas.fichas select 'r4', public.cruzar_publicaciones('prueba94:camp')::text;
select is((select campana_id from public.piezas where link = 'https://example.com/94/p1-c'), 'prueba94:camp',
  'con 3 días de gracia, la del 3 de septiembre sí entra');
select is((select extra->'chequeo'->>'divulga' from public.piezas where link = 'https://example.com/94/p1-b'), 'true',
  'divulga por el caption aunque Ajustes cambie las palabras');

reset role;
select is((select campana_id from public.piezas where link = 'https://example.com/94/p6-a'), 'prueba94:ajena',
  'la publicación de la campaña de X la asignó X, y C no la tocó');
set local role authenticated;

-- Un no miembro no la puede usar.
select set_config('request.jwt.claims', json_build_object('sub', 'c9400000-0000-4000-8000-0000000000ff',
  'role', 'authenticated')::text, true);
select throws_ok($$select public.cruzar_publicaciones()$$, '42501', null::text, 'quien no es del equipo no la usa');

reset role;
select * from finish();
rollback;
