-- S54 · Listas para el cliente (docs/historia/PRD-v3-tipo-lefty.md §2 fila 2 y §3).
--
--   * Estructura: respuestas_cliente (única por enlace + creador, decisión sí/no/duda, comentario con largo máximo)
--     y confirmaciones_cliente.
--   * anon no lee ninguna de las dos; solo ejecuta lista_publica, responder_lista y confirmar_lista.
--   * lista_publica: token válido, vencido, revocado, de otro tipo; devuelve solo las columnas permitidas, nunca
--     RUT, teléfono, dirección, correo ni tarifa.
--   * responder_lista: guarda y actualiza; rechaza a una persona ajena a la propuesta, una decisión desconocida y
--     un comentario demasiado largo; con el token vencido, revocado o de otro tipo, nada.
--   * confirmar_lista: la propuesta pasa a 'aprobada', queda registrada una vez y la lista ya no se responde.
--   * Los miembros leen las respuestas; sin membresía, nada; nadie las escribe directo.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e5400000-0000-4000-8000-000000000001', 'prueba54.a@vonraab.com', 'authenticated', 'authenticated'),
  ('e5400000-0000-4000-8000-000000000003', 'prueba54.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba54.a@vonraab.com', 'equipo');

insert into public.personas (id, usuario, usuario_norm, tramo, seg, er, foto) values
  ('prueba54:p1', 'sintetica_541', 'sintetica_541', 'Micro', 12500, 0.034, 'personas/prueba54:p1.webp'),
  ('prueba54:p2', 'sintetica_542', 'sintetica_542', 'Nano', 4000, 0.05, 'https://example.com/foto-542.webp'),
  ('prueba54:p3', 'sintetica_543', 'sintetica_543', 'Nano', 3000, 0.02, null);
insert into public.cuentas (persona_id, red, usuario, usuario_norm, seg, er, audiencia) values
  ('prueba54:p1', 'INSTA', 'sintetica_541', 'sintetica_541', 12500, 0.034,
   '{"edades":[0.05,0.40,0.30,0.15,0.10],"paises":[["Chile",0.82],["Perú",0.05]],"muj":0.64}'),
  ('prueba54:p1', 'TIK_TOK', 'sintetica_541.tt', 'sintetica_541.tt', 900, 0.08, '{}'),
  ('prueba54:p2', 'TIK_TOK', 'sintetica_542', 'sintetica_542', 4000, 0.05, '{}');
-- datos de contacto sintéticos: NO pueden aparecer en lo que ve el cliente
insert into public.contactos (persona_id, rut, telefono, direccion, email, tarifa) values
  ('prueba54:p1', 'FICTICIO-541', '+00 0 0000 0541', 'Calle Ficticia 541', 'sintetica_541@example.com', 987654),
  ('prueba54:p2', 'FICTICIO-542', '+00 0 0000 0542', 'Calle Ficticia 542', 'sintetica_542@example.com', 123456);

insert into public.propuestas (id, nombre, estado, brief, seleccion) overriding system value values
  (990054, 'Cliente Ficticio · Prueba 54', 'enviada',
   '{"cli":"Cliente Ficticio","porque":{"prueba54:p1":"Su audiencia calza con la marca."}}',
   '["prueba54:p1","prueba54:p2"]'),
  (990055, 'Otra propuesta 54', 'borrador', '{}', '["prueba54:p3"]');
insert into public.campanas (id, nombre, origen) values ('prueba54:camp', 'Campaña 54', 'radar');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba54:%' and m.email like 'prueba54.%' and m.user_id is not null;
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990054, 990055) and m.email like 'prueba54.%' and m.user_id is not null;

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_table('public', 'respuestas_cliente', 'existe respuestas_cliente');
select has_table('public', 'confirmaciones_cliente', 'existe confirmaciones_cliente');
select col_is_unique('public', 'respuestas_cliente', array['enlace_id', 'persona_id'], 'una respuesta por enlace y creador');
select col_is_fk('public', 'respuestas_cliente', 'enlace_id', 'respuestas_cliente.enlace_id apunta a enlaces_publicos');
select col_is_fk('public', 'respuestas_cliente', 'persona_id', 'respuestas_cliente.persona_id apunta a personas');
select col_is_pk('public', 'confirmaciones_cliente', 'enlace_id', 'una confirmación por enlace');
select is_definer('public', 'lista_publica', array['text'], 'lista_publica es security definer');
select is_definer('public', 'responder_lista', array['text', 'text', 'text', 'text'], 'responder_lista es security definer');
select is_definer('public', 'confirmar_lista', array['text'], 'confirmar_lista es security definer');

-- =======================================================================================
-- 2. Permisos: anon solo las RPC; PUBLIC nada
-- =======================================================================================
select ok(has_function_privilege('anon', 'public.lista_publica(text)', 'EXECUTE'), 'anon ejecuta lista_publica');
select ok(has_function_privilege('anon', 'public.responder_lista(text, text, text, text)', 'EXECUTE'), 'anon ejecuta responder_lista');
select ok(has_function_privilege('anon', 'public.confirmar_lista(text)', 'EXECUTE'), 'anon ejecuta confirmar_lista');
select is_empty($$
  select p.proname from pg_proc p, aclexplode(p.proacl) a
   where p.oid in ('public.lista_publica(text)'::regprocedure, 'public.responder_lista(text, text, text, text)'::regprocedure,
                   'public.confirmar_lista(text)'::regprocedure)
     and a.grantee = 0
$$, 'PUBLIC no ejecuta las RPC de la lista');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.respuestas_cliente', '42501', null::text, 'anon: no lee respuestas_cliente');
select throws_ok('select 1 from public.confirmaciones_cliente', '42501', null::text, 'anon: no lee confirmaciones_cliente');
select throws_ok('select 1 from public.propuestas', '42501', null::text, 'anon: no lee propuestas');
select throws_ok('select 1 from public.contactos', '42501', null::text, 'anon: no lee contactos');
reset role;

-- =======================================================================================
-- 3. Los enlaces de prueba (miembro A): válido, vencido, revocado, de otro tipo y de otra propuesta
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e5400000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
begin
  perform set_config('prueba.lista', public.crear_enlace_publico('lista', 990054)->>'token', true);
  perform set_config('prueba.lista2', public.crear_enlace_publico('lista', 990054)->>'token', true);
  perform set_config('prueba.vencido', public.crear_enlace_publico('lista', 990054)->>'token', true);
  perform set_config('prueba.revocado', public.crear_enlace_publico('lista', 990054)->>'token', true);
  perform set_config('prueba.reporte', public.crear_enlace_publico('reporte', p_campana_id => 'prueba54:camp')->>'token', true);
  perform set_config('prueba.otra', public.crear_enlace_publico('lista', 990055)->>'token', true);
end $$;
reset role;
update public.enlaces_publicos set expira_en = now() - interval '1 minute', created_at = now() - interval '2 days'
 where token_hash = private.hash_token(current_setting('prueba.vencido'));
update public.enlaces_publicos set revocado_en = now()
 where token_hash = private.hash_token(current_setting('prueba.revocado'));

-- =======================================================================================
-- 4. lista_publica, como anon
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(
  (select array(select jsonb_object_keys(public.lista_publica(current_setting('prueba.lista'))) order by 1)),
  -- S75: más `disponible` (false, y nada más, si la propuesta está descartada: 13_propuesta_descartada)
  array['confirmada_en', 'creadores', 'disponible', 'fecha', 'nombre'], 'lista válida: nombre, fecha, confirmación y creadores'
);
select is(public.lista_publica(current_setting('prueba.lista'))->>'nombre', 'Cliente Ficticio · Prueba 54', 'trae el nombre de la propuesta');
select is(jsonb_array_length(public.lista_publica(current_setting('prueba.lista'))->'creadores'), 2,
  'solo los creadores de la selección');
select is(
  (select array(select x->>'id' from jsonb_array_elements(public.lista_publica(current_setting('prueba.lista'))->'creadores') x)),
  array['prueba54:p1', 'prueba54:p2'], 'en el orden de la selección'
);
select is(
  (select array(select jsonb_object_keys(public.lista_publica(current_setting('prueba.lista'))->'creadores'->0) order by 1)),
  -- 2026-11-16 (lista_publica_fundidos): más `redes`, todas las redes del creador
  array['audiencia', 'comentario', 'decision', 'er', 'id', 'porque', 'red', 'redes', 'seguidores', 'tramo', 'usuario'],
  'cada creador trae solo las columnas permitidas (S64: sin foto)'
);
select is(
  (public.lista_publica(current_setting('prueba.lista'))->'creadores'->0) - 'decision' - 'comentario',
  '{"id":"prueba54:p1","usuario":"sintetica_541","red":"INSTA","redes":["INSTA","TIK_TOK"],"seguidores":12500,"er":0.034,"tramo":"Micro",
    "audiencia":{"mujeres":0.64,"pais":"Chile","pais_pct":0.82,"edad":"18-24"},"porque":"Su audiencia calza con la marca."}'::jsonb,
  'el primero: red principal, sus redes (la principal primero), resumen de audiencia y el porqué; sin foto'
);
select is(public.lista_publica(current_setting('prueba.lista'))->'creadores'->1->'foto', null,
  'S64: tampoco sale una foto con URL pública (la lista muestra iniciales)');
select is(public.lista_publica(current_setting('prueba.lista'))->'creadores'->1->'porque', 'null'::jsonb, 'sin porqué: null');
select is(
  (select bool_and(position(v in public.lista_publica(current_setting('prueba.lista'))::text) = 0)
     from unnest(array['FICTICIO-54', '+00 0 0000', 'Calle Ficticia', '@example.com', '987654', '123456', 'tarifa', 'rut',
                       'telefono', 'direccion', 'email']) v),
  true, 'ninguno de los datos sensibles aparece en la respuesta'
);
select throws_ok(format('select public.lista_publica(%L)', current_setting('prueba.vencido')), 'P0001', 'enlace_no_valido',
  'vencido: no hay lista');
select throws_ok(format('select public.lista_publica(%L)', current_setting('prueba.revocado')), 'P0001', 'enlace_no_valido',
  'revocado: no hay lista');
select throws_ok(format('select public.lista_publica(%L)', current_setting('prueba.reporte')), 'P0001', 'enlace_no_valido',
  'de otro tipo: no hay lista');
select throws_ok(format('select public.lista_publica(%L)', repeat('A', 43)), 'P0001', 'enlace_no_valido', 'inventado: no hay lista');

-- =======================================================================================
-- 5. responder_lista, como anon
-- =======================================================================================
select is(
  (public.responder_lista(current_setting('prueba.lista'), 'prueba54:p1', 'si', '  Nos encanta  ')) - 'updated_at',
  '{"persona_id":"prueba54:p1","decision":"si","comentario":"Nos encanta"}'::jsonb, 'guarda sí con el comentario (recortado)'
);
select is(
  public.responder_lista(current_setting('prueba.lista'), 'prueba54:p2', null, 'Lo pensamos') ->> 'decision', null,
  'se puede guardar el comentario antes de decidir'
);
select is(
  (public.responder_lista(current_setting('prueba.lista'), 'prueba54:p2', 'no', '')) - 'updated_at',
  '{"persona_id":"prueba54:p2","decision":"no","comentario":null}'::jsonb, 'cambia la respuesta (y un comentario vacío es null)'
);
select throws_ok(
  format('select public.responder_lista(%L, %L, %L, null)', current_setting('prueba.lista'), 'prueba54:p3', 'si'),
  'P0001', 'persona_ajena', 'una persona que no está en la propuesta: rechazada'
);
select throws_ok(
  format('select public.responder_lista(%L, %L, %L, null)', current_setting('prueba.lista'), 'no-existe', 'si'),
  'P0001', 'persona_ajena', 'una persona inventada: rechazada'
);
select throws_ok(
  format('select public.responder_lista(%L, %L, %L, null)', current_setting('prueba.lista'), 'prueba54:p1', 'quizas'),
  '23514', null::text, 'una decisión desconocida: rechazada'
);
select throws_ok(
  format('select public.responder_lista(%L, %L, %L, %L)', current_setting('prueba.lista'), 'prueba54:p1', 'si', repeat('x', 501)),
  '23514', null::text, 'un comentario de más de 500 caracteres: rechazado'
);
select throws_ok(
  format('select public.responder_lista(%L, %L, %L, null)', current_setting('prueba.vencido'), 'prueba54:p1', 'si'),
  'P0001', 'enlace_no_valido', 'vencido: no responde'
);
select throws_ok(
  format('select public.responder_lista(%L, %L, %L, null)', current_setting('prueba.revocado'), 'prueba54:p1', 'si'),
  'P0001', 'enlace_no_valido', 'revocado: no responde'
);
select throws_ok(
  format('select public.responder_lista(%L, %L, %L, null)', current_setting('prueba.reporte'), 'prueba54:p1', 'si'),
  'P0001', 'enlace_no_valido', 'de otro tipo: no responde'
);
select throws_ok(
  format('select public.responder_lista(%L, %L, %L, null)', current_setting('prueba.otra'), 'prueba54:p1', 'si'),
  'P0001', 'persona_ajena', 'con el enlace de otra propuesta no se responde por esta'
);
select is(
  (select array(select x->>'decision' from jsonb_array_elements(public.lista_publica(current_setting('prueba.lista'))->'creadores') x)),
  array['si', 'no'], 'la lista trae la respuesta actual de cada creador'
);
select is(
  (select array(select coalesce(x->>'decision', '-') from jsonb_array_elements(public.lista_publica(current_setting('prueba.lista2'))->'creadores') x)),
  array['-', '-'], 'otro enlace de la misma propuesta tiene sus propias respuestas'
);
reset role;
select is((select count(*)::int from public.respuestas_cliente where propuesta_id = 990054), 2, 'una fila por creador (se actualiza, no se duplica)');

-- =======================================================================================
-- 6. confirmar_lista
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok(format('select public.confirmar_lista(%L)', current_setting('prueba.revocado')), 'P0001', 'enlace_no_valido',
  'revocado: no confirma');
select throws_ok(format('select public.confirmar_lista(%L)', current_setting('prueba.reporte')), 'P0001', 'enlace_no_valido',
  'de otro tipo: no confirma');
select isnt(public.confirmar_lista(current_setting('prueba.lista'))->>'confirmada_en', null, 'confirma');
select ok(public.lista_publica(current_setting('prueba.lista'))->>'confirmada_en' is not null, 'la lista dice que está confirmada');
select throws_ok(
  format('select public.responder_lista(%L, %L, %L, null)', current_setting('prueba.lista'), 'prueba54:p1', 'no'),
  'P0001', 'lista_confirmada', 'confirmada: ya no se responde'
);
reset role;
select is((select estado from public.propuestas where id = 990054), 'aprobada', 'la propuesta quedó aprobada');
select is((select estado from public.propuestas where id = 990055), 'borrador', 'las otras propuestas no cambian');
select is((select count(*)::int from public.confirmaciones_cliente where propuesta_id = 990054), 1, 'la confirmación quedó registrada');
select is((select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.lista'))), 1,
  'confirmar suma un uso al enlace');
select is(
  (public.confirmar_lista(current_setting('prueba.lista'))->>'confirmada_en')::timestamptz,
  (select created_at from public.confirmaciones_cliente where propuesta_id = 990054),
  'confirmar otra vez devuelve la misma confirmación'
);
select is((select count(*)::int from public.confirmaciones_cliente where propuesta_id = 990054), 1, 'sin duplicar');

-- =======================================================================================
-- 7. Desde el Radar: miembros leen, sin membresía nada, nadie escribe directo
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e5400000-0000-4000-8000-000000000001","role":"authenticated"}';
select results_eq('select count(*)::int from public.respuestas_cliente where propuesta_id = 990054', array[2],
  'un miembro lee las respuestas');
select results_eq('select count(*)::int from public.confirmaciones_cliente where propuesta_id = 990054', array[1],
  'un miembro lee la confirmación');
select throws_ok(
  $$insert into public.respuestas_cliente (enlace_id, propuesta_id, persona_id, decision)
    select id, 990054, 'prueba54:p1', 'si' from public.enlaces_publicos limit 1$$,
  '42501', null::text, 'un miembro no escribe respuestas directo'
);
select throws_ok($$update public.respuestas_cliente set decision = 'no'$$, '42501', null::text, 'un miembro no cambia respuestas');
reset role;

set local role authenticated;
set local request.jwt.claims to '{"sub":"e5400000-0000-4000-8000-000000000003","role":"authenticated"}';
select is_empty('select 1 from public.respuestas_cliente', 'sin membresía: no ve respuestas');
select is_empty('select 1 from public.confirmaciones_cliente', 'sin membresía: no ve confirmaciones');
reset role;

select * from finish();
rollback;
