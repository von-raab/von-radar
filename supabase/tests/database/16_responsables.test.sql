-- S81 · Responsables de campañas y propuestas (migración responsables).
--
--   responsables            una fila por recurso (campaña o propuesta) y persona; quien crea queda como responsable.
--   Quién ve qué            admin: todo. equipo: las campañas y propuestas que creó o donde es responsable, y lo que
--                           cuelga de ellas (campana_creadores, campana_pasos, piezas de esa campaña, enlaces_publicos,
--                           respuestas_cliente, confirmaciones_cliente, respuestas_formulario). Las campañas importadas
--                           (origen = 'import') siguen a la vista y editables para todo el equipo, como antes.
--   Quién cambia            edita el creador, un responsable o un admin; los responsables los cambia solo el creador
--                           o un admin, y solo se asigna a gente del equipo.
--   Lo demás                las RPC públicas (security definer) siguen igual: el cliente abre su lista aunque el
--                           equipo no la vea. El importador (service_role) no pasa por la RLS. La exigencia de aal2
--                           de S76 sigue mandando. Realtime publica responsables.
--
-- Todo sintético: A admin, C crea, R responsable, X ajeno (equipo), S sin acceso (no es miembro).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c8100000-0000-4000-8000-00000000000a', 'prueba81.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c8100000-0000-4000-8000-00000000000c', 'prueba81.crea@vonraab.com', 'authenticated', 'authenticated'),
  ('c8100000-0000-4000-8000-00000000000e', 'prueba81.resp@vonraab.com', 'authenticated', 'authenticated'),
  ('c8100000-0000-4000-8000-00000000000f', 'prueba81.ajeno@vonraab.com', 'authenticated', 'authenticated'),
  ('c8100000-0000-4000-8000-000000000005', 'prueba81.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba81.admin@vonraab.com', 'admin', 'Admin Ochentayuno'),
  ('prueba81.crea@vonraab.com', 'equipo', 'Crea Ochentayuno'),
  ('prueba81.resp@vonraab.com', 'equipo', null),
  ('prueba81.ajeno@vonraab.com', 'equipo', 'Ajeno Ochentayuno');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
-- Entrar como alguien: el rol de la API y su JWT, dentro de esta transacción.
create function pruebas.como(p_quien text, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c8100000-0000-4000-8000-00000000000a' when 'C' then 'c8100000-0000-4000-8000-00000000000c'
                 when 'R' then 'c8100000-0000-4000-8000-00000000000e' when 'X' then 'c8100000-0000-4000-8000-00000000000f'
                 else 'c8100000-0000-4000-8000-000000000005' end,
    'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;
grant execute on function pruebas.como(text, text) to authenticated, anon;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert on pruebas.fichas to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba81:p1', 'sintetica_811', 'sintetica_811', 'manual'),
  ('prueba81:p2', 'sintetica_812', 'sintetica_812', 'manual');
-- Lo que trae el importador: sin autor, origen import.
insert into public.campanas (id, nombre, origen) values ('prueba81:imp', 'Importada 81', 'import');
insert into public.campana_creadores (campana_id, persona_id) values ('prueba81:imp', 'prueba81:p1');
insert into public.piezas (persona_id, campana_id, link) values
  ('prueba81:p1', 'prueba81:imp', 'https://example.com/81/imp'),
  ('prueba81:p1', null, 'https://example.com/81/suelta');

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_table('public', 'responsables', 'existe responsables');
select col_is_fk('public', 'responsables', 'campana_id', 'responsables.campana_id apunta a campanas');
select col_is_fk('public', 'responsables', 'propuesta_id', 'responsables.propuesta_id apunta a propuestas');
select col_is_fk('public', 'responsables', 'user_id', 'responsables.user_id apunta a auth.users');
select col_is_fk('public', 'responsables', 'agregado_por', 'responsables.agregado_por apunta a auth.users');
select col_not_null('public', 'responsables', 'user_id', 'responsables.user_id es obligatoria');
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.responsables'::regclass), 'responsables tiene RLS');
select throws_ok(
  $$insert into public.responsables (user_id) values ('c8100000-0000-4000-8000-00000000000c')$$,
  '23514', null::text, 'un responsable sin recurso: no');
select throws_ok(
  $$insert into public.responsables (campana_id, propuesta_id, user_id)
    select 'prueba81:imp', 1, 'c8100000-0000-4000-8000-00000000000c'$$,
  '23514', null::text, 'un responsable de dos recursos a la vez: no');
select ok(not has_table_privilege('anon', 'public.responsables', 'SELECT'), 'anon no lee responsables');
select ok(not has_any_column_privilege('authenticated', 'public.responsables', 'UPDATE'),
  'authenticated no edita responsables: se agregan y se quitan');
select ok(has_table_privilege('service_role', 'public.responsables', 'SELECT, INSERT, UPDATE, DELETE'),
  'service_role (el importador y los respaldos) puede todo en responsables');
select set_has(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  $$values ('responsables')$$, 'supabase_realtime publica responsables ("Te asignaron")');
select is((select c.relreplident::text from pg_class c where c.oid = 'public.responsables'::regclass), 'd',
  'responsables sigue con replica identity por defecto (un DELETE trae solo la clave)');
select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'private'::regnamespace
    and p.proname in ('campanas_a_cargo', 'campanas_visibles', 'propuestas_a_cargo', 'propuestas_visibles', 'es_del_equipo')
    and not (p.prosecdef and p.provolatile = 's' and 'search_path=""' = any(p.proconfig))
$$, 'los helpers de visibilidad son stable, security definer y con search_path vacío');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'private'::regnamespace
            and p.proname in ('campanas_a_cargo', 'campanas_visibles', 'propuestas_a_cargo', 'propuestas_visibles', 'es_del_equipo')),
  5, 'existen los cinco helpers de visibilidad');
select ok(not has_function_privilege('anon', 'private.campanas_visibles()', 'EXECUTE'), 'anon no ejecuta campanas_visibles');
select ok(not has_function_privilege('anon', 'public.equipo_asignable()', 'EXECUTE'), 'anon no ejecuta equipo_asignable');
-- El costo: los helpers van envueltos en (select …) en todas las políticas nuevas (una vez por consulta).
select is_empty($$
  select tablename || ': ' || policyname from pg_policies
  where schemaname = 'public'
    and (coalesce(qual, '') || coalesce(with_check, '')) ~ 'private\.(campanas|propuestas)_(visibles|a_cargo)\(\)'
    and (coalesce(qual, '') || coalesce(with_check, '')) !~ 'SELECT private\.(campanas|propuestas)_(visibles|a_cargo)'
$$, 'las políticas llaman a los helpers de visibilidad dentro de un (select …)');

-- =======================================================================================
-- 2. Quien crea queda como responsable
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre, origen) values ('prueba81:camp', 'Campaña 81', 'radar');
insert into public.campanas (id, nombre, origen) values ('prueba81:sola', 'Campaña 81 solo de C', 'radar');
insert into public.propuestas (nombre, seleccion) values ('Propuesta 81', '["prueba81:p1"]');
insert into public.propuestas (nombre) values ('Propuesta 81 solo de C');
insert into pruebas.fichas select 'prop', id::text from public.propuestas where nombre = 'Propuesta 81';
insert into pruebas.fichas select 'prop_sola', id::text from public.propuestas where nombre = 'Propuesta 81 solo de C';
select results_eq(
  $$select user_id, agregado_por from public.responsables where campana_id = 'prueba81:camp'$$,
  $$values ('c8100000-0000-4000-8000-00000000000c'::uuid, 'c8100000-0000-4000-8000-00000000000c'::uuid)$$,
  'crear una campaña deja a quien la crea como responsable');
select results_eq(
  $$select user_id from public.responsables where propuesta_id = (select valor::bigint from pruebas.fichas where clave = 'prop')$$,
  $$values ('c8100000-0000-4000-8000-00000000000c'::uuid)$$,
  'crear una propuesta deja a quien la crea como responsable');
reset role;
select is((select count(*)::int from public.responsables where campana_id = 'prueba81:imp'), 0,
  'una campaña del importador (sin autor) no tiene responsables');

-- =======================================================================================
-- 3. Quién cambia los responsables
-- =======================================================================================
set local role authenticated;
select pruebas.como('X');
select throws_ok(
  $$insert into public.responsables (campana_id, user_id) values ('prueba81:camp', 'c8100000-0000-4000-8000-00000000000f')$$,
  '42501', null::text, 'un ajeno no se agrega solo a una campaña');
select throws_ok(
  $$insert into public.responsables (propuesta_id, user_id)
    select valor::bigint, 'c8100000-0000-4000-8000-00000000000f' from pruebas.fichas where clave = 'prop'$$,
  '42501', null::text, 'un ajeno no se agrega solo a una propuesta');
select throws_ok(
  $$insert into public.responsables (campana_id, user_id) values ('prueba81:imp', 'c8100000-0000-4000-8000-00000000000f')$$,
  '42501', null::text, 'en una importada, un equipo no asigna a nadie');

select pruebas.como('C');
select throws_ok(
  $$insert into public.responsables (campana_id, user_id) values ('prueba81:camp', 'c8100000-0000-4000-8000-000000000005')$$,
  '42501', null::text, 'no se asigna a quien no es del equipo');
select lives_ok(
  $$insert into public.responsables (campana_id, user_id, agregado_por)
    values ('prueba81:camp', 'c8100000-0000-4000-8000-00000000000e', 'c8100000-0000-4000-8000-00000000000a')$$,
  'quien creó la campaña agrega a un responsable');
select is(
  (select agregado_por from public.responsables where campana_id = 'prueba81:camp' and user_id = 'c8100000-0000-4000-8000-00000000000e'),
  'c8100000-0000-4000-8000-00000000000c'::uuid, 'quién lo agregó lo pone la base, no el cliente');
select throws_ok(
  $$insert into public.responsables (campana_id, user_id) values ('prueba81:camp', 'c8100000-0000-4000-8000-00000000000e')$$,
  '23505', null::text, 'la misma persona no queda dos veces en una campaña');
select lives_ok(
  $$insert into public.responsables (propuesta_id, user_id)
    select valor::bigint, 'c8100000-0000-4000-8000-00000000000e' from pruebas.fichas where clave = 'prop'$$,
  'quien creó la propuesta agrega a un responsable');

select pruebas.como('R');
select throws_ok(
  $$insert into public.responsables (campana_id, user_id) values ('prueba81:camp', 'c8100000-0000-4000-8000-00000000000f')$$,
  '42501', null::text, 'un responsable no agrega a otros: solo quien la creó o un admin');
select is_empty(
  $$delete from public.responsables where campana_id = 'prueba81:camp' returning 1$$,
  'un responsable no quita a nadie (ni a sí mismo)');
select throws_ok(
  $$update public.responsables set user_id = 'c8100000-0000-4000-8000-00000000000f' where campana_id = 'prueba81:camp'$$,
  '42501', null::text, 'nadie edita una fila de responsables');
select is((select count(*)::int from public.responsables where campana_id = 'prueba81:camp'), 2,
  'un responsable ve a los demás responsables de su campaña');

select pruebas.como('X');
select is((select count(*)::int from public.responsables), 0, 'un ajeno no ve responsables de lo que no es suyo');

select pruebas.como('A');
select is((select count(*)::int from public.responsables where campana_id in ('prueba81:camp', 'prueba81:sola')), 3,
  'el admin ve los responsables de todo');
select lives_ok(
  $$insert into public.responsables (campana_id, user_id) values ('prueba81:imp', 'c8100000-0000-4000-8000-00000000000f')$$,
  'el admin asigna a alguien en una importada');
select lives_ok(
  $$delete from public.responsables where campana_id = 'prueba81:imp'$$, 'el admin quita responsables');
reset role;

-- =======================================================================================
-- 4. Lo que cuelga: lo crea C en su campaña y su propuesta
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
insert into public.campana_creadores (campana_id, persona_id, extra) values
  ('prueba81:camp', 'prueba81:p1', '{"estado":"invitado"}'), ('prueba81:sola', 'prueba81:p1', '{"estado":"invitado"}');
insert into public.campana_pasos (campana_id, paso) values ('prueba81:camp', 'Paso 81'), ('prueba81:sola', 'Paso 81 solo');
insert into public.piezas (persona_id, campana_id, link) values
  ('prueba81:p1', 'prueba81:camp', 'https://example.com/81/camp'), ('prueba81:p1', 'prueba81:sola', 'https://example.com/81/sola');
insert into pruebas.fichas
  select 'lista', public.crear_enlace_publico('lista', p_propuesta_id => (select valor::bigint from pruebas.fichas where clave = 'prop'))->>'token';
insert into pruebas.fichas
  select 'lista_sola', public.crear_enlace_publico('lista', p_propuesta_id => (select valor::bigint from pruebas.fichas where clave = 'prop_sola'))->>'token';
insert into pruebas.fichas
  select 'form', public.crear_enlace_publico('formulario', p_campana_id => 'prueba81:camp', p_persona_id => 'prueba81:p1', p_max_usos => 3)->>'token';
insert into pruebas.fichas
  select 'reporte', public.crear_enlace_publico('reporte', p_campana_id => 'prueba81:sola')->>'token';
reset role;

-- El cliente y el creador, sin cuenta, por las RPC públicas: nadie del equipo tiene que "ver" nada para que funcionen.
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(
  (select public.lista_publica((select valor from pruebas.fichas where clave = 'lista_sola')) ->> 'disponible'), 'true',
  'RPC pública: el cliente abre la lista de una propuesta que solo ve quien la creó');
select lives_ok(
  $$select public.responder_lista((select valor from pruebas.fichas where clave = 'lista'), 'prueba81:p1', 'si', 'Va')$$,
  'RPC pública: el cliente responde la lista');
select lives_ok(
  $$select public.confirmar_lista((select valor from pruebas.fichas where clave = 'lista'))$$,
  'RPC pública: el cliente confirma la lista');
select is(
  (select public.enviar_formulario((select valor from pruebas.fichas where clave = 'form'), false, '{}'::jsonb) ->> 'ok'), 'true',
  'RPC pública: el creador responde el formulario');
select isnt(
  (select public.reporte_publico((select valor from pruebas.fichas where clave = 'reporte'))), null,
  'RPC pública: el reporte de una campaña que solo ve quien la creó se abre');
select is(
  (select public.enlace_publico_estado((select valor from pruebas.fichas where clave = 'reporte'), 'reporte') ->> 'valido'), 'true',
  'RPC pública: el estado del enlace responde');
reset role;
select is((select estado from public.propuestas where nombre = 'Propuesta 81'), 'aprobada',
  'la confirmación del cliente dejó la propuesta aprobada');

-- =======================================================================================
-- 5. Quién ve qué
-- =======================================================================================
create function pruebas.cuenta() returns jsonb language sql as $$
  select jsonb_build_object(
    'campanas', (select count(*) from public.campanas where id like 'prueba81:%' and origen = 'radar'),
    'importadas', (select count(*) from public.campanas where id = 'prueba81:imp'),
    'propuestas', (select count(*) from public.propuestas where nombre like 'Propuesta 81%'),
    'creadores', (select count(*) from public.campana_creadores where campana_id like 'prueba81:%' and campana_id <> 'prueba81:imp'),
    'creadores_imp', (select count(*) from public.campana_creadores where campana_id = 'prueba81:imp'),
    'pasos', (select count(*) from public.campana_pasos where campana_id like 'prueba81:%'),
    'piezas', (select count(*) from public.piezas where campana_id in ('prueba81:camp', 'prueba81:sola')),
    'piezas_libres', (select count(*) from public.piezas where persona_id = 'prueba81:p1' and (campana_id is null or campana_id = 'prueba81:imp')),
    'enlaces', (select count(*) from public.enlaces_publicos e where e.campana_id like 'prueba81:%'
                 or e.propuesta_id in (select valor::bigint from pruebas.fichas where clave like 'prop%')),
    'respuestas', (select count(*) from public.respuestas_cliente where persona_id = 'prueba81:p1'),
    'confirmaciones', (select count(*) from public.confirmaciones_cliente
                        where propuesta_id in (select valor::bigint from pruebas.fichas where clave like 'prop%')),
    'formularios', (select count(*) from public.respuestas_formulario where campana_id like 'prueba81:%'));
$$;
grant execute on function pruebas.cuenta() to authenticated;

set local role authenticated;
select pruebas.como('A');
select is(pruebas.cuenta(),
  '{"campanas":2,"importadas":1,"propuestas":2,"creadores":2,"creadores_imp":1,"pasos":2,"piezas":2,"piezas_libres":2,"enlaces":4,"respuestas":1,"confirmaciones":1,"formularios":1}'::jsonb,
  'admin: ve todo');
select pruebas.como('C');
select is(pruebas.cuenta(),
  '{"campanas":2,"importadas":1,"propuestas":2,"creadores":2,"creadores_imp":1,"pasos":2,"piezas":2,"piezas_libres":2,"enlaces":4,"respuestas":1,"confirmaciones":1,"formularios":1}'::jsonb,
  'quien las creó: ve sus campañas, sus propuestas y todo lo que cuelga');
select pruebas.como('R');
select is(pruebas.cuenta(),
  '{"campanas":1,"importadas":1,"propuestas":1,"creadores":1,"creadores_imp":1,"pasos":1,"piezas":1,"piezas_libres":2,"enlaces":2,"respuestas":1,"confirmaciones":1,"formularios":1}'::jsonb,
  'responsable: ve solo donde lo asignaron (y lo que cuelga), más las importadas');
select pruebas.como('X');
select is(pruebas.cuenta(),
  '{"campanas":0,"importadas":1,"propuestas":0,"creadores":0,"creadores_imp":1,"pasos":0,"piezas":0,"piezas_libres":2,"enlaces":0,"respuestas":0,"confirmaciones":0,"formularios":0}'::jsonb,
  'ajeno: nada de lo creado en el Radar por otros; las importadas y las piezas sin campaña, sí');
select pruebas.como('S');
select is(pruebas.cuenta(),
  '{"campanas":0,"importadas":0,"propuestas":0,"creadores":0,"creadores_imp":0,"pasos":0,"piezas":0,"piezas_libres":0,"enlaces":0,"respuestas":0,"confirmaciones":0,"formularios":0}'::jsonb,
  'sin acceso (no es miembro): nada, ni las importadas');
select is((select count(*)::int from public.responsables), 0, 'sin acceso: no ve responsables');
reset role;

-- =======================================================================================
-- 6. Quién edita
-- =======================================================================================
set local role authenticated;
select pruebas.como('X');
select is_empty($$update public.campanas set nombre = 'Pisada' where id = 'prueba81:camp' returning 1$$,
  'ajeno: no edita una campaña ajena');
select is_empty($$delete from public.campanas where id = 'prueba81:camp' returning 1$$, 'ajeno: no borra una campaña ajena');
select is_empty($$update public.propuestas set nombre = 'Pisada' where nombre like 'Propuesta 81%' returning 1$$,
  'ajeno: no edita una propuesta ajena');
select is_empty($$delete from public.propuestas where nombre like 'Propuesta 81%' returning 1$$,
  'ajeno: no borra una propuesta ajena');
select throws_ok(
  $$insert into public.campana_creadores (campana_id, persona_id) values ('prueba81:camp', 'prueba81:p2')$$,
  '42501', null::text, 'ajeno: no suma creadores a una campaña ajena ("Agregar a campaña…" del lote)');
select is_empty($$update public.campana_creadores set piezas = 9 where campana_id = 'prueba81:camp' returning 1$$,
  'ajeno: no edita la participación en una campaña ajena');
select is_empty(
  $$select * from public.guardar_estado_creador('prueba81:camp', array['prueba81:p1'], 'publico')$$,
  'ajeno: guardar_estado_creador (invoker) no toca una campaña ajena');
select throws_ok(
  $$insert into public.campana_pasos (campana_id, paso) values ('prueba81:camp', 'Paso ajeno')$$,
  '42501', null::text, 'ajeno: no agrega tareas a una campaña ajena');
select is_empty($$update public.campana_pasos set hecho_at = now() where campana_id = 'prueba81:camp' returning 1$$,
  'ajeno: no marca tareas de una campaña ajena');
select throws_ok(
  $$insert into public.piezas (persona_id, campana_id, link) values ('prueba81:p2', 'prueba81:camp', 'https://example.com/81/x')$$,
  '42501', null::text, 'ajeno: no registra piezas en una campaña ajena');
select is_empty($$delete from public.piezas where campana_id = 'prueba81:camp' returning 1$$,
  'ajeno: no borra piezas de una campaña ajena');
select throws_ok(
  $$update public.piezas set campana_id = 'prueba81:camp' where link = 'https://example.com/81/suelta'$$,
  '42501', null::text, 'ajeno: no mueve una pieza suelta a una campaña ajena');
select throws_ok(
  $$select public.crear_enlace_publico('reporte', p_campana_id => 'prueba81:camp')$$,
  '42501', null::text, 'ajeno: no crea enlaces de una campaña ajena');
select throws_ok(
  $$select public.crear_enlace_publico('lista', p_propuesta_id => (select valor::bigint from pruebas.fichas where clave = 'prop'))$$,
  '42501', null::text, 'ajeno: no crea enlaces de una propuesta ajena');
select is_empty($$delete from public.respuestas_formulario where campana_id = 'prueba81:camp' returning 1$$,
  'ajeno: no borra respuestas del formulario de una campaña ajena');
-- lo de siempre sigue: las importadas y lo propio
select lives_ok(
  $$insert into public.campana_creadores (campana_id, persona_id) values ('prueba81:imp', 'prueba81:p2')$$,
  'cualquier miembro sigue sumando creadores a una importada');
select isnt_empty(
  $$select * from public.guardar_estado_creador('prueba81:imp', array['prueba81:p1'], 'publico')$$,
  'cualquier miembro sigue cambiando el estado de un creador en una importada');
select lives_ok(
  $$insert into public.piezas (persona_id, campana_id, link) values ('prueba81:p2', 'prueba81:imp', 'https://example.com/81/imp2')$$,
  'cualquier miembro sigue registrando piezas en una importada');
select lives_ok(
  $$select public.crear_enlace_publico('reporte', p_campana_id => 'prueba81:imp')$$,
  'cualquier miembro sigue compartiendo el reporte de una importada');
select lives_ok($$insert into public.campanas (id, nombre, origen) values ('prueba81:dex', 'Campaña de X', 'radar')$$,
  'ajeno: crea su propia campaña');
select is((select count(*)::int from public.campanas where id = 'prueba81:dex'), 1, 'ajeno: ve la campaña que acaba de crear');

select pruebas.como('R');
select isnt_empty($$update public.campanas set cliente = 'Cliente 81' where id = 'prueba81:camp' returning 1$$,
  'responsable: edita la campaña');
select isnt_empty(
  $$select * from public.guardar_estado_creador('prueba81:camp', array['prueba81:p1'], 'publico')$$,
  'responsable: guardar_estado_creador funciona en su campaña');
select lives_ok(
  $$insert into public.campana_creadores (campana_id, persona_id) values ('prueba81:camp', 'prueba81:p2')$$,
  'responsable: suma creadores a su campaña');
select isnt_empty($$update public.campana_pasos set hecho_at = now() where campana_id = 'prueba81:camp' returning 1$$,
  'responsable: marca tareas de su campaña');
select isnt_empty(
  $$update public.propuestas set brief = '{"cli":"Cliente 81"}' where id = (select valor::bigint from pruebas.fichas where clave = 'prop') returning 1$$,
  'responsable: edita la propuesta');
select lives_ok(
  $$select public.crear_enlace_publico('reporte', p_campana_id => 'prueba81:camp')$$, 'responsable: crea enlaces de su campaña');
select is_empty($$update public.campanas set nombre = 'Pisada' where id = 'prueba81:sola' returning 1$$,
  'responsable de una: no edita otra campaña del mismo creador');
select throws_ok(
  $$update public.campana_creadores set campana_id = 'prueba81:sola' where campana_id = 'prueba81:camp' and persona_id = 'prueba81:p2'$$,
  '42501', null::text, 'responsable: no mueve una participación a una campaña que no ve');

-- un enlace ajeno: revocar y renovar siguen siendo de quien lo creó o un admin, y ahora además hay que ver el recurso
select is_empty(
  $$update public.enlaces_publicos set revocado_en = now() where campana_id = 'prueba81:camp' and tipo = 'formulario' returning 1$$,
  'responsable: no revoca el enlace que creó otro');
select pruebas.como('X');
select throws_ok(
  $$select public.renovar_enlace((select e.id from public.enlaces_publicos e where e.campana_id = 'prueba81:sola'), 7)$$,
  'P0002', null::text, 'ajeno: no renueva un enlace que no ve (para él no existe)');
reset role;
select is((select nombre from public.campanas where id = 'prueba81:camp'), 'Campaña 81', 'la campaña sigue con su nombre');

-- =======================================================================================
-- 7. Quitar a un responsable le quita la vista; S76 sigue mandando
-- =======================================================================================
set local role authenticated;
select pruebas.como('C');
select isnt_empty(
  $$delete from public.responsables where campana_id = 'prueba81:camp' and user_id = 'c8100000-0000-4000-8000-00000000000e' returning 1$$,
  'quien la creó quita a un responsable');
select pruebas.como('R');
select is((select count(*)::int from public.campanas where id = 'prueba81:camp'), 0, 'sin la asignación, ya no ve la campaña');
select is((select count(*)::int from public.campana_pasos where campana_id = 'prueba81:camp'), 0, '…ni sus tareas');
select is((select count(*)::int from public.propuestas where nombre = 'Propuesta 81'), 1, '…pero sigue viendo la propuesta donde sí está');

-- quien creó la campaña la sigue viendo aunque se quite de responsables
select pruebas.como('C');
delete from public.responsables where campana_id = 'prueba81:sola';
select is((select count(*)::int from public.campanas where id = 'prueba81:sola'), 1,
  'quien la creó la sigue viendo aunque no figure como responsable');
reset role;

-- S76: con un código activo, la clave sola (aal1) no es miembro: tampoco ve lo suyo.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values
  ('c8100000-0000-4000-8000-0000000000f1', 'c8100000-0000-4000-8000-00000000000c', 'prueba81', 'totp', 'verified', now(), now());
set local role authenticated;
select pruebas.como('C', 'aal1');
select is((select count(*)::int from public.campanas where id like 'prueba81:%'), 0,
  'S76: con código activo y sesión aal1, quien creó la campaña no la ve (ni las importadas)');
select is((select count(*)::int from public.responsables), 0, 'S76: aal1 con código activo no ve responsables');
select is((select count(*)::int from public.equipo_asignable()), 0, 'S76: aal1 con código activo no lista al equipo');
select pruebas.como('C', 'aal2');
select is((select count(*)::int from public.campanas where id in ('prueba81:camp', 'prueba81:sola')), 2,
  'S76: con aal2 vuelve a ver lo suyo');
reset role;
-- un admin sin aal2 con la exigencia encendida cuenta como equipo: ve lo suyo, no lo de todos
update public.config_equipo set exigir_codigo_admins = true where id;
set local role authenticated;
select pruebas.como('A', 'aal1');
select is((select count(*)::int from public.campanas where id in ('prueba81:camp', 'prueba81:sola')), 0,
  'S76: un admin con aal1 y la exigencia encendida no ve las campañas de otros');
select pruebas.como('A', 'aal2');
select is((select count(*)::int from public.campanas where id in ('prueba81:camp', 'prueba81:sola')), 2,
  'S76: el admin con aal2 ve todo');
reset role;
update public.config_equipo set exigir_codigo_admins = false where id;

-- =======================================================================================
-- 8. equipo_asignable: la lista para el selector (sin correos)
-- =======================================================================================
set local role authenticated;
select pruebas.como('X');
select set_has(
  $$select user_id, nombre from public.equipo_asignable()$$,
  $$values ('c8100000-0000-4000-8000-00000000000a'::uuid, 'Admin Ochentayuno'),
           ('c8100000-0000-4000-8000-00000000000e'::uuid, 'prueba81.resp')$$,
  'equipo_asignable da el id y el nombre (o el usuario, sin el dominio) de cada persona del equipo');
select is_empty(
  $$select 1 from public.equipo_asignable() where user_id = 'c8100000-0000-4000-8000-000000000005' or nombre like '%@%'$$,
  'equipo_asignable no trae a quien no es del equipo ni correos');
select pruebas.como('S');
select is_empty($$select 1 from public.equipo_asignable()$$, 'sin acceso: equipo_asignable no devuelve nada');
reset role;

-- =======================================================================================
-- 9. El importador (service_role) no pasa por la RLS
-- =======================================================================================
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
select is((select count(*)::int from public.campanas where id in ('prueba81:camp', 'prueba81:sola', 'prueba81:imp')), 3,
  'service_role lee todas las campañas');
select lives_ok($$update public.campana_creadores set piezas = 3 where campana_id = 'prueba81:camp'$$,
  'service_role escribe en campañas del equipo');
select lives_ok($$insert into public.campanas (id, nombre, origen) values ('prueba81:imp2', 'Importada 81 dos', 'import')$$,
  'service_role crea campañas (sin autor: sin responsable)');
select is((select count(*)::int from public.responsables where campana_id = 'prueba81:imp2'), 0,
  'lo que crea el importador no tiene responsables');
reset role;

-- =======================================================================================
-- 10. Borrar a una persona o un recurso se lleva sus filas
-- =======================================================================================
insert into auth.users (id, email, aud, role) values
  ('c8100000-0000-4000-8000-000000000009', 'prueba81.seva@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba81.seva@vonraab.com', 'equipo');
insert into public.responsables (campana_id, user_id) values ('prueba81:sola', 'c8100000-0000-4000-8000-000000000009');
delete from auth.users where id = 'c8100000-0000-4000-8000-000000000009';
select is((select count(*)::int from public.responsables where user_id = 'c8100000-0000-4000-8000-000000000009'), 0,
  'eliminar un usuario borra sus asignaciones');
delete from public.campanas where id = 'prueba81:camp';
select is((select count(*)::int from public.responsables where campana_id = 'prueba81:camp'), 0,
  'borrar la campaña borra sus responsables');

select * from finish();
rollback;
