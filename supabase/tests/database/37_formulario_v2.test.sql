-- S95 · Formulario del creador más completo (migración formulario_v2).
--
--   * comunas_cl: las 346 comunas con su región (CUT de SUBDERE/INE). Solo lectura: la leen los miembros; anon no
--     (la página pública trae la misma lista en src/calculo/comunas-cl.js y la base valida por la RPC).
--   * respuestas_formulario: región, comuna (FK a comunas_cl), número, depto, referencia, variantes y si aceptó no
--     publicar sin aprobación. Un "no" no guarda ninguno.
--   * formulario_publico devuelve además `aprobacion` y `variantes` (limpias), y nunca el contacto.
--   * enviar_formulario valida la comuna de esa región, el número (dígitos o S/N), el celular chileno, las variantes
--     de la campaña y, si la campaña lo pide, la casilla de aprobación. contactos se completa solo donde está vacío.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e9500000-0000-4000-8000-000000000001', 'prueba95.a@vonraab.com', 'authenticated', 'authenticated'),
  ('e9500000-0000-4000-8000-000000000003', 'prueba95.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba95.a@vonraab.com', 'equipo');
insert into public.campanas (id, nombre, cliente, desde, hasta, origen, extra) values
  ('prueba95:camp', 'Campaña 95', 'Marca Sintética', '2026-11-01', '2026-12-20', 'radar',
   '{"aprobacion": true, "variantes": [{"nombre": "Talla", "opciones": ["S", "M", "L"]}, {"nombre": "Color", "opciones": ["Rojo", "Azul"]}, {"nombre": "", "opciones": ["x"]}, "basura"]}'),
  ('prueba95:simple', 'Campaña 95 simple', 'Marca Sintética', '2026-11-01', '2026-12-20', 'radar', '{}');
insert into public.personas (id, usuario, usuario_norm) values
  ('prueba95:p1', 'sintetica_95', 'sintetica_95'),
  ('prueba95:p2', 'sintetica_95b', 'sintetica_95b');
insert into public.campana_creadores (campana_id, persona_id, extra) values
  ('prueba95:camp', 'prueba95:p1', '{"estado":"invitado"}'),
  ('prueba95:simple', 'prueba95:p2', '{"estado":"invitado"}');
-- un contacto que ya tenía teléfono: el formulario no lo pisa
insert into public.contactos (persona_id, telefono) values ('prueba95:p2', '+56 9 5555 9500');
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba95:%' and m.email like 'prueba95.%' and m.user_id is not null;

set local role authenticated;
set local request.jwt.claims to '{"sub":"e9500000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
begin
  perform set_config('prueba.f95', public.crear_enlace_publico('formulario', p_campana_id => 'prueba95:camp', p_persona_id => 'prueba95:p1', p_max_usos => 3)->>'token', true);
  perform set_config('prueba.f95s', public.crear_enlace_publico('formulario', p_campana_id => 'prueba95:simple', p_persona_id => 'prueba95:p2', p_max_usos => 3)->>'token', true);
end $$;
reset role;

-- =======================================================================================
-- 1. comunas_cl
-- =======================================================================================
select has_table('public', 'comunas_cl', 'existe comunas_cl');
select col_is_pk('public', 'comunas_cl', 'cut', 'comunas_cl: el CUT es la clave');
select is((select count(*)::int from public.comunas_cl), 346, 'las 346 comunas de Chile');
select is((select count(distinct region_cut)::int from public.comunas_cl), 16, 'en 16 regiones');
select is((select count(distinct region)::int from public.comunas_cl), 16, 'un nombre por región');
select results_eq($$select comuna, region, region_cut from public.comunas_cl where cut = '13123'$$,
  $$values ('Providencia'::text, 'Metropolitana de Santiago'::text, '13'::text)$$, 'Providencia es de la Metropolitana');
select is_empty($$select cut from public.comunas_cl where left(cut, 2) <> region_cut$$, 'el CUT empieza con el de su región');
select throws_ok($$insert into public.comunas_cl values ('1312', 'Mal', 'Metropolitana de Santiago', '13')$$, '23514', null::text,
  'un CUT que no es de 5 dígitos no entra');
select col_is_fk('public', 'respuestas_formulario', 'comuna_cut', 'respuestas_formulario.comuna_cut apunta a comunas_cl');
select has_index('public', 'respuestas_formulario', 'respuestas_formulario_comuna_cut_idx', 'con su índice');

select ok(has_table_privilege('authenticated', 'public.comunas_cl', 'SELECT'), 'authenticated lee comunas_cl');
select ok(not has_table_privilege('anon', 'public.comunas_cl', 'SELECT'), 'anon no (la página trae su lista)');
select is_empty($$select 1 from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'comunas_cl' and grantee in ('anon', 'authenticated')
    and privilege_type <> 'SELECT'$$, 'nadie de la Data API escribe comunas_cl');
select is((select string_agg(cmd || ' ' || array_to_string(roles, ','), '; ') from pg_policies
  where schemaname = 'public' and tablename = 'comunas_cl'), 'SELECT authenticated', 'una sola política: leer, TO authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"e9500000-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select count(*)::int from public.comunas_cl), 346, 'un miembro lee las comunas');
select throws_ok($$delete from public.comunas_cl$$, '42501', null::text, 'un miembro no las borra');
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e9500000-0000-4000-8000-000000000003","role":"authenticated"}';
select is((select count(*)::int from public.comunas_cl), 0, 'sin membresía: no las ve');
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.comunas_cl', '42501', null::text, 'anon: no lee comunas_cl');
reset role;

-- =======================================================================================
-- 2. Las columnas nuevas y sus reglas
-- =======================================================================================
select has_column('public', 'respuestas_formulario', c, 'respuestas_formulario.' || c)
  from unnest(array['region', 'comuna_cut', 'numero', 'depto', 'referencia', 'variantes', 'acepta_aprobacion']) c;
select col_type_is('public', 'respuestas_formulario', 'variantes', 'jsonb', 'variantes es jsonb');
select col_type_is('public', 'respuestas_formulario', 'acepta_aprobacion', 'boolean', 'acepta_aprobacion es boolean');
select throws_ok(
  $$insert into public.respuestas_formulario (campana_id, persona_id, acepta, region) values ('prueba95:camp', 'prueba95:p1', false, 'Metropolitana de Santiago')$$,
  '23514', null::text, 'un "no" no guarda la región');
select throws_ok(
  $$insert into public.respuestas_formulario (campana_id, persona_id, acepta, acepta_aprobacion) values ('prueba95:camp', 'prueba95:p1', false, true)$$,
  '23514', null::text, 'ni la casilla de aprobación');
select throws_ok(
  $$insert into public.respuestas_formulario (campana_id, persona_id, acepta, nombre, direccion, comuna, telefono, consentimiento_en, numero)
    values ('prueba95:camp', 'prueba95:p1', true, 'Persona', 'Calle Ficticia', 'Providencia', '+56 9 5555 0101', now(), '12B')$$,
  '23514', null::text, 'el número: dígitos o S/N, también en la tabla');
select throws_ok(
  $$insert into public.respuestas_formulario (campana_id, persona_id, acepta, nombre, direccion, comuna, telefono, consentimiento_en, referencia)
    values ('prueba95:camp', 'prueba95:p1', true, 'Persona', 'Calle Ficticia', 'Providencia', '+56 9 5555 0101', now(), repeat('r', 121))$$,
  '23514', null::text, 'la referencia: hasta 120');

-- =======================================================================================
-- 3. formulario_publico: aprobación y variantes, limpias
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(
  (select array(select jsonb_object_keys(public.formulario_publico(current_setting('prueba.f95'))) order by 1)),
  array['aprobacion', 'campana', 'desde', 'donts', 'dos', 'formatos', 'hasta', 'keywords', 'marca', 'plataformas', 'usuario', 'variantes'],
  'trae además aprobacion y variantes');
select is(public.formulario_publico(current_setting('prueba.f95'))->'aprobacion', 'true'::jsonb, 'la campaña pide aprobación');
select is(public.formulario_publico(current_setting('prueba.f95'))->'variantes',
  '[{"nombre": "Talla", "opciones": ["S", "M", "L"]}, {"nombre": "Color", "opciones": ["Rojo", "Azul"]}]'::jsonb,
  'las variantes con forma (sin la vacía ni la que no es objeto)');
select is(public.formulario_publico(current_setting('prueba.f95s'))->'aprobacion', 'false'::jsonb, 'sin aprobación: false');
select is(public.formulario_publico(current_setting('prueba.f95s'))->'variantes', '[]'::jsonb, 'sin variantes: []');
select is(public.formulario_publico(current_setting('prueba.f95s'))::text ~ '9500', false, 'nunca el teléfono guardado');

-- =======================================================================================
-- 4. enviar_formulario v2: lo que no pasa (y no gasta usos)
-- =======================================================================================
-- Un envío bueno para la campaña con variantes y aprobación; cada caso cambia una cosa.
create temp table bueno (d jsonb) on commit drop;
insert into bueno values ('{"nombre":"Persona Noventaycinco","region":"13","comuna":"13123","calle":"Calle Ficticia",
  "numero":"123","depto":"Depto 4B","referencia":"Portón verde","telefono":"9 5555 0195",
  "variantes":{"Talla":"M","Color":"Azul"},"aprobacion":true,"consiente":true}');
grant select on bueno to anon;

select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"comuna":"08101"}'),
  '{"ok":false,"motivo":"datos","campos":["comuna"]}'::jsonb, 'una comuna de otra región: rechazada');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"comuna":"Providencia"}')->'campos',
  '["comuna"]'::jsonb, 'una comuna escrita a mano (no un CUT): rechazada');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"region":"99"}')->'campos',
  '["region","comuna"]'::jsonb, 'una región que no existe: rechazada (y la comuna no es de ella)');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) - 'numero')->'campos',
  '["numero"]'::jsonb, 'sin número: rechazado');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"numero":"12B"}')->'campos',
  '["numero"]'::jsonb, 'un número con letras: rechazado');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"telefono":"+56 2 2555 0195"}')->'campos',
  '["telefono"]'::jsonb, 'un teléfono que no es un celular chileno: rechazado');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"telefono":"llámame"}')->'campos',
  '["telefono"]'::jsonb, 'un teléfono raro: rechazado');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"variantes":{"Talla":"XXL","Color":"Azul"}}')->'campos',
  '["variantes"]'::jsonb, 'una variante inventada: rechazada');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"variantes":{"Talla":"M"}}')->'campos',
  '["variantes"]'::jsonb, 'una variante sin elegir: rechazada');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"variantes":"M"}')->'campos',
  '["variantes"]'::jsonb, 'variantes que no son un objeto: rechazadas');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) - 'aprobacion')->'campos',
  '["aprobacion"]'::jsonb, 'sin aceptar la aprobación, en una campaña que la pide: rechazado');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"aprobacion":"true"}')->'campos',
  '["aprobacion"]'::jsonb, 'la casilla tiene que ser true de verdad');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || jsonb_build_object('depto', repeat('d', 41)))->'campos',
  '["depto"]'::jsonb, 'un depto de más de 40: rechazado');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"calle":"Ab"}')->'campos',
  '["calle"]'::jsonb, 'una calle de 2 letras: rechazada');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"referencia":"Portón\nverde"}')->'campos',
  '["referencia"]'::jsonb, 'una referencia con caracteres de control: rechazada');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"calle":12}')->'campos',
  '["calle"]'::jsonb, 'un campo que no es texto: rechazado');
select is(public.enviar_formulario(current_setting('prueba.f95'), true,
    '{"nombre":"Persona Uno","direccion":"Calle Ficticia 123","comuna":"Comuna Inventada","telefono":"+56 9 5555 0101","consiente":true}')->'campos',
  '["region","comuna","calle","numero","variantes","aprobacion"]'::jsonb, 'el formato de antes (sin región ni número): rechazado, dice qué falta');
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) - 'consiente'),
  '{"ok":false,"motivo":"consentimiento"}'::jsonb, 'sin consentimiento: rechazado');
reset role;
select is((select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.f95'))), 0,
  'los envíos rechazados no gastan usos');
select is((select count(*)::int from public.respuestas_formulario where campana_id like 'prueba95:%'), 0, 'ni guardan nada');

-- =======================================================================================
-- 5. enviar_formulario v2: el envío bueno
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.enviar_formulario(current_setting('prueba.f95'), true, (select d from bueno) || '{"numero":"s/n","rut":"no-se-guarda"}'),
  '{"ok":true}'::jsonb, 'con todo bien: recibido, sin devolver lo enviado');
reset role;
select results_eq(
  $$select nombre, region, comuna, comuna_cut, direccion, numero, depto, referencia, telefono, variantes, acepta_aprobacion
      from public.respuestas_formulario where persona_id = 'prueba95:p1'$$,
  $$values ('Persona Noventaycinco'::text, 'Metropolitana de Santiago'::text, 'Providencia'::text, '13123'::text,
    'Calle Ficticia'::text, 'S/N'::text, 'Depto 4B'::text, 'Portón verde'::text, '+56 9 5555 0195'::text,
    '{"Talla": "M", "Color": "Azul"}'::jsonb, true)$$,
  'se guarda por partes: la comuna y la región de la lista, el número y el celular escritos siempre igual');
select results_eq(
  $$select telefono, direccion from public.contactos where persona_id = 'prueba95:p1'$$,
  $$values ('+56 9 5555 0195'::text, 'Calle Ficticia S/N, Depto 4B, Providencia, Metropolitana de Santiago'::text)$$,
  'contactos se completa con la dirección entera');
select is((select extra->>'estado' from public.campana_creadores where persona_id = 'prueba95:p1'), 'acepto', 'el creador pasa a acepto');

-- sin variantes ni aprobación en la campaña: lo que mande de eso no se guarda
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.enviar_formulario(current_setting('prueba.f95s'), true,
    '{"nombre":"Persona Simple","region":"08","comuna":"08101","calle":"Pasaje Ficticio","numero":"9",
      "telefono":"+56955559501","variantes":{"Talla":"M"},"aprobacion":true,"consiente":true}'),
  '{"ok":true}'::jsonb, 'una campaña sin variantes ni aprobación: recibido');
reset role;
select results_eq(
  $$select comuna, region, variantes, acepta_aprobacion, depto, referencia from public.respuestas_formulario where persona_id = 'prueba95:p2'$$,
  $$values ('Concepción'::text, 'Biobío'::text, null::jsonb, null::boolean, null::text, null::text)$$,
  'sin variantes ni casilla guardadas; depto y referencia vacíos');
select results_eq(
  $$select telefono, direccion from public.contactos where persona_id = 'prueba95:p2'$$,
  $$values ('+56 9 5555 9500'::text, 'Pasaje Ficticio 9, Concepción, Biobío'::text)$$,
  'el teléfono que ya estaba se queda; la dirección vacía se completa');

-- un "no" sigue sin datos
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.enviar_formulario(current_setting('prueba.f95'), false, (select d from bueno))->>'ok', 'true', 'un "no": recibido');
reset role;
select results_eq(
  $$select acepta, region, comuna_cut, variantes, acepta_aprobacion from public.respuestas_formulario
     where persona_id = 'prueba95:p1' order by id desc limit 1$$,
  $$values (false, null::text, null::text, null::jsonb, null::boolean)$$, 'un "no" no guarda nada de lo nuevo');

-- =======================================================================================
-- 6. Lo que no cambia
-- =======================================================================================
select is_definer('public', 'enviar_formulario', array['text', 'boolean', 'jsonb'], 'enviar_formulario sigue siendo security definer');
select is_definer('public', 'formulario_publico', array['text'], 'formulario_publico también');
select is(
  (select array_to_string(p.proconfig, ',') from pg_proc p where p.oid = 'public.enviar_formulario(text, boolean, jsonb)'::regprocedure),
  'search_path=""', 'con search_path vacío');
select ok(has_function_privilege('anon', 'public.enviar_formulario(text, boolean, jsonb)', 'EXECUTE'), 'anon la ejecuta');
select ok(not has_function_privilege('anon', 'private.campos_formulario_v2(jsonb, jsonb, boolean)', 'EXECUTE'),
  'anon no llama a la validación privada');
select ok(not has_function_privilege('authenticated', 'private.variantes_campana(jsonb)', 'EXECUTE'),
  'ni a la limpieza de variantes');

select * from finish();
rollback;
