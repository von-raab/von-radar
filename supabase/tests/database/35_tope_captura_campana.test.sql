-- S102 · El tope de captura propio de una campaña (campanas.extra.tope_captura_usd; migración tope_captura_campana).
--
--   Lo pone, cambia o quita solo un admin (con "Exigir código", con su código: private.rol_actual()). Un `equipo` que
--   edita su campaña (el brief, cerrarla) la guarda igual mientras no toque esa llave. Vale entre 0 y 100 (o null:
--   sin tope propio). El importador (service_role) y postgres no pasan por la regla de quién.
--
-- Todo sintético: A admin, E equipo (crea c1).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1020000-0000-4000-8000-00000000000a', 'prueba102.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c1020000-0000-4000-8000-00000000000e', 'prueba102.equipo@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba102.admin@vonraab.com', 'admin', 'Admin Cientodos'),
  ('prueba102.equipo@vonraab.com', 'equipo', 'Equipo Cientodos');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c1020000-0000-4000-8000-00000000000a'
                 else 'c1020000-0000-4000-8000-00000000000e' end,
    'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;
grant execute on function pruebas.como(text, text) to authenticated, anon;

-- =======================================================================================
-- 1. El trigger y su función
-- =======================================================================================
select has_trigger('public', 'campanas', 'campanas_tope_captura', 'campanas tiene el trigger del tope de captura');
select has_function('private', 'tope_captura_campana', 'existe private.tope_captura_campana()');
select is((select prosecdef from pg_proc where oid = 'private.tope_captura_campana()'::regprocedure), false,
  'es security invoker');
select ok((select proconfig @> array['search_path=""'] from pg_proc where oid = 'private.tope_captura_campana()'::regprocedure),
  'con search_path vacío');
select ok(not has_function_privilege('authenticated', 'private.tope_captura_campana()', 'execute')
  and not has_function_privilege('anon', 'private.tope_captura_campana()', 'execute'),
  'nadie la llama por su cuenta');

-- =======================================================================================
-- 2. Quién lo cambia
-- =======================================================================================
insert into public.campanas (id, nombre, origen) values ('prueba102:ci', 'Campaña 102 importada', 'import');
set local role authenticated;
select pruebas.como('E');
insert into public.campanas (id, nombre, origen) values ('prueba102:c1', 'Campaña 102', 'radar');
select throws_ok($$update public.campanas set extra = extra || '{"tope_captura_usd": 9}' where id = 'prueba102:ci'$$,
  '42501', null, 'un equipo tampoco en una importada (que sí puede editar)');
select throws_ok($$insert into public.campanas (id, nombre, origen, extra)
    values ('prueba102:c2', 'Campaña 102 con tope', 'radar', '{"tope_captura_usd": 50}')$$, '42501', null,
  'un equipo no crea una campaña con tope propio');
select lives_ok($$insert into public.campanas (id, nombre, origen, extra)
    values ('prueba102:c3', 'Campaña 102 sin tope', 'radar', '{"tope_captura_usd": null, "objetivo": "x"}')$$,
  'con la llave en null (sin tope propio) sí');
select throws_ok($$update public.campanas set extra = extra || '{"tope_captura_usd": 50}' where id = 'prueba102:c1'$$,
  '42501', null, 'un equipo no le pone tope propio a su campaña');
select lives_ok($$update public.campanas set extra = extra || '{"cerrada": true}' where id = 'prueba102:c1'$$,
  'un equipo edita su campaña sin tocar el tope');

select pruebas.como('A');
select lives_ok($$update public.campanas set extra = extra || '{"tope_captura_usd": 3.5}' where id = 'prueba102:c1'$$,
  'un admin le pone tope propio');
select is((select extra -> 'tope_captura_usd' from public.campanas where id = 'prueba102:c1'), '3.5'::jsonb, 'quedó en 3.5');

select pruebas.como('E');
select lives_ok($$update public.campanas set extra = extra || '{"cerrada": false}' where id = 'prueba102:c1'$$,
  'con el tope puesto, un equipo sigue editando lo demás');
select throws_ok($$update public.campanas set extra = extra - 'tope_captura_usd' where id = 'prueba102:c1'$$,
  '42501', null, 'un equipo no le quita el tope propio');
select throws_ok($$update public.campanas set extra = extra || '{"tope_captura_usd": null}' where id = 'prueba102:c1'$$,
  '42501', null, 'ni lo deja en null');
select is((select extra -> 'tope_captura_usd' from public.campanas where id = 'prueba102:c1'), '3.5'::jsonb, 'sigue en 3.5');

-- con "Exigir código", un admin sin aal2 cuenta como equipo (S76)
reset role;
update public.config_equipo set exigir_codigo_admins = true where id;
set local role authenticated;
select pruebas.como('A', 'aal1');
-- (en c1, que no creó, ni siquiera la ve para editarla; en una importada, que todo miembro edita, la frena el trigger)
update public.campanas set extra = extra || '{"tope_captura_usd": 4}' where id = 'prueba102:c1';
select throws_ok($$update public.campanas set extra = extra || '{"tope_captura_usd": 4}' where id = 'prueba102:ci'$$,
  '42501', null, 'con "Exigir código", un admin sin su código no lo cambia (una importada)');
select pruebas.como('A', 'aal2');
select is((select extra -> 'tope_captura_usd' from public.campanas where id = 'prueba102:c1'), '3.5'::jsonb,
  'ni en una campaña que no es suya');
select pruebas.como('A', 'aal2');
select lives_ok($$update public.campanas set extra = extra || '{"tope_captura_usd": 4}' where id = 'prueba102:c1'$$,
  'con su código, sí');
select lives_ok($$update public.campanas set extra = extra || '{"tope_captura_usd": null}' where id = 'prueba102:c1'$$,
  'y lo quita (null: vuelve al tope general)');
reset role;
update public.config_equipo set exigir_codigo_admins = false where id;

-- =======================================================================================
-- 3. El rango (para todos, también el importador)
-- =======================================================================================
set local role authenticated;
select pruebas.como('A');
select throws_ok(format($$update public.campanas set extra = extra || '{"tope_captura_usd": %s}' where id = 'prueba102:c1'$$, v),
  '23514', null, 'tope ' || v || ' no pasa')
from unnest(array['-1', '100.01', '"seis"', 'true', '[]']) v;
select lives_ok(format($$update public.campanas set extra = extra || '{"tope_captura_usd": %s}' where id = 'prueba102:c1'$$, v),
  'tope ' || v || ' pasa')
from unnest(array['0', '100', '6']) v;
reset role;

set local role service_role;
select lives_ok($$update public.campanas set extra = extra || '{"tope_captura_usd": 2}' where id = 'prueba102:c1'$$,
  'el importador (service_role) no pasa por la regla de quién');
select throws_ok($$update public.campanas set extra = extra || '{"tope_captura_usd": 500}' where id = 'prueba102:c1'$$,
  '23514', null, 'pero sí por el rango');
reset role;

select * from finish();
rollback;
