-- S96 · Aprobación de contenido: el flujo del equipo (migración aprobacion_piezas).
--
--   piezas_plan          suma por_revisar, cambios y aprobada; borrador_link, revisado_por/en, estado_previo, extra.
--   cambiar_estado_pieza las transiciones válidas (private.transicion_pieza), el borrador y el comentario obligatorios,
--                        VR014 con el motivo. Security invoker.
--   volver_estado_pieza  el Deshacer: vuelve atrás solo si nadie la movió después y borra el comentario que trajo.
--   pieza_comentarios    internos o con el cliente; RLS S81 por campaña; el equipo crea como sí mismo; nadie edita;
--                        borra su autor.
--   El vínculo (S87)     en una campaña con aprobación, publicar algo no aprobado igual vincula, con sin_aprobar; al
--                        desvincular vuelve a su estado de antes.
--   Historial (S85)      los cambios de estado y los comentarios (sin el texto de los internos).
--
-- Todo sintético: A admin, C crea la campaña (equipo), X ajeno (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c9600000-0000-4000-8000-00000000000a', 'prueba96.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c9600000-0000-4000-8000-00000000000c', 'prueba96.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c9600000-0000-4000-8000-00000000000f', 'prueba96.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba96.admin@vonraab.com', 'admin', 'Admin Noventayseis'),
  ('prueba96.crea@vonraab.com', 'equipo', 'Crea Noventayseis'),
  ('prueba96.ajeno@vonraab.com', 'equipo', 'Ajeno Noventayseis');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c9600000-0000-4000-8000-00000000000a' when 'C' then 'c9600000-0000-4000-8000-00000000000c'
                 else 'c9600000-0000-4000-8000-00000000000f' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert, update on pruebas.fichas to authenticated, anon;
create function pruebas.id(p_clave text) returns bigint language sql stable as $$
  select valor::bigint from pruebas.fichas where clave = p_clave;
$$;
grant execute on function pruebas.id(text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba96:p1', 'sintetica_961', 'sintetica_961', 'manual'),
  ('prueba96:p2', 'sintetica_962', 'sintetica_962', 'manual');

-- =======================================================================================
-- 1. Estructura y permisos
-- =======================================================================================
select has_column('public', 'piezas_plan', 'borrador_link', 'piezas_plan tiene borrador_link');
select has_column('public', 'piezas_plan', 'estado_previo', 'piezas_plan tiene estado_previo');
select has_column('public', 'piezas_plan', 'revisado_en', 'piezas_plan tiene revisado_en');
select col_is_fk('public', 'piezas_plan', 'revisado_por', 'revisado_por apunta a auth.users');
select col_not_null('public', 'piezas_plan', 'extra', 'extra es obligatorio (un objeto)');
select has_index('public', 'piezas_plan', 'piezas_plan_revisado_por_idx', 'índice en revisado_por');
select ok(has_column_privilege('authenticated', 'public.piezas_plan', 'borrador_link', 'UPDATE'),
  'authenticated escribe el link del borrador');
select ok(not has_column_privilege('authenticated', 'public.piezas_plan', 'revisado_por', 'UPDATE'),
  'authenticated no escribe quién revisó: lo pone la base');
select ok(not has_column_privilege('authenticated', 'public.piezas_plan', 'extra', 'UPDATE'),
  'authenticated no escribe extra (sin_aprobar lo pone el vínculo)');
select ok(not has_column_privilege('authenticated', 'public.piezas_plan', 'estado_previo', 'UPDATE'),
  'authenticated no escribe estado_previo');

select has_table('public', 'pieza_comentarios', 'existe pieza_comentarios');
select col_is_fk('public', 'pieza_comentarios', 'pieza_plan_id', 'pieza_comentarios.pieza_plan_id apunta a piezas_plan');
select col_is_fk('public', 'pieza_comentarios', 'campana_id', 'pieza_comentarios.campana_id apunta a campanas');
select col_is_fk('public', 'pieza_comentarios', 'autor', 'pieza_comentarios.autor apunta a auth.users');
select col_default_is('public', 'pieza_comentarios', 'interno', 'true', 'un comentario nace interno');
select has_index('public', 'pieza_comentarios', 'pieza_comentarios_pieza_creado_idx', 'índice (pieza_plan_id, creado)');
select has_index('public', 'pieza_comentarios', 'pieza_comentarios_campana_id_idx', 'índice en campana_id (la RLS)');
select has_index('public', 'pieza_comentarios', 'pieza_comentarios_autor_idx', 'índice en autor');
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.pieza_comentarios'::regclass),
  'pieza_comentarios tiene RLS');
select set_eq(
  $$select cmd::text from pg_policies where schemaname = 'public' and tablename = 'pieza_comentarios'$$,
  $$values ('SELECT'), ('INSERT'), ('DELETE')$$, 'una política para leer, una para agregar y una para borrar; ninguna para editar');
select is_empty($$
  select policyname from pg_policies where schemaname = 'public' and tablename = 'pieza_comentarios'
   and (roles <> '{authenticated}' or (coalesce(qual, '') || coalesce(with_check, '')) !~ 'SELECT private\.campanas_visibles')
$$, 'cada política es TO authenticated y mira las campañas visibles dentro de un (select …)');
select ok(not has_table_privilege('anon', 'public.pieza_comentarios', 'SELECT'), 'anon no lee comentarios');
select ok(not has_any_column_privilege('anon', 'public.pieza_comentarios', 'INSERT'), 'anon no comenta');
select ok(has_table_privilege('authenticated', 'public.pieza_comentarios', 'DELETE'), 'authenticated borra (la RLS filtra)');
select ok(not has_any_column_privilege('authenticated', 'public.pieza_comentarios', 'UPDATE'), 'nadie edita un comentario');
select ok(not has_column_privilege('authenticated', 'public.pieza_comentarios', 'origen', 'INSERT'),
  'el equipo no elige el origen (es equipo)');
select ok(not has_column_privilege('authenticated', 'public.pieza_comentarios', 'autor', 'INSERT'),
  'el equipo no elige el autor (es quien escribe)');
select set_has(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  $$values ('pieza_comentarios')$$, 'supabase_realtime publica pieza_comentarios');

select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
    and p.proname in ('cambiar_estado_pieza', 'volver_estado_pieza', 'transicion_pieza', 'antes_pieza_comentario',
                      'pieza_aprobacion_json', 'estado_plan')
    and (p.prosecdef or not 'search_path=""' = any(p.proconfig))
$$, 'las RPC, helpers y triggers nuevos son security invoker y con search_path vacío');
select ok(not has_function_privilege('anon', 'public.cambiar_estado_pieza(bigint, text, text, boolean)', 'EXECUTE'),
  'anon no ejecuta cambiar_estado_pieza');
select ok(has_function_privilege('authenticated', 'public.cambiar_estado_pieza(bigint, text, text, boolean)', 'EXECUTE'),
  'authenticated ejecuta cambiar_estado_pieza');
select ok(not has_function_privilege('anon', 'public.volver_estado_pieza(bigint, text, text, bigint)', 'EXECUTE'),
  'anon no ejecuta volver_estado_pieza');
select ok(has_function_privilege('authenticated', 'public.volver_estado_pieza(bigint, text, text, bigint)', 'EXECUTE'),
  'authenticated ejecuta volver_estado_pieza');

-- Las transiciones
select ok(private.transicion_pieza('pendiente', 'por_revisar'), 'pendiente → por revisar');
select ok(private.transicion_pieza('por_revisar', 'cambios'), 'por revisar → cambios');
select ok(private.transicion_pieza('por_revisar', 'aprobada'), 'por revisar → aprobada');
select ok(private.transicion_pieza('cambios', 'por_revisar'), 'cambios → por revisar (borrador nuevo)');
select ok(private.transicion_pieza('aprobada', 'por_revisar'), 'aprobada → por revisar (reabrir)');
select ok(not private.transicion_pieza('pendiente', 'aprobada'), 'pendiente → aprobada: no');
select ok(not private.transicion_pieza('cambios', 'aprobada'), 'cambios → aprobada: no (primero el borrador nuevo)');
select ok(not private.transicion_pieza('por_revisar', 'publicada'), 'nada pasa a publicada a mano');
select ok(not private.transicion_pieza('publicada', 'por_revisar'), 'publicada no se mueve a mano');
select ok(not private.transicion_pieza(null, 'por_revisar'), 'sin estado: no');

-- =======================================================================================
-- 2. El flujo
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre, origen, extra) values
  ('prueba96:camp', 'Campaña 96', 'radar', '{"aprobacion": true}'),
  ('prueba96:libre', 'Sin aprobación 96', 'radar', '{}');
insert into public.campana_creadores (campana_id, persona_id) values
  ('prueba96:camp', 'prueba96:p1'), ('prueba96:camp', 'prueba96:p2'), ('prueba96:libre', 'prueba96:p1');
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden) values
  ('prueba96:camp', 'prueba96:p1', 'INSTA', 'Reel', '2027-04-10', 0),
  ('prueba96:camp', 'prueba96:p1', 'INSTA', 'Story', '2027-04-12', 1),
  ('prueba96:camp', 'prueba96:p2', 'INSTA', 'Reel', '2027-04-15', 0),
  ('prueba96:libre', 'prueba96:p1', 'INSTA', 'Reel', '2027-04-20', 0);
insert into pruebas.fichas select 'reel', id::text from public.piezas_plan where campana_id = 'prueba96:camp' and persona_id = 'prueba96:p1' and formato = 'Reel';
insert into pruebas.fichas select 'story', id::text from public.piezas_plan where campana_id = 'prueba96:camp' and formato = 'Story';
insert into pruebas.fichas select 'p2', id::text from public.piezas_plan where campana_id = 'prueba96:camp' and persona_id = 'prueba96:p2';
insert into pruebas.fichas select 'libre', id::text from public.piezas_plan where campana_id = 'prueba96:libre';

select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('reel'), 'por_revisar')$$,
  'VR014', 'falta_borrador', 'a revisión sin el link del borrador: no');
select throws_ok($$update public.piezas_plan set borrador_link = 'ftp://example.com/b' where id = pruebas.id('reel')$$,
  '23514', null::text, 'un borrador que no es http/https: no');
select throws_ok($$update public.piezas_plan set borrador_link = 'https://example.com/' || repeat('b', 500) where id = pruebas.id('reel')$$,
  '23514', null::text, 'un borrador de más de 500: no');
update public.piezas_plan set borrador_link = 'https://example.com/96/borrador-1' where id = pruebas.id('reel');
select throws_ok($$update public.piezas_plan set estado = 'aprobada' where id = pruebas.id('reel')$$,
  'VR014', 'directo', 'el estado no se cambia con un UPDATE directo');
select throws_ok($$update public.piezas_plan set estado = 'por_revisar' where id = pruebas.id('reel')$$,
  'VR014', 'directo', 'ni siquiera con una transición válida');
select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('reel'), 'aprobada')$$,
  'VR014', 'transicion', 'pendiente → aprobada: no');
select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('reel'), 'publicada')$$,
  'VR014', 'publicada', 'publicada no se pone a mano');

select is((public.cambiar_estado_pieza(pruebas.id('reel'), 'por_revisar') -> 'pieza' ->> 'estado'), 'por_revisar',
  'con el borrador, pasa a revisión (y la RPC devuelve la pieza)');
select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('reel'), 'cambios')$$,
  'VR014', 'falta_comentario', 'pedir cambios sin comentario: no');
select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('reel'), 'cambios', '   ')$$,
  'VR014', 'falta_comentario', 'pedir cambios con un comentario en blanco: no');
select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('reel'), 'cambios', repeat('x', 2001))$$,
  'VR014', 'largo', 'un comentario de más de 2.000: no');
select is((public.cambiar_estado_pieza(pruebas.id('reel'), 'cambios', 'Sube el logo al inicio') -> 'comentario' ->> 'accion'),
  'cambios', 'con comentario, pide cambios y el comentario queda con accion = cambios');
select results_eq(
  $$select estado, revisado_por, revisado_en is not null from public.piezas_plan where id = pruebas.id('reel')$$,
  $$values ('cambios'::text, 'c9600000-0000-4000-8000-00000000000c'::uuid, true)$$,
  'queda en Cambios pedidos, con quién y cuándo los pidió');
select results_eq(
  $$select autor, origen, interno, texto, campana_id from public.pieza_comentarios where pieza_plan_id = pruebas.id('reel')$$,
  $$values ('c9600000-0000-4000-8000-00000000000c'::uuid, 'equipo'::text, false, 'Sube el logo al inicio'::text, 'prueba96:camp'::text)$$,
  'el comentario del pedido es de quien lo pidió, del equipo, para el cliente (por defecto) y con la campaña puesta');
select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('reel'), 'aprobada')$$,
  'VR014', 'transicion', 'cambios → aprobada: no (primero el borrador nuevo)');
update public.piezas_plan set borrador_link = 'https://example.com/96/borrador-2' where id = pruebas.id('reel');
select is((public.cambiar_estado_pieza(pruebas.id('reel'), 'por_revisar') -> 'pieza' ->> 'estado'), 'por_revisar',
  'con el borrador nuevo, vuelve a revisión');
select is((public.cambiar_estado_pieza(pruebas.id('reel'), 'aprobada', 'Perfecto', true) -> 'comentario' ->> 'interno'), 'true',
  'aprobar con un comentario interno');
select is((select estado from public.piezas_plan where id = pruebas.id('reel')), 'aprobada', 'queda aprobada');
select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('reel'), 'por_revisar')$$,
  'VR014', 'falta_comentario', 'reabrir una aprobada sin comentario: no');

-- Deshacer
select throws_ok($$select public.volver_estado_pieza(pruebas.id('reel'), 'por_revisar', 'pendiente')$$,
  'VR014', 'movida', 'deshacer cuando la pieza ya está en otro estado: no (alguien la movió)');
select throws_ok($$select public.volver_estado_pieza(pruebas.id('reel'), 'aprobada', 'pendiente')$$,
  'VR014', 'transicion', 'deshacer a un estado del que no se llega: no');
select is((public.volver_estado_pieza(pruebas.id('reel'), 'aprobada', 'por_revisar',
             (select id from public.pieza_comentarios where pieza_plan_id = pruebas.id('reel') and accion = 'aprobada'))
           -> 'pieza' ->> 'estado'), 'por_revisar', 'deshacer Aprobar la deja por revisar');
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('reel') and accion = 'aprobada'), 0,
  'y se lleva el comentario que trajo');
select is((public.cambiar_estado_pieza(pruebas.id('reel'), 'aprobada') -> 'pieza' ->> 'estado'), 'aprobada',
  'aprobar sin comentario también se puede');

-- Comentarios sueltos
insert into public.pieza_comentarios (pieza_plan_id, texto) values (pruebas.id('p2'), 'Ojo con el audio, interno');
select results_eq(
  $$select autor, origen, interno, campana_id from public.pieza_comentarios where texto = 'Ojo con el audio, interno'$$,
  $$values ('c9600000-0000-4000-8000-00000000000c'::uuid, 'equipo'::text, true, 'prueba96:camp'::text)$$,
  'un comentario suelto es de quien lo escribe, del equipo e interno por defecto');
insert into public.pieza_comentarios (pieza_plan_id, texto, interno) values (pruebas.id('p2'), 'Para el cliente: va el viernes', false);
select throws_ok($$insert into public.pieza_comentarios (pieza_plan_id, texto, accion) values (pruebas.id('p2'), 'Aprobado', 'aprobada')$$,
  'VR014', 'directo', 'un comentario con acción solo lo crea el flujo');
select throws_ok($$insert into public.pieza_comentarios (pieza_plan_id, texto, origen) values (pruebas.id('p2'), 'Soy el cliente', 'cliente')$$,
  '42501', null::text, 'el equipo no se hace pasar por el cliente');
select throws_ok($$insert into public.pieza_comentarios (pieza_plan_id, texto) values (pruebas.id('p2'), '  ')$$,
  '23514', null::text, 'un comentario en blanco: no');
select throws_ok($$update public.pieza_comentarios set texto = 'otro' where pieza_plan_id = pruebas.id('p2')$$,
  '42501', null::text, 'nadie edita un comentario');

select pruebas.como('X');
select is((select count(*)::int from public.pieza_comentarios where campana_id = 'prueba96:camp'), 0,
  'un ajeno no ve los comentarios de una campaña que no ve');
select throws_ok($$insert into public.pieza_comentarios (pieza_plan_id, texto) values (pruebas.id('p2'), 'Hola')$$,
  'VR014', 'no_existe', 'un ajeno no comenta en una campaña que no ve (para él, la pieza no existe)');
select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('p2'), 'por_revisar')$$,
  'VR014', 'no_existe', 'un ajeno no mueve una pieza que no ve');
delete from public.pieza_comentarios where pieza_plan_id = pruebas.id('p2');

select pruebas.como('A');
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('p2')), 2,
  'el admin los ve, y el ajeno no borró ninguno');
delete from public.pieza_comentarios where pieza_plan_id = pruebas.id('p2');
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('p2')), 2,
  'ni el admin borra lo que escribió otro');
select pruebas.como('C');
delete from public.pieza_comentarios where texto = 'Para el cliente: va el viernes';
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('p2')), 1,
  'su autor sí lo borra');

-- =======================================================================================
-- 3. El vínculo (S87) en una campaña con aprobación
-- =======================================================================================
-- La Story está pendiente (sin aprobar): se publica igual, queda sin_aprobar; al borrar la publicación, vuelve.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba96:p1', 'prueba96:camp', 'INSTA', 'story', '2027-04-12', 'https://example.com/96/story-1');
select results_eq(
  $$select estado, estado_previo, extra -> 'sin_aprobar' from public.piezas_plan where id = pruebas.id('story')$$,
  $$values ('publicada'::text, 'pendiente'::text, 'true'::jsonb)$$,
  'publicar algo sin aprobar en una campaña con aprobación: se vincula igual, marcada sin aprobar');
delete from public.piezas where link = 'https://example.com/96/story-1';
select results_eq(
  $$select estado, estado_previo, extra ? 'sin_aprobar' from public.piezas_plan where id = pruebas.id('story')$$,
  $$values ('pendiente'::text, null::text, false)$$,
  'al desvincular vuelve a su estado de antes y deja de estar sin aprobar');

-- El Reel aprobado: publicado, sin marca; al desvincular vuelve a aprobada.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba96:p1', 'prueba96:camp', 'INSTA', 'reel', '2027-04-10', 'https://example.com/96/reel-1');
select results_eq(
  $$select estado, estado_previo, extra ? 'sin_aprobar' from public.piezas_plan where id = pruebas.id('reel')$$,
  $$values ('publicada'::text, 'aprobada'::text, false)$$,
  'publicar lo aprobado: publicada, sin marca');
select throws_ok($$select public.cambiar_estado_pieza(pruebas.id('reel'), 'por_revisar', 'otra vuelta')$$,
  'VR014', 'publicada', 'una publicada no vuelve a revisión a mano');
update public.piezas set campana_id = null where link = 'https://example.com/96/reel-1';
select is((select estado from public.piezas_plan where id = pruebas.id('reel')), 'aprobada',
  'sacar la publicación de la campaña la deja aprobada, como estaba');

-- p2 por revisar: publicar la marca sin aprobar y guarda por_revisar.
update public.piezas_plan set borrador_link = 'https://example.com/96/p2' where id = pruebas.id('p2');
select public.cambiar_estado_pieza(pruebas.id('p2'), 'por_revisar');
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba96:p2', 'prueba96:camp', 'INSTA', 'reel', '2027-04-15', 'https://example.com/96/reel-p2');
select results_eq(
  $$select estado, estado_previo, extra -> 'sin_aprobar' from public.piezas_plan where id = pruebas.id('p2')$$,
  $$values ('publicada'::text, 'por_revisar'::text, 'true'::jsonb)$$,
  'publicar lo que estaba por revisar: sin aprobar, y recuerda que estaba por revisar');

-- Una campaña sin aprobación no marca nada.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('prueba96:p1', 'prueba96:libre', 'INSTA', 'reel', '2027-04-20', 'https://example.com/96/reel-libre');
select results_eq(
  $$select estado, extra ? 'sin_aprobar' from public.piezas_plan where id = pruebas.id('libre')$$,
  $$values ('publicada'::text, false)$$,
  'en una campaña sin aprobación, publicar no marca nada');

-- =======================================================================================
-- 4. Historial (S85)
-- =======================================================================================
reset role;
select is_empty($$
  select p.proname from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname = 'historial_pieza_comentario'
    and not (p.prosecdef and 'search_path=""' = any(p.proconfig))
$$, 'el trigger de historial de comentarios es security definer y con search_path vacío');
select ok(not has_function_privilege('authenticated', 'private.historial_pieza_comentario()', 'EXECUTE'),
  'authenticated no ejecuta el trigger de historial');
select results_eq(
  $$select h.detalle ->> 'cambio' from public.historial h
     where h.accion = 'pieza' and (h.detalle ->> 'plan_id')::bigint = pruebas.id('reel')
       and h.detalle ->> 'cambio' in ('por_revisar', 'cambios', 'aprobada') order by h.id$$,
  $$values ('por_revisar'::text), ('cambios'), ('por_revisar'), ('aprobada'), ('por_revisar'), ('aprobada'), ('aprobada')$$,
  'cada cambio de estado (también el deshacer y la vuelta al desvincular) queda en el historial');
select results_eq(
  $$select h.actor, h.origen, h.detalle ->> 'interno', h.detalle ->> 'texto' from public.historial h
     where h.accion = 'pieza' and h.detalle ->> 'cambio' = 'comentario'
       and (h.detalle ->> 'plan_id')::bigint = pruebas.id('p2') order by h.id$$,
  $$values ('c9600000-0000-4000-8000-00000000000c'::uuid, 'equipo'::text, 'true'::text, null::text),
           ('c9600000-0000-4000-8000-00000000000c'::uuid, 'equipo', 'false', 'Para el cliente: va el viernes')$$,
  'un comentario queda en el historial; el interno, sin su texto');
select is((select h.detalle ->> 'sin_aprobar' from public.historial h
            where h.accion = 'pieza' and h.detalle ->> 'cambio' = 'publicada'
              and (h.detalle ->> 'plan_id')::bigint = pruebas.id('p2')), 'true',
  'publicar sin aprobar queda dicho en el historial');

-- =======================================================================================
-- 5. Lo que se borra arrastra
-- =======================================================================================
delete from public.piezas_plan where id = pruebas.id('p2');
select is((select count(*)::int from public.pieza_comentarios where pieza_plan_id = pruebas.id('p2')), 0,
  'borrar la pieza borra sus comentarios');

select * from finish();
rollback;
