-- S119 · Contactos de a uno, con tope y registro (migración contactos_de_a_uno; SB-07, decisión del dueño 2026-12-02).
--
--   * Por la Data API un miembro lee de `contactos` solo lo que no es sensible (persona_id, tarifa y las fechas): el
--     RUT, el teléfono, la dirección, el correo y `extra` dan 42501, también para filtrar.
--   * contacto_de(ids): la fila completa de hasta 1000 personas, solo miembros; anota una lectura por persona en
--     private.lecturas_contacto (sin el dato) y, pasadas 2000 personas distintas en la última hora fuera de sus
--     campañas, VR016 sin nada (ajuste del 2026-12-02: antes 20 y 200; lo de las campañas y la ventana de una
--     hora, en 49_contactos_sin_tope_en_campanas).
--   * contar_con_dato(campo, fuera): el conteo de Auditoría y Kal.AI, sin filas, solo de rut, telefono, direccion y
--     email.
--   * contactos_vistos(user, desde): Auditoría, solo admin: cuántas personas distintas leyó alguien, por día.
--
-- Todo sintético: A admin, E equipo, N sin membresía.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1190000-0000-4000-8000-00000000000a', 'prueba119.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c1190000-0000-4000-8000-00000000000e', 'prueba119.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c1190000-0000-4000-8000-00000000000f', 'prueba119.nadie@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba119.admin@vonraab.com', 'admin'),
  ('prueba119.equipo@vonraab.com', 'equipo');

\ir _como.psql
create function pruebas.como(p_quien text) returns void language sql as $$
  select pruebas.como_sub(case p_quien when 'A' then 'c1190000-0000-4000-8000-00000000000a'
    when 'E' then 'c1190000-0000-4000-8000-00000000000e' else 'c1190000-0000-4000-8000-00000000000f' end,
    case p_quien when 'A' then 'aal2' else 'aal1' end) $$;
grant execute on function pruebas.como(text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba119:p1', 'sintetica_1191', 'sintetica_1191', 'import'),
  ('prueba119:p2', 'sintetica_1192', 'sintetica_1192', 'import'),
  ('prueba119:p3', 'sintetica_1193', 'sintetica_1193', 'import');
insert into public.contactos (persona_id, rut, telefono, direccion, email, tarifa, extra) values
  ('prueba119:p1', 'FICTICIO-1191', '+00 0 0000 1191', 'Calle Ficticia 1191', 'ficticio1191@example.com', 150000,
   '{"nota_equipo": "de la planilla"}'),
  ('prueba119:p2', null, '+00 0 0000 1192', null, null, null, '{}');

-- =======================================================================================
-- 1. La Data API: lo sensible ya no se lee directo
-- =======================================================================================
select is(array(select column_name::text from information_schema.column_privileges
                 where grantee = 'authenticated' and table_schema = 'public' and table_name = 'contactos'
                   and privilege_type = 'SELECT' order by 1),
  array['created_at', 'ficha_envio', 'persona_id', 'tarifa', 'tiene_email', 'updated_at'],
  'S119: authenticated lee de contactos solo persona_id, tarifa, las fechas y las dos banderas calculadas (revisión 2026-12-03)');
select ok(not (array(select column_name::text from information_schema.column_privileges
                      where grantee = 'authenticated' and table_schema = 'public' and table_name = 'contactos'
                        and privilege_type = 'SELECT') && private.campos_sensibles()),
  'S119: ninguna columna con grant está en campos_sensibles()');
select ok(not has_table_privilege('anon', 'public.contactos', 'SELECT'), 'S119: anon sigue sin leer contactos');

set local role authenticated;
select pruebas.como('E');
select throws_ok(format('select %I from public.contactos', c), '42501', null::text, 'S119: equipo no lee ' || c)
from unnest(array['rut', 'telefono', 'direccion', 'email', 'extra']) as c;
select throws_ok($$select persona_id from public.contactos where rut is not null$$, '42501', null::text,
  'S119: ni filtra por el RUT');
select throws_ok($$select * from public.contactos$$, '42501', null::text, 'S119: ni select *');
select is((select tarifa from public.contactos where persona_id = 'prueba119:p1'), 150000::numeric,
  'S119: la tarifa sí (la carga)');
select pruebas.como('A');
select throws_ok($$select telefono from public.contactos$$, '42501', null::text, 'S119: tampoco un admin');
select lives_ok($$insert into public.contactos (persona_id, telefono) values ('prueba119:p3', '+00 0 0000 1193')$$,
  'S119: el alta sigue agregando contactos (sin pedirlos de vuelta)');
reset role;

-- =======================================================================================
-- 2. contacto_de: de a pocos, con registro y tope
-- =======================================================================================
select has_function('public', 'contacto_de', array['text[]'], 'S119: existe contacto_de');
select ok(has_function_privilege('authenticated', 'public.contacto_de(text[])', 'EXECUTE'), 'S119: authenticated la llama');
select ok(not has_function_privilege('anon', 'public.contacto_de(text[])', 'EXECUTE'), 'S119: anon no');
select is((select prosecdef from pg_proc where oid = 'public.contacto_de(text[])'::regprocedure), false,
  'S119: la de public es security invoker');
select is((select prosecdef from pg_proc where oid = 'private.contacto_de(text[])'::regprocedure), true,
  'S119: la de private es security definer');
select ok(not has_table_privilege('authenticated', 'private.lecturas_contacto', 'SELECT')
          and not has_table_privilege('authenticated', 'private.lecturas_contacto', 'INSERT'),
  'S119: lecturas_contacto sin grants (solo la RPC escribe)');
select is((select relrowsecurity from pg_class where oid = 'private.lecturas_contacto'::regclass), true,
  'S119: lecturas_contacto con RLS');

set local role authenticated;
select pruebas.como('E');
select is((select array[persona_id, rut, telefono, direccion, email, tarifa::text, extra::text]
             from public.contacto_de(array['prueba119:p1'])),
  array['prueba119:p1', 'FICTICIO-1191', '+00 0 0000 1191', 'Calle Ficticia 1191', 'ficticio1191@example.com', '150000',
        '{"nota_equipo": "de la planilla"}'],
  'S119: contacto_de devuelve la fila completa');
select is((select count(*)::int from public.contacto_de(array['prueba119:p1', 'prueba119:p2', 'prueba119:p2', 'nadie'])),
  2, 'S119: una ficha fundida trae varias filas (sin repetir; un id sin contacto no trae nada)');
select is((select count(*)::int from public.contacto_de(array[]::text[])), 0, 'S119: sin ids, nada');
select throws_ok($$select * from public.contacto_de(array(select 'x' || g from generate_series(1, 1001) g))$$,
  '22023', null::text, 'S119: más de 1000 ids, error');
reset role;
select is((select array_agg(distinct persona_id order by persona_id) from private.lecturas_contacto
            where user_id = 'c1190000-0000-4000-8000-00000000000e'),
  array['nadie', 'prueba119:p1', 'prueba119:p2'], 'S119: cada persona leída quedó anotada, sin el dato');
select is((select count(*)::int from private.lecturas_contacto where user_id = 'c1190000-0000-4000-8000-00000000000e'),
  4, 'S119: una fila por persona y por pedido');

-- el tope: E ya leyó 3 personas; con 1997 más llega a 2000 en la última hora (ninguna en sus campañas)
insert into private.lecturas_contacto (user_id, persona_id)
select 'c1190000-0000-4000-8000-00000000000e', 'relleno:' || g from generate_series(1, 1997) g;
-- lo de hace más de una hora no cuenta: A leyó 300 hace dos horas
insert into private.lecturas_contacto (user_id, persona_id, en)
select 'c1190000-0000-4000-8000-00000000000a', 'viejo:' || g, now() - interval '2 hours' from generate_series(1, 300) g;

set local role authenticated;
select pruebas.como('E');
select is((select count(*)::int from public.contacto_de(array['prueba119:p1'])), 1,
  'S119: con 2000 en la hora, volver a una persona ya leída sigue andando');
select throws_ok($$select * from public.contacto_de(array['prueba119:p3'])$$, 'VR016', null::text,
  'S119: la persona 2001 de la hora: VR016');
select pruebas.como('A');
select is((select count(*)::int from public.contacto_de(array['prueba119:p3'])), 1,
  'S119: un admin sigue leyendo (sin tope)');
select pruebas.como('N');
select throws_ok($$select * from public.contacto_de(array['prueba119:p1'])$$, '42501', null::text,
  'S119: un no miembro no lee nada');
reset role;
select is((select count(*)::int from private.lecturas_contacto where persona_id = 'prueba119:p3'
            and user_id = 'c1190000-0000-4000-8000-00000000000e'), 0, 'S119: lo que el tope frenó no se anota');
select is((select count(*)::int from private.lecturas_contacto
            where user_id = 'c1190000-0000-4000-8000-00000000000f'), 0, 'S119: ni lo del no miembro');

-- =======================================================================================
-- 3. contar_con_dato: el conteo sin filas
-- =======================================================================================
select ok(has_function_privilege('authenticated', 'public.contar_con_dato(text, text[])', 'EXECUTE'),
  'S119: authenticated cuenta');
select ok(not has_function_privilege('anon', 'public.contar_con_dato(text, text[])', 'EXECUTE'), 'S119: anon no');
create temp table esperado on commit drop as
select (select count(*) from public.contactos where telefono is not null) tel,
       (select count(*) from public.contactos where rut is not null) rut,
       (select count(*) from public.contactos where telefono is not null and persona_id <> 'prueba119:p2') tel_fuera;
grant select on esperado to authenticated;
set local role authenticated;
select pruebas.como('E');
select is(public.contar_con_dato('telefono', null), (select tel from esperado), 'S119: cuenta los teléfonos como antes');
select is(public.contar_con_dato('rut', '{}'), (select rut from esperado), 'S119: y los RUT');
select is(public.contar_con_dato('telefono', array['prueba119:p2']), (select tel_fuera from esperado),
  'S119: sin contar los ids de `fuera`');
select throws_ok(format('select public.contar_con_dato(%L, null)', c), '22023', null::text,
  'S119: rechaza ' || c || ' (fuera de la lista)')
from unnest(array['tarifa', 'agente', 'persona_id', 'extra']) as c;
select pruebas.como('N');
select throws_ok($$select public.contar_con_dato('telefono', null)$$, '42501', null::text, 'S119: un no miembro no cuenta');
reset role;

-- =======================================================================================
-- 4. Auditoría: quién vio cuántos, por día (solo admin)
-- =======================================================================================
set local role authenticated;
select pruebas.como('A');
select is((select personas::int from public.contactos_vistos('c1190000-0000-4000-8000-00000000000e', now() - interval '1 day')
            where dia is null), 2000, 'S119: el admin ve cuántas personas distintas leyó E en el período');
select is((select sum(personas)::int from public.contactos_vistos('c1190000-0000-4000-8000-00000000000e',
             now() - interval '1 day') where dia is not null), 2000, 'S119: y por día (hoy, todas)');
select is((select count(*)::int from public.contactos_vistos('c1190000-0000-4000-8000-00000000000a', now())
            where dia is not null), 1, 'S119: el período se respeta (lo de hace dos horas no entra)');
select pruebas.como('E');
select throws_ok($$select * from public.contactos_vistos('c1190000-0000-4000-8000-00000000000e', null)$$, '42501',
  null::text, 'S119: el equipo no ve la auditoría');
reset role;

-- =======================================================================================
-- 5. Retención
-- =======================================================================================
select set_eq($$select schedule, command from cron.job where jobname = 'limpiar-lecturas-contacto'$$,
  $$values ('50 4 * * *'::text, 'select private.limpiar_lecturas_contacto()'::text)$$,
  'S119: pg_cron limpia lecturas_contacto cada día');
insert into private.lecturas_contacto (user_id, persona_id, en)
values ('c1190000-0000-4000-8000-00000000000a', 'muy-viejo', now() - interval '91 days');
select ok(private.limpiar_lecturas_contacto() >= 1, 'S119: la limpieza borra lo de más de 90 días');
select is((select count(*)::int from private.lecturas_contacto where persona_id = 'muy-viejo'), 0, 'S119: ya no está');
select is((select count(*)::int from private.lecturas_contacto where persona_id like 'viejo:%'), 300,
  'S119: lo de menos de 90 días queda');

select * from finish();
rollback;
