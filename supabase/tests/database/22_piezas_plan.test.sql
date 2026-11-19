-- S87 · Piezas comprometidas con fecha (migración piezas_plan).
--
--   piezas_plan       una fila por pieza comprometida de un creador en una campaña, con su formato, su red y su fecha;
--                     `publicada` mientras esté vinculada a su publicación (`pieza_id`), si no `pendiente`.
--   Quién ve qué      como campana_creadores (S81): admin todo; equipo, lo de las campañas que ve.
--   El vínculo        al registrar una publicación con campaña (el Radar, el importador o la captura), la base la
--                     vincula sola con la pieza comprometida pendiente que corresponde: misma campaña, misma persona
--                     (o una fundida con ella), misma red si la tiene, formato compatible y la fecha más cercana.
--                     Si la publicación se borra o sale de la campaña, la pieza vuelve a pendiente. Al crear una pieza
--                     comprometida, se vincula con una publicación de la campaña que todavía no tenga pieza.
--
-- Todo sintético: A admin, C crea la campaña (equipo), X ajeno (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c8700000-0000-4000-8000-00000000000a', 'prueba87.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c8700000-0000-4000-8000-00000000000c', 'prueba87.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c8700000-0000-4000-8000-00000000000f', 'prueba87.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba87.admin@vonraab.com', 'admin', 'Admin Ochentaysiete'),
  ('prueba87.crea@vonraab.com', 'equipo', 'Crea Ochentaysiete'),
  ('prueba87.ajeno@vonraab.com', 'equipo', 'Ajeno Ochentaysiete');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c8700000-0000-4000-8000-00000000000a' when 'C' then 'c8700000-0000-4000-8000-00000000000c'
                 else 'c8700000-0000-4000-8000-00000000000f' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert, update on pruebas.fichas to authenticated, anon;

-- p1 y p1b son la misma persona para el Radar (mismo usuario normalizado: se funden); p2 es otra.
insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba87:p1', 'sintetica_871', 'sintetica_871', 'manual'),
  ('prueba87:p1b', '@Sintetica_871', 'sintetica_871', 'manual'),
  ('prueba87:p2', 'sintetica_872', 'sintetica_872', 'manual'),
  ('prueba87:p3', 'sintetica_873', 'sintetica_873', 'manual');

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_table('public', 'piezas_plan', 'existe piezas_plan');
select col_is_fk('public', 'piezas_plan', 'campana_id', 'piezas_plan.campana_id apunta a campanas');
select col_is_fk('public', 'piezas_plan', 'persona_id', 'piezas_plan.persona_id apunta a personas');
select col_is_fk('public', 'piezas_plan', 'pieza_id', 'piezas_plan.pieza_id apunta a piezas');
select col_is_fk('public', 'piezas_plan', 'created_by', 'piezas_plan.created_by apunta a auth.users');
select col_not_null('public', 'piezas_plan', 'campana_id', 'campana_id es obligatoria');
select col_not_null('public', 'piezas_plan', 'persona_id', 'persona_id es obligatoria');
select col_not_null('public', 'piezas_plan', 'formato', 'formato es obligatorio');
select col_not_null('public', 'piezas_plan', 'estado', 'estado es obligatorio');
select col_default_is('public', 'piezas_plan', 'estado', 'pendiente', 'una pieza nace pendiente');
select col_is_unique('public', 'piezas_plan', 'pieza_id', 'una publicación cumple una sola pieza comprometida');
select has_index('public', 'piezas_plan', 'piezas_plan_campana_fecha_idx', 'índice (campana_id, fecha)');
select has_index('public', 'piezas_plan', 'piezas_plan_persona_id_idx', 'índice en persona_id');
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.piezas_plan'::regclass), 'piezas_plan tiene RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'piezas_plan'), 4,
  'una política por comando (leer, crear, editar, borrar)');
select is_empty($$
  select policyname from pg_policies where schemaname = 'public' and tablename = 'piezas_plan'
   and (roles <> '{authenticated}' or (coalesce(qual, '') || coalesce(with_check, '')) !~ 'SELECT private\.campanas_visibles')
$$, 'cada política es TO authenticated y mira las campañas visibles dentro de un (select …)');
select ok(not has_table_privilege('anon', 'public.piezas_plan', 'SELECT'), 'anon no lee piezas_plan');
select ok(not has_any_column_privilege('anon', 'public.piezas_plan', 'INSERT'), 'anon no crea piezas comprometidas');
select ok(has_table_privilege('authenticated', 'public.piezas_plan', 'SELECT'), 'authenticated lee (la RLS filtra)');
select ok(has_table_privilege('authenticated', 'public.piezas_plan', 'DELETE'), 'authenticated borra (la RLS filtra)');
select ok(has_column_privilege('authenticated', 'public.piezas_plan', 'fecha', 'UPDATE'), 'authenticated cambia la fecha');
select ok(not has_column_privilege('authenticated', 'public.piezas_plan', 'estado', 'INSERT'),
  'authenticated no escribe el estado al crear: lo decide la base');
select ok(not has_column_privilege('authenticated', 'public.piezas_plan', 'created_by', 'UPDATE'),
  'authenticated no cambia quién la creó');
select ok(not has_column_privilege('authenticated', 'public.piezas_plan', 'campana_id', 'UPDATE'),
  'una pieza comprometida no se mueve de campaña');
select ok(has_table_privilege('service_role', 'public.piezas_plan', 'SELECT, INSERT, UPDATE, DELETE'),
  'service_role (el importador y los respaldos) puede todo');
select set_has(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  $$values ('piezas_plan')$$, 'supabase_realtime publica piezas_plan');
select is((select c.relreplident::text from pg_class c where c.oid = 'public.piezas_plan'::regclass), 'd',
  'piezas_plan con replica identity por defecto (un DELETE trae solo la clave)');
select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'private'::regnamespace
    and p.proname in ('vincular_pieza', 'estado_plan', 'formato_de', 'misma_persona')
    and (p.prosecdef or not 'search_path=""' = any(p.proconfig))
$$, 'los helpers y triggers nuevos son security invoker y con search_path vacío');
select ok(not has_function_privilege('anon', 'private.misma_persona(text, text)', 'EXECUTE'), 'anon no ejecuta misma_persona');
select ok(has_function_privilege('authenticated', 'private.formato_de(text)', 'EXECUTE'),
  'authenticated ejecuta formato_de (el vínculo corre con su rol)');

-- formato_de: la familia de un formato del brief o de un tipo de publicación
select is(private.formato_de('Reel'), 'video', 'Reel es video');
select is(private.formato_de('Video TikTok'), 'video', 'Video TikTok es video');
select is(private.formato_de('Short'), 'video', 'Short es video');
select is(private.formato_de('IG_VIDEO'), 'video', 'IG_VIDEO (export) es video');
select is(private.formato_de('reel'), 'video', 'reel (link del Radar) es video');
select is(private.formato_de('Post'), 'post', 'Post es post');
select is(private.formato_de('Carrusel'), 'post', 'Carrusel es post');
select is(private.formato_de('foto'), 'post', 'foto es post');
select is(private.formato_de('IG_CAROUSEL'), 'post', 'IG_CAROUSEL es post');
select is(private.formato_de('Story'), 'story', 'Story es story');
select is(private.formato_de('IG_STORY'), 'story', 'IG_STORY es story');
select is(private.formato_de('Live'), 'live', 'Live es live');
select is(private.formato_de('link'), null, 'un link cualquiera no tiene familia');
select is(private.formato_de(null), null, 'sin tipo, sin familia');

select ok(private.misma_persona('prueba87:p1', 'prueba87:p1b'), 'p1 y p1b son la misma persona (se funden)');
select ok(not private.misma_persona('prueba87:p1', 'prueba87:p2'), 'p1 y p2 no');

-- =======================================================================================
-- 2. Quién ve y cambia (RLS de S81)
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre, origen) values ('prueba87:camp', 'Campaña 87', 'radar');
insert into public.campanas (id, nombre, origen) values ('prueba87:otra', 'Otra 87', 'radar');
insert into public.campana_creadores (campana_id, persona_id) values
  ('prueba87:camp', 'prueba87:p1'), ('prueba87:camp', 'prueba87:p2'), ('prueba87:camp', 'prueba87:p3');
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden) values
  ('prueba87:camp', 'prueba87:p1', 'INSTA', 'Reel', '2027-03-10', 0),
  ('prueba87:camp', 'prueba87:p1', 'INSTA', 'Reel', '2027-03-03', 1),
  ('prueba87:camp', 'prueba87:p1', 'INSTA', 'Story', '2027-03-05', 2),
  ('prueba87:camp', 'prueba87:p1', null, 'Post', null, 3),
  ('prueba87:camp', 'prueba87:p2', 'INSTA', 'Reel', '2027-03-08', 0);
select is((select count(*)::int from public.piezas_plan where campana_id = 'prueba87:camp'), 5,
  'quien creó la campaña arma sus piezas comprometidas');
select results_eq(
  $$select distinct created_by, updated_by, estado from public.piezas_plan where campana_id = 'prueba87:camp'$$,
  $$values ('c8700000-0000-4000-8000-00000000000c'::uuid, 'c8700000-0000-4000-8000-00000000000c'::uuid, 'pendiente'::text)$$,
  'las firma la base (created_by, updated_by) y nacen pendientes');
insert into pruebas.fichas select 'reel_10', id::text from public.piezas_plan where persona_id = 'prueba87:p1' and fecha = '2027-03-10';
insert into pruebas.fichas select 'reel_03', id::text from public.piezas_plan where persona_id = 'prueba87:p1' and fecha = '2027-03-03';
insert into pruebas.fichas select 'story', id::text from public.piezas_plan where persona_id = 'prueba87:p1' and formato = 'Story';
insert into pruebas.fichas select 'post', id::text from public.piezas_plan where persona_id = 'prueba87:p1' and formato = 'Post';
insert into pruebas.fichas select 'p2_reel', id::text from public.piezas_plan where persona_id = 'prueba87:p2';
select throws_ok(
  $$insert into public.piezas_plan (campana_id, persona_id, formato, estado) values ('prueba87:camp', 'prueba87:p1', 'Reel', 'publicada')$$,
  '42501', null::text, 'el cliente no escribe el estado');
-- S96: authenticated tiene UPDATE de la columna (las RPC del flujo de aprobación son invoker), pero el trigger
-- rechaza un UPDATE directo del estado (35_aprobacion_piezas).
select throws_ok(
  $$update public.piezas_plan set estado = 'publicada' where campana_id = 'prueba87:camp'$$,
  'VR014', null::text, 'el cliente no escribe el estado al editar: lo decide la base');
select throws_ok(
  $$update public.piezas_plan set created_by = null where campana_id = 'prueba87:camp'$$,
  '42501', null::text, 'el cliente no cambia quién la creó');

select pruebas.como('X');
select is((select count(*)::int from public.piezas_plan where campana_id = 'prueba87:camp'), 0,
  'un ajeno no ve las piezas comprometidas de una campaña que no ve');
select throws_ok(
  $$insert into public.piezas_plan (campana_id, persona_id, formato) values ('prueba87:camp', 'prueba87:p1', 'Reel')$$,
  '42501', null::text, 'un ajeno no agrega piezas a una campaña que no ve');
update public.piezas_plan set fecha = '2027-01-01' where campana_id = 'prueba87:camp';
delete from public.piezas_plan where campana_id = 'prueba87:camp';

select pruebas.como('A');
select is((select count(*)::int from public.piezas_plan where campana_id = 'prueba87:camp' and fecha is distinct from '2027-01-01'), 5,
  'el admin las ve todas, y el ajeno no cambió ni borró ninguna');
update public.piezas_plan set fecha = '2027-03-11' where id = (select valor::bigint from pruebas.fichas where clave = 'p2_reel');
select results_eq(
  $$select created_by, updated_by from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'p2_reel')$$,
  $$values ('c8700000-0000-4000-8000-00000000000c'::uuid, 'c8700000-0000-4000-8000-00000000000a'::uuid)$$,
  'al editar, created_by se queda y updated_by es quien editó');
update public.piezas_plan set fecha = '2027-03-08' where id = (select valor::bigint from pruebas.fichas where clave = 'p2_reel');

-- =======================================================================================
-- 3. El check: publicada ⇔ con publicación
-- =======================================================================================
reset role;
select throws_ok(
  $$insert into public.piezas_plan (campana_id, persona_id, formato, estado) values ('prueba87:camp', 'prueba87:p3', 'Reel', 'publicada')$$,
  '23514', null::text, 'publicada sin publicación: no');
select throws_ok(
  $$insert into public.piezas_plan (campana_id, persona_id, formato) values ('prueba87:camp', 'prueba87:p3', 'Reel de oro')$$,
  '23514', null::text, 'un formato que no está en el brief: no');
select throws_ok(
  $$insert into public.piezas_plan (campana_id, persona_id, red, formato) values ('prueba87:camp', 'prueba87:p3', 'FACEBOOK', 'Reel')$$,
  '23514', null::text, 'una red que no es de cuentas.red: no');

-- =======================================================================================
-- 4. El vínculo con la publicación
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
-- Un reel del 4 de marzo: va al Reel comprometido más cercano (el del 3, no el del 10).
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba87:p1', 'prueba87:camp', 'INSTA', 'reel', '2027-03-04', 'https://example.com/87/reel-1');
insert into pruebas.fichas select 'pz_reel', id::text from public.piezas where link = 'https://example.com/87/reel-1';
select results_eq(
  $$select estado, pieza_id from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'reel_03')$$,
  $$select 'publicada'::text, valor::bigint from pruebas.fichas where clave = 'pz_reel'$$,
  'registrar un reel deja publicada la pieza comprometida de fecha más cercana');
select is((select estado from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'reel_10')),
  'pendiente', 'el otro reel sigue pendiente');

-- Una historia: va al Story, no a un Reel.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba87:p1', 'prueba87:camp', 'INSTA', 'story', '2027-03-11', 'https://example.com/87/story-1');
insert into pruebas.fichas select 'pz_story', id::text from public.piezas where link = 'https://example.com/87/story-1';
select is((select estado from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'story')),
  'publicada', 'una historia cumple el Story aunque haya un Reel con fecha más cercana');

-- Un video de TikTok: ningún pendiente de p1 es de TikTok ni de una red sin decir con formato de video.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba87:p1', 'prueba87:camp', 'TIK_TOK', 'video', '2027-03-10', 'https://example.com/87/tiktok-1');
select is_empty($$select 1 from public.piezas_plan p join public.piezas x on x.id = p.pieza_id
                   where x.link = 'https://example.com/87/tiktok-1'$$,
  'un video de TikTok no cumple un Reel de Instagram (otra red)');

-- Una publicación de foto: cumple el Post (sin red ni fecha).
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba87:p1', 'prueba87:camp', 'INSTA', 'post', '2027-03-12', 'https://example.com/87/post-1');
select is((select estado from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'post')),
  'publicada', 'un post cumple el Post comprometido sin red ni fecha');

-- La persona fundida: un reel de p1b cumple el Reel pendiente de p1.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba87:p1b', 'prueba87:camp', 'INSTA', 'reel', '2027-03-09', 'https://example.com/87/reel-fundida');
select is((select estado from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'reel_10')),
  'publicada', 'un reel de la misma persona con otra fila (fundida) cumple su Reel pendiente');

-- Sin campaña no se vincula.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba87:p2', null, 'INSTA', 'reel', '2027-03-08', 'https://example.com/87/suelta');
select is((select estado from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'p2_reel')),
  'pendiente', 'una publicación sin campaña no cumple nada');
-- Otra persona no cumple lo de p2.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba87:p3', 'prueba87:camp', 'INSTA', 'reel', '2027-03-08', 'https://example.com/87/reel-p3');
select is((select estado from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'p2_reel')),
  'pendiente', 'el reel de otra persona no cumple el de p2');
-- Asignarle campaña a la suelta (S61) la vincula.
update public.piezas set campana_id = 'prueba87:camp' where link = 'https://example.com/87/suelta';
select is((select estado from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'p2_reel')),
  'publicada', 'asignarle la campaña a una publicación suelta la vincula');

-- Borrar la publicación: la pieza comprometida vuelve a pendiente (on delete set null).
delete from public.piezas where link = 'https://example.com/87/reel-1';
select results_eq(
  $$select estado, pieza_id from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'reel_03')$$,
  $$values ('pendiente'::text, null::bigint)$$,
  'borrar la publicación deja la pieza comprometida pendiente y sin vínculo');

-- Sacarla de la campaña: también vuelve a pendiente.
update public.piezas set campana_id = 'prueba87:otra' where link = 'https://example.com/87/story-1';
select is((select estado from public.piezas_plan where id = (select valor::bigint from pruebas.fichas where clave = 'story')),
  'pendiente', 'mover la publicación a otra campaña deja la pieza comprometida pendiente');

-- Al crear una pieza comprometida, se vincula con una publicación de la campaña que no tenga pieza.
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha)
  values ('prueba87:camp', 'prueba87:p3', 'INSTA', 'Reel', '2027-03-20');
select is((select p.estado from public.piezas_plan p where p.persona_id = 'prueba87:p3'), 'publicada',
  'una pieza comprometida nueva queda publicada si su publicación ya estaba registrada');
select is((select x.link from public.piezas_plan p join public.piezas x on x.id = p.pieza_id where p.persona_id = 'prueba87:p3'),
  'https://example.com/87/reel-p3', 'y queda vinculada a esa publicación');
-- El TikTok de p1 sigue sin pieza: un Reel nuevo de TikTok sin fecha lo toma.
insert into public.piezas_plan (campana_id, persona_id, red, formato) values ('prueba87:camp', 'prueba87:p1', 'TIK_TOK', 'Video TikTok');
select is((select x.link from public.piezas_plan p join public.piezas x on x.id = p.pieza_id
            where p.persona_id = 'prueba87:p1' and p.formato = 'Video TikTok'),
  'https://example.com/87/tiktok-1', 'un Video TikTok nuevo toma el video de TikTok que estaba sin pieza');

-- La publicación de una pieza comprometida es de su misma campaña.
reset role;
select throws_ok(
  $$update public.piezas_plan set pieza_id = (select id from public.piezas where link = 'https://example.com/87/story-1')
     where id = (select valor::bigint from pruebas.fichas where clave = 'story')$$,
  '23514', null::text, 'no se vincula una publicación de otra campaña');

-- =======================================================================================
-- 5. El historial (S85): alta, fecha y estado de cada pieza comprometida, en la campaña y en su creador
-- =======================================================================================
select is_empty($$
  select p.proname from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname = 'historial_piezas_plan'
    and not (p.prosecdef and 'search_path=""' = any(p.proconfig))
$$, 'el trigger de historial es security definer (escribe en historial, que nadie más escribe) y con search_path vacío');
select ok(not has_function_privilege('authenticated', 'private.historial_piezas_plan()', 'EXECUTE'),
  'authenticated no ejecuta el trigger de historial');
select results_eq(
  $$select h.campana_id, h.persona_id, h.actor, h.detalle ->> 'cambio', h.detalle ->> 'formato'
      from public.historial h
     where h.accion = 'pieza' and (h.detalle ->> 'plan_id')::bigint = (select valor::bigint from pruebas.fichas where clave = 'reel_03')
     order by h.id$$,
  $$values ('prueba87:camp'::text, 'prueba87:p1'::text, 'c8700000-0000-4000-8000-00000000000c'::uuid, 'comprometida'::text, 'Reel'::text),
           ('prueba87:camp', 'prueba87:p1', 'c8700000-0000-4000-8000-00000000000c'::uuid, 'publicada', 'Reel'),
           ('prueba87:camp', 'prueba87:p1', 'c8700000-0000-4000-8000-00000000000c'::uuid, 'pendiente', 'Reel')$$,
  'el historial cuenta que se comprometió, que se publicó y que volvió a pendiente, con quién lo hizo');
select results_eq(
  $$select h.detalle ->> 'antes', h.detalle ->> 'despues', h.actor from public.historial h
     where h.accion = 'pieza' and h.detalle ->> 'cambio' = 'fecha'
       and (h.detalle ->> 'plan_id')::bigint = (select valor::bigint from pruebas.fichas where clave = 'p2_reel') order by h.id$$,
  $$values ('2027-03-08'::text, '2027-03-11'::text, 'c8700000-0000-4000-8000-00000000000a'::uuid),
           ('2027-03-11', '2027-03-08', 'c8700000-0000-4000-8000-00000000000a'::uuid)$$,
  'cambiar la fecha queda en el historial con la de antes, la nueva y quién');
select is((select count(*)::int from public.historial h where h.accion = 'pieza' and h.detalle ? 'plan_id'
             and h.detalle ->> 'cambio' not in ('comprometida', 'fecha', 'publicada', 'pendiente')), 0,
  'solo alta, fecha y estado: nada más de piezas_plan llega al historial');

-- =======================================================================================
-- 6. Lo que se borra arrastra
-- =======================================================================================
delete from public.personas where id = 'prueba87:p3';
select is((select count(*)::int from public.piezas_plan where persona_id = 'prueba87:p3'), 0,
  'borrar a la persona borra sus piezas comprometidas');
delete from public.campanas where id = 'prueba87:camp';
select is((select count(*)::int from public.piezas_plan where campana_id = 'prueba87:camp'), 0,
  'borrar la campaña borra sus piezas comprometidas');

select * from finish();
rollback;
