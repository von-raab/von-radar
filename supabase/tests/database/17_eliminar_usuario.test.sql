-- Eliminar a un usuario que firmó cosas (Ajustes → Usuarios → Eliminar: la Edge Function admin-usuarios borra su
-- cuenta de auth.users con auth.admin.deleteUser y después su fila de miembros).
--
-- Las firmas que apuntan a auth.users son `on delete set null`: al borrar la cuenta, Postgres hace un UPDATE que las
-- deja en null. Pero los triggers de firma (private.firmar_cambio en campanas, personas, cuentas, propuestas,
-- campana_creadores y campana_pasos; private.firmar_paso_hecho en campana_pasos) reponían el valor anterior en ese
-- UPDATE: borrar a quien creó una campaña, dio de alta a un creador o marcó una tarea fallaba (23503) y, si la fila
-- tenía una sola firma de esa persona, quedaba apuntando a una cuenta que ya no existe. Ahora la firma deja pasar el
-- null cuando la cuenta ya no está, y un cliente sigue sin poder borrarla ni cambiarla.
--
-- Después de eliminar: lo que esa persona creó sigue ahí, sin autor; lo que un admin le pasó antes a otro responsable
-- (lo que recomienda S81) lo sigue viendo y editando esa persona; lo que quedó sin responsables lo ve solo un admin,
-- que lo puede asignar.
--
-- Todo sintético: A admin, U se va (equipo), V se queda (equipo), N invitada que todavía no crea su contraseña.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role, email_confirmed_at, last_sign_in_at) values
  ('e1100000-0000-4000-8000-00000000000a', 'prueba.baja.admin@vonraab.com', 'authenticated', 'authenticated', now(), now()),
  ('e1100000-0000-4000-8000-000000000001', 'prueba.baja.uno@vonraab.com', 'authenticated', 'authenticated', now(), now()),
  ('e1100000-0000-4000-8000-000000000002', 'prueba.baja.dos@vonraab.com', 'authenticated', 'authenticated', now(), now()),
  ('e1100000-0000-4000-8000-000000000004', 'prueba.baja.cuatro@vonraab.com', 'authenticated', 'authenticated', now(), now()),
  -- invitada por correo (S80): la cuenta existe, sin confirmar y sin haber entrado nunca
  ('e1100000-0000-4000-8000-000000000003', 'prueba.baja.invitada@vonraab.com', 'authenticated', 'authenticated', null, null);
insert into public.miembros (email, rol, nombre) values
  ('prueba.baja.admin@vonraab.com', 'admin', 'Admin Baja'),
  ('prueba.baja.uno@vonraab.com', 'equipo', 'Uno Baja'),
  ('prueba.baja.dos@vonraab.com', 'equipo', 'Dos Baja'),
  ('prueba.baja.cuatro@vonraab.com', 'equipo', 'Cuatro Baja'),
  ('prueba.baja.invitada@vonraab.com', 'equipo', 'Invitada Baja');
update public.config_equipo set exigir_codigo_admins = false where id;

\ir _como.psql
-- Entrar como alguien (el JWT de la API, dentro de esta transacción). '' = sin sesión, como Supabase Auth al borrar.
create function pruebas.como(p_quien text) returns void language sql as $$
  select case p_quien when '' then pruebas.claims('') else pruebas.como_sub(case p_quien
    when 'A' then 'e1100000-0000-4000-8000-00000000000a' when 'U' then 'e1100000-0000-4000-8000-000000000001'
    when 'C' then 'e1100000-0000-4000-8000-000000000004' else 'e1100000-0000-4000-8000-000000000002' end) end $$;
grant execute on function pruebas.como(text) to authenticated, service_role;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert on pruebas.fichas to authenticated;
-- Las firmas que apuntan a una cuenta que ya no existe, en todas las tablas con FK a auth.users.
create function pruebas.firmas_huerfanas() returns setof text language plpgsql as $$
declare
  r record;
  n bigint;
begin
  for r in
    select c.conrelid::regclass::text as tabla, a.attname::text as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.connamespace = 'public'::regnamespace
  loop
    execute format('select count(*) from %s t where t.%I is not null and not exists '
                   '(select 1 from auth.users u where u.id = t.%I)', r.tabla, r.col, r.col) into n;
    if n > 0 then return next r.tabla || '.' || r.col; end if;
  end loop;
end;
$$;

-- =======================================================================================
-- 1. Las FK a auth.users no frenan el borrado de una cuenta
-- =======================================================================================
select is_empty($$
  select c.conrelid::regclass || ': ' || c.conname from pg_constraint c
  where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.connamespace = 'public'::regnamespace
    and c.confdeltype not in ('n', 'c')
$$, 'toda FK de public a auth.users es on delete set null o cascade');
select cmp_ok((select count(*)::int from pg_constraint c
                where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.connamespace = 'public'::regnamespace),
  '>=', 21, 'las firmas siguen apuntando a auth.users (la prueba de abajo las recorre todas)');
select has_function('private', 'cuenta_borrada', array['uuid'], 'existe private.cuenta_borrada(uuid)');
select ok(coalesce((select not has_function_privilege('anon', p.oid, 'EXECUTE') from pg_proc p
                     where p.oid = to_regprocedure('private.cuenta_borrada(uuid)')), false),
  'anon no ejecuta private.cuenta_borrada');
select ok(coalesce((select p.prosecdef and p.provolatile = 's' and 'search_path=""' = any(p.proconfig) from pg_proc p
                     where p.oid = to_regprocedure('private.cuenta_borrada(uuid)')), false),
  'private.cuenta_borrada es stable, security definer y con search_path vacío');

-- =======================================================================================
-- 2. U firma de todo (lo que hace el Radar con su sesión; los triggers ponen las firmas)
-- =======================================================================================
select pruebas.como('U');
insert into public.personas (id, usuario, usuario_norm, origen) values
  ('baja:p1', 'sintetica_baja1', 'sintetica_baja1', 'manual'),
  ('baja:p2', 'sintetica_baja2', 'sintetica_baja2', 'manual');
insert into public.cuentas (persona_id, red, usuario) values ('baja:p1', 'INSTA', 'sintetica_baja1');
insert into public.campanas (id, nombre, origen) values
  ('baja:c1', 'Campaña de Uno', 'radar'),          -- un admin le pasa otra responsable antes de eliminar
  ('baja:c3', 'Campaña huérfana', 'radar');         -- nadie más a cargo
insert into public.campana_creadores (campana_id, persona_id) values ('baja:c1', 'baja:p1');
insert into public.campana_pasos (campana_id, paso, hecho_at) values ('baja:c1', 'Paso hecho por Uno', now());
insert into public.campana_pasos (campana_id, paso, responsable)
  values ('baja:c1', 'Paso a cargo de Uno', 'e1100000-0000-4000-8000-000000000001');
insert into public.propuestas (nombre) values ('Propuesta de Uno');
insert into pruebas.fichas select 'prop', id::text from public.propuestas where nombre = 'Propuesta de Uno';
insert into public.ediciones (persona_id, campo, valor) values ('baja:p1', 'nombre', '"Sintética"');
insert into pruebas.fichas select 'enlace', (public.crear_enlace_publico('lista',
  p_propuesta_id => (select valor::bigint from pruebas.fichas where clave = 'prop')) ->> 'id');
insert into public.actividad (tipo, detalle) values ('ficha', '{"prueba": "baja"}');
insert into public.errores_cliente (mensaje) values ('Error sintético de Uno');
insert into public.filtros_guardados (nombre) values ('Filtro de Uno');
update public.config_equipo set noticias = '["Noticia de Uno"]'::jsonb where id;
-- U le pasa su propuesta también a V (agregado_por = U)
insert into public.responsables (propuesta_id, user_id)
  select valor::bigint, 'e1100000-0000-4000-8000-000000000002' from pruebas.fichas where clave = 'prop';

-- V crea una campaña con U a cargo; U la edita y marca una tarea (la creó V: queda solo la firma de U en updated_by)
select pruebas.como('V');
insert into public.campanas (id, nombre, origen) values ('baja:c2', 'Campaña de Dos', 'radar');
insert into public.responsables (campana_id, user_id) values ('baja:c2', 'e1100000-0000-4000-8000-000000000001');
insert into public.campana_pasos (campana_id, paso) values ('baja:c2', 'Paso de Dos');
select pruebas.como('U');
update public.campanas set nombre = 'Campaña de Dos (editada por Uno)' where id = 'baja:c2';
update public.campana_pasos set hecho_at = now() where paso = 'Paso de Dos';
-- V edita la personalidad de un creador que dio de alta U: la fila queda con una sola firma de U (created_by)
select pruebas.como('V');
update public.personas set personalidad = '["sintetica"]'::jsonb where id = 'baja:p1';

-- Antes de eliminar a U, un admin deja a V a cargo de la campaña de U (runbook §2, S81)
select pruebas.como('A');
insert into public.responsables (campana_id, user_id) values ('baja:c1', 'e1100000-0000-4000-8000-000000000002');

select results_eq($$select created_by, updated_by from public.campanas where id = 'baja:c1'$$,
  $$values ('e1100000-0000-4000-8000-000000000001'::uuid, 'e1100000-0000-4000-8000-000000000001'::uuid)$$,
  'antes: la campaña de U está firmada por U');
select results_eq($$select created_by, updated_by from public.personas where id = 'baja:p1'$$,
  $$values ('e1100000-0000-4000-8000-000000000001'::uuid, 'e1100000-0000-4000-8000-000000000002'::uuid)$$,
  'antes: el creador lo dio de alta U y lo editó V');
select is((select hecho_por from public.campana_pasos where paso = 'Paso hecho por Uno'),
  'e1100000-0000-4000-8000-000000000001'::uuid, 'antes: la tarea la marcó U');

-- =======================================================================================
-- 3. Eliminar a U (lo que hace Supabase Auth con deleteUser: sin sesión) no falla
-- =======================================================================================
select pruebas.como('');
select lives_ok($$delete from auth.users where id = 'e1100000-0000-4000-8000-000000000001'$$,
  'eliminar la cuenta de quien creó, editó y marcó cosas no falla');
select is_empty($$select pruebas.firmas_huerfanas()$$, 'ninguna firma queda apuntando a la cuenta borrada');
select is((select count(*)::int from auth.users where id = 'e1100000-0000-4000-8000-000000000001'), 0,
  'la cuenta ya no existe');

-- Lo que creó U sigue ahí, sin su firma
select results_eq($$select nombre, created_by, updated_by from public.campanas where id = 'baja:c1'$$,
  $$values ('Campaña de Uno'::text, null::uuid, null::uuid)$$, 'la campaña de U sigue, sin autor');
select results_eq($$select created_by, updated_by from public.campanas where id = 'baja:c2'$$,
  $$values ('e1100000-0000-4000-8000-000000000002'::uuid, null::uuid)$$,
  'en la campaña de V solo se va la firma de U (quién la guardó por última vez)');
select results_eq($$select created_by, updated_by from public.personas where id = 'baja:p1'$$,
  $$values (null::uuid, null::uuid)$$, 'el creador que dio de alta U sigue, sin autor (no queda apuntando a U)');
select is((select created_by from public.cuentas where persona_id = 'baja:p1'), null::uuid, 'su cuenta, sin autor');
select is((select updated_by from public.campana_creadores where campana_id = 'baja:c1'), null::uuid,
  'el invitado de la campaña, sin autor');
select results_eq($$select hecho_at is not null, hecho_por from public.campana_pasos where paso = 'Paso hecho por Uno'$$,
  $$values (true, null::uuid)$$, 'la tarea que marcó U sigue hecha, sin quién la marcó');
select results_eq($$select hecho_at is not null, hecho_por from public.campana_pasos where paso = 'Paso de Dos'$$,
  $$values (true, null::uuid)$$, 'la tarea de la campaña de V que marcó U, igual');
select is((select responsable from public.campana_pasos where paso = 'Paso a cargo de Uno'), null::uuid,
  'la tarea a cargo de U queda sin persona (cuenta para todos los responsables)');
select results_eq(
  $$select owner, updated_by from public.propuestas where id = (select valor::bigint from pruebas.fichas where clave = 'prop')$$,
  $$values (null::uuid, null::uuid)$$, 'la propuesta de U sigue, sin dueño');
select is((select autor from public.ediciones where persona_id = 'baja:p1'), null::uuid, 'su edición sigue, sin autor');
select results_eq(
  $$select created_by, revocado_en from public.enlaces_publicos where id = (select valor::bigint from pruebas.fichas where clave = 'enlace')$$,
  $$values (null::uuid, null::timestamptz)$$, 'el enlace que creó U sigue activo, sin autor');
select results_eq($$select user_id from public.actividad where detalle = '{"prueba": "baja"}'$$,
  $$values (null::uuid)$$, 'su actividad queda, sin autor');
select is((select user_id from public.errores_cliente where mensaje = 'Error sintético de Uno'), null::uuid,
  'su error queda, sin autor');
select is((select count(*)::int from public.filtros_guardados where nombre = 'Filtro de Uno'), 0,
  'sus filtros guardados se van con su cuenta');
select is((select updated_by from public.config_equipo where id), null::uuid, 'la configuración que guardó, sin autor');
select is((select count(*)::int from public.responsables where user_id = 'e1100000-0000-4000-8000-000000000001'), 0,
  'sus asignaciones se van con su cuenta');
select results_eq(
  $$select user_id, agregado_por from public.responsables
     where propuesta_id = (select valor::bigint from pruebas.fichas where clave = 'prop')$$,
  $$values ('e1100000-0000-4000-8000-000000000002'::uuid, null::uuid)$$,
  'la asignación que hizo U a otra persona se queda, sin quién la hizo');
select is((select user_id from public.miembros where email = 'prueba.baja.uno@vonraab.com'), null::uuid,
  'su fila de miembros queda sin cuenta');
-- el segundo paso de la Edge Function
select lives_ok($$delete from public.miembros where email = 'prueba.baja.uno@vonraab.com'$$,
  'y la función borra su fila de miembros');

-- Una fila con una sola firma de la cuenta borrada: antes el borrado pasaba y la firma quedaba apuntando a nadie
select pruebas.como('C');
insert into public.personas (id, usuario, usuario_norm, origen) values ('baja:p4', 'sintetica_baja4', 'sintetica_baja4', 'manual');
select pruebas.como('V');
update public.personas set personalidad = '["sintetica"]'::jsonb where id = 'baja:p4';
select pruebas.como('');
select lives_ok($$delete from auth.users where id = 'e1100000-0000-4000-8000-000000000004'$$,
  'eliminar a quien solo dio de alta un creador que otro editó');
select is((select created_by from public.personas where id = 'baja:p4'), null::uuid,
  'ese creador queda sin autor, no apuntando a la cuenta borrada');
select is_empty($$select pruebas.firmas_huerfanas()$$, 'tampoco ahí queda una firma huérfana');

-- =======================================================================================
-- 4. Después: la reasignación de S81 funciona
-- =======================================================================================
set local role authenticated;
select pruebas.como('V');
select is((select count(*)::int from public.campanas where id = 'baja:c1'), 1,
  'quien quedó a cargo antes de eliminar sigue viendo la campaña');
select is_empty($$select 1 from public.campanas where id = 'baja:c3'$$, 'lo que quedó sin responsables no lo ve el equipo');
select is((select count(*)::int from public.propuestas where id = (select valor::bigint from pruebas.fichas where clave = 'prop')),
  1, 'la propuesta que U le pasó sigue a la vista');
update public.campanas set nombre = 'Campaña de Uno (sigue Dos)' where id = 'baja:c1';
select results_eq($$select nombre, updated_by from public.campanas where id = 'baja:c1'$$,
  $$values ('Campaña de Uno (sigue Dos)'::text, 'e1100000-0000-4000-8000-000000000002'::uuid)$$, 'y la edita, a su nombre');
select is((select created_by from public.campanas where id = 'baja:c1'), null::uuid,
  'editarla no la vuelve suya: la base no repone otro autor');
-- S104 (SB-08): editar campanas va por columna; created_by ni siquiera se puede pedir (42501).
select throws_ok($$update public.campanas set created_by = 'e1100000-0000-4000-8000-000000000002' where id = 'baja:c1'$$,
  '42501', null::text, 'un cliente no puede pedir cambiar el autor de una campaña (S104)');
select is((select created_by from public.campanas where id = 'baja:c1'), null::uuid,
  'un cliente no se pone de autor de una campaña sin autor');

select pruebas.como('A');
select is((select count(*)::int from public.campanas where id = 'baja:c3'), 1, 'el admin ve la huérfana');
select lives_ok(
  $$insert into public.responsables (campana_id, user_id) values ('baja:c3', 'e1100000-0000-4000-8000-000000000002')$$,
  'el admin le asigna a alguien la campaña huérfana');
select pruebas.como('V');
select is((select count(*)::int from public.campanas where id = 'baja:c3'), 1, 'y desde ahí esa persona la ve');
select is((select count(*)::int from public.campana_pasos where campana_id = 'baja:c1'), 2,
  'y ve sus tareas');
reset role;

-- =======================================================================================
-- 5. Un cliente sigue sin poder borrar ni cambiar una firma de alguien que existe
-- =======================================================================================
set local role authenticated;
select pruebas.como('V');
select throws_ok($$update public.campanas set created_by = null where id = 'baja:c2'$$, '42501', null::text,
  'borrar el autor de una campaña: sin permiso de columna (S104)');
select is((select created_by from public.campanas where id = 'baja:c2'), 'e1100000-0000-4000-8000-000000000002'::uuid,
  'borrar el autor de una campaña: sigue el de siempre');
select throws_ok($$update public.campanas set created_by = 'e1100000-0000-4000-8000-00000000000a' where id = 'baja:c2'$$,
  '42501', null::text, 'cambiar el autor de una campaña: sin permiso de columna (S104)');
select is((select created_by from public.campanas where id = 'baja:c2'), 'e1100000-0000-4000-8000-000000000002'::uuid,
  'cambiar el autor de una campaña: sigue el de siempre');
select throws_ok($$update public.campanas set updated_by = null where id = 'baja:c2'$$, '42501', null::text,
  'quién la guardó: sin permiso de columna (S104)');
update public.campanas set redes = 'Red de prueba S104' where id = 'baja:c2';
select is((select updated_by from public.campanas where id = 'baja:c2'), 'e1100000-0000-4000-8000-000000000002'::uuid,
  'quién la guardó lo pone la base, no el cliente');
update public.campana_pasos set hecho_at = null where paso = 'Paso de Dos';
update public.campana_pasos set hecho_at = now() where paso = 'Paso de Dos';
update public.campana_pasos set hecho_por = null where paso = 'Paso de Dos';
select results_eq($$select hecho_at is not null, hecho_por from public.campana_pasos where paso = 'Paso de Dos'$$,
  $$values (true, 'e1100000-0000-4000-8000-000000000002'::uuid)$$,
  'borrar quién marcó una tarea hecha: la base lo repone');
update public.campana_pasos set hecho_por = 'e1100000-0000-4000-8000-00000000000a' where paso = 'Paso de Dos';
select is((select hecho_por from public.campana_pasos where paso = 'Paso de Dos'), 'e1100000-0000-4000-8000-000000000002'::uuid,
  'cambiar quién marcó una tarea: la base lo repone');
reset role;

-- el importador (service_role) tampoco
select pruebas.como('V');
insert into public.personas (id, usuario, usuario_norm, origen) values ('baja:p3', 'sintetica_baja3', 'sintetica_baja3', 'manual');
select pruebas.como('');
set local role service_role;
update public.personas set created_by = null where id = 'baja:p3';
reset role;
select is((select created_by from public.personas where id = 'baja:p3'), 'e1100000-0000-4000-8000-000000000002'::uuid,
  'el importador no borra el autor de un alta manual');

-- =======================================================================================
-- 6. El selector de Responsables incluye a quien fue invitada y todavía no crea su contraseña
-- =======================================================================================
set local role authenticated;
select pruebas.como('V');
select set_has($$select nombre from public.equipo_asignable()$$, $$values ('Invitada Baja')$$,
  'equipo_asignable muestra a la invitada que nunca entró: se le puede asignar antes de que entre');
select set_hasnt($$select nombre from public.equipo_asignable()$$, $$values ('Uno Baja')$$,
  'y ya no muestra a quien se eliminó');
reset role;

select * from finish();
rollback;
