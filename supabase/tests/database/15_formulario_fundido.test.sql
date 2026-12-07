-- H-bug 7 (cierre) · enviar_formulario con una persona fundida de dos ids (migración formulario_todos_los_ids).
--
-- Una persona fundida (src/calculo/personas.js, fundirPersonas: mismo usuario normalizado) tiene en una campaña
-- importada una fila de campana_creadores por id. La RPC de S55 escribía extra.estado y extra.formulario en la fila
-- del id del enlace; si una importación cambia cuál es la fila base, el Radar leía la otra y la respuesta "volvía
-- atrás". Ahora escribe en todas las filas de la campaña cuyas personas se funden con la del enlace (la misma
-- clave que reporte_publico: private.clave_usuario), y en nada fuera de esa campaña.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('f0700000-0000-4000-8000-000000000001', 'prueba.h7.equipo@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba.h7.equipo@vonraab.com', 'equipo');
insert into public.campanas (id, nombre, cliente, desde, hasta, origen) values
  ('h7:camp', 'Campaña H7', 'Marca Sintética', '2026-11-01', '2026-12-20', 'import'),
  ('h7:otra-camp', 'Otra campaña H7', 'Marca Sintética', '2026-11-01', '2026-12-20', 'import');
insert into public.personas (id, usuario, usuario_norm, seg, origen) values
  ('h7:fundida-ig', 'FundidaH7', 'fundidah7', 50000, 'import'),
  ('h7:fundida-tt', '@fundidah7/', 'fundidah7', 30000, 'import'),
  ('h7:otra', 'otrah7', 'otrah7', 10000, 'import');
insert into public.campana_creadores (campana_id, persona_id, piezas, extra) values
  ('h7:camp', 'h7:fundida-ig', 1, '{"estado":"invitado","canje":5000}'),
  ('h7:camp', 'h7:fundida-tt', 1, '{"redes":["TIKTOK"]}'),
  ('h7:camp', 'h7:otra', 1, '{"estado":"invitado"}'),
  ('h7:otra-camp', 'h7:fundida-ig', 1, '{"estado":"invitado"}'),
  ('h7:otra-camp', 'h7:fundida-tt', 1, '{"estado":"invitado"}');

-- el enlace, para el id "base" de hoy (el de más seguidores), creado por el miembro
set local role authenticated;
select pruebas.claims('{"sub":"f0700000-0000-4000-8000-000000000001","role":"authenticated"}');
do $$
begin
  perform set_config('prueba.h7', public.crear_enlace_publico('formulario', p_campana_id => 'h7:camp', p_persona_id => 'h7:fundida-ig', p_max_usos => 3)->>'token', true);
  perform set_config('prueba.h7no', public.crear_enlace_publico('formulario', p_campana_id => 'h7:camp', p_persona_id => 'h7:fundida-tt', p_max_usos => 3)->>'token', true);
end $$;
reset role;

-- =======================================================================================
-- 1. Lo que no cambia: definer, permisos y firma
-- =======================================================================================
select is_definer('public', 'enviar_formulario', array['text', 'boolean', 'jsonb'], 'enviar_formulario sigue siendo security definer');
select ok(has_function_privilege('anon', 'public.enviar_formulario(text, boolean, jsonb)', 'EXECUTE'), 'anon sigue ejecutando enviar_formulario');
select ok(has_function_privilege('authenticated', 'public.enviar_formulario(text, boolean, jsonb)', 'EXECUTE'), 'authenticated también');
select ok(not exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
     where p.oid = 'public.enviar_formulario(text, boolean, jsonb)'::regprocedure and a.grantee = 0),
  'PUBLIC no ejecuta enviar_formulario');
select is(
  (select array_to_string(p.proconfig, ',') from pg_proc p where p.oid = 'public.enviar_formulario(text, boolean, jsonb)'::regprocedure),
  'search_path=""', 'enviar_formulario mantiene search_path vacío'
);

-- =======================================================================================
-- 2. Aceptar: las dos filas de la persona fundida quedan en acepto con el formulario
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(
  public.enviar_formulario(current_setting('prueba.h7'), true,
    '{"nombre":"Persona Fundida","region":"13","comuna":"13123","calle":"Calle Ficticia","numero":"7","telefono":"+56 9 7777 0007","consiente":true}'),
  '{"ok": true}'::jsonb, 'anon: el envío que acepta entra'
);
reset role;

select results_eq(
  $$select persona_id, extra ->> 'estado', extra -> 'formulario' ->> 'respuesta'
      from public.campana_creadores where campana_id = 'h7:camp' and persona_id like 'h7:fundida-%' order by persona_id$$,
  $$values ('h7:fundida-ig'::text, 'acepto'::text, 'si'::text), ('h7:fundida-tt'::text, 'acepto'::text, 'si'::text)$$,
  'las dos filas de la persona fundida quedan en acepto, con la respuesta del formulario'
);
select is(
  (select extra ->> 'canje' from public.campana_creadores where campana_id = 'h7:camp' and persona_id = 'h7:fundida-ig'),
  '5000', 'lo demás del extra se conserva'
);
select is(
  (select extra -> 'redes' from public.campana_creadores where campana_id = 'h7:camp' and persona_id = 'h7:fundida-tt'),
  '["TIKTOK"]'::jsonb, 'también en la otra fila'
);
select is(
  (select extra from public.campana_creadores where campana_id = 'h7:camp' and persona_id = 'h7:otra'),
  '{"estado":"invitado"}'::jsonb, 'otra persona de la misma campaña no cambia'
);
select results_eq(
  $$select extra from public.campana_creadores where campana_id = 'h7:otra-camp' order by persona_id$$,
  $$values ('{"estado":"invitado"}'::jsonb), ('{"estado":"invitado"}'::jsonb)$$,
  'la misma persona en otra campaña no cambia'
);
select is(
  (select count(*)::int from public.respuestas_formulario where campana_id = 'h7:camp'),
  1, 'una sola respuesta guardada (la fila del envío sigue siendo una)'
);

-- =======================================================================================
-- 3. Rechazar desde el enlace del otro id: registra el "no" en las dos filas sin tocar el estado
-- =======================================================================================
update public.campana_creadores set extra = extra || '{"estado":"publico"}' where campana_id = 'h7:camp' and persona_id = 'h7:fundida-ig';
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(public.enviar_formulario(current_setting('prueba.h7no'), false, null), '{"ok": true}'::jsonb, 'anon: el rechazo entra');
reset role;
select results_eq(
  $$select persona_id, extra ->> 'estado', extra -> 'formulario' ->> 'respuesta'
      from public.campana_creadores where campana_id = 'h7:camp' and persona_id like 'h7:fundida-%' order by persona_id$$,
  $$values ('h7:fundida-ig'::text, 'publico'::text, 'no'::text), ('h7:fundida-tt'::text, 'acepto'::text, 'no'::text)$$,
  'el "no" queda en las dos filas y el estado no retrocede'
);

select * from finish();
rollback;
