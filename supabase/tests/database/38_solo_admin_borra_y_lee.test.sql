-- S104 · La base cierra lo que la app no usa (migración solo_admin_borra_y_lee).
--
--   SB-01  campanas: solo un admin borra (la app nunca borra campañas: archiva). Revierte S81 en ese punto: antes
--          cualquier equipo borraba las importadas y, en cascada, sus creadores, piezas comprometidas, notas e
--          historial. respuestas_formulario: nadie las borra por la API (ninguna pantalla lo hace).
--   SB-05  despachos: solo un admin lee (Despacho es solo de admin), y nadie lee `telefono` por la API: el permiso
--          de leer va por columna, las de cargaDespachos (src/datos/cargar.js).
--   SB-08  campanas: editar va por columna, solo las que escribe la app (editarCampana: nombre, cliente, desde,
--          hasta, redes, extra, archivada_en). Crear desde la API solo con origen = 'radar' (el importador usa la
--          clave secreta).
--
-- Además se prueba que lo que la app sí hace sigue pasando. Todo sintético: A admin, E equipo (crea y es
-- responsable), X equipo ajeno.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1040000-0000-4000-8000-00000000000a', 'prueba104.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c1040000-0000-4000-8000-00000000000e', 'prueba104.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c1040000-0000-4000-8000-00000000000f', 'prueba104.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba104.admin@vonraab.com', 'admin'),
  ('prueba104.equipo@vonraab.com', 'equipo'),
  ('prueba104.ajeno@vonraab.com', 'equipo');

\ir _como.psql
create function pruebas.como(p_quien text) returns void language sql as $$
  select pruebas.como_sub(case p_quien when 'A' then 'c1040000-0000-4000-8000-00000000000a'
    when 'E' then 'c1040000-0000-4000-8000-00000000000e' else 'c1040000-0000-4000-8000-00000000000f' end,
    case p_quien when 'A' then 'aal2' else 'aal1' end) $$;
grant execute on function pruebas.como(text) to authenticated;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba104:p1', 'sintetica_1041', 'sintetica_1041', 'manual');
-- Lo que trae el importador: sin autor, origen import.
insert into public.campanas (id, nombre, origen) values
  ('prueba104:imp', 'Importada 104', 'import'),
  ('prueba104:imp2', 'Otra importada 104', 'import');
insert into public.campana_creadores (campana_id, persona_id) values ('prueba104:imp', 'prueba104:p1');
insert into public.respuestas_formulario (campana_id, persona_id, acepta) values ('prueba104:imp', 'prueba104:p1', false);
insert into public.despachos (persona_id, nombre, rut, telefono, comuna, producto) values
  ('prueba104:p1', 'Persona Ficticia', '00000000-0', '+00 0 0000 0000', 'Comuna Ficticia', 'Kit 104'),
  (null, 'Otra Ficticia', null, null, 'Comuna Ficticia', 'Kit 104');

-- =======================================================================================
-- 1. Catálogo: una política por comando, sin las de antes
-- =======================================================================================
select policies_are('public', 'campanas', array[
    'campanas: admin, creador, responsable o importada (leer)',
    'campanas: admin, creador, responsable o importada (editar)',
    'campanas: miembros crean del Radar',
    'campanas: solo admin borra'],
  'campanas: leer, editar, crear (solo del Radar) y borrar (solo admin)');
select policy_cmd_is('public', 'campanas', 'campanas: solo admin borra', 'DELETE', 'SB-01: la de borrar es de DELETE');
select policy_cmd_is('public', 'campanas', 'campanas: miembros crean del Radar', 'INSERT',
  'SB-08: la de crear es de INSERT');
select policies_are('public', 'despachos', array['despachos: solo admin lee'], 'SB-05: despachos, solo un admin lee');
select policy_cmd_is('public', 'despachos', 'despachos: solo admin lee', 'SELECT', 'SB-05: la de despachos es de SELECT');
select policies_are('public', 'respuestas_formulario', array['respuestas_formulario: quien ve la campaña (leer)'],
  'SB-01: respuestas_formulario solo se leen');
select ok(not has_table_privilege('authenticated', 'public.respuestas_formulario', 'DELETE'),
  'SB-01: authenticated no tiene DELETE en respuestas_formulario');

select ok(not has_column_privilege(r, 'public.despachos', 'telefono', 'SELECT'),
  'SB-05: ' || r || ' no lee despachos.telefono')
from unnest(array['anon', 'authenticated']) as r;
select ok(not has_table_privilege('authenticated', 'public.despachos', 'SELECT'),
  'SB-05: authenticated ya no tiene SELECT de toda la tabla despachos');
select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'despachos' and grantee = 'authenticated'
       and privilege_type = 'SELECT'$$,
  array['id', 'persona_id', 'archivo', 'hoja', 'lote', 'nombre', 'rut', 'comuna', 'producto', 'bultos', 'fecha', 'extra'],
  'SB-05: authenticated lee solo las columnas que pide cargaDespachos');

select ok(not has_table_privilege('authenticated', 'public.campanas', 'UPDATE'),
  'SB-08: authenticated ya no tiene UPDATE de toda la tabla campanas');
select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'campanas' and grantee = 'authenticated'
       and privilege_type = 'UPDATE'$$,
  array['nombre', 'cliente', 'desde', 'hasta', 'redes', 'extra', 'archivada_en'],
  'SB-08: authenticated edita solo las columnas que escribe la app (editarCampana)');
select ok(has_table_privilege('service_role', 'public.campanas', 'SELECT, INSERT, UPDATE, DELETE')
  and has_table_privilege('service_role', 'public.despachos', 'SELECT, INSERT, UPDATE, DELETE')
  and has_table_privilege('service_role', 'public.respuestas_formulario', 'SELECT, INSERT, UPDATE, DELETE'),
  'service_role (el importador) sigue pudiendo todo en las tres tablas');

-- =======================================================================================
-- 2. SB-01 · Borrar campañas y respuestas del formulario
-- =======================================================================================
set local role authenticated;
select pruebas.como('X');
select is_empty($$delete from public.campanas where origen = 'import' returning 1$$,
  'SB-01: equipo no borra las campañas importadas (0 filas)');
select pruebas.como('E');
select lives_ok($$insert into public.campanas (id, nombre) values ('prueba104:de-e', 'Campaña de E')$$,
  'equipo crea su campaña (origen radar por defecto)');
select is_empty($$delete from public.campanas where id = 'prueba104:de-e' returning 1$$,
  'SB-01: equipo no borra ni la campaña que creó (archiva)');
select throws_ok($$delete from public.respuestas_formulario where campana_id = 'prueba104:imp'$$,
  '42501', null::text, 'SB-01: equipo no borra respuestas del formulario');
select pruebas.como('A');
select throws_ok($$delete from public.respuestas_formulario where campana_id = 'prueba104:imp'$$,
  '42501', null::text, 'SB-01: tampoco un admin borra respuestas del formulario por la API');
select results_eq($$delete from public.campanas where id = 'prueba104:imp2' returning id$$,
  array['prueba104:imp2'], 'SB-01: un admin sí borra una campaña');
reset role;
select is((select count(*)::int from public.campanas where id in ('prueba104:imp', 'prueba104:de-e')), 2,
  'SB-01: las campañas que el equipo intentó borrar siguen');
select is((select count(*)::int from public.campana_creadores where campana_id = 'prueba104:imp'), 1,
  'SB-01: y sus creadores también');
select is((select count(*)::int from public.respuestas_formulario where campana_id = 'prueba104:imp'), 1,
  'SB-01: y sus respuestas del formulario también');

-- =======================================================================================
-- 3. SB-05 · Leer despachos
-- =======================================================================================
set local role authenticated;
select pruebas.como('X');
select is((select count(*)::int from public.despachos), 0, 'SB-05: equipo lee 0 despachos');
select is_empty($$select id, nombre, rut, comuna from public.despachos$$, 'SB-05: equipo no lee nombre, RUT ni comuna');
select throws_ok($$select telefono from public.despachos$$, '42501', null::text,
  'SB-05: equipo no puede pedir el teléfono de despachos');
select pruebas.como('A');
select is((select count(*)::int from public.despachos where producto = 'Kit 104'), 2, 'SB-05: un admin lee los despachos');
select lives_ok(
  $$select id, persona_id, archivo, hoja, lote, nombre, rut, comuna, producto, bultos, fecha, extra from public.despachos$$,
  'SB-05: un admin lee las columnas de cargaDespachos');
select throws_ok($$select telefono from public.despachos$$, '42501', null::text,
  'SB-05: ni un admin pide el teléfono de despachos por la API');
select throws_ok($$select * from public.despachos$$, '42501', null::text,
  'SB-05: select * de despachos no pasa (trae el teléfono)');
reset role;

-- =======================================================================================
-- 4. SB-08 · Editar y crear campañas
-- =======================================================================================
insert into public.responsables (campana_id, user_id) values ('prueba104:imp', 'c1040000-0000-4000-8000-00000000000e');
set local role authenticated;
select pruebas.como('E');
select throws_ok($$update public.campanas set origen = 'radar' where id = 'prueba104:imp'$$, '42501', null::text,
  'SB-08: un responsable no cambia el origen de una importada');
select throws_ok($$update public.campanas set origen = 'import' where id = 'prueba104:de-e'$$, '42501', null::text,
  'SB-08: el creador no cambia el origen de su campaña');
select throws_ok($$update public.campanas set created_at = '2020-01-01' where id = 'prueba104:de-e'$$, '42501',
  null::text, 'SB-08: ni la fecha de creación');
select throws_ok($$update public.campanas set carga = '2020-01-01' where id = 'prueba104:imp'$$, '42501', null::text,
  'SB-08: ni las columnas del importador');
-- lo que la app sí escribe (editarCampana: editar, cerrar, el tope de la captura y archivar)
select isnt_empty($$update public.campanas set nombre = 'Importada 104 editada', cliente = 'Cliente Ficticio',
    desde = '2026-01-01', hasta = '2026-02-01', redes = 'Instagram' where id = 'prueba104:imp' returning 1$$,
  'SB-08: un responsable edita nombre, cliente, fechas y redes');
select isnt_empty($$update public.campanas set extra = extra || '{"cerrada": true}' where id = 'prueba104:de-e' returning 1$$,
  'SB-08: el creador cambia extra (cerrar)');
select isnt_empty($$update public.campanas set archivada_en = now() where id = 'prueba104:de-e' and version = 2
    returning version$$,
  'SB-08: archivar con la versión leída sigue andando (la versión la sube la base)');
reset role;
select is((select origen from public.campanas where id = 'prueba104:imp'), 'import', 'SB-08: la importada sigue importada');

set local role authenticated;
select pruebas.como('X');
select throws_ok($$insert into public.campanas (id, nombre, origen) values ('prueba104:falsa', 'Falsa', 'import')$$,
  '42501', null::text, 'SB-08: equipo no crea una campaña como importada');
select lives_ok($$insert into public.campanas (id, nombre, origen) values ('prueba104:de-x', 'Campaña de X', 'radar')$$,
  'SB-08: equipo crea con origen radar (lo que manda crearCampanas)');
select pruebas.como('A');
select throws_ok($$insert into public.campanas (id, nombre, origen) values ('prueba104:falsa2', 'Falsa', 'import')$$,
  '42501', null::text, 'SB-08: ni un admin crea una importada por la API');
reset role;

select * from finish();
rollback;
