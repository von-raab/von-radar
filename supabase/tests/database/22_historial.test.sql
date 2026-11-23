-- S85 · Historial: la base (migración historial). Docs: docs/slices/S85-historial-base.md,
-- docs/arquitectura/historial-avisos-mi-dia.md ("Historial y notas: la base").
--
--   historial            una fila por cambio de una ficha (creador, campaña o propuesta). La escriben solo los triggers
--                        (private.anotar): nadie la toca desde la API. actor null = sistema; origen equipo, sistema,
--                        cliente o creador. Nunca guarda el valor de un RUT, teléfono, dirección o correo.
--   notas                las notas internas del equipo (una ficha cada una). Las de un creador las ve todo el equipo;
--                        las de una campaña o propuesta, quien la ve (S81). Edita el autor; borrar es suave (borrada_en)
--                        y también lo hace un admin. Las menciones quedan solo con quien puede ver la ficha.
--   linea_de_tiempo      las dos juntas, más nuevas primero, paginadas; el sistema se oculta salvo que se pida.
--   recuperar_historial  la migración de lo que hay (la "Nota del equipo" del editor y los eventos que ya se
--                        conocen, marcados recuperado). Repetible: no duplica.
--   limpiar_historial    pg_cron: lo del sistema a los 180 días y las notas borradas a los 30.
--
-- Todo sintético y sin depender del seed: A admin, E equipo, D equipo2, X ajeno (equipo), S sin acceso.
-- Los RUT, teléfonos, direcciones y correos de acá son inventados.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c8500000-0000-4000-8000-00000000000a', 'prueba85.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c8500000-0000-4000-8000-00000000000e', 'prueba85.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c8500000-0000-4000-8000-00000000000d', 'prueba85.equipo2@vonraab.com', 'authenticated', 'authenticated'),
  ('c8500000-0000-4000-8000-00000000000f', 'prueba85.ajeno@vonraab.com', 'authenticated', 'authenticated'),
  ('c8500000-0000-4000-8000-000000000005', 'prueba85.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba85.admin@vonraab.com', 'admin', 'Admin Ochentaycinco'),
  ('prueba85.equipo@vonraab.com', 'equipo', 'Equipo Ochentaycinco'),
  ('prueba85.equipo2@vonraab.com', 'equipo', 'Equipo Dos'),
  ('prueba85.ajeno@vonraab.com', 'equipo', 'Ajeno Ochentaycinco');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon, service_role;
-- Quién hace el cambio: el JWT de la API, dentro de esta transacción ('' = sin sesión: importador, cron, SQL).
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case p_quien
    when '' then ''
    when 'anon' then '{"role":"anon"}'
    when 'service' then '{"role":"service_role"}'
    else json_build_object('sub', case p_quien
        when 'A' then 'c8500000-0000-4000-8000-00000000000a' when 'E' then 'c8500000-0000-4000-8000-00000000000e'
        when 'D' then 'c8500000-0000-4000-8000-00000000000d' when 'X' then 'c8500000-0000-4000-8000-00000000000f'
        else 'c8500000-0000-4000-8000-000000000005' end,
      'role', 'authenticated', 'aal', 'aal1')::text end, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon, service_role;
create function pruebas.uid(p_quien text) returns uuid language sql immutable as $$
  select (case p_quien when 'A' then 'c8500000-0000-4000-8000-00000000000a' when 'E' then 'c8500000-0000-4000-8000-00000000000e'
    when 'D' then 'c8500000-0000-4000-8000-00000000000d' when 'X' then 'c8500000-0000-4000-8000-00000000000f'
    else 'c8500000-0000-4000-8000-000000000005' end)::uuid
$$;
grant execute on function pruebas.uid(text) to authenticated, anon, service_role;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert on pruebas.fichas to authenticated, anon, service_role;

insert into public.personas (id, usuario, usuario_norm, origen, comuna, personalidad) values
  ('p85:p1', 'sintetica_851', 'sintetica_851', 'manual', 'Comuna Uno', '["humor"]'),
  ('p85:p2', 'sintetica_852', 'sintetica_852', 'manual', null, '[]'),
  ('p85:p3', 'sintetica_853', 'sintetica_853', 'manual', null, '[]'),
  ('p85:p4', 'sintetica_854', 'sintetica_854', 'manual', null, '[]'),
  ('p85:p5', 'sintetica_855', 'sintetica_855', 'manual', null, '[]'),
  ('p85:p6', 'sintetica_856', 'sintetica_856', 'manual', null, '[]');

-- =======================================================================================
-- 1. Estructura y permisos
-- =======================================================================================
select has_table('public', 'historial', 'existe historial');
select has_table('public', 'notas', 'existe notas');
select ok((select relrowsecurity from pg_class where oid = 'public.historial'::regclass), 'historial tiene RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.notas'::regclass), 'notas tiene RLS');
select col_is_fk('public', 'historial', 'persona_id', 'historial.persona_id apunta a personas');
select col_is_fk('public', 'historial', 'campana_id', 'historial.campana_id apunta a campanas');
select col_is_fk('public', 'historial', 'propuesta_id', 'historial.propuesta_id apunta a propuestas');
select col_is_fk('public', 'historial', 'actor', 'historial.actor apunta a auth.users');
select col_is_fk('public', 'notas', 'autor', 'notas.autor apunta a auth.users');
select is(
  (select array_agg(c.conname::text || ':' || c.confdeltype::text order by c.conname) from pg_constraint c
    where c.contype = 'f' and c.conrelid in ('public.historial'::regclass, 'public.notas'::regclass)
      and c.confrelid = 'auth.users'::regclass),
  array['historial_actor_fkey:n', 'notas_autor_fkey:n'],
  'las FK a auth.users son on delete set null (eliminar a un usuario no se traba: 17_eliminar_usuario)');
select is(
  (select count(*)::int from pg_constraint c
    where c.contype = 'f' and c.conrelid in ('public.historial'::regclass, 'public.notas'::regclass)
      and c.confrelid <> 'auth.users'::regclass and c.confdeltype = 'c'),
  6, 'las FK a personas, campanas y propuestas son on delete cascade');

select throws_ok($$insert into public.historial (origen, accion) values ('sistema', 'edito')$$,
  '23514', null::text, 'historial sin ficha: no');
select throws_ok($$insert into public.historial (persona_id, origen, accion) values ('p85:p1', 'otro', 'edito')$$,
  '23514', null::text, 'historial con un origen desconocido: no');
select throws_ok($$insert into public.historial (persona_id, origen, accion, detalle) values ('p85:p1', 'sistema', 'edito', '[]')$$,
  '23514', null::text, 'historial.detalle es un objeto');
select throws_ok(
  $$insert into public.historial (persona_id, origen, accion, detalle)
    values ('p85:p1', 'sistema', 'edito', jsonb_build_object('x', repeat('a', 2100)))$$,
  '23514', null::text, 'historial.detalle pesa 2 KB o menos');
select throws_ok($$insert into public.notas (persona_id, campana_id, texto) values ('p85:p1', 'p85:nada', 'dos fichas')$$,
  '23514', null::text, 'una nota es de exactamente una ficha (dos: no)');
select throws_ok($$insert into public.notas (texto) values ('ninguna ficha')$$,
  '23514', null::text, 'una nota es de exactamente una ficha (ninguna: no)');
select throws_ok($$insert into public.notas (persona_id, texto) values ('p85:p1', '   ')$$,
  '23514', null::text, 'una nota no está vacía');
select throws_ok($$insert into public.notas (persona_id, texto) values ('p85:p1', repeat('a', 4001))$$,
  '23514', null::text, 'una nota tiene 4.000 caracteres o menos');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.notas'::regclass and contype = 'c'
                   and pg_get_constraintdef(oid) like '%cardinality(menciones) <= 20%'),
  'una nota menciona a 20 personas o menos');

select ok(not has_table_privilege('anon', 'public.historial', 'SELECT'), 'anon no lee historial');
select ok(not has_table_privilege('anon', 'public.notas', 'SELECT'), 'anon no lee notas');
select ok(has_column_privilege('authenticated', 'public.historial', 'detalle', 'SELECT'), 'authenticated lee historial (la RLS decide qué)');
select ok(not has_table_privilege('authenticated', 'public.historial', 'INSERT')
          and not has_any_column_privilege('authenticated', 'public.historial', 'UPDATE')
          and not has_table_privilege('authenticated', 'public.historial', 'DELETE'),
  'authenticated no escribe historial: solo los triggers');
select ok(has_table_privilege('service_role', 'public.historial', 'SELECT')
          and not has_table_privilege('service_role', 'public.historial', 'INSERT')
          and not has_any_column_privilege('service_role', 'public.historial', 'UPDATE')
          and not has_table_privilege('service_role', 'public.historial', 'DELETE'),
  'service_role solo lee historial');
select ok(not has_column_privilege('authenticated', 'public.historial', 'fuente', 'SELECT'),
  'historial.fuente (la marca de la migración) no sale por la API');
select ok(has_column_privilege('authenticated', 'public.notas', 'texto', 'INSERT')
          and not has_column_privilege('authenticated', 'public.notas', 'autor', 'INSERT')
          and not has_column_privilege('authenticated', 'public.notas', 'creado', 'INSERT'),
  'notas: el autor y la fecha los pone la base');
select ok(has_column_privilege('authenticated', 'public.notas', 'texto', 'UPDATE')
          and has_column_privilege('authenticated', 'public.notas', 'menciones', 'UPDATE')
          and has_column_privilege('authenticated', 'public.notas', 'borrada_en', 'UPDATE')
          and not has_column_privilege('authenticated', 'public.notas', 'autor', 'UPDATE')
          and not has_column_privilege('authenticated', 'public.notas', 'persona_id', 'UPDATE')
          and not has_column_privilege('authenticated', 'public.notas', 'editada_en', 'UPDATE'),
  'notas: se edita el texto, las menciones y el borrado, nada más');
select ok(not has_table_privilege('authenticated', 'public.notas', 'DELETE'),
  'notas: no se borran desde la API (borrado suave; la limpieza las borra a los 30 días)');
select set_has(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  $$values ('notas')$$, 'notas está en Realtime (la ficha abierta ve la nota nueva de otro)');
select set_hasnt(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  $$values ('historial')$$, 'historial no está en Realtime');

select isnt_definer('public', 'linea_de_tiempo', array['text', 'text', 'timestamp with time zone', 'integer', 'boolean', 'text', 'bigint'],
  'linea_de_tiempo es security invoker: la RLS decide');
select ok(has_function_privilege('authenticated', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE'),
  'authenticated llama a linea_de_tiempo');
select ok(not has_function_privilege('anon', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE'),
  'anon no llama a linea_de_tiempo');
select ok((select p.prosecdef and array_to_string(p.proconfig, ',') = 'search_path=""' from pg_proc p
            where p.oid = 'private.anotar(text, jsonb, text, text, bigint, text, text)'::regprocedure),
  'private.anotar es security definer con search_path vacío');
select ok(not has_function_privilege('authenticated', 'private.anotar(text, jsonb, text, text, bigint, text, text)', 'EXECUTE')
          and not has_function_privilege('anon', 'private.anotar(text, jsonb, text, text, bigint, text, text)', 'EXECUTE')
          and not has_function_privilege('service_role', 'private.anotar(text, jsonb, text, text, bigint, text, text)', 'EXECUTE'),
  'nadie ejecuta private.anotar: solo los triggers');
select ok(not has_function_privilege('authenticated', 'private.recuperar_historial()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'private.limpiar_historial()', 'EXECUTE'),
  'la migración de lo que hay y la limpieza no se llaman desde la API');
select has_index('public', 'historial', 'historial_persona_creado_idx', 'índice de la ficha del creador');
select has_index('public', 'historial', 'historial_campana_creado_idx', 'índice de la ficha de la campaña');
select has_index('public', 'historial', 'historial_propuesta_creado_idx', 'índice de la ficha de la propuesta');
select has_index('public', 'historial', 'historial_origen_creado_idx', 'índice de la limpieza');
select has_index('public', 'historial', 'historial_actor_idx', 'índice de la FK actor');
select has_index('public', 'notas', 'notas_persona_creado_idx', 'índice de las notas de un creador');
select has_index('public', 'notas', 'notas_campana_creado_idx', 'índice de las notas de una campaña');
select has_index('public', 'notas', 'notas_propuesta_creado_idx', 'índice de las notas de una propuesta');
select has_index('public', 'notas', 'notas_autor_idx', 'índice de la FK autor');

-- =======================================================================================
-- 2. Los triggers: cada uno anota lo que dice y nada más
-- =======================================================================================
-- personas: usuario, nombre, comuna, nicho, personalidad y foto; no seg, er, tramo ni extra
select pruebas.como('E');
update public.personas set comuna = 'Comuna Dos' where id = 'p85:p1';
select is(
  (select jsonb_build_object('accion', accion, 'origen', origen, 'actor', actor, 'detalle', detalle, 'recuperado', recuperado)
     from public.historial where persona_id = 'p85:p1'),
  jsonb_build_object('accion', 'edito', 'origen', 'equipo', 'actor', pruebas.uid('E'),
    'detalle', '{"campo": "comuna", "antes": "Comuna Uno", "despues": "Comuna Dos"}'::jsonb, 'recuperado', false),
  'personas: cambiar la comuna anota quién, de qué a qué');
update public.personas set personalidad = '["humor", "deporte"]' where id = 'p85:p1';
select is((select detalle from public.historial where persona_id = 'p85:p1' and detalle ->> 'campo' = 'personalidad'),
  '{"campo": "personalidad", "puestas": ["deporte"], "quitadas": []}'::jsonb, 'personas: una etiqueta puesta');
update public.personas set foto = 'p85/sintetica_851.webp' where id = 'p85:p1';
select is((select detalle from public.historial where persona_id = 'p85:p1' and detalle ->> 'campo' = 'foto'),
  '{"campo": "foto"}'::jsonb, 'personas: la foto cambió, sin la ruta');
select is((select count(*)::int from public.historial where persona_id = 'p85:p1'), 3, 'tres cambios, tres filas');
update public.personas set seg = 99999, er = 4.5, tramo = 'Macro', extra = '{"x": 1}' where id = 'p85:p1';
select is((select count(*)::int from public.historial where persona_id = 'p85:p1'), 3,
  'personas: seguidores, ER, tramo y extra no se anotan (los mueve cada importación)');

-- ediciones: edito {campo, despues}; los sensibles sin valor; la nota no (va a notas)
insert into public.ediciones (persona_id, campo, valor) values ('p85:p2', 'nicho', '"Cocina"');
select is((select detalle from public.historial where persona_id = 'p85:p2' and accion = 'edito'),
  '{"campo": "nicho", "despues": "Cocina"}'::jsonb, 'ediciones: el campo y lo nuevo');
insert into public.ediciones (persona_id, campo, valor) values
  ('p85:p2', 'rut', '"11.111.111-1"'), ('p85:p2', 'telefono', '"56900008585"'),
  ('p85:p2', 'direccion', '"Calle Sintetica 851"'), ('p85:p2', 'email', '"sintetico85@example.com"');
select is((select array_agg(detalle::text order by detalle::text) from public.historial
            where persona_id = 'p85:p2' and detalle ->> 'campo' in ('rut', 'telefono', 'direccion', 'email')),
  array['{"campo": "direccion"}', '{"campo": "email"}', '{"campo": "rut"}', '{"campo": "telefono"}'],
  'ediciones: RUT, teléfono, dirección y correo, sin el valor (solo "cambió la dirección")');
insert into public.ediciones (persona_id, campo, valor) values ('p85:p2', 'nota', '"Una nota del editor"');
select is((select count(*)::int from public.historial where persona_id = 'p85:p2' and detalle ->> 'campo' = 'nota'), 0,
  'ediciones: la nota no se anota (va a notas)');

-- cuentas: alta, baja y cambio de usuario
insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('p85:p3', 'INSTA', 'cuenta_853', 'cuenta_853');
update public.cuentas set usuario = 'cuenta_853b', usuario_norm = 'cuenta_853b' where persona_id = 'p85:p3';
update public.cuentas set seg = 5000, extra = '{"y": 2}' where persona_id = 'p85:p3';
delete from public.cuentas where persona_id = 'p85:p3';
select is((select jsonb_agg(jsonb_build_array(accion, detalle) order by id) from public.historial where persona_id = 'p85:p3'),
  '[["agrego", {"red": "INSTA", "que": "cuenta", "usuario": "cuenta_853"}],
    ["edito", {"red": "INSTA", "antes": "cuenta_853", "campo": "usuario", "despues": "cuenta_853b"}],
    ["quito", {"red": "INSTA", "que": "cuenta", "usuario": "cuenta_853b"}]]'::jsonb,
  'cuentas: alta, cambio de usuario y baja; los seguidores no');

-- campanas: alta, nombre, cliente, fechas, archivada; el brief sin detalle
insert into public.campanas (id, nombre, origen) values ('p85:cE', 'Campaña Equipo', 'radar');
select is((select array_agg(accion order by id) from public.historial where campana_id = 'p85:cE'), array['alta'],
  'campanas: el alta (y no "se sumó" por el responsable que pone la base al crear)');
update public.campanas set nombre = 'Campaña E', cliente = 'Cliente Sintético', desde = '2026-12-01' where id = 'p85:cE';
update public.campanas set extra = '{"dos": ["Mostrar el producto"]}' where id = 'p85:cE';
update public.campanas set archivada_en = now() where id = 'p85:cE';
update public.campanas set influencers = 3, piezas = 9 where id = 'p85:cE';
select is((select jsonb_agg(jsonb_build_array(accion, detalle) order by id) from public.historial where campana_id = 'p85:cE'),
  '[["alta", {"nombre": "Campaña Equipo"}],
    ["edito", {"antes": "Campaña Equipo", "campo": "nombre", "despues": "Campaña E"}],
    ["edito", {"antes": null, "campo": "cliente", "despues": "Cliente Sintético"}],
    ["edito", {"antes": null, "campo": "desde", "despues": "2026-12-01"}],
    ["brief", {}],
    ["estado", {"antes": false, "campo": "archivada", "despues": true}]]'::jsonb,
  'campanas: nombre, cliente, fechas, brief y archivada; las cifras no');
update public.campanas set archivada_en = null where id = 'p85:cE';
insert into public.campanas (id, nombre, origen) values ('p85:imp', 'Importada 85', 'import');

-- campana_creadores: agrego / quito (en la campaña y en la persona) y estado
insert into public.campana_creadores (campana_id, persona_id, extra) values ('p85:cE', 'p85:p1', '{"estado": "invitado"}');
select is((select count(*)::int from public.historial where campana_id = 'p85:cE' and persona_id = 'p85:p1' and accion = 'agrego'), 1,
  'campana_creadores: agregar a un creador es una fila con los dos ids');
update public.campana_creadores set extra = extra || '{"estado": "acepto"}' where campana_id = 'p85:cE' and persona_id = 'p85:p1';
select is((select detalle from public.historial where campana_id = 'p85:cE' and accion = 'estado' and persona_id = 'p85:p1'),
  '{"antes": "invitado", "despues": "acepto"}'::jsonb, 'campana_creadores: el estado, de qué a qué');
update public.campana_creadores set impresiones = 1234, emv = 10 where campana_id = 'p85:cE' and persona_id = 'p85:p1';
select is((select count(*)::int from public.historial where campana_id = 'p85:cE' and persona_id = 'p85:p1'), 2,
  'campana_creadores: las cifras no se anotan');
insert into public.campana_creadores (campana_id, persona_id) values ('p85:cE', 'p85:p2');
delete from public.campana_creadores where campana_id = 'p85:cE' and persona_id = 'p85:p2';
select is((select array_agg(accion order by id) from public.historial where campana_id = 'p85:cE' and persona_id = 'p85:p2'),
  array['agrego', 'quito'], 'campana_creadores: quitar a un creador');

-- campana_pasos: alta, hecho / deshecho, responsable y fecha
insert into public.campana_pasos (campana_id, paso) values ('p85:cE', 'Enviar brief');
update public.campana_pasos set hecho_at = now() where campana_id = 'p85:cE';
update public.campana_pasos set responsable = pruebas.uid('D'), vence = '2026-12-10' where campana_id = 'p85:cE';
update public.campana_pasos set hecho_at = null where campana_id = 'p85:cE';
select is((select array_agg(detalle ->> 'cambio' order by id) from public.historial where campana_id = 'p85:cE' and accion = 'paso'),
  array['alta', 'hecho', 'responsable', 'vence', 'deshecho'], 'campana_pasos: alta, hecho, responsable, fecha y deshecho');
select is((select detalle ->> 'paso' from public.historial where campana_id = 'p85:cE' and accion = 'paso' limit 1),
  'Enviar brief', 'campana_pasos: dice qué paso');

-- piezas: al registrarla o asignarla; no las cifras
insert into public.piezas (persona_id, campana_id, red, tipo, link) values ('p85:p1', 'p85:cE', 'INSTA', 'reel', 'https://example.com/85/1');
insert into public.piezas (persona_id, red, link) values ('p85:p1', 'INSTA', 'https://example.com/85/2');
update public.piezas set impresiones = 500, likes = 20 where persona_id = 'p85:p1';
update public.piezas set campana_id = 'p85:cE' where link = 'https://example.com/85/2';
select is((select array_agg(detalle ->> 'cambio' order by id) from public.historial where persona_id = 'p85:p1' and accion = 'pieza'),
  array['registrada', 'registrada', 'asignada'], 'piezas: registrar y asignar a una campaña; las cifras no');

-- propuestas: alta, estado y la selección
insert into public.propuestas (nombre, owner) values ('Propuesta Equipo 85', pruebas.uid('E'));
insert into pruebas.fichas values ('pE', (select id::text from public.propuestas where nombre = 'Propuesta Equipo 85'));
update public.propuestas set seleccion = '["p85:p1", "p85:p2"]' where nombre = 'Propuesta Equipo 85';
update public.propuestas set seleccion = '["p85:p1", "p85:p3"]', estado = 'enviada' where nombre = 'Propuesta Equipo 85';
update public.propuestas set brief = '{"porque": {}}', nombre = 'Propuesta E 85' where nombre = 'Propuesta Equipo 85';
select is(
  (select jsonb_agg(jsonb_build_array(accion, detalle) order by id) from public.historial
    where propuesta_id = (select valor::bigint from pruebas.fichas where clave = 'pE')),
  '[["alta", {"nombre": "Propuesta Equipo 85"}],
    ["agrego", {"quitados": [], "agregados": ["p85:p1", "p85:p2"], "n_quitados": 0, "n_agregados": 2}],
    ["estado", {"antes": "borrador", "despues": "enviada"}],
    ["agrego", {"quitados": ["p85:p2"], "agregados": ["p85:p3"], "n_quitados": 1, "n_agregados": 1}]]'::jsonb,
  'propuestas: alta, creadores agregados o quitados y estado');

-- responsables: se sumó / salió alguien
insert into public.responsables (campana_id, user_id) values ('p85:cE', pruebas.uid('A'));
delete from public.responsables where campana_id = 'p85:cE' and user_id = pruebas.uid('A');
select is((select array_agg(detalle order by id) from public.historial where campana_id = 'p85:cE' and accion = 'responsable'),
  array[jsonb_build_object('cambio', 'sumo', 'user_id', pruebas.uid('A')), jsonb_build_object('cambio', 'salio', 'user_id', pruebas.uid('A'))],
  'responsables: se sumó y salió');

-- enlaces_publicos: creado, renovado, revocado; sin el token
reset role;
set local role authenticated;
select pruebas.como('E');
insert into pruebas.fichas values ('lista', public.crear_enlace_publico('lista',
  p_propuesta_id => (select valor::bigint from pruebas.fichas where clave = 'pE'))->>'token');
insert into pruebas.fichas values ('formulario', public.crear_enlace_publico('formulario',
  p_campana_id => 'p85:cE', p_persona_id => 'p85:p1')->>'token');
insert into pruebas.fichas values ('reporte', public.crear_enlace_publico('reporte', p_campana_id => 'p85:cE')->>'token');
reset role;
select pruebas.como('E');
select public.renovar_enlace((select id from public.enlaces_publicos where campana_id = 'p85:cE' and tipo = 'reporte'), 20);
update public.enlaces_publicos set revocado_en = now() where campana_id = 'p85:cE' and tipo = 'reporte';
select is((select array_agg((detalle ->> 'tipo') || ' ' || (detalle ->> 'cambio') order by id) from public.historial
            where campana_id = 'p85:cE' and accion = 'enlace'),
  array['formulario creado', 'reporte creado', 'reporte renovado', 'reporte revocado'],
  'enlaces_publicos: creado, renovado y revocado');
select is((select count(*)::int from public.historial where accion = 'enlace' and detalle ?| array['token', 'token_hash']), 0,
  'enlaces_publicos: sin el token');

-- El cliente: respondió (sin el comentario) y confirmó; la propuesta queda aprobada por el cliente
reset role;
set local role anon;
select pruebas.como('anon');
select public.responder_lista((select valor from pruebas.fichas where clave = 'lista'), 'p85:p1', 'si',
  'Llamen al +56 9 1234 8585');
select public.confirmar_lista((select valor from pruebas.fichas where clave = 'lista'));
reset role;
select is(
  (select array_agg(accion || ' ' || origen || ' ' || coalesce(actor::text, '-') || ' ' || detalle::text order by id)
     from public.historial where propuesta_id = (select valor::bigint from pruebas.fichas where clave = 'pE')
      and accion in ('respuesta_cliente', 'confirmacion', 'estado') and origen = 'cliente'),
  array['respuesta_cliente cliente - {"decision": "si"}', 'confirmacion cliente - {}',
        'estado cliente - {"antes": "enviada", "despues": "aprobada"}'],
  'el cliente respondió (sin el comentario), confirmó y la propuesta pasó a aprobada por él');
select is((select persona_id from public.historial where accion = 'respuesta_cliente'
            and propuesta_id = (select valor::bigint from pruebas.fichas where clave = 'pE')),
  'p85:p1', 'la respuesta del cliente queda también en la ficha del creador');

-- El creador respondió el formulario: sin ningún dato del formulario
select pruebas.como('E');
update public.campana_creadores set extra = extra || '{"estado": "invitado"}' where campana_id = 'p85:cE' and persona_id = 'p85:p1';
set local role anon;
select pruebas.como('anon');
select is(public.enviar_formulario((select valor from pruebas.fichas where clave = 'formulario'), true,
    '{"nombre":"Persona Sintetica","region":"13","comuna":"13123","calle":"Calle Sintetica","numero":"851","telefono":"+56 9 8585 0851","consiente":true}'),
  '{"ok": true}'::jsonb, 'anon: el formulario entra');
reset role;
select is(
  (select jsonb_agg(jsonb_build_array(accion, origen, actor, detalle) order by id) from public.historial
    where campana_id = 'p85:cE' and persona_id = 'p85:p1' and origen = 'creador'),
  '[["formulario", "creador", null, {"acepta": true}], ["estado", "creador", null, {"antes": "invitado", "despues": "acepto"}]]'::jsonb,
  'el creador respondió: "acepta" y nada más');

-- Ningún detalle trae un RUT, teléfono, dirección o correo de los que se escribieron acá
select is_empty(
  $$select id from public.historial
     where detalle::text ~* '11\.111\.111|56900008585|8585 0851|1234 8585|Calle Sintetica|sintetico85@|Persona Sintetica|Llamen'$$,
  'ningún detalle del historial trae un RUT, teléfono, dirección, correo o comentario');

-- El sistema (importador, cron): sin sesión, origen sistema y sin actor
select pruebas.como('');
update public.personas set nicho = 'Viajes' where id = 'p85:p4';
select is((select origen || ' ' || coalesce(actor::text, '-') from public.historial where persona_id = 'p85:p4'),
  'sistema -', 'sin sesión: origen sistema, sin actor');

-- Importar (service_role) 200 personas con seguidores nuevos no deja filas
insert into public.personas (id, usuario, usuario_norm, seg)
  select 'p85:imp:' || i, 'importada_85_' || i, 'importada_85_' || i, 100 from generate_series(1, 200) i;
insert into pruebas.fichas values ('antes_import', (select count(*)::text from public.historial));
set local role service_role;
select pruebas.como('service');
update public.personas set seg = seg + 1000, er = 3.2, tramo = 'Micro', extra = '{"importado": true}'
  where id like 'p85:imp:%';
reset role;
select is((select count(*)::text from public.historial), (select valor from pruebas.fichas where clave = 'antes_import'),
  'importar 200 personas con seguidores nuevos no deja filas en historial');

-- Borrar una persona o una campaña (con lo que cuelga, en cascada) no se traba
select pruebas.como('E');
insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('p85:imp:1', 'TIK_TOK', 'borrable_85', 'borrable_85');
select lives_ok($$delete from public.personas where id = 'p85:imp:1'$$, 'borrar una persona con cuentas no se traba');
insert into public.campanas (id, nombre, origen) values ('p85:borrar', 'Para borrar', 'radar');
insert into public.campana_creadores (campana_id, persona_id) values ('p85:borrar', 'p85:p5');
insert into public.responsables (campana_id, user_id) values ('p85:borrar', pruebas.uid('D'));
select lives_ok($$delete from public.campanas where id = 'p85:borrar'$$, 'borrar una campaña con creadores y responsables no se traba');
select is((select count(*)::int from public.historial where persona_id = 'p85:p5'), 0,
  'lo de la campaña borrada se va con ella (también de la ficha del creador)');

-- =======================================================================================
-- 3. Quién ve qué (modelo S81)
-- =======================================================================================
-- X crea su campaña con p1: E no la ve, ni en la ficha del creador
reset role;
set local role authenticated;
select pruebas.como('X');
insert into public.campanas (id, nombre, origen) values ('p85:cX', 'Campaña Ajena', 'radar');
insert into public.campana_creadores (campana_id, persona_id) values ('p85:cX', 'p85:p1');
insert into public.propuestas (nombre) values ('Propuesta Ajena 85');
reset role;
insert into pruebas.fichas values ('pX', (select id::text from public.propuestas where nombre = 'Propuesta Ajena 85'));
insert into pruebas.fichas values ('idsX', (select string_agg(id::text, ',') from public.historial where campana_id = 'p85:cX'));
select ok((select count(*) from public.historial where campana_id = 'p85:cX') >= 2, 'lo de la campaña ajena se anotó');

set local role authenticated;
select pruebas.como('E');
select is((select count(*)::int from public.historial where campana_id = 'p85:cX'), 0, 'equipo: no ve lo de una campaña ajena');
select is((select count(*)::int from public.historial where persona_id = 'p85:p1' and campana_id = 'p85:cX'), 0,
  'equipo: ni en la ficha del creador');
select is((select count(*)::int from public.historial
            where propuesta_id = (select valor::bigint from pruebas.fichas where clave = 'pX')), 0,
  'equipo: no ve lo de una propuesta ajena');
select ok((select count(*) from public.historial where campana_id = 'p85:cE') > 5, 'equipo: ve lo de su campaña');
select ok((select count(*) from public.historial where persona_id = 'p85:p1' and campana_id is null and propuesta_id is null) >= 3,
  'equipo: ve lo de cualquier creador fuera de campañas');
select is((select count(*)::int from public.linea_de_tiempo('persona', 'p85:p1', p_limite => 200, p_sistema => true)
            where clase = 'cambio'
              and id::text = any (string_to_array((select valor from pruebas.fichas where clave = 'idsX'), ','))), 0,
  'equipo: la línea de tiempo del creador no trae lo de la campaña ajena');
select pruebas.como('D');
select is((select count(*)::int from public.historial where campana_id = 'p85:cE'), 0, 'equipo2: no ve la campaña de equipo');
select ok((select count(*) from public.historial where persona_id = 'p85:p1' and campana_id is null and propuesta_id is null) >= 3,
  'equipo2: ve lo del creador fuera de campañas');
select pruebas.como('A');
select ok((select count(*) from public.historial where campana_id = 'p85:cX') >= 2, 'admin: ve todo');
select pruebas.como('S');
select is((select count(*)::int from public.historial), 0, 'sin acceso: no ve nada');
select throws_ok($$insert into public.historial (persona_id, origen, accion) values ('p85:p1', 'equipo', 'edito')$$,
  '42501', null::text, 'nadie escribe en historial desde la API');
reset role;

-- =======================================================================================
-- 4. Notas
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
insert into public.notas (persona_id, texto, menciones) values ('p85:p1', 'Prefiere que le escriban por la mañana',
  array[pruebas.uid('D'), 'c8500000-0000-4000-8000-0000000000ff'::uuid]);
select is((select autor from public.notas where persona_id = 'p85:p1'), pruebas.uid('E'), 'la nota queda a nombre de quien la escribe');
select is((select menciones from public.notas where persona_id = 'p85:p1'), array[pruebas.uid('D')],
  'nota de un creador: se puede mencionar a cualquiera del equipo, no a quien no es del equipo');
select throws_ok(
  $$insert into public.notas (persona_id, texto, autor) values ('p85:p1', 'A nombre de otro', 'c8500000-0000-4000-8000-00000000000f')$$,
  '42501', null::text, 'una nota no se escribe a nombre de otro');
select throws_ok($$insert into public.notas (campana_id, texto) values ('p85:cX', 'En una campaña que no veo')$$,
  '42501', null::text, 'una nota en una campaña que no ves: no');
insert into public.notas (campana_id, texto, menciones)
  values ('p85:cE', 'Revisar el brief con el cliente', array[pruebas.uid('A'), pruebas.uid('D'), pruebas.uid('X'), pruebas.uid('E')]);
select is((select menciones from public.notas where campana_id = 'p85:cE'), array[pruebas.uid('A'), pruebas.uid('E')],
  'una mención a quien no ve la campaña queda fuera');
update public.notas set texto = 'Prefiere que le escriban por la tarde' where persona_id = 'p85:p1';
select isnt((select editada_en from public.notas where persona_id = 'p85:p1'), null, 'editar la propia nota la marca editada');

select pruebas.como('D');
select is((select count(*)::int from public.notas where persona_id = 'p85:p1'), 1, 'las notas de un creador las ve todo el equipo');
select is((select count(*)::int from public.notas where campana_id = 'p85:cE'), 0, 'las de una campaña, solo quien la ve');
update public.notas set texto = 'Cambiada por otro' where persona_id = 'p85:p1';
select is((select texto from public.notas where persona_id = 'p85:p1'), 'Prefiere que le escriban por la tarde',
  'editar la nota de otro no cambia nada');
update public.notas set borrada_en = now() where persona_id = 'p85:p1';
select is((select borrada_en from public.notas where persona_id = 'p85:p1'), null, 'borrar la nota de otro tampoco');

select pruebas.como('A');
select throws_ok($$update public.notas set texto = 'Cambiada por el admin' where persona_id = 'p85:p1'$$,
  '42501', null::text, 'un admin no cambia el texto de la nota de otro');
update public.notas set borrada_en = now() where persona_id = 'p85:p1';
select isnt((select borrada_en from public.notas where persona_id = 'p85:p1'), null, 'un admin sí la borra (suave)');

select pruebas.como('E');
select is((select count(*)::int from public.linea_de_tiempo('persona', 'p85:p1') where clase = 'nota'), 1,
  'la línea de tiempo le muestra a su autor la nota borrada (para deshacer)');
select isnt((select borrada_en from public.linea_de_tiempo('persona', 'p85:p1') where clase = 'nota'), null,
  'y le dice que está borrada');
select pruebas.como('D');
select is((select count(*)::int from public.linea_de_tiempo('persona', 'p85:p1') where clase = 'nota'), 0,
  'a los demás no les muestra las notas borradas');
select pruebas.como('E');
update public.notas set borrada_en = null where persona_id = 'p85:p1';
select is((select borrada_en from public.notas where persona_id = 'p85:p1'), null, 'su autor la devuelve (Deshacer)');
select pruebas.como('X');
select is((select count(*)::int from public.notas where campana_id = 'p85:cE'), 0, 'ajeno: no ve las notas de la campaña de otro');
reset role;

-- =======================================================================================
-- 5. linea_de_tiempo: pagina y oculta el sistema por defecto
-- =======================================================================================
select pruebas.como('E');
update public.personas set nicho = 'Uno' where id = 'p85:p6';
update public.personas set nicho = 'Dos' where id = 'p85:p6';
update public.personas set nicho = 'Tres' where id = 'p85:p6';
select pruebas.como('');
update public.personas set nicho = 'Del sistema' where id = 'p85:p6';
with o as (select id, row_number() over (order by id) n from public.historial where persona_id = 'p85:p6' and detalle ->> 'campo' = 'nicho')
update public.historial h set creado = now() - interval '1 minute' * (10 - o.n) from o where h.id = o.id;

set local role authenticated;
select pruebas.como('E');
select is((select array_agg(detalle ->> 'despues') from public.linea_de_tiempo('persona', 'p85:p6', p_limite => 2) where accion = 'edito'),
  array['Tres', 'Dos'], 'la primera página: las dos más nuevas, sin la del sistema');
select is((select array_agg(detalle ->> 'despues') from public.linea_de_tiempo('persona', 'p85:p6',
            p_antes => (select min(creado) from public.linea_de_tiempo('persona', 'p85:p6', p_limite => 2)), p_limite => 2)
            where accion = 'edito'),
  array['Uno'], 'la segunda página sigue desde donde quedó');
select is((select count(*)::int from public.linea_de_tiempo('persona', 'p85:p6', p_sistema => true) where origen = 'sistema'), 1,
  'con p_sistema, también lo del sistema');
select throws_ok($$select * from public.linea_de_tiempo('otra', 'p85:p6')$$, '22023', null::text, 'un tipo de ficha desconocido: error');
select ok((select count(*) from public.linea_de_tiempo('campana', 'p85:cE')) > 5, 'la línea de tiempo de una campaña');
select ok((select count(*) from public.linea_de_tiempo('propuesta', (select valor from pruebas.fichas where clave = 'pE'))) >= 4,
  'la línea de tiempo de una propuesta');
reset role;

-- =======================================================================================
-- 6. La migración de lo que hay (repetible)
-- =======================================================================================
select pruebas.como('E');
insert into public.ediciones (persona_id, campo, valor) values ('p85:p4', 'nota', '"Versión vieja de la nota"');
insert into public.ediciones (persona_id, campo, valor) values ('p85:p4', 'nota', '"La nota corregida"');
insert into public.ediciones (persona_id, campo, valor) values ('p85:p4', 'comuna', '"Comuna Cuatro"');
insert into public.ediciones (persona_id, campo, valor) values ('p85:p5', 'nota', '"Una nota que después se vació"');
insert into public.ediciones (persona_id, campo, valor) values ('p85:p5', 'nota', 'null');
insert into public.contactos (persona_id, extra) values ('p85:p5', '{"nota_equipo": "Nota de la planilla"}');
-- un evento de antes de la migración, sin fila en historial (como lo que ya hay en producción)
insert into public.campanas (id, nombre, origen) values ('p85:vieja', 'Campaña Vieja', 'radar');
delete from public.historial where campana_id = 'p85:vieja';
select pruebas.como('');

select private.recuperar_historial();
select private.recuperar_historial();
select is((select array_agg(texto || ' · ' || autor::text) from public.notas where persona_id = 'p85:p4'),
  array['La nota corregida · ' || pruebas.uid('E')::text],
  'la "Nota del equipo" pasa a ser una nota, una vez, con su autor (la última versión)');
select is((select count(*)::int from public.notas where persona_id = 'p85:p5'), 0,
  'una nota que se vació no se migra, y la nota de la planilla no se mueve');
select is((select count(*)::int from public.historial where persona_id = 'p85:p4' and detalle ->> 'campo' = 'comuna'), 1,
  'una edición que ya está en el historial no se duplica');
select is(
  (select array_agg(accion || ' ' || origen || ' ' || actor::text || ' ' || recuperado) from public.historial where campana_id = 'p85:vieja'),
  array['alta equipo ' || pruebas.uid('E')::text || ' true'], 'lo de antes se recupera, marcado recuperado, una vez');
select is((select count(*)::int from public.historial where recuperado and campana_id = 'p85:imp'), 0,
  'las campañas importadas no se recuperan (son del sistema)');

-- =======================================================================================
-- 7. La limpieza
-- =======================================================================================
update public.historial set creado = now() - interval '181 days' where persona_id = 'p85:p4' and origen = 'sistema';
update public.historial set creado = now() - interval '400 days' where campana_id = 'p85:vieja';
insert into public.notas (persona_id, autor, texto, borrada_en) values
  ('p85:p2', pruebas.uid('E'), 'Borrada hace mucho', now() - interval '31 days'),
  ('p85:p2', pruebas.uid('E'), 'Borrada hace poco', now() - interval '5 days');
select ok(private.limpiar_historial() >= 2, 'la limpieza dice cuánto borró');
select is((select count(*)::int from public.historial where persona_id = 'p85:p4' and origen = 'sistema'), 0,
  'lo del sistema de más de 180 días se borra');
select is((select count(*)::int from public.historial where campana_id = 'p85:vieja'), 1, 'lo del equipo no se borra');
select is((select array_agg(texto) from public.notas where persona_id = 'p85:p2' and texto like 'Borrada%'), array['Borrada hace poco'],
  'las notas borradas hace más de 30 días se borran de verdad');
select set_eq($$select schedule, command from cron.job where jobname = 'limpiar-historial'$$,
  $$values ('15 4 * * 0', 'select private.limpiar_historial()')$$, 'pg_cron la corre cada domingo a las 04:15 UTC');

select * from finish();
rollback;
