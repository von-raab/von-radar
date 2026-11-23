-- S92 · Avisos: la bandeja (migración avisos). Docs: docs/slices/S92-avisos-bandeja.md,
-- docs/arquitectura/historial-avisos-mi-dia.md ("Avisos: la bandeja").
--
--   avisos            lo que le toca a cada persona: el cliente respondió o confirmó una lista, un creador respondió el
--                     formulario, te asignaron algo o te mencionaron en una nota. Solo la escriben los triggers
--                     (private.avisar): nadie inserta por la API. Cada uno ve, marca leído, archiva y borra los suyos.
--   agrupados         las respuestas del cliente (por propuesta), las del formulario (por campaña) y los creadores
--                     asignados (por campaña) suman en un solo aviso sin leer (detalle.n); leído, el siguiente abre otro.
--   nunca lo propio   quien hizo la acción no recibe aviso; sin sesión (importador, SQL) no hay asignaciones ni menciones.
--   sin lo escrito    detalle nunca trae el comentario del cliente ni un dato del formulario.
--   limpiar_avisos    pg_cron: los leídos de más de 90 días (los sin leer no se borran).
--
-- Todo sintético y sin depender del seed: A admin, E equipo, D equipo2, X otra (equipo), S sin acceso.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c9200000-0000-4000-8000-00000000000a', 'prueba92.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c9200000-0000-4000-8000-00000000000e', 'prueba92.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c9200000-0000-4000-8000-00000000000d', 'prueba92.equipo2@vonraab.com', 'authenticated', 'authenticated'),
  ('c9200000-0000-4000-8000-00000000000f', 'prueba92.otra@vonraab.com', 'authenticated', 'authenticated'),
  ('c9200000-0000-4000-8000-000000000005', 'prueba92.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba92.admin@vonraab.com', 'admin', 'Admin Noventaydos'),
  ('prueba92.equipo@vonraab.com', 'equipo', 'Equipo Noventaydos'),
  ('prueba92.equipo2@vonraab.com', 'equipo', 'Equipo Dos'),
  ('prueba92.otra@vonraab.com', 'equipo', 'Otra Noventaydos');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon, service_role;
-- Quién hace el cambio: el JWT de la API, dentro de esta transacción ('' = sin sesión: importador, cron, SQL).
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case p_quien
    when '' then ''
    when 'anon' then '{"role":"anon"}'
    else json_build_object('sub', case p_quien
        when 'A' then 'c9200000-0000-4000-8000-00000000000a' when 'E' then 'c9200000-0000-4000-8000-00000000000e'
        when 'D' then 'c9200000-0000-4000-8000-00000000000d' when 'X' then 'c9200000-0000-4000-8000-00000000000f'
        else 'c9200000-0000-4000-8000-000000000005' end,
      'role', 'authenticated', 'aal', 'aal1')::text end, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon, service_role;
create function pruebas.uid(p_quien text) returns uuid language sql immutable as $$
  select (case p_quien when 'A' then 'c9200000-0000-4000-8000-00000000000a' when 'E' then 'c9200000-0000-4000-8000-00000000000e'
    when 'D' then 'c9200000-0000-4000-8000-00000000000d' when 'X' then 'c9200000-0000-4000-8000-00000000000f'
    else 'c9200000-0000-4000-8000-000000000005' end)::uuid
$$;
grant execute on function pruebas.uid(text) to authenticated, anon, service_role;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert on pruebas.fichas to authenticated, anon, service_role;
-- Los avisos de una persona, como texto corto y en orden (lo que se compara en cada caso)
create function pruebas.de(p_quien text) returns text[] language sql as $$
  select coalesce(array_agg(a.tipo || coalesce(' ' || (a.detalle ->> 'que'), '') || ' n=' || coalesce(a.detalle ->> 'n', '-')
    || ' de=' || coalesce((select m.nombre from public.miembros m where m.user_id = a.de), '-') order by a.id), '{}')
    from public.avisos a where a.para = pruebas.uid(p_quien)
$$;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p92:p1', 'sintetica_921', 'sintetica_921', 'manual'),
  ('p92:p2', 'sintetica_922', 'sintetica_922', 'manual'),
  ('p92:p3', 'sintetica_923', 'sintetica_923', 'manual'),
  ('p92:p4', 'sintetica_924', 'sintetica_924', 'manual'),
  ('p92:p5', 'sintetica_925', 'sintetica_925', 'manual'),
  ('p92:p6', 'sintetica_926', 'sintetica_926', 'manual');

-- =======================================================================================
-- 1. Estructura y permisos
-- =======================================================================================
select has_table('public', 'avisos', 'existe avisos');
select col_is_pk('public', 'avisos', 'id', 'avisos.id es la clave');
select col_type_is('public', 'avisos', 'id', 'bigint', 'id es bigint (identity)');
select col_not_null('public', 'avisos', 'para', 'para es obligatorio');
select col_is_fk('public', 'avisos', 'para', 'para apunta a auth.users');
select col_is_fk('public', 'avisos', 'de', 'de apunta a auth.users');
select col_is_fk('public', 'avisos', 'persona_id', 'persona_id apunta a personas');
select col_is_fk('public', 'avisos', 'campana_id', 'campana_id apunta a campanas');
select col_is_fk('public', 'avisos', 'propuesta_id', 'propuesta_id apunta a propuestas');
select col_is_fk('public', 'avisos', 'nota_id', 'nota_id apunta a notas');
select is(
  (select string_agg(a.attname::text || ' ' || c.confdeltype::text, ', ' order by a.attnum) from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.conrelid = 'public.avisos'::regclass and c.contype = 'f')::text,
  'para c, de n, persona_id c, campana_id c, propuesta_id c, nota_id c',
  'la cuenta, la ficha y la nota se llevan sus avisos; quien lo provocó, al borrarse, queda en null');
select has_index('public', 'avisos', 'avisos_para_leido_creado_idx', 'índice (para, leido_en, creado desc)');
select ok((select indisunique and indnullsnotdistinct from pg_index where indexrelid = 'public.avisos_agrupados_key'::regclass),
  'el índice que agrupa es único y con los null iguales (una propuesta no tiene campaña)');
select ok((select relrowsecurity from pg_class where oid = 'public.avisos'::regclass), 'avisos tiene RLS');
select set_has(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  $$values ('avisos')$$, 'supabase_realtime publica avisos (la RLS deja pasar solo los propios)');
select ok(not has_table_privilege('anon', 'public.avisos', 'select')
  and not has_table_privilege('anon', 'public.avisos', 'insert'), 'anon: nada');
select ok(has_table_privilege('authenticated', 'public.avisos', 'select')
  and has_table_privilege('authenticated', 'public.avisos', 'delete'), 'authenticated: lee y borra');
select ok(not has_table_privilege('authenticated', 'public.avisos', 'insert')
  and not has_any_column_privilege('authenticated', 'public.avisos', 'insert'), 'authenticated: no inserta (solo los triggers)');
select is(
  (select array_agg(column_name::text order by column_name) from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'avisos' and grantee = 'authenticated' and privilege_type = 'UPDATE'),
  array['archivado_en', 'leido_en'], 'authenticated: solo marca leído y archiva');
select ok(not has_function_privilege('authenticated', 'private.avisar(uuid[], text, jsonb, text, text, bigint, bigint, integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.avisar(uuid[], text, jsonb, text, text, bigint, bigint, integer)', 'EXECUTE'),
  'private.avisar: nadie de afuera');
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc
            where oid = 'private.avisar(uuid[], text, jsonb, text, text, bigint, bigint, integer)'::regprocedure),
  'private.avisar: security definer con search_path vacío');
select ok(not has_function_privilege('authenticated', 'private.limpiar_avisos()', 'EXECUTE'), 'limpiar_avisos: nadie de afuera');

-- =======================================================================================
-- 2. Asignaciones: a quien asignan, nunca a quien asigna
-- =======================================================================================
-- D crea su campaña: queda como responsable sola, sin aviso (es lo propio)
set local role authenticated;
select pruebas.como('D');
insert into public.campanas (id, nombre, origen) values ('p92:cD', 'Campaña D 92', 'radar');
insert into public.propuestas (nombre) values ('Propuesta D 92');
reset role;
insert into pruebas.fichas values ('pD', (select id::text from public.propuestas where nombre = 'Propuesta D 92'));
select is(pruebas.de('D'), '{}'::text[], 'crear la campaña y la propuesta no le avisa a quien las crea');

-- equipo2 (D) asigna a equipo (E) en su campaña y en su propuesta
set local role authenticated;
select pruebas.como('D');
insert into public.responsables (campana_id, user_id) values ('p92:cD', pruebas.uid('E'));
insert into public.responsables (propuesta_id, user_id) values ((select valor::bigint from pruebas.fichas where clave = 'pD'), pruebas.uid('E'));
reset role;
select is(pruebas.de('E'), array['asignacion campana n=1 de=Equipo Dos', 'asignacion propuesta n=1 de=Equipo Dos'],
  'E: un aviso por la campaña y uno por la propuesta, de D');
select is((select campana_id from public.avisos where para = pruebas.uid('E') and detalle ->> 'que' = 'campana'), 'p92:cD',
  'el aviso apunta a la campaña');
select is(pruebas.de('D'), '{}'::text[], 'D no recibe aviso por asignar');

-- Sin sesión (importador, SQL Editor): no hay aviso de asignación
select pruebas.como('');
insert into public.responsables (campana_id, user_id) values ('p92:cD', pruebas.uid('X'));
select is(pruebas.de('X'), '{}'::text[], 'sin sesión no hay aviso de asignación');
delete from public.responsables where campana_id = 'p92:cD' and user_id = pruebas.uid('X');

-- =======================================================================================
-- 3. Menciones: cada mencionado que ve la ficha, menos el autor
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
insert into public.notas (persona_id, texto, menciones)
  values ('p92:p1', 'Revisar el brief con el equipo', array[pruebas.uid('D'), pruebas.uid('E')]);
reset role;
select is(pruebas.de('D'), array['mencion n=1 de=Equipo Noventaydos'], 'D: lo mencionaron en una nota de un creador');
select is((select nota_id from public.avisos where para = pruebas.uid('D') and tipo = 'mencion'),
  (select id from public.notas where persona_id = 'p92:p1'), 'el aviso apunta a la nota');
select is((select persona_id from public.avisos where para = pruebas.uid('D') and tipo = 'mencion'), 'p92:p1',
  'y a la ficha del creador');
select is((select count(*)::int from public.avisos where para = pruebas.uid('E') and tipo = 'mencion'), 0,
  'E no se avisa a sí misma aunque se mencione');
select is((select count(*)::int from public.avisos where tipo = 'mencion' and detalle::text ~* 'brief'), 0,
  'el aviso no trae el texto de la nota');

-- Editar las menciones: solo los nuevos
set local role authenticated;
select pruebas.como('E');
update public.notas set menciones = array[pruebas.uid('D'), pruebas.uid('X')] where persona_id = 'p92:p1';
reset role;
select is(pruebas.de('X'), array['mencion n=1 de=Equipo Noventaydos'], 'X: la sumaron a las menciones');
select is((select count(*)::int from public.avisos where para = pruebas.uid('D') and tipo = 'mencion'), 1,
  'D no recibe un segundo aviso por la misma nota');

-- Una nota de una campaña que X no ve: S85 saca a X de las menciones, y no hay aviso
set local role authenticated;
select pruebas.como('E');
insert into public.notas (campana_id, texto, menciones) values ('p92:cD', 'Nota de campaña', array[pruebas.uid('X'), pruebas.uid('D')]);
reset role;
select is((select count(*)::int from public.avisos where para = pruebas.uid('X') and tipo = 'mencion'), 1,
  'X no recibe aviso de una ficha que no ve');
select is((select count(*)::int from public.avisos where para = pruebas.uid('D') and tipo = 'mencion'), 2,
  'D sí, en la campaña que ve');

-- =======================================================================================
-- 4. El cliente responde la lista: un aviso agrupado por propuesta
-- =======================================================================================
-- E arma su propuesta (con D a cargo también), la envía y crea la lista
set local role authenticated;
select pruebas.como('E');
insert into public.propuestas (nombre) values ('Propuesta Verano 92');
reset role;
insert into pruebas.fichas values ('pE', (select id::text from public.propuestas where nombre = 'Propuesta Verano 92'));
select pruebas.como('E');
insert into public.responsables (propuesta_id, user_id) values ((select valor::bigint from pruebas.fichas where clave = 'pE'), pruebas.uid('D'));
update public.propuestas set seleccion = '["p92:p1", "p92:p2", "p92:p3", "p92:p4", "p92:p5", "p92:p6"]', estado = 'enviada'
 where nombre = 'Propuesta Verano 92';
set local role authenticated;
select pruebas.como('E');
insert into pruebas.fichas values ('lista', public.crear_enlace_publico('lista',
  p_propuesta_id => (select valor::bigint from pruebas.fichas where clave = 'pE'))->>'token');
reset role;
delete from public.avisos;

-- El cliente responde 5 creadores (uno con un comentario)
set local role anon;
select pruebas.como('anon');
select public.responder_lista((select valor from pruebas.fichas where clave = 'lista'), 'p92:p1', 'si', 'Comentario secreto del cliente');
select public.responder_lista((select valor from pruebas.fichas where clave = 'lista'), 'p92:p2', 'no');
select public.responder_lista((select valor from pruebas.fichas where clave = 'lista'), 'p92:p3', 'duda');
select public.responder_lista((select valor from pruebas.fichas where clave = 'lista'), 'p92:p4', 'si');
select public.responder_lista((select valor from pruebas.fichas where clave = 'lista'), 'p92:p5', 'si');
reset role;
select is(pruebas.de('E'), array['cliente_respondio n=5 de=-'], 'E: un solo aviso "respondió 5"');
select is(pruebas.de('D'), array['cliente_respondio n=5 de=-'], 'D (responsable): también uno con n = 5');
select is((select propuesta_id::text from public.avisos where para = pruebas.uid('E')), (select valor from pruebas.fichas where clave = 'pE'),
  'el aviso apunta a la propuesta');
select is((select count(*)::int from public.avisos where detalle::text ~* 'secreto|comentario'), 0,
  'detalle no trae el comentario del cliente');

-- Cambiar una decisión con el aviso sin leer no suma (es el mismo creador)
set local role anon;
select pruebas.como('anon');
select public.responder_lista((select valor from pruebas.fichas where clave = 'lista'), 'p92:p2', 'si');
reset role;
select is(pruebas.de('E'), array['cliente_respondio n=5 de=-'], 'cambiar una decisión no suma otro creador');

-- E lo lee: lo que responda después abre un aviso nuevo (para D sigue sumando en el suyo)
set local role authenticated;
select pruebas.como('E');
update public.avisos set leido_en = now() where tipo = 'cliente_respondio';
reset role;
set local role anon;
select pruebas.como('anon');
select public.responder_lista((select valor from pruebas.fichas where clave = 'lista'), 'p92:p6', 'si');
reset role;
select is(pruebas.de('E'), array['cliente_respondio n=5 de=-', 'cliente_respondio n=1 de=-'],
  'E: después de leerlo, la siguiente respuesta abre uno nuevo');
select is(pruebas.de('D'), array['cliente_respondio n=6 de=-'], 'D: el suyo sin leer suma 6');

-- 30 respuestas = 1 aviso con n = 30
set local role authenticated;
select pruebas.como('E');
insert into public.propuestas (nombre) values ('Propuesta Treinta 92');
reset role;
insert into public.personas (id, usuario, usuario_norm, origen)
  select 'p92:t' || i, 'sintetica_92t' || i, 'sintetica_92t' || i, 'manual' from generate_series(1, 30) i;
update public.propuestas set estado = 'enviada',
  seleccion = (select jsonb_agg('p92:t' || i) from generate_series(1, 30) i) where nombre = 'Propuesta Treinta 92';
set local role authenticated;
select pruebas.como('E');
insert into pruebas.fichas values ('lista30', public.crear_enlace_publico('lista',
  p_propuesta_id => (select id from public.propuestas where nombre = 'Propuesta Treinta 92'))->>'token');
reset role;
set local role anon;
select pruebas.como('anon');
select public.responder_lista((select valor from pruebas.fichas where clave = 'lista30'), 'p92:t' || i, 'si') from generate_series(1, 30) i;
reset role;
select is((select array_agg(detalle ->> 'n') from public.avisos
            where propuesta_id = (select id from public.propuestas where nombre = 'Propuesta Treinta 92')),
  array['30'], '30 respuestas del cliente = 1 aviso con n = 30');

-- El cliente confirma: cliente_confirmo a los dos
set local role anon;
select pruebas.como('anon');
select public.confirmar_lista((select valor from pruebas.fichas where clave = 'lista'));
reset role;
select is((select array_agg(para::text order by para) from public.avisos where tipo = 'cliente_confirmo'),
  array[pruebas.uid('D')::text, pruebas.uid('E')::text], 'confirmar la lista avisa a la dueña y a los responsables');

-- =======================================================================================
-- 5. El creador responde el formulario
-- =======================================================================================
delete from public.avisos;
set local role authenticated;
select pruebas.como('E');
insert into public.campanas (id, nombre, origen) values ('p92:cE', 'Campaña E 92', 'radar');
insert into public.responsables (campana_id, user_id) values ('p92:cE', pruebas.uid('D'));
insert into public.campana_creadores (campana_id, persona_id, extra) values
  ('p92:cE', 'p92:p1', '{"estado": "invitado"}'), ('p92:cE', 'p92:p2', '{"estado": "invitado"}'),
  ('p92:cE', 'p92:p3', '{"estado": "invitado"}'), ('p92:cE', 'p92:p4', '{"estado": "invitado"}'),
  ('p92:cE', 'p92:p5', '{"estado": "invitado"}');
insert into pruebas.fichas values
  ('f1', public.crear_enlace_publico('formulario', p_campana_id => 'p92:cE', p_persona_id => 'p92:p1')->>'token'),
  ('f2', public.crear_enlace_publico('formulario', p_campana_id => 'p92:cE', p_persona_id => 'p92:p2')->>'token'),
  ('f3', public.crear_enlace_publico('formulario', p_campana_id => 'p92:cE', p_persona_id => 'p92:p3')->>'token');
-- p1 queda a cargo de X (S84): eso es una asignación de creadores para X
update public.campana_creadores set responsable = pruebas.uid('X') where campana_id = 'p92:cE' and persona_id = 'p92:p1';
reset role;
select is(pruebas.de('X'), array['asignacion creadores n=1 de=Equipo Noventaydos'], 'X: le asignaron un creador en la campaña');
delete from public.avisos;

set local role anon;
select pruebas.como('anon');
select is(public.enviar_formulario((select valor from pruebas.fichas where clave = 'f1'), true,
    '{"nombre":"Persona Sintetica","region":"13","comuna":"13123","calle":"Calle Sintetica","numero":"921","telefono":"+56 9 9292 0921","consiente":true}'),
  '{"ok": true}'::jsonb, 'anon: el formulario de p1 entra');
reset role;
select is(pruebas.de('X'), array['creador_respondio n=1 de=-'], 'p1 tiene responsable (X): el aviso es solo para X');
select is(pruebas.de('E') || pruebas.de('D'), '{}'::text[], 'la campaña no recibe ese aviso');
select is((select detalle from public.avisos where para = pruebas.uid('X')), '{"n": 1, "acepta": true, "aceptan": 1}'::jsonb,
  'detalle: acepta y nada del formulario');

set local role anon;
select pruebas.como('anon');
select public.enviar_formulario((select valor from pruebas.fichas where clave = 'f2'), false, '{}');
select public.enviar_formulario((select valor from pruebas.fichas where clave = 'f3'), true,
    '{"nombre":"Otra Sintetica","region":"08","comuna":"08101","calle":"Pasaje Sintetico","numero":"923","telefono":"+56 9 9292 0923","consiente":true}');
reset role;
select is(pruebas.de('E'), array['creador_respondio n=2 de=-'], 'sin responsable del creador: a la dueña de la campaña, agrupado');
select is(pruebas.de('D'), array['creador_respondio n=2 de=-'], 'y a los responsables de la campaña');
select is((select detalle ->> 'aceptan' from public.avisos where para = pruebas.uid('E')), '1', 'de los dos, uno aceptó');
select is_empty(
  $$select id from public.avisos where detalle::text ~* 'Sintetic|9292|Comuna|Calle|Pasaje'$$,
  'ningún aviso trae un dato del formulario');

-- =======================================================================================
-- 6. Creadores asignados en lote (agrupado por campaña) y pasos
-- =======================================================================================
delete from public.avisos;
set local role authenticated;
select pruebas.como('E');
update public.campana_creadores set responsable = pruebas.uid('D')
 where campana_id = 'p92:cE' and persona_id in ('p92:p2', 'p92:p3', 'p92:p4');
update public.campana_creadores set responsable = pruebas.uid('E') where campana_id = 'p92:cE' and persona_id = 'p92:p5';
reset role;
select is(pruebas.de('D'), array['asignacion creadores n=3 de=Equipo Noventaydos'], 'D: "te asignó 3 creadores", un solo aviso');
select is(pruebas.de('E'), '{}'::text[], 'E se asignó a sí misma: sin aviso');
select is((select campana_id from public.avisos where para = pruebas.uid('D')), 'p92:cE', 'el aviso apunta a la campaña');

-- Una asignación de la campaña no se junta con la de creadores
set local role authenticated;
select pruebas.como('E');
insert into public.responsables (campana_id, user_id) values ('p92:cE', pruebas.uid('X'));
reset role;
select is(pruebas.de('X'), array['asignacion campana n=1 de=Equipo Noventaydos'], 'X: la campaña, aparte');

-- Pasos: crear uno para otra persona, o pasárselo
set local role authenticated;
select pruebas.como('E');
insert into public.campana_pasos (campana_id, paso, responsable) values ('p92:cE', 'Enviar el brief', pruebas.uid('D'));
insert into public.campana_pasos (campana_id, paso) values ('p92:cE', 'Revisar piezas');
update public.campana_pasos set responsable = pruebas.uid('D') where campana_id = 'p92:cE' and paso = 'Revisar piezas';
update public.campana_pasos set responsable = pruebas.uid('E') where campana_id = 'p92:cE' and paso = 'Enviar el brief';
reset role;
select is(pruebas.de('D'), array['asignacion creadores n=3 de=Equipo Noventaydos', 'asignacion paso n=1 de=Equipo Noventaydos',
  'asignacion paso n=1 de=Equipo Noventaydos'], 'D: un aviso por cada paso (no se juntan)');
select is((select count(*)::int from public.avisos where para = pruebas.uid('E') and detalle ->> 'que' = 'paso'), 0,
  'E se pasó un paso a sí misma: sin aviso');
select ok((select bool_and(detalle ? 'paso_id' and not detalle::text ~* 'brief|piezas') from public.avisos where detalle ->> 'que' = 'paso'),
  'el aviso de un paso trae su id, no su texto');

-- =======================================================================================
-- 7. RLS: cada uno los suyos
-- =======================================================================================
set local role authenticated;
select pruebas.como('D');
select is((select count(*)::int from public.avisos), 3, 'D ve solo los suyos');
select is_empty($$update public.avisos set leido_en = now() where para <> pruebas.uid('D') returning id$$, 'D no marca los de otro');
select is_empty($$delete from public.avisos where para <> pruebas.uid('D') returning id$$, 'D no borra los de otro');
select throws_ok(
  $$insert into public.avisos (para, tipo, campana_id) values (pruebas.uid('D'), 'asignacion', 'p92:cE')$$,
  '42501', null::text, 'D no inserta avisos por la API');
select throws_ok($$update public.avisos set detalle = '{}'$$, '42501', null::text, 'D no cambia el detalle');
select pruebas.como('A');
select is((select count(*)::int from public.avisos), 0, 'un admin tampoco ve los de otro');
select pruebas.como('S');
select is((select count(*)::int from public.avisos), 0, 'quien no es miembro no ve nada');
reset role;
set local role anon;
select pruebas.como('anon');
select throws_ok($$select id from public.avisos$$, '42501', null::text, 'anon no lee avisos');
reset role;

-- Marcar leído, archivar (queda leído) y "Deshacer"
set local role authenticated;
select pruebas.como('D');
update public.avisos set leido_en = '2000-01-01' where detalle ->> 'que' = 'creadores';
select ok((select leido_en > now() - interval '1 minute' from public.avisos where detalle ->> 'que' = 'creadores'),
  'la hora de leído la pone la base');
update public.avisos set archivado_en = now() where detalle ->> 'que' = 'paso' and id = (select min(id) from public.avisos where detalle ->> 'que' = 'paso');
select ok((select leido_en is not null from public.avisos where archivado_en is not null), 'archivar lo deja leído');
update public.avisos set leido_en = null where detalle ->> 'que' = 'creadores';
select ok((select leido_en is null from public.avisos where detalle ->> 'que' = 'creadores'), 'Deshacer lo deja sin leer');
reset role;

-- Si mientras tanto llegó otro del mismo grupo, el de antes queda leído (el nuevo ya lo cuenta)
set local role authenticated;
select pruebas.como('D');
update public.avisos set leido_en = now() where detalle ->> 'que' = 'creadores';
select pruebas.como('E');
update public.campana_creadores set responsable = pruebas.uid('D') where campana_id = 'p92:cE' and persona_id = 'p92:p5';
select pruebas.como('D');
update public.avisos set leido_en = null where detalle ->> 'que' = 'creadores';
select is((select array_agg((leido_en is null)::text || ' n=' || (detalle ->> 'n') order by id) from public.avisos where detalle ->> 'que' = 'creadores'),
  array['false n=3', 'true n=1'], 'volver a sin leer no choca con el aviso nuevo del mismo grupo');
delete from public.avisos where detalle ->> 'que' = 'creadores';
select is((select count(*)::int from public.avisos where detalle ->> 'que' = 'creadores'), 0, 'D borra los suyos');
reset role;

-- =======================================================================================
-- 8. La limpieza y las cascadas
-- =======================================================================================
-- (la hora de leído la pone la base: para fecharla atrás, sin ese trigger)
alter table public.avisos disable trigger avisos_marcar;
update public.avisos set leido_en = now() - interval '91 days' where para = pruebas.uid('D');
alter table public.avisos enable trigger avisos_marcar;
update public.avisos set creado = now() - interval '200 days' where para = pruebas.uid('X');
select is(private.limpiar_avisos(), 2, 'borra los leídos de más de 90 días');
select is((select count(*)::int from public.avisos where para = pruebas.uid('X')), 1, 'los sin leer no se borran aunque sean viejos');
select results_eq(
  $$select schedule, command from cron.job where jobname = 'limpiar-avisos'$$,
  $$values ('45 4 * * 0'::text, 'select private.limpiar_avisos()'::text)$$,
  'pg_cron la corre los domingos');

-- Un aviso de una campaña que se borra se va con ella; nada se avisa al borrar
delete from public.campanas where id = 'p92:cE';
select is((select count(*)::int from public.avisos where campana_id = 'p92:cE'), 0, 'la campaña se lleva sus avisos');
delete from auth.users where id = 'c9200000-0000-4000-8000-00000000000f';
select is((select count(*)::int from public.avisos where para = 'c9200000-0000-4000-8000-00000000000f'), 0,
  'la cuenta se lleva sus avisos');

select * from finish();
rollback;
