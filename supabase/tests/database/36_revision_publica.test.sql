-- S97 · Aprobación de contenido: el enlace del cliente (migración revision_publica).
--
--   enlaces_publicos     el tipo `revision` (recurso: una campaña); crear_enlace_publico lo acepta (pide ver la campaña,
--                        14 días por defecto) y renovar_enlace también.
--   revision_publica     (anon) la campaña y sus piezas en Por revisar, Cambios pedidos o Aprobada, con los comentarios
--                        que no son internos. Nunca contactos, tarifas, nombres ni correos del equipo. Archivada:
--                        {disponible: false}. Token ajeno, vencido o revocado: enlace_no_valido.
--   revisar_pieza        (anon) aprobar o pedir cambios (con comentario, hasta 1.000) una pieza de la campaña del enlace
--                        que esté en Por revisar; el comentario queda del cliente y no interno; 60 por minuto.
--   Avisos (S92)         cliente_reviso, agrupado por campaña, a quienes están a cargo y al responsable del creador; sin
--                        el comentario en el detalle.
--   Historial (S85)      "el cliente aprobó / pidió cambios" (origen cliente, sin actor).
--
-- Todo sintético: A admin, C crea la campaña (equipo), R sigue al creador (equipo), X ajeno (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c9700000-0000-4000-8000-00000000000a', 'prueba97.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c9700000-0000-4000-8000-00000000000c', 'prueba97.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c9700000-0000-4000-8000-00000000000d', 'prueba97.sigue@vonraab.com', 'authenticated', 'authenticated'),
  ('c9700000-0000-4000-8000-00000000000f', 'prueba97.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba97.admin@vonraab.com', 'admin', 'Admin Noventaysiete'),
  ('prueba97.crea@vonraab.com', 'equipo', 'Crea Noventaysiete'),
  ('prueba97.sigue@vonraab.com', 'equipo', 'Sigue Noventaysiete'),
  ('prueba97.ajeno@vonraab.com', 'equipo', 'Ajeno Noventaysiete');
update public.config_equipo set exigir_codigo_admins = false where id;

\ir _como.psql
create function pruebas.como(p_quien text) returns void language sql as $$
  select case p_quien when 'anon' then pruebas.claims('{"role":"anon"}') else pruebas.como_sub(case p_quien
    when 'A' then 'c9700000-0000-4000-8000-00000000000a' when 'C' then 'c9700000-0000-4000-8000-00000000000c'
    when 'R' then 'c9700000-0000-4000-8000-00000000000d' else 'c9700000-0000-4000-8000-00000000000f' end) end $$;
grant execute on function pruebas.como(text) to authenticated, anon;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert, update on pruebas.fichas to authenticated, anon;
create function pruebas.v(p_clave text) returns text language sql stable as $$
  select valor from pruebas.fichas where clave = p_clave;
$$;
create function pruebas.id(p_clave text) returns bigint language sql stable as $$
  select valor::bigint from pruebas.fichas where clave = p_clave;
$$;
grant execute on function pruebas.v(text), pruebas.id(text) to authenticated, anon;
-- S111: el link del borrador que el cliente vio (revisar_pieza lo recibe)
create function pruebas.link(p_clave text) returns text language sql stable as $$
  select 'https://example.com/97/' || pruebas.id(p_clave);
$$;
grant execute on function pruebas.link(text) to authenticated, anon;
-- Todas las llaves de un JSON, a cualquier profundidad
create function pruebas.llaves(j jsonb) returns setof text language sql immutable as $$
  with recursive r(v) as (
    select j
    union all
    select x.value from r cross join lateral (
      select e.value from jsonb_each(case when jsonb_typeof(r.v) = 'object' then r.v else '{}' end) e
      union all
      select a.value from jsonb_array_elements(case when jsonb_typeof(r.v) = 'array' then r.v else '[]' end) a
    ) x
  )
  select distinct k.key from r cross join lateral jsonb_object_keys(case when jsonb_typeof(r.v) = 'object' then r.v else '{}' end) k(key);
$$;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba97:p1', 'sintetica_971', 'sintetica_971', 'manual'),
  ('prueba97:p2', 'sintetica_972', 'sintetica_972', 'manual');

-- =======================================================================================
-- 1. Estructura y permisos
-- =======================================================================================
select has_function('public', 'revision_publica', array['text'], 'existe revision_publica(text)');
select has_function('public', 'revisar_pieza', array['text', 'bigint', 'text', 'text', 'text'],
  'existe revisar_pieza(text, bigint, text, text, text) (S111: con el borrador que vio el cliente)');
select ok((select bool_and(p.prosecdef and 'search_path=""' = any(p.proconfig)) from pg_proc p
            where p.oid in ('public.revision_publica(text)'::regprocedure,
                            'public.revisar_pieza(text, bigint, text, text, text)'::regprocedure,
                            'private.avisos_revision()'::regprocedure)),
  'las dos RPC públicas y el trigger de avisos son security definer con search_path vacío');
select ok(has_function_privilege('anon', 'public.revision_publica(text)', 'EXECUTE'), 'anon ejecuta revision_publica');
select ok(has_function_privilege('authenticated', 'public.revision_publica(text)', 'EXECUTE'), 'authenticated ejecuta revision_publica');
select ok(has_function_privilege('anon', 'public.revisar_pieza(text, bigint, text, text, text)', 'EXECUTE'), 'anon ejecuta revisar_pieza');
select ok(has_function_privilege('authenticated', 'public.revisar_pieza(text, bigint, text, text, text)', 'EXECUTE'),
  'authenticated ejecuta revisar_pieza');
select ok(not has_function_privilege('service_role', 'public.revisar_pieza(text, bigint, text, text, text)', 'EXECUTE'),
  'service_role no ejecuta revisar_pieza (solo anon y authenticated)');
select ok(not has_function_privilege('anon', 'private.avisos_revision()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.avisos_revision()', 'EXECUTE'), 'nadie llama el trigger de avisos');
select ok(not has_table_privilege('anon', 'public.piezas_plan', 'SELECT'), 'anon sigue sin leer piezas_plan');
select ok(not has_table_privilege('anon', 'public.pieza_comentarios', 'SELECT'), 'anon sigue sin leer pieza_comentarios');

-- =======================================================================================
-- 2. Las fichas: una campaña con aprobación (C la crea, R sigue a p1) y otra campaña
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre, cliente, origen, extra) values
  ('prueba97:camp', 'Campaña 97', 'Marca Sintética 97', 'radar', '{"aprobacion": true}'),
  ('prueba97:otra', 'Otra 97', 'Marca Sintética 97', 'radar', '{"aprobacion": true}');
insert into public.campana_creadores (campana_id, persona_id, extra) values
  ('prueba97:camp', 'prueba97:p1', '{"tarifa": 777000, "email": "contacto97@example.com"}'),
  ('prueba97:camp', 'prueba97:p2', '{}'),
  ('prueba97:otra', 'prueba97:p1', '{}');
update public.campana_creadores set responsable = 'c9700000-0000-4000-8000-00000000000d'
 where campana_id = 'prueba97:camp' and persona_id = 'prueba97:p1';
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden) values
  ('prueba97:camp', 'prueba97:p1', 'INSTA', 'Reel', '2027-05-10', 0),
  ('prueba97:camp', 'prueba97:p1', 'INSTA', 'Story', '2027-05-12', 1),
  ('prueba97:camp', 'prueba97:p2', 'TIK_TOK', 'Video TikTok', '2027-05-14', 0),
  ('prueba97:camp', 'prueba97:p2', 'INSTA', 'Reel', '2027-05-16', 1),
  ('prueba97:otra', 'prueba97:p1', 'INSTA', 'Reel', '2027-05-20', 0);
insert into pruebas.fichas select 'reel', id::text from public.piezas_plan where campana_id = 'prueba97:camp' and persona_id = 'prueba97:p1' and formato = 'Reel';
insert into pruebas.fichas select 'story', id::text from public.piezas_plan where campana_id = 'prueba97:camp' and formato = 'Story';
insert into pruebas.fichas select 'tiktok', id::text from public.piezas_plan where campana_id = 'prueba97:camp' and formato = 'Video TikTok';
insert into pruebas.fichas select 'pendiente', id::text from public.piezas_plan where campana_id = 'prueba97:camp' and persona_id = 'prueba97:p2' and formato = 'Reel';
insert into pruebas.fichas select 'otra', id::text from public.piezas_plan where campana_id = 'prueba97:otra';
update public.piezas_plan set borrador_link = 'https://example.com/97/' || id
 where id in (pruebas.id('reel'), pruebas.id('story'), pruebas.id('tiktok'), pruebas.id('otra'));
select public.cambiar_estado_pieza(pruebas.id('reel'), 'por_revisar');
select public.cambiar_estado_pieza(pruebas.id('story'), 'por_revisar');
select public.cambiar_estado_pieza(pruebas.id('tiktok'), 'por_revisar');
select public.cambiar_estado_pieza(pruebas.id('otra'), 'por_revisar');
-- story: aprobada; tiktok: con un pedido de cambios para el cliente y un comentario interno
select public.cambiar_estado_pieza(pruebas.id('story'), 'aprobada');
select public.cambiar_estado_pieza(pruebas.id('tiktok'), 'cambios', 'Falta el código de descuento', false);
insert into public.pieza_comentarios (pieza_plan_id, texto, interno) values
  (pruebas.id('tiktok'), 'Nota interna: tarifa alta, negociar', true),
  (pruebas.id('reel'), 'Interno secreto del reel', true);
select public.cambiar_estado_pieza(pruebas.id('tiktok'), 'por_revisar');

-- El enlace: C ve la campaña y lo crea; X no la ve
insert into pruebas.fichas values ('token', public.crear_enlace_publico('revision', p_campana_id => 'prueba97:camp') ->> 'token');
insert into pruebas.fichas values ('token_otra', public.crear_enlace_publico('revision', p_campana_id => 'prueba97:otra') ->> 'token');
insert into pruebas.fichas values ('reporte', public.crear_enlace_publico('reporte', p_campana_id => 'prueba97:camp') ->> 'token');
reset role;

insert into pruebas.fichas select 'enlace', id::text from public.enlaces_publicos where token_hash = private.hash_token(pruebas.v('token'));
select is((select expira_en from public.enlaces_publicos where token_hash = private.hash_token(pruebas.v('token'))),
  now() + interval '14 days', 'una revisión sin fecha vence a los 14 días');
select is((select tipo from public.enlaces_publicos where token_hash = private.hash_token(pruebas.v('token'))),
  'revision', 'queda como enlace de revisión');
select is((select max_usos from public.enlaces_publicos where token_hash = private.hash_token(pruebas.v('token'))),
  null::integer, 'sin tope de usos');

set local role authenticated;
select pruebas.como('X');
select throws_ok($$select public.crear_enlace_publico('revision', p_campana_id => 'prueba97:camp')$$,
  '42501', null::text, 'quien no ve la campaña no crea su revisión');
select pruebas.como('C');
select throws_ok($$select public.crear_enlace_publico('revision')$$,
  '23514', null::text, 'una revisión sin campaña: no');
select throws_ok($$select public.crear_enlace_publico('revision', p_campana_id => 'prueba97:camp', p_persona_id => 'prueba97:p1')$$,
  '23514', null::text, 'una revisión apunta solo a la campaña');
select is((public.renovar_enlace(pruebas.id('enlace'), 30)
           ->> 'expira_en')::timestamptz, now() + interval '30 days', 'quien la creó la renueva (30 días)');
reset role;

-- =======================================================================================
-- 3. revision_publica: lo justo, sin internos, contactos, tarifas ni nombres del equipo
-- =======================================================================================
set local role anon;
select pruebas.como('anon');
insert into pruebas.fichas values ('r', public.revision_publica(pruebas.v('token'))::text);
reset role;

select is((pruebas.v('r')::jsonb ->> 'disponible')::boolean, true, 'disponible');
select is(pruebas.v('r')::jsonb -> 'campana', '{"nombre": "Campaña 97", "cliente": "Marca Sintética 97"}'::jsonb,
  'la campaña: nombre y cliente, nada más');
select set_eq(
  $$select (x ->> 'id')::bigint from jsonb_array_elements(pruebas.v('r')::jsonb -> 'piezas') x$$,
  $$values (pruebas.id('reel')), (pruebas.id('story')), (pruebas.id('tiktok'))$$,
  'solo las piezas en Por revisar, Cambios pedidos o Aprobada de esta campaña (no la pendiente ni la de otra)');
select results_eq(
  $$select x ->> 'estado', x -> 'creador' ->> 'usuario', x -> 'creador' ->> 'red', x ->> 'formato', x ->> 'fecha', x ->> 'borrador_link'
      from jsonb_array_elements(pruebas.v('r')::jsonb -> 'piezas') x where (x ->> 'id')::bigint = pruebas.id('reel')$$,
  $$values ('por_revisar', 'sintetica_971', 'INSTA', 'Reel', '2027-05-10', 'https://example.com/97/' || pruebas.id('reel'))$$,
  'cada pieza: estado, creador (usuario y red), formato, fecha y el link del borrador');
select set_eq($$select pruebas.llaves(pruebas.v('r')::jsonb)$$,
  $$values ('disponible'), ('campana'), ('nombre'), ('cliente'), ('piezas'), ('id'), ('creador'), ('usuario'), ('red'),
           ('formato'), ('fecha'), ('estado'), ('borrador_link'), ('comentarios'), ('texto'), ('origen'), ('creado')$$,
  'las llaves del JSON son solo esas (ni autor, ni tarifa, ni contacto, ni interno)');
select is(
  (select array_agg(c ->> 'texto' order by c ->> 'creado')
     from jsonb_array_elements(pruebas.v('r')::jsonb -> 'piezas') x, jsonb_array_elements(x -> 'comentarios') c
    where (x ->> 'id')::bigint = pruebas.id('tiktok')),
  array['Falta el código de descuento'], 'de los comentarios, solo los que no son internos');
select is((select count(*)::int from jsonb_array_elements(pruebas.v('r')::jsonb -> 'piezas') x, jsonb_array_elements(x -> 'comentarios') c
            where c ->> 'origen' <> 'equipo'), 0, 'el comentario del equipo sale con origen equipo (la página dice "Von Raab")');
select ok(pruebas.v('r') !~* 'interna|secreto|777000|contacto97|Noventaysiete|vonraab\.com',
  'en ninguna parte: comentarios internos, tarifa, contacto, nombres ni correos del equipo');
select ok(strpos(pruebas.v('r'), 'example.com/97/' || pruebas.id('otra') || '"') = 0, 'nada de la otra campaña');
select is((select usos from public.enlaces_publicos where token_hash = private.hash_token(pruebas.v('token'))), 1,
  'abrirla cuenta un uso');

-- Tokens que no sirven
set local role anon;
select pruebas.como('anon');
select throws_ok($$select public.revision_publica(pruebas.v('reporte'))$$, 'P0001', 'enlace_no_valido',
  'el token de otro tipo (un reporte) no abre la revisión');
select throws_ok($$select public.revision_publica('x')$$, 'P0001', 'enlace_no_valido', 'un token inventado: no');
reset role;
update public.enlaces_publicos set created_at = now() - interval '20 days', expira_en = now() - interval '1 second'
 where token_hash = private.hash_token(pruebas.v('token_otra'));
set local role anon;
select pruebas.como('anon');
select throws_ok($$select public.revision_publica(pruebas.v('token_otra'))$$, 'P0001', 'enlace_no_valido', 'vencido: no');
select throws_ok($$select public.revisar_pieza(pruebas.v('token_otra'), pruebas.id('otra'), 'aprobada', pruebas.link('otra'), null)$$,
  'P0001', 'enlace_no_valido', 'con un enlace vencido no se revisa');
reset role;

-- =======================================================================================
-- 4. revisar_pieza
-- =======================================================================================
set local role anon;
select pruebas.como('anon');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('otra'), 'aprobada', pruebas.link('otra'), null)$$,
  'P0001', 'pieza_ajena', 'una pieza de otra campaña: no');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('pendiente'), 'aprobada', pruebas.link('pendiente'), null)$$,
  'P0001', 'pieza_no_por_revisar', 'una pieza pendiente: no');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('story'), 'cambios', pruebas.link('story'), 'Otra cosa')$$,
  'P0001', 'pieza_no_por_revisar', 'una pieza ya aprobada: no');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('reel'), 'publicada', pruebas.link('reel'), null)$$,
  'P0001', 'decision_no_valida', 'solo aprobar o pedir cambios');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('reel'), 'cambios', pruebas.link('reel'), '   ')$$,
  'P0001', 'falta_comentario', 'pedir cambios sin comentario: no');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('reel'), 'cambios', pruebas.link('reel'), repeat('x', 1001))$$,
  'P0001', 'comentario_largo', 'un comentario de más de 1.000: no');
select is(public.revisar_pieza(pruebas.v('token'), pruebas.id('reel'), 'aprobada', pruebas.link('reel'), null) ->> 'estado', 'aprobada',
  'el cliente aprueba el reel');
select is(public.revisar_pieza(pruebas.v('token'), pruebas.id('tiktok'), 'cambios', pruebas.link('tiktok'), 'Cambien la música, por favor') -> 'comentario' ->> 'origen',
  'cliente', 'el cliente pide cambios en el TikTok, con su comentario');
reset role;

select results_eq(
  $$select estado, revisado_por is null, revisado_en is not null from public.piezas_plan where id = pruebas.id('reel')$$,
  $$values ('aprobada'::text, true, true)$$, 'el reel queda aprobado, sin nadie del equipo como revisor');
select results_eq(
  $$select autor, origen, interno, accion, campana_id from public.pieza_comentarios
     where pieza_plan_id = pruebas.id('tiktok') and texto = 'Cambien la música, por favor'$$,
  $$values (null::uuid, 'cliente'::text, false, 'cambios'::text, 'prueba97:camp'::text)$$,
  'su comentario: sin autor, del cliente, no interno, con accion cambios');
select is((select estado from public.piezas_plan where id = pruebas.id('tiktok')), 'cambios', 'el TikTok queda en Cambios pedidos');

-- Historial: "el cliente aprobó / pidió cambios"
select set_has(
  $$select detalle ->> 'cambio' from public.historial
     where campana_id = 'prueba97:camp' and origen = 'cliente' and actor is null and detalle ->> 'plan_id' in
       (pruebas.id('reel')::text, pruebas.id('tiktok')::text)$$,
  $$values ('aprobada'), ('cambios'), ('comentario')$$, 'el historial dice que el cliente aprobó, pidió cambios y comentó');

-- Avisos: uno por persona a cargo (agrupado), sin el comentario
select results_eq(
  $$select para, detalle ->> 'n', de from public.avisos where tipo = 'cliente_reviso' and campana_id = 'prueba97:camp' order by para$$,
  $$values ('c9700000-0000-4000-8000-00000000000c'::uuid, '2', null::uuid), ('c9700000-0000-4000-8000-00000000000d'::uuid, '1', null::uuid)$$,
  'C (la creó) recibe un aviso agrupado con n = 2; R, solo el de su creador (n = 1); X nada');
select is((select count(*)::int from public.avisos where tipo = 'cliente_reviso' and detalle::text ~* 'música|favor'), 0,
  'el detalle no trae el comentario del cliente');
select is((select detalle ->> 'decision' from public.avisos where tipo = 'cliente_reviso'
            and para = 'c9700000-0000-4000-8000-00000000000c'), 'cambios', 'el detalle dice la última decisión');
select results_eq(
  $$select (detalle ->> 'aprobadas')::int, (detalle ->> 'con_cambios')::int from public.avisos
     where tipo = 'cliente_reviso' and para = 'c9700000-0000-4000-8000-00000000000c'$$,
  $$values (1, 1)$$, 'y cuántas aprobó y en cuántas pidió cambios');

-- Lo que el cliente decidió lo ve el equipo
set local role authenticated;
select pruebas.como('C');
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('tiktok') and origen = 'cliente'), 1,
  'C ve el comentario del cliente');
reset role;

-- =======================================================================================
-- 5. 60 decisiones por enlace por minuto
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
select public.cambiar_estado_pieza(pruebas.id('tiktok'), 'por_revisar');
reset role;
update public.enlaces_publicos set respuestas_desde = now(), respuestas_en_minuto = 60
 where token_hash = private.hash_token(pruebas.v('token'));
set local role anon;
select pruebas.como('anon');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('tiktok'), 'aprobada', pruebas.link('tiktok'), null)$$,
  'P0001', 'demasiadas_respuestas', 'la decisión 61 del minuto: Vas muy rápido');
reset role;
select is((select estado from public.piezas_plan where id = pruebas.id('tiktok')), 'por_revisar', 'y no se guardó');
update public.enlaces_publicos set respuestas_desde = now() - interval '61 seconds'
 where token_hash = private.hash_token(pruebas.v('token'));
set local role anon;
select pruebas.como('anon');
select is(public.revisar_pieza(pruebas.v('token'), pruebas.id('tiktok'), 'aprobada', pruebas.link('tiktok'), 'Ahora sí') ->> 'estado', 'aprobada',
  'pasado el minuto, vuelve a guardar');
reset role;

-- =======================================================================================
-- 6. Campaña archivada y enlace revocado
-- =======================================================================================
update public.campanas set archivada_en = now() where id = 'prueba97:camp';
set local role anon;
select pruebas.como('anon');
select is(public.revision_publica(pruebas.v('token')), '{"disponible": false}'::jsonb, 'campaña archivada: {disponible: false}');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('reel'), 'aprobada', pruebas.link('reel'), null)$$,
  'P0001', 'revision_no_disponible', 'en una campaña archivada no se revisa');
reset role;
update public.campanas set archivada_en = null where id = 'prueba97:camp';
update public.enlaces_publicos set revocado_en = now() where token_hash = private.hash_token(pruebas.v('token'));
set local role anon;
select pruebas.como('anon');
select throws_ok($$select public.revision_publica(pruebas.v('token'))$$, 'P0001', 'enlace_no_valido', 'revocado: no abre');
select throws_ok($$select public.revisar_pieza(pruebas.v('token'), pruebas.id('reel'), 'aprobada', pruebas.link('reel'), null)$$,
  'P0001', 'enlace_no_valido', 'revocado: no revisa');
reset role;

select * from finish();
rollback;
