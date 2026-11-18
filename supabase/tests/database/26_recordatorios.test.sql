-- S89 · Recordatorios (migración recordatorios): un recordatorio personal sobre un creador, una campaña o una propuesta.
--
--   * Estructura: dueño con su FK (on delete cascade) y default auth.uid(); exactamente una ficha (persona_id,
--     campana_id o propuesta_id, cada una con su FK on delete cascade); texto de hasta 280; `para` obligatorio;
--     `pospuesto` que arranca en 0; el índice (owner, hecho_en, para); updated_at que se mueve solo.
--   * Permisos: anon nada; authenticated escribe solo las columnas del cliente (no el dueño ni las fechas de registro).
--   * RLS como filtros_guardados (S42): cada uno ve, cambia y borra solo los suyos, ni un admin ve los de otro. Crear
--     exige además ver la ficha (campaña o propuesta: S81; un creador, cualquier miembro).
--   * Tope de 200 sin hacer por persona (VR012).
--   * La ficha y la cuenta se llevan sus recordatorios (on delete cascade).
--
-- Todo sintético: A admin, E dueña (equipo), X otra persona (equipo), S sin membresía.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c8900000-0000-4000-8000-00000000000a', 'prueba89.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c8900000-0000-4000-8000-00000000000e', 'prueba89.duena@vonraab.com', 'authenticated', 'authenticated'),
  ('c8900000-0000-4000-8000-00000000000f', 'prueba89.otra@vonraab.com', 'authenticated', 'authenticated'),
  ('c8900000-0000-4000-8000-000000000005', 'prueba89.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba89.admin@vonraab.com', 'admin', 'Admin Ochentainueve'),
  ('prueba89.duena@vonraab.com', 'equipo', 'Duena Ochentainueve'),
  ('prueba89.otra@vonraab.com', 'equipo', 'Otra Ochentainueve');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c8900000-0000-4000-8000-00000000000a' when 'E' then 'c8900000-0000-4000-8000-00000000000e'
                 when 'X' then 'c8900000-0000-4000-8000-00000000000f' else 'c8900000-0000-4000-8000-000000000005' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p89:p1', 'sintetica_891', 'sintetica_891', 'manual'),
  ('p89:p2', 'sintetica_892', 'sintetica_892', 'manual');

-- E arma su campaña y su propuesta; X, las suyas (que E no ve)
set local role authenticated;
select pruebas.como('E');
insert into public.campanas (id, nombre, origen) values ('p89:camp', 'Campaña 89', 'radar');
insert into public.propuestas (id, nombre) overriding system value values (890001, 'Propuesta 89');
select pruebas.como('X');
insert into public.campanas (id, nombre, origen) values ('p89:ajena', 'Ajena 89', 'radar');
insert into public.propuestas (id, nombre) overriding system value values (890002, 'Ajena 89');
reset role;

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_table('public', 'recordatorios', 'existe recordatorios');
select col_is_pk('public', 'recordatorios', 'id', 'recordatorios.id es la clave');
select col_type_is('public', 'recordatorios', 'id', 'bigint', 'id es bigint (identity)');
select col_is_fk('public', 'recordatorios', 'owner', 'owner apunta a auth.users');
select col_not_null('public', 'recordatorios', 'owner', 'owner es obligatorio');
select col_default_is('public', 'recordatorios', 'owner', 'auth.uid()', 'el dueño lo pone la base');
select col_is_fk('public', 'recordatorios', 'persona_id', 'persona_id apunta a personas');
select col_is_fk('public', 'recordatorios', 'campana_id', 'campana_id apunta a campanas');
select col_is_fk('public', 'recordatorios', 'propuesta_id', 'propuesta_id apunta a propuestas');
select col_type_is('public', 'recordatorios', 'para', 'timestamp with time zone', 'para es timestamptz');
select col_not_null('public', 'recordatorios', 'para', 'para es obligatorio');
select col_type_is('public', 'recordatorios', 'pospuesto', 'smallint', 'pospuesto es smallint');
select col_default_is('public', 'recordatorios', 'pospuesto', '0', 'pospuesto arranca en 0');
select col_type_is('public', 'recordatorios', 'hecho_en', 'timestamp with time zone', 'hecho_en es timestamptz');
select has_index('public', 'recordatorios', 'recordatorios_owner_hecho_para_idx', array['owner', 'hecho_en', 'para'],
  'índice (owner, hecho_en, para)');
select has_trigger('public', 'recordatorios', 'recordatorios_updated_at', 'updated_at se mueve solo');
select has_trigger('public', 'recordatorios', 'recordatorios_tope', 'el tope de 200 sin hacer');
select results_eq(
  $$select array_agg(confdeltype::text order by conname) from pg_constraint
     where conrelid = 'public.recordatorios'::regclass and contype = 'f'$$,
  $$values (array['c', 'c', 'c', 'c'])$$, 'las cuatro FK son on delete cascade');
select ok((select relrowsecurity from pg_class where oid = 'public.recordatorios'::regclass), 'RLS activa');
select throws_ok(
  $$insert into public.recordatorios (owner, persona_id, campana_id, para)
    values ('c8900000-0000-4000-8000-00000000000e', 'p89:p1', 'p89:camp', now())$$,
  '23514', null::text, 'dos fichas a la vez no');
select throws_ok(
  $$insert into public.recordatorios (owner, para) values ('c8900000-0000-4000-8000-00000000000e', now())$$,
  '23514', null::text, 'sin ficha no');
select throws_ok(
  $$insert into public.recordatorios (owner, persona_id, para, texto)
    values ('c8900000-0000-4000-8000-00000000000e', 'p89:p1', now(), repeat('a', 281))$$,
  '23514', null::text, 'un texto de más de 280 no');
select throws_ok(
  $$insert into public.recordatorios (owner, persona_id, para, pospuesto)
    values ('c8900000-0000-4000-8000-00000000000e', 'p89:p1', now(), -1)$$,
  '23514', null::text, 'pospuesto no es negativo');

-- =======================================================================================
-- 2. Privilegios
-- =======================================================================================
select ok(not has_table_privilege('anon', 'public.recordatorios', 'SELECT, INSERT, UPDATE, DELETE'), 'anon: nada');
select ok(has_table_privilege('authenticated', 'public.recordatorios', 'SELECT'), 'authenticated lee (la RLS filtra)');
select ok(has_table_privilege('authenticated', 'public.recordatorios', 'DELETE'), 'authenticated borra (la RLS filtra)');
select ok(not has_table_privilege('authenticated', 'public.recordatorios', 'INSERT'), 'authenticated no inserta toda la fila');
select ok(not has_table_privilege('authenticated', 'public.recordatorios', 'UPDATE'), 'authenticated no edita toda la fila');
select ok(has_column_privilege('authenticated', 'public.recordatorios', 'texto', 'INSERT')
  and has_column_privilege('authenticated', 'public.recordatorios', 'para', 'INSERT')
  and has_column_privilege('authenticated', 'public.recordatorios', 'persona_id', 'INSERT')
  and has_column_privilege('authenticated', 'public.recordatorios', 'campana_id', 'INSERT')
  and has_column_privilege('authenticated', 'public.recordatorios', 'propuesta_id', 'INSERT'),
  'al crear: la ficha, el texto y para');
select ok(not has_column_privilege('authenticated', 'public.recordatorios', 'owner', 'INSERT')
  and not has_column_privilege('authenticated', 'public.recordatorios', 'hecho_en', 'INSERT')
  and not has_column_privilege('authenticated', 'public.recordatorios', 'created_at', 'INSERT'),
  'al crear no se elige el dueño, ni hecho_en ni las fechas de registro');
select ok(has_column_privilege('authenticated', 'public.recordatorios', 'texto', 'UPDATE')
  and has_column_privilege('authenticated', 'public.recordatorios', 'para', 'UPDATE')
  and has_column_privilege('authenticated', 'public.recordatorios', 'pospuesto', 'UPDATE')
  and has_column_privilege('authenticated', 'public.recordatorios', 'hecho_en', 'UPDATE'),
  'al editar: texto, para, pospuesto y hecho_en');
select ok(not has_column_privilege('authenticated', 'public.recordatorios', 'owner', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.recordatorios', 'persona_id', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.recordatorios', 'campana_id', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.recordatorios', 'propuesta_id', 'UPDATE'),
  'no se cambia el dueño ni la ficha');
select is((select array_agg(cmd::text order by cmd) from pg_policies where schemaname = 'public' and tablename = 'recordatorios'),
  array['DELETE', 'INSERT', 'SELECT', 'UPDATE'], 'una política por comando');
select is_empty($$select 1 from pg_policies where tablename = 'recordatorios' and roles <> array['authenticated']::name[]$$,
  'todas TO authenticated');

-- =======================================================================================
-- 3. La dueña: crea sobre lo que ve, a su nombre
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
select lives_ok($$insert into public.recordatorios (persona_id, texto, para) values ('p89:p1', 'Escribirle', now() + interval '1 day')$$,
  'E: sobre un creador');
select lives_ok($$insert into public.recordatorios (campana_id, para) values ('p89:camp', now() + interval '2 days')$$,
  'E: sobre su campaña (sin texto)');
select lives_ok($$insert into public.recordatorios (propuesta_id, para) values (890001, now() - interval '1 day')$$,
  'E: sobre su propuesta');
select is((select count(*)::int from public.recordatorios), 3, 'E ve sus tres');
select is((select array_agg(distinct owner) from public.recordatorios), array['c8900000-0000-4000-8000-00000000000e'::uuid],
  'quedan a nombre de E');
select is((select array_agg(distinct pospuesto) from public.recordatorios), array[0::smallint], 'nacen sin posponer');
select throws_ok($$insert into public.recordatorios (campana_id, para) values ('p89:ajena', now())$$,
  '42501', null::text, 'E: no sobre una campaña que no ve');
select throws_ok($$insert into public.recordatorios (propuesta_id, para) values (890002, now())$$,
  '42501', null::text, 'E: no sobre una propuesta que no ve');
select throws_ok($$insert into public.recordatorios (owner, persona_id, para) values ('c8900000-0000-4000-8000-00000000000f', 'p89:p1', now())$$,
  '42501', null::text, 'E: no a nombre de otra persona');
select isnt_empty(
  $$update public.recordatorios set para = para + interval '1 day', pospuesto = pospuesto + 1 where persona_id = 'p89:p1' returning 1$$,
  'E pospone el suyo');
select isnt_empty($$update public.recordatorios set hecho_en = now() where propuesta_id = 890001 returning 1$$, 'E marca hecho el suyo');
select isnt_empty($$update public.recordatorios set hecho_en = null where propuesta_id = 890001 returning 1$$, 'y lo deshace');
select isnt_empty($$update public.recordatorios set texto = 'Llamar' where campana_id = 'p89:camp' returning 1$$, 'E cambia el texto');
select throws_ok($$update public.recordatorios set owner = 'c8900000-0000-4000-8000-00000000000f'$$,
  '42501', null::text, 'E no le pasa sus recordatorios a otra persona');
select throws_ok($$update public.recordatorios set persona_id = 'p89:p2' where persona_id = 'p89:p1'$$,
  '42501', null::text, 'E no cambia la ficha de un recordatorio');
reset role;
select is((select pospuesto from public.recordatorios where persona_id = 'p89:p1'), 1::smallint, 'quedó pospuesto 1 vez');

-- =======================================================================================
-- 4. Otra persona y un admin: no ven, no cambian ni borran los de E
-- =======================================================================================
set local role authenticated;
select pruebas.como('X');
select is_empty('select 1 from public.recordatorios', 'X no ve los de E');
select is_empty($$update public.recordatorios set hecho_en = now() returning 1$$, 'X no marca los de E');
select is_empty($$delete from public.recordatorios returning 1$$, 'X no borra los de E');
select lives_ok($$insert into public.recordatorios (campana_id, para) values ('p89:ajena', now())$$, 'X: sobre su campaña');
select is((select count(*)::int from public.recordatorios), 1, 'X ve solo el suyo');
select pruebas.como('A');
select is_empty('select 1 from public.recordatorios', 'un admin no ve los de otros');
select is_empty($$update public.recordatorios set texto = 'del admin' returning 1$$, 'ni los cambia');
select is_empty($$delete from public.recordatorios returning 1$$, 'ni los borra');
select lives_ok($$insert into public.recordatorios (campana_id, para) values ('p89:camp', now())$$,
  'un admin crea sobre cualquier campaña (las ve todas)');
select is((select count(*)::int from public.recordatorios), 1, 'y ve solo el suyo');
select pruebas.como('S');
select is_empty('select 1 from public.recordatorios', 'sin membresía: no ve nada');
select throws_ok($$insert into public.recordatorios (persona_id, para) values ('p89:p1', now())$$,
  '42501', null::text, 'sin membresía: no crea');
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.recordatorios', '42501', null::text, 'anon: no lee');
reset role;
select is((select count(*)::int from public.recordatorios where owner = 'c8900000-0000-4000-8000-00000000000e'), 3,
  'los de E siguen intactos');

-- =======================================================================================
-- 5. updated_at se mueve al editar
-- =======================================================================================
update public.recordatorios set updated_at = '2000-01-01' where campana_id = 'p89:camp';
update public.recordatorios set texto = 'Otra cosa' where campana_id = 'p89:camp';
select ok((select bool_and(updated_at > '2001-01-01') from public.recordatorios where campana_id = 'p89:camp'), 'updated_at se movió');

-- =======================================================================================
-- 6. Tope: 200 sin hacer por persona (VR012)
-- =======================================================================================
-- E tiene 3 sin hacer: se le suman 197 (como postgres, sin pasar por la RLS)
insert into public.recordatorios (owner, persona_id, para)
select 'c8900000-0000-4000-8000-00000000000e', 'p89:p2', now() + make_interval(days => g) from generate_series(1, 197) g;
set local role authenticated;
select pruebas.como('E');
select is((select count(*)::int from public.recordatorios where hecho_en is null), 200, 'E tiene 200 sin hacer');
select throws_ok($$insert into public.recordatorios (persona_id, para) values ('p89:p1', now())$$,
  'VR012', null::text, 'el 201 sin hacer no entra');
select lives_ok($$update public.recordatorios set hecho_en = now() where id = (select min(id) from public.recordatorios where persona_id = 'p89:p2')$$,
  'marcar uno hecho');
select lives_ok($$insert into public.recordatorios (persona_id, para) values ('p89:p1', now())$$, 'y ya cabe otro');
select throws_ok($$update public.recordatorios set hecho_en = null where hecho_en is not null$$,
  'VR012', null::text, 'deshacer un hecho que pasaría de 200 tampoco');
select lives_ok($$update public.recordatorios set para = para + interval '1 hour' where persona_id = 'p89:p1'$$,
  'posponer con 200 sin hacer sí (no suma)');
reset role;
-- el tope es por persona: X sigue creando
set local role authenticated;
select pruebas.como('X');
select lives_ok($$insert into public.recordatorios (persona_id, para) values ('p89:p1', now())$$, 'el tope de E no es el de X');
reset role;

-- =======================================================================================
-- 7. La ficha y la cuenta se llevan sus recordatorios
-- =======================================================================================
delete from public.recordatorios where persona_id = 'p89:p2';
select is((select count(*)::int from public.recordatorios where campana_id = 'p89:camp'), 2, 'hay dos sobre p89:camp (E y A)');
delete from public.campanas where id = 'p89:camp';
select is((select count(*)::int from public.recordatorios where campana_id = 'p89:camp'), 0, 'borrar la campaña los borra');
delete from public.propuestas where id = 890001;
select is((select count(*)::int from public.recordatorios where propuesta_id = 890001), 0, 'borrar la propuesta los borra');
select is((select count(*)::int from public.recordatorios where persona_id = 'p89:p1'), 3, 'hay tres sobre p89:p1 (E dos, X uno)');
delete from public.personas where id = 'p89:p1';
select is((select count(*)::int from public.recordatorios where persona_id = 'p89:p1'), 0, 'borrar el creador los borra');
insert into public.recordatorios (owner, campana_id, para) values ('c8900000-0000-4000-8000-00000000000e', 'p89:ajena', now());
delete from auth.users where id = 'c8900000-0000-4000-8000-00000000000e';
select is((select count(*)::int from public.recordatorios where owner = 'c8900000-0000-4000-8000-00000000000e'), 0,
  'borrar la cuenta se lleva los suyos');
select is((select count(*)::int from public.recordatorios where owner = 'c8900000-0000-4000-8000-00000000000f'), 1,
  'los de otra persona siguen');

select * from finish();
rollback;
