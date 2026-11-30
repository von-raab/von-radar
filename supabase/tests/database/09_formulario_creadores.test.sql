-- S55 · Formulario para creadores (docs/historia/PRD-v3-tipo-lefty.md §2 fila 4 y §3).
--
--   * formulario_publico(token): con un token válido devuelve solo marca, campaña, fechas, brief (plataformas,
--     formatos, keywords, do/don'ts) y el usuario del creador; nunca datos de contacto. Vencido, revocado,
--     agotado, de otro tipo o inventado: null.
--   * enviar_formulario(token, acepta, datos): valida largo y forma de cada campo y el consentimiento; guarda en
--     respuestas_formulario, completa contactos sin pisar lo que ya había, pasa al creador a 'acepto' (o, desde el
--     2026-11-17, a 'rechazo' si dice que no; nunca si ya publicó) y cuenta un uso: máximo 3 envíos.
--   * anon no lee tablas; los miembros leen las respuestas (como contactos); sin membresía, nada.
--
-- Desde S95 (migración formulario_v2) los envíos van con la dirección por partes (región, comuna por CUT, calle y
-- número): lo nuevo se prueba en 37_formulario_v2.test.sql.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e5500000-0000-4000-8000-000000000001', 'prueba55.a@vonraab.com', 'authenticated', 'authenticated'),
  ('e5500000-0000-4000-8000-000000000003', 'prueba55.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba55.a@vonraab.com', 'equipo');
insert into public.campanas (id, nombre, cliente, desde, hasta, origen, extra) values
  ('prueba55:camp', 'Campaña 55', 'Marca Sintética', '2026-11-01', '2026-12-20', 'radar',
   '{"plataformas":["INSTA"],"formatos":["Reel"],"keywords":["verano"],"dos":["Mostrar el producto"],"donts":["Hablar de precios"]}');
insert into public.personas (id, usuario, usuario_norm) values
  ('prueba55:p1', 'sintetica_55', 'sintetica_55'),
  ('prueba55:p2', 'sintetica_55b', 'sintetica_55b');
insert into public.campana_creadores (campana_id, persona_id, extra) values
  ('prueba55:camp', 'prueba55:p1', '{"estado":"invitado"}'),
  ('prueba55:camp', 'prueba55:p2', '{"estado":"invitado"}');
-- un contacto que ya existía: el formulario no lo pisa
insert into public.contactos (persona_id, telefono) values ('prueba55:p2', '+56 9 5555 0000');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba55:%' and m.email like 'prueba55.%' and m.user_id is not null;

-- =======================================================================================
-- 1. Estructura y permisos
-- =======================================================================================
select has_table('public', 'respuestas_formulario', 'existe respuestas_formulario');
select col_is_fk('public', 'respuestas_formulario', 'campana_id', 'campana_id apunta a campanas');
select col_is_fk('public', 'respuestas_formulario', 'persona_id', 'persona_id apunta a personas');
select col_is_fk('public', 'respuestas_formulario', 'enlace_id', 'enlace_id apunta a enlaces_publicos');
select is_definer('public', 'formulario_publico', array['text'], 'formulario_publico es security definer');
select is_definer('public', 'enviar_formulario', array['text', 'boolean', 'jsonb'], 'enviar_formulario es security definer');
select ok(has_function_privilege('anon', 'public.formulario_publico(text)', 'EXECUTE'), 'anon ejecuta formulario_publico');
select ok(has_function_privilege('anon', 'public.enviar_formulario(text, boolean, jsonb)', 'EXECUTE'), 'anon ejecuta enviar_formulario');
select ok(has_function_privilege('authenticated', 'public.enviar_formulario(text, boolean, jsonb)', 'EXECUTE'),
  'authenticated ejecuta enviar_formulario');
select ok(not exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
     where p.oid in ('public.formulario_publico(text)'::regprocedure, 'public.enviar_formulario(text, boolean, jsonb)'::regprocedure)
       and a.grantee = 0),
  'PUBLIC no ejecuta las RPC del formulario');
select ok(not has_function_privilege('anon', 'private.campos_formulario_malos(jsonb)', 'EXECUTE'),
  'anon no llama a la validación privada');

select throws_ok(
  $$insert into public.respuestas_formulario (campana_id, persona_id, acepta, nombre, direccion, comuna, telefono, consentimiento_en)
    values ('prueba55:camp', 'prueba55:p1', true, repeat('n', 121), 'Calle Ficticia 1', 'Comuna', '+56 9 5555 0101', now())$$,
  '23514', null::text, 'la tabla también limita el largo (nombre de 121)'
);
select throws_ok(
  $$insert into public.respuestas_formulario (campana_id, persona_id, acepta, nombre) values ('prueba55:camp', 'prueba55:p1', false, 'Alguien')$$,
  '23514', null::text, 'un rechazo no guarda datos personales'
);
select throws_ok(
  $$insert into public.respuestas_formulario (campana_id, persona_id, acepta, nombre, direccion, comuna, telefono)
    values ('prueba55:camp', 'prueba55:p1', true, 'Persona Uno', 'Calle Ficticia 1', 'Comuna', '+56 9 5555 0101')$$,
  '23514', null::text, 'aceptar sin consentimiento no entra'
);

-- =======================================================================================
-- 2. Los enlaces: válido, vencido, revocado, de otro tipo (creados por el miembro A)
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e5500000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$
begin
  perform set_config('prueba.form', public.crear_enlace_publico('formulario', p_campana_id => 'prueba55:camp', p_persona_id => 'prueba55:p1', p_max_usos => 3)->>'token', true);
  perform set_config('prueba.form2', public.crear_enlace_publico('formulario', p_campana_id => 'prueba55:camp', p_persona_id => 'prueba55:p2', p_max_usos => 3)->>'token', true);
  perform set_config('prueba.vencido', public.crear_enlace_publico('formulario', p_campana_id => 'prueba55:camp', p_persona_id => 'prueba55:p1', p_max_usos => 3)->>'token', true);
  perform set_config('prueba.revocado', public.crear_enlace_publico('formulario', p_campana_id => 'prueba55:camp', p_persona_id => 'prueba55:p1', p_max_usos => 3)->>'token', true);
  perform set_config('prueba.reporte', public.crear_enlace_publico('reporte', p_campana_id => 'prueba55:camp')->>'token', true);
end $$;
reset role;
update public.enlaces_publicos set expira_en = now() - interval '1 minute', created_at = now() - interval '2 days'
 where token_hash = private.hash_token(current_setting('prueba.vencido'));
update public.enlaces_publicos set revocado_en = now()
 where token_hash = private.hash_token(current_setting('prueba.revocado'));

-- =======================================================================================
-- 3. formulario_publico, como anon
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.respuestas_formulario', '42501', null::text, 'anon: no lee respuestas_formulario');
select throws_ok('select 1 from public.contactos', '42501', null::text, 'anon: no lee contactos');
select throws_ok('select 1 from public.campanas', '42501', null::text, 'anon: no lee campanas');
select throws_ok('select 1 from public.campana_creadores', '42501', null::text, 'anon: no lee campana_creadores');

select is(
  (select array(select jsonb_object_keys(public.formulario_publico(current_setting('prueba.form'))) order by 1)),
  array['aprobacion', 'campana', 'desde', 'donts', 'dos', 'formatos', 'hasta', 'keywords', 'marca', 'plataformas', 'usuario', 'variantes'],
  'válido: solo marca, campaña, fechas, brief (desde S95, con aprobación y variantes) y usuario'
);
select is(public.formulario_publico(current_setting('prueba.form'))->>'marca', 'Marca Sintética', 'trae la marca');
select is(public.formulario_publico(current_setting('prueba.form'))->>'campana', 'Campaña 55', 'trae el nombre de la campaña');
select is(public.formulario_publico(current_setting('prueba.form'))->>'usuario', 'sintetica_55', 'trae el usuario del creador');
select is(public.formulario_publico(current_setting('prueba.form'))->'dos', '["Mostrar el producto"]'::jsonb, 'trae los do');
select is(public.formulario_publico(current_setting('prueba.form'))->'donts', '["Hablar de precios"]'::jsonb, 'trae los don''t');
select is(public.formulario_publico(current_setting('prueba.form'))->'keywords', '["verano"]'::jsonb, 'trae las keywords');
select is(public.formulario_publico(current_setting('prueba.form2'))::text ~ '5555', false,
  'no devuelve el teléfono ya guardado del creador');
select is(public.formulario_publico(current_setting('prueba.vencido')), null, 'vencido: null');
select is(public.formulario_publico(current_setting('prueba.revocado')), null, 'revocado: null');
select is(public.formulario_publico(current_setting('prueba.reporte')), null, 'de otro tipo: null');
select is(public.formulario_publico(repeat('A', 43)), null, 'inventado: null');
select is(public.formulario_publico('<script>'), null, 'mal formado: null, sin error');

-- =======================================================================================
-- 4. enviar_formulario: rechazos que no cuentan uso
-- =======================================================================================
select is(
  public.enviar_formulario(current_setting('prueba.vencido'), true,
    '{"nombre":"Persona Uno","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"123","telefono":"+56 9 5555 0101","consiente":true}'),
  '{"ok":false,"motivo":"enlace"}'::jsonb, 'vencido: no recibe'
);
select is(
  public.enviar_formulario(current_setting('prueba.revocado'), true,
    '{"nombre":"Persona Uno","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"123","telefono":"+56 9 5555 0101","consiente":true}'),
  '{"ok":false,"motivo":"enlace"}'::jsonb, 'revocado: no recibe'
);
select is(
  public.enviar_formulario(current_setting('prueba.reporte'), false, '{}'),
  '{"ok":false,"motivo":"enlace"}'::jsonb, 'un token de reporte no sirve para el formulario'
);
select is(
  public.enviar_formulario(current_setting('prueba.form'), true,
    jsonb_build_object('nombre', repeat('n', 121), 'region', '13', 'comuna', '13123', 'calle', repeat('d', 121),
      'numero', '1', 'telefono', '+56 9 5555 0101', 'referencia', repeat('x', 121), 'consiente', true)),
  '{"ok":false,"motivo":"datos","campos":["nombre","calle","referencia"]}'::jsonb,
  'campos demasiado largos: rechazados, dice cuáles'
);
select is(
  public.enviar_formulario(current_setting('prueba.form'), true,
    '{"nombre":"Persona Uno","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"123","telefono":"llámame","consiente":true}')->'campos',
  '["telefono"]'::jsonb, 'un teléfono sin números: rechazado'
);
select is(
  public.enviar_formulario(current_setting('prueba.form'), true,
    '{"nombre":"Persona Uno","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"123","telefono":912345678,"consiente":true}')->'campos',
  '["telefono"]'::jsonb, 'un campo que no es texto: rechazado'
);
select is(
  public.enviar_formulario(current_setting('prueba.form'), true,
    '{"region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"123","telefono":"+56 9 5555 0101","consiente":true}')->'campos',
  '["nombre"]'::jsonb, 'falta un obligatorio: rechazado'
);
select is(
  public.enviar_formulario(current_setting('prueba.form'), true,
    '{"nombre":"Persona Uno","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"123","telefono":"+56 9 5555 0101"}'),
  '{"ok":false,"motivo":"consentimiento"}'::jsonb, 'aceptar sin marcar el consentimiento: rechazado'
);
select is(
  public.enviar_formulario(current_setting('prueba.form'), true, '[1,2]')->>'motivo', 'datos', 'datos que no son un objeto: rechazado'
);
select is(
  public.enviar_formulario(current_setting('prueba.form'), true,
    jsonb_build_object('nombre', 'Persona Uno', 'region', '13', 'comuna', '13123', 'calle', 'Calle Ficticia',
      'numero', '123', 'telefono', '+56 9 5555 0101', 'consiente', true, 'relleno', repeat('z', 5000)))->>'motivo',
  'datos', 'un envío demasiado grande: rechazado'
);
select is(public.enviar_formulario(current_setting('prueba.form'), null, '{}')->>'motivo', 'datos', 'sin decir si acepta: rechazado');
reset role;
select is((select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.form'))), 0,
  'los envíos rechazados no gastan usos');
select is((select count(*)::int from public.respuestas_formulario), 0, 'los envíos rechazados no guardan nada');

-- =======================================================================================
-- 5. enviar_formulario: acepta (3 veces como máximo)
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(
  public.enviar_formulario(current_setting('prueba.form'), true,
    '{"nombre":"  Persona Uno  ","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"123","telefono":"+56 9 5555 0101","nota":"Talla M","consiente":true,"rut":"no-se-guarda"}'),
  '{"ok":true}'::jsonb, 'acepta con datos válidos: recibido, sin devolver lo enviado'
);
reset role;
select results_eq(
  $$select acepta, nombre, direccion, comuna, telefono, nota, consentimiento_en is not null
      from public.respuestas_formulario where persona_id = 'prueba55:p1'$$,
  $$values (true, 'Persona Uno', 'Calle Ficticia', 'Providencia', '+56 9 5555 0101', null, true)$$,
  'la respuesta queda guardada, recortada y con la fecha del consentimiento (desde S95, sin la nota: la talla va en las variantes)'
);
select is((select extra->>'estado' from public.campana_creadores where persona_id = 'prueba55:p1'), 'acepto',
  'el creador pasa a "acepto"');
select is((select extra->'formulario'->>'respuesta' from public.campana_creadores where persona_id = 'prueba55:p1'), 'si',
  'y queda marcado que respondió que sí');
select is((select extra->'formulario' ? 'telefono' from public.campana_creadores where persona_id = 'prueba55:p1'), false,
  'campana_creadores no guarda datos personales');
select results_eq(
  $$select telefono, direccion from public.contactos where persona_id = 'prueba55:p1'$$,
  $$values ('+56 9 5555 0101', 'Calle Ficticia 123, Providencia, Metropolitana de Santiago')$$,
  'contactos se completa con el teléfono y la dirección'
);
select is((select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.form'))), 1,
  'el envío cuenta un uso');

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.enviar_formulario(current_setting('prueba.form'), true,
    '{"nombre":"Persona Uno","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"456","telefono":"+56 9 5555 0102","consiente":true}')->>'ok',
  'true', 'segundo envío: recibido');
select is(public.enviar_formulario(current_setting('prueba.form'), false, '{}')->>'ok', 'true', 'tercer envío (ahora no acepta): recibido');
select is(public.enviar_formulario(current_setting('prueba.form'), true,
    '{"nombre":"Persona Uno","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"789","telefono":"+56 9 5555 0103","consiente":true}'),
  '{"ok":false,"motivo":"enlace"}'::jsonb, 'el cuarto envío se rechaza (usado 3 veces)');
select is(public.formulario_publico(current_setting('prueba.form')), null, 'usado 3 veces: formulario_publico ya no responde');
select is(public.enlace_publico_estado(current_setting('prueba.form'), 'formulario')->>'motivo', 'agotado', 'y el enlace sale agotado');
reset role;
select is((select count(*)::int from public.respuestas_formulario where persona_id = 'prueba55:p1'), 3, 'quedan las 3 respuestas');
select is((select extra->'formulario'->>'respuesta' from public.campana_creadores where persona_id = 'prueba55:p1'), 'no',
  'la última respuesta (no) queda registrada');
-- 2026-11-17 (migración no_acepto_y_quitar): con "No aceptó" en el Radar, la última palabra del creador manda; antes un
-- "no" no cambiaba el estado porque no había a dónde pasarlo. Publicó no se pisa (18_no_acepto_y_quitar).
select is((select extra->>'estado' from public.campana_creadores where persona_id = 'prueba55:p1'), 'rechazo',
  'un "no" después de aceptar lo deja en No aceptó (rechazo)');
select results_eq(
  $$select telefono, direccion from public.contactos where persona_id = 'prueba55:p1'$$,
  $$values ('+56 9 5555 0101', 'Calle Ficticia 123, Providencia, Metropolitana de Santiago')$$,
  'contactos no se pisa con los envíos siguientes'
);

-- el contacto que ya existía no se pisa
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.enviar_formulario(current_setting('prueba.form2'), true,
    '{"nombre":"Persona Dos","region":"13","comuna":"13123","calle":"Pasaje Ficticio","numero":"9","telefono":"+56 9 5555 0200","consiente":true}')->>'ok',
  'true', 'el otro creador acepta');
reset role;
select results_eq(
  $$select telefono, direccion from public.contactos where persona_id = 'prueba55:p2'$$,
  $$values ('+56 9 5555 0000', 'Pasaje Ficticio 9, Providencia, Metropolitana de Santiago')$$,
  'el teléfono que ya estaba se queda; la dirección vacía se completa'
);

-- =======================================================================================
-- 6. Quién lee las respuestas: los miembros (como contactos); sin membresía, nadie
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e5500000-0000-4000-8000-000000000001","role":"authenticated"}';
select results_eq('select count(*)::int from public.respuestas_formulario', array[4], 'un miembro lee las respuestas');
select throws_ok(
  $$insert into public.respuestas_formulario (campana_id, persona_id, acepta) values ('prueba55:camp', 'prueba55:p1', false)$$,
  '42501', null::text, 'un miembro no inventa respuestas (solo entran por el formulario)'
);
select throws_ok(
  $$update public.respuestas_formulario set nombre = 'Otro'$$,
  '42501', null::text, 'un miembro no edita las respuestas'
);
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e5500000-0000-4000-8000-000000000003","role":"authenticated"}';
select is_empty('select 1 from public.respuestas_formulario', 'sin membresía: no ve respuestas');
reset role;

select * from finish();
rollback;
