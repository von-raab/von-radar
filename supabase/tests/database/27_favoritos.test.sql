-- S91 · Favoritos (migración favoritos): la estrella de un creador, una campaña o una propuesta, de cada persona.
--
--   * Estructura: dueño con su FK (on delete cascade) y default auth.uid(); `tipo` (persona | campana | propuesta),
--     `ref` (el id de la ficha, sin FK: son tres tablas), `orden`; clave primaria (owner, tipo, ref).
--   * Permisos: anon nada; authenticated crea con tipo, ref y orden, edita solo el orden, lee y borra.
--   * RLS como filtros_guardados (S42): cada uno solo los suyos, ni un admin ve los de otro.
--   * Tope de 50 por persona (VR013; VR012 ya es el de recordatorios, S89).
--   * private.limpiar_favoritos() borra los de fichas que ya no existen; la corre pg_cron (limpiar-favoritos).
--   * La cuenta se lleva sus favoritos.
--
-- Todo sintético: A admin, E dueña (equipo), X otra persona (equipo), S sin membresía.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c9100000-0000-4000-8000-00000000000a', 'prueba91.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c9100000-0000-4000-8000-00000000000e', 'prueba91.duena@vonraab.com', 'authenticated', 'authenticated'),
  ('c9100000-0000-4000-8000-00000000000f', 'prueba91.otra@vonraab.com', 'authenticated', 'authenticated'),
  ('c9100000-0000-4000-8000-000000000005', 'prueba91.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba91.admin@vonraab.com', 'admin', 'Admin Noventaiuno'),
  ('prueba91.duena@vonraab.com', 'equipo', 'Duena Noventaiuno'),
  ('prueba91.otra@vonraab.com', 'equipo', 'Otra Noventaiuno');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c9100000-0000-4000-8000-00000000000a' when 'E' then 'c9100000-0000-4000-8000-00000000000e'
                 when 'X' then 'c9100000-0000-4000-8000-00000000000f' else 'c9100000-0000-4000-8000-000000000005' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p91:p1', 'sintetica_911', 'sintetica_911', 'manual'),
  ('p91:p2', 'sintetica_912', 'sintetica_912', 'manual');
set local role authenticated;
select pruebas.como('E');
insert into public.campanas (id, nombre, origen) values ('p91:camp', 'Campaña 91', 'radar');
insert into public.propuestas (id, nombre) overriding system value values (910001, 'Propuesta 91');
reset role;

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_table('public', 'favoritos', 'existe favoritos');
select col_is_pk('public', 'favoritos', array['owner', 'tipo', 'ref'], 'la clave es (owner, tipo, ref)');
select col_is_fk('public', 'favoritos', 'owner', 'owner apunta a auth.users');
select col_default_is('public', 'favoritos', 'owner', 'auth.uid()', 'el dueño lo pone la base');
select col_not_null('public', 'favoritos', 'ref', 'ref es obligatoria');
select col_type_is('public', 'favoritos', 'orden', 'integer', 'orden es int');
select col_default_is('public', 'favoritos', 'orden', '0', 'orden arranca en 0');
select col_not_null('public', 'favoritos', 'orden', 'orden es obligatorio');
select col_type_is('public', 'favoritos', 'created_at', 'timestamp with time zone', 'created_at es timestamptz');
select results_eq(
  $$select array_agg(confdeltype::text) from pg_constraint where conrelid = 'public.favoritos'::regclass and contype = 'f'$$,
  $$values (array['c'])$$, 'una sola FK (la cuenta), on delete cascade: la ficha no tiene FK');
select has_trigger('public', 'favoritos', 'favoritos_tope', 'el tope de 50');
select ok((select relrowsecurity from pg_class where oid = 'public.favoritos'::regclass), 'RLS activa');
select throws_ok(
  $$insert into public.favoritos (owner, tipo, ref) values ('c9100000-0000-4000-8000-00000000000e', 'cliente', 'x')$$,
  '23514', null::text, 'un tipo que no es persona, campana ni propuesta no');
select throws_ok(
  $$insert into public.favoritos (owner, tipo, ref) values ('c9100000-0000-4000-8000-00000000000e', 'persona', '')$$,
  '23514', null::text, 'ref vacía no');
select throws_ok(
  $$insert into public.favoritos (owner, tipo, ref) values ('c9100000-0000-4000-8000-00000000000e', 'persona', repeat('a', 201))$$,
  '23514', null::text, 'ref de más de 200 no');

-- =======================================================================================
-- 2. Privilegios
-- =======================================================================================
select ok(not has_table_privilege('anon', 'public.favoritos', 'SELECT, INSERT, UPDATE, DELETE'), 'anon: nada');
select ok(has_table_privilege('authenticated', 'public.favoritos', 'SELECT'), 'authenticated lee (la RLS filtra)');
select ok(has_table_privilege('authenticated', 'public.favoritos', 'DELETE'), 'authenticated borra (la RLS filtra)');
select ok(not has_table_privilege('authenticated', 'public.favoritos', 'INSERT'), 'authenticated no inserta toda la fila');
select ok(not has_table_privilege('authenticated', 'public.favoritos', 'UPDATE'), 'authenticated no edita toda la fila');
select ok(has_column_privilege('authenticated', 'public.favoritos', 'tipo', 'INSERT')
  and has_column_privilege('authenticated', 'public.favoritos', 'ref', 'INSERT')
  and has_column_privilege('authenticated', 'public.favoritos', 'orden', 'INSERT'), 'al crear: tipo, ref y orden');
select ok(not has_column_privilege('authenticated', 'public.favoritos', 'owner', 'INSERT')
  and not has_column_privilege('authenticated', 'public.favoritos', 'created_at', 'INSERT'),
  'al crear no se elige el dueño ni la fecha');
select ok(has_column_privilege('authenticated', 'public.favoritos', 'orden', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.favoritos', 'owner', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.favoritos', 'tipo', 'UPDATE')
  and not has_column_privilege('authenticated', 'public.favoritos', 'ref', 'UPDATE'), 'al editar, solo el orden');
select is((select array_agg(cmd::text order by cmd) from pg_policies where schemaname = 'public' and tablename = 'favoritos'),
  array['DELETE', 'INSERT', 'SELECT', 'UPDATE'], 'una política por comando');
select is_empty($$select 1 from pg_policies where tablename = 'favoritos' and roles <> array['authenticated']::name[]$$,
  'todas TO authenticated');
select ok(not has_function_privilege('authenticated', 'private.limpiar_favoritos()', 'EXECUTE')
  and not has_function_privilege('anon', 'private.limpiar_favoritos()', 'EXECUTE'), 'limpiar_favoritos: nadie de afuera');

-- =======================================================================================
-- 3. La dueña marca y ordena los suyos
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
select lives_ok($$insert into public.favoritos (tipo, ref) values ('persona', 'p91:p1')$$, 'E: un creador');
select lives_ok($$insert into public.favoritos (tipo, ref, orden) values ('campana', 'p91:camp', 1)$$, 'E: una campaña');
select lives_ok($$insert into public.favoritos (tipo, ref, orden) values ('propuesta', '910001', 2)$$, 'E: una propuesta');
select throws_ok($$insert into public.favoritos (tipo, ref) values ('persona', 'p91:p1')$$,
  '23505', null::text, 'el mismo dos veces no');
select is((select count(*)::int from public.favoritos), 3, 'E ve sus tres');
select is((select array_agg(distinct owner) from public.favoritos), array['c9100000-0000-4000-8000-00000000000e'::uuid],
  'quedan a nombre de E');
select throws_ok($$insert into public.favoritos (owner, tipo, ref) values ('c9100000-0000-4000-8000-00000000000f', 'persona', 'p91:p2')$$,
  '42501', null::text, 'E: no a nombre de otra persona');
select isnt_empty($$update public.favoritos set orden = 5 where tipo = 'persona' returning 1$$, 'E cambia el orden');
select throws_ok($$update public.favoritos set ref = 'p91:p2' where tipo = 'persona'$$,
  '42501', null::text, 'E no cambia a qué apunta');
select isnt_empty($$delete from public.favoritos where tipo = 'propuesta' returning 1$$, 'E quita uno');
select lives_ok($$insert into public.favoritos (tipo, ref, orden) values ('propuesta', '910001', 2)$$, 'y lo vuelve a poner (Deshacer)');
reset role;

-- =======================================================================================
-- 4. Otra persona y un admin: no ven, no cambian ni borran los de E
-- =======================================================================================
set local role authenticated;
select pruebas.como('X');
select is_empty('select 1 from public.favoritos', 'X no ve los de E');
select is_empty($$update public.favoritos set orden = 9 returning 1$$, 'X no ordena los de E');
select is_empty($$delete from public.favoritos returning 1$$, 'X no borra los de E');
select lives_ok($$insert into public.favoritos (tipo, ref) values ('persona', 'p91:p1')$$, 'X marca el mismo creador (es suyo)');
select is((select count(*)::int from public.favoritos), 1, 'X ve solo el suyo');
select pruebas.como('A');
select is_empty('select 1 from public.favoritos', 'un admin no ve los de otros');
select is_empty($$delete from public.favoritos returning 1$$, 'ni los borra');
select pruebas.como('S');
select is_empty('select 1 from public.favoritos', 'sin membresía: no ve nada');
select throws_ok($$insert into public.favoritos (tipo, ref) values ('persona', 'p91:p1')$$,
  '42501', null::text, 'sin membresía: no marca');
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.favoritos', '42501', null::text, 'anon: no lee');
reset role;
select is((select count(*)::int from public.favoritos where owner = 'c9100000-0000-4000-8000-00000000000e'), 3,
  'los de E siguen intactos');

-- =======================================================================================
-- 5. Tope: 50 por persona (VR013)
-- =======================================================================================
insert into public.favoritos (owner, tipo, ref)
select 'c9100000-0000-4000-8000-00000000000e', 'persona', 'p91:relleno' || g from generate_series(1, 47) g;
set local role authenticated;
select pruebas.como('E');
select is((select count(*)::int from public.favoritos), 50, 'E tiene 50');
select throws_ok($$insert into public.favoritos (tipo, ref) values ('persona', 'p91:p2')$$,
  'VR013', null::text, 'el 51 no entra');
select lives_ok($$update public.favoritos set orden = orden + 1$$, 'ordenar con 50 sí');
select lives_ok($$delete from public.favoritos where ref = 'p91:relleno1'$$, 'quitar uno');
select lives_ok($$insert into public.favoritos (tipo, ref) values ('persona', 'p91:p2')$$, 'y ya cabe otro');
select pruebas.como('X');
select lives_ok($$insert into public.favoritos (tipo, ref) values ('persona', 'p91:p2')$$, 'el tope de E no es el de X');
reset role;

-- =======================================================================================
-- 6. La limpieza: los de fichas que ya no existen
-- =======================================================================================
insert into public.favoritos (owner, tipo, ref) values
  ('c9100000-0000-4000-8000-00000000000f', 'campana', 'p91:camp'),
  ('c9100000-0000-4000-8000-00000000000f', 'propuesta', '910001'),
  ('c9100000-0000-4000-8000-00000000000f', 'propuesta', 'no-es-un-numero');
delete from public.favoritos where ref like 'p91:relleno%';
delete from public.campanas where id = 'p91:camp';
delete from public.propuestas where id = 910001;
delete from public.personas where id = 'p91:p2';
select is(private.limpiar_favoritos(), 7,
  'borra los de la campaña (E y X), la propuesta (E y X), el creador borrado (E y X) y la ref que no es un id');
select is((select array_agg(owner::text || ' ' || tipo || ' ' || ref order by owner, ref) from public.favoritos),
  array['c9100000-0000-4000-8000-00000000000e persona p91:p1', 'c9100000-0000-4000-8000-00000000000f persona p91:p1'],
  'quedan solo los del creador que existe');
select results_eq(
  $$select schedule, command from cron.job where jobname = 'limpiar-favoritos'$$,
  $$values ('30 4 * * 0'::text, 'select private.limpiar_favoritos()'::text)$$,
  'pg_cron la corre los domingos');

-- =======================================================================================
-- 7. La cuenta se lleva sus favoritos
-- =======================================================================================
delete from auth.users where id = 'c9100000-0000-4000-8000-00000000000e';
select is((select count(*)::int from public.favoritos where owner = 'c9100000-0000-4000-8000-00000000000e'), 0,
  'borrar la cuenta se lleva los suyos');
select is((select count(*)::int from public.favoritos where owner = 'c9100000-0000-4000-8000-00000000000f'), 1,
  'los de otra persona siguen');

select * from finish();
rollback;
