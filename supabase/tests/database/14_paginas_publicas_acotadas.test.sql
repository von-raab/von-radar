-- S77 · Páginas públicas más acotadas (migración paginas_publicas_acotadas).
--
--   * private.usar_enlace no suma un uso si el último fue hace menos de 30 s (columna ultimo_uso): recargar el
--     reporte no cuenta como otra visita ni escribe en cada vista. El formulario cuenta cada envío (máx. 3).
--   * responder_lista: máximo 60 respuestas por enlace por minuto; sobre eso lanza 'demasiadas_respuestas' (P0001)
--     y no guarda nada. El tope es de cada enlace.
--   * crear_enlace_publico: sin fecha, lista y reporte vencen a los 14 días (el máximo sigue en 90); el reporte nace
--     con max_usos 200 si no se pide otro.
--   * Los permisos no cambian: las columnas nuevas no las lee authenticated ni anon; las funciones siguen security
--     definer con search_path vacío.
--
-- Dentro de la transacción now() no avanza: "hace más de 30 s" o "el minuto pasó" se simulan moviendo hacia atrás
-- ultimo_uso o respuestas_desde. Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e7700000-0000-4000-8000-000000000001', 'prueba77.a@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba77.a@vonraab.com', 'equipo');
insert into public.personas (id, usuario, usuario_norm) values ('prueba77:p1', 'sintetica_77', 'sintetica_77');
insert into public.propuestas (id, nombre, estado, seleccion) overriding system value values
  (990771, 'Prueba 77 uno', 'enviada', '["prueba77:p1"]'),
  (990772, 'Prueba 77 dos', 'enviada', '["prueba77:p1"]');
insert into public.campanas (id, nombre, tipo, origen) values ('prueba77:camp', 'Campaña 77', 'campana', 'radar');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba77:%' and m.email like 'prueba77.a@%' and m.user_id is not null;
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990771, 990772) and m.email like 'prueba77.a@%' and m.user_id is not null;

-- =======================================================================================
-- 1. Estructura: las columnas nuevas, sin permisos nuevos
-- =======================================================================================
select has_column('public', 'enlaces_publicos', 'ultimo_uso', 'enlaces_publicos tiene ultimo_uso');
select col_type_is('public', 'enlaces_publicos', 'ultimo_uso', 'timestamp with time zone', 'ultimo_uso es timestamptz');
select has_column('public', 'enlaces_publicos', 'respuestas_desde', 'enlaces_publicos tiene respuestas_desde');
select has_column('public', 'enlaces_publicos', 'respuestas_en_minuto', 'enlaces_publicos tiene respuestas_en_minuto');
select ok(not has_column_privilege('authenticated', 'public.enlaces_publicos', 'ultimo_uso', 'SELECT'),
  'authenticated no lee ultimo_uso (no se agregaron permisos)');
select ok(not has_column_privilege('authenticated', 'public.enlaces_publicos', 'respuestas_en_minuto', 'UPDATE'),
  'authenticated no cambia el contador de respuestas');
select ok(not has_table_privilege('anon', 'public.enlaces_publicos', 'SELECT'), 'anon sigue sin leer enlaces_publicos');
select ok(has_column_privilege('authenticated', 'public.enlaces_publicos', 'usos', 'SELECT'),
  'authenticated sigue leyendo los usos');
select ok(not has_function_privilege('anon', 'private.usar_enlace(bigint)', 'EXECUTE'), 'anon no ejecuta usar_enlace');
select ok(not has_function_privilege('authenticated', 'private.usar_enlace(bigint)', 'EXECUTE'),
  'authenticated no ejecuta usar_enlace');
select ok(has_function_privilege('anon', 'public.responder_lista(text, text, text, text)', 'EXECUTE'),
  'anon sigue ejecutando responder_lista');
select ok(not has_function_privilege('anon', 'public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)', 'EXECUTE'),
  'anon sigue sin crear enlaces');
select ok((select bool_and(p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c in ('search_path=""', 'search_path=')))
             from pg_proc p
            where p.oid in ('private.usar_enlace(bigint)'::regprocedure,
                            'public.responder_lista(text, text, text, text)'::regprocedure,
                            'public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)'::regprocedure)),
  'las tres siguen security definer con search_path vacío');

-- =======================================================================================
-- 2. crear_enlace_publico: 14 días por defecto, reporte con 200 usos
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
begin
  perform set_config('prueba.lista', public.crear_enlace_publico('lista', 990771)->>'token', true);
  perform set_config('prueba.lista2', public.crear_enlace_publico('lista', 990772)->>'token', true);
  perform set_config('prueba.reporte', public.crear_enlace_publico('reporte', p_campana_id => 'prueba77:camp')->>'token', true);
  perform set_config('prueba.form', public.crear_enlace_publico('formulario', p_campana_id => 'prueba77:camp',
    p_persona_id => 'prueba77:p1', p_expira_en => now() + interval '20 days', p_max_usos => 3)->>'token', true);
end $$;
reset role;

select is(
  (select expira_en from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.lista'))),
  now() + interval '14 days', 'lista sin fecha: vence a los 14 días'
);
select is(
  (select expira_en from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte'))),
  now() + interval '14 days', 'reporte sin fecha: vence a los 14 días'
);
select is(
  (select max_usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte'))),
  200, 'el reporte nace con max_usos 200'
);
select is(
  (select max_usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.lista'))),
  null::integer, 'la lista sigue sin tope de usos'
);
select is(
  (select expira_en from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.form'))),
  now() + interval '20 days', 'el formulario sigue venciendo en la fecha que se pide (la de la campaña)'
);

set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
begin
  perform set_config('prueba.reporte50', public.crear_enlace_publico('reporte', p_campana_id => 'prueba77:camp',
    p_max_usos => 50)->>'token', true);
end $$;
reset role;
select is(
  (select max_usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte50'))),
  50, 'un reporte con otro max_usos lo respeta'
);
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(
  (public.crear_enlace_publico('lista', 990771, p_expira_en => now() + interval '7 days')->>'expira_en')::timestamptz,
  now() + interval '7 days', 'se puede pedir 7 días'
);
select is(
  (public.crear_enlace_publico('lista', 990771, p_expira_en => now() + interval '90 days')->>'expira_en')::timestamptz,
  now() + interval '90 days', 'se puede pedir 90 días'
);
select is(
  (public.crear_enlace_publico('reporte', p_campana_id => 'prueba77:camp', p_expira_en => now() + interval '200 days')->>'expira_en')::timestamptz,
  now() + interval '90 days', 'el máximo sigue en 90 días'
);
reset role;

-- =======================================================================================
-- 3. usar_enlace: no suma si el último uso fue hace menos de 30 s
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select isnt(public.reporte_publico(current_setting('prueba.reporte')), null, 'el reporte abre');
select isnt(public.reporte_publico(current_setting('prueba.reporte')), null, 'recargado, el reporte abre igual');
reset role;
select is(
  (select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte'))),
  1, 'dos vistas seguidas del reporte cuentan un uso'
);
select is(
  (select ultimo_uso from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte'))),
  now(), 'ultimo_uso queda con la hora del uso'
);

-- 29 s después: tampoco suma
update public.enlaces_publicos set ultimo_uso = now() - interval '29 seconds'
 where token_hash = private.hash_token(current_setting('prueba.reporte'));
select ok(private.usar_enlace((select id from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte')))),
  'a los 29 s el enlace sigue sirviendo (true)');
select is(
  (select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte'))),
  1, 'a los 29 s no suma'
);
select is(
  (select ultimo_uso from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte'))),
  now() - interval '29 seconds', 'a los 29 s no escribe'
);

-- 30 s después: suma
update public.enlaces_publicos set ultimo_uso = now() - interval '30 seconds'
 where token_hash = private.hash_token(current_setting('prueba.reporte'));
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select isnt(public.reporte_publico(current_setting('prueba.reporte')), null, '30 s después, el reporte abre');
reset role;
select is(
  (select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte'))),
  2, '30 s después, cuenta otra visita'
);

-- un enlace revocado no suma ni da true
update public.enlaces_publicos set revocado_en = now()
 where token_hash = private.hash_token(current_setting('prueba.lista2'));
select ok(not private.usar_enlace((select id from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.lista2')))),
  'revocado: usar_enlace da false');
-- un enlace agotado tampoco, aunque el último uso sea reciente
update public.enlaces_publicos set usos = 200, ultimo_uso = now()
 where token_hash = private.hash_token(current_setting('prueba.reporte'));
select ok(not private.usar_enlace((select id from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.reporte')))),
  'agotado: usar_enlace da false aunque el último uso sea reciente');

-- el formulario cuenta cada envío (máximo 3), aunque lleguen seguidos
select ok(private.usar_enlace((select id from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.form')))),
  'formulario: primer envío');
select ok(private.usar_enlace((select id from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.form')))),
  'formulario: segundo envío seguido');
select ok(private.usar_enlace((select id from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.form')))),
  'formulario: tercer envío seguido');
select is(
  (select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.form'))),
  3, 'formulario: tres envíos seguidos son tres usos'
);
select ok(not private.usar_enlace((select id from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.form')))),
  'formulario: el cuarto no entra');

-- =======================================================================================
-- 4. responder_lista: 60 por enlace por minuto
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select lives_ok($$
  do $b$
  begin
    for i in 1..60 loop
      perform public.responder_lista(current_setting('prueba.lista'), 'prueba77:p1',
        (array['si', 'no', 'duda'])[1 + i % 3], null);
    end loop;
  end $b$;
$$, '60 respuestas en un minuto entran');
select throws_ok(
  $$select public.responder_lista(current_setting('prueba.lista'), 'prueba77:p1', 'si', 'la 61')$$,
  'P0001', 'demasiadas_respuestas', 'la 61 en el mismo minuto: demasiadas_respuestas'
);
reset role;
select is(
  (select comentario from public.respuestas_cliente r
     join public.enlaces_publicos e on e.id = r.enlace_id
    where e.token_hash = private.hash_token(current_setting('prueba.lista'))),
  null::text, 'la 61 no guardó nada'
);
select is(
  (select respuestas_en_minuto from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.lista'))),
  60, 'el contador no pasa de 60'
);

-- el tope es de cada enlace: otro enlace (lista2 quedó revocada arriba; se crea otro) responde
set local role authenticated;
set local request.jwt.claims to '{"sub":"e7700000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
begin
  perform set_config('prueba.lista3', public.crear_enlace_publico('lista', 990772)->>'token', true);
end $$;
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select lives_ok($$select public.responder_lista(current_setting('prueba.lista3'), 'prueba77:p1', 'si', null)$$,
  'otro enlace no comparte el tope');
reset role;

-- pasado el minuto, se vuelve a responder
update public.enlaces_publicos set respuestas_desde = now() - interval '1 minute'
 where token_hash = private.hash_token(current_setting('prueba.lista'));
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select lives_ok($$select public.responder_lista(current_setting('prueba.lista'), 'prueba77:p1', 'si', 'otro minuto')$$,
  'pasado el minuto, se responde de nuevo');
reset role;
select is(
  (select respuestas_en_minuto from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.lista'))),
  1, 'el minuto nuevo empieza en 1'
);
select is(
  (select comentario from public.respuestas_cliente r
     join public.enlaces_publicos e on e.id = r.enlace_id
    where e.token_hash = private.hash_token(current_setting('prueba.lista'))),
  'otro minuto', 'y se guarda'
);

-- lo de S75 sigue: una descartada no se responde (aunque tenga cupo)
update public.propuestas set estado = 'descartada' where id = 990772;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok($$select public.responder_lista(current_setting('prueba.lista3'), 'prueba77:p1', 'no', null)$$,
  'P0001', 'lista_no_disponible', 'descartada: sigue sin responderse');
select throws_ok($$select public.responder_lista(repeat('A', 43), 'prueba77:p1', 'no', null)$$,
  'P0001', 'enlace_no_valido', 'un token inventado sigue siendo enlace_no_valido');
reset role;

select * from finish();
rollback;
