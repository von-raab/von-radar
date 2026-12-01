-- S112 · SEG-1: los datos de contacto no van a `ediciones` (migración contactos_fuera_de_ediciones).
--
--   * `ediciones` rechaza una fila cuyo campo es sensible según private.campo_sensible (RUT, teléfono, correo,
--     dirección, envío, agente y la foto vieja): la carga la baja entera a cada miembro y nunca se borra.
--   * El editor escribe RUT, teléfono, correo y dirección en `contactos` con guardar_contacto: solo esas cuatro
--     columnas, cualquier miembro (admin o equipo), con lo de antes para Deshacer y un "esperado" que no pisa lo que
--     otro cambió después. Anota en el historial solo qué campo cambió, nunca el valor. Marca el campo en
--     extra.corregido para que el importador no lo pise.
--   * El equipo sigue sin poder editar ni borrar `contactos` por la API (permisos mínimos), y sin sesión no se llama.
--
-- Todo sintético: A admin, E equipo, N sin membresía.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1120000-0000-4000-8000-00000000000a', 'prueba112.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c1120000-0000-4000-8000-00000000000e', 'prueba112.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c1120000-0000-4000-8000-00000000000f', 'prueba112.nadie@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba112.admin@vonraab.com', 'admin'),
  ('prueba112.equipo@vonraab.com', 'equipo');

\ir _como.psql
create function pruebas.como(p_quien text) returns void language sql as $$
  select pruebas.como_sub(case p_quien when 'A' then 'c1120000-0000-4000-8000-00000000000a'
    when 'E' then 'c1120000-0000-4000-8000-00000000000e' else 'c1120000-0000-4000-8000-00000000000f' end,
    case p_quien when 'A' then 'aal2' else 'aal1' end) $$;
grant execute on function pruebas.como(text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba112:p1', 'sintetica_1121', 'sintetica_1121', 'import'),
  ('prueba112:p2', 'sintetica_1122', 'sintetica_1122', 'import');
insert into public.contactos (persona_id, rut, telefono, direccion, email, tarifa, extra) values
  ('prueba112:p1', 'FICTICIO-1121', '+00 0 0000 1121', 'Calle Ficticia 1121', 'ficticio1121@example.com', 150000,
   '{"nota_equipo": "de la planilla"}');

-- =======================================================================================
-- 1. ediciones rechaza los campos sensibles
-- =======================================================================================
select has_check('public', 'ediciones', 'SEG-1: ediciones tiene un check');
select col_has_check('public', 'ediciones', 'campo', 'SEG-1: el check es sobre el campo');

set local role authenticated;
select pruebas.como('E');
select throws_ok(format($$insert into public.ediciones (persona_id, campo, valor) values ('prueba112:p1', %L, '"x"')$$, c),
  '23514', null::text, 'SEG-1: equipo no guarda ' || c || ' en ediciones')
from unnest(array['rut', 'telefono', 'email', 'direccion', 'correo', 'depto', 'cp', 'codigo_postal', 'nombre_ficha',
  'agente', 'agente_email', 'agente_tel', 'foto']) as c;
select throws_ok($$insert into public.ediciones (persona_id, campo, valor) values ('prueba112:p1', 'telefono', null)$$,
  '23514', null::text, 'SEG-1: tampoco un "volver a la base" (valor null) de un campo sensible');
select lives_ok($$insert into public.ediciones (persona_id, campo, valor) values ('prueba112:p1', 'nicho', '"Cocina"')$$,
  'SEG-1: un campo que no es sensible pasa');
select pruebas.como('A');
select throws_ok($$insert into public.ediciones (persona_id, campo, valor) values ('prueba112:p1', 'rut', '"x"')$$,
  '23514', null::text, 'SEG-1: tampoco un admin');
reset role;
select throws_ok($$insert into public.ediciones (persona_id, campo, valor) values ('prueba112:p1', 'email', '"x"')$$,
  '23514', null::text, 'SEG-1: ni con la clave secreta (el importador)');
select throws_ok($$update public.ediciones set campo = 'telefono' where persona_id = 'prueba112:p1' and campo = 'nicho'$$,
  '23514', null::text, 'SEG-1: ni cambiando el campo de una fila que ya está');

-- =======================================================================================
-- 2. guardar_contacto: el camino del editor
-- =======================================================================================
select has_function('public', 'guardar_contacto', array['text', 'jsonb', 'jsonb'], 'SEG-1: existe guardar_contacto');
select ok(has_function_privilege('authenticated', 'public.guardar_contacto(text, jsonb, jsonb)', 'EXECUTE'),
  'SEG-1: authenticated puede llamarla');
select ok(not has_function_privilege('anon', 'public.guardar_contacto(text, jsonb, jsonb)', 'EXECUTE'),
  'SEG-1: anon no');
select ok(not has_function_privilege('authenticated', 'private.guardar_contacto(text, jsonb, jsonb)', 'EXECUTE'),
  'SEG-1: la de private no se llama directo');

set local role authenticated;
select pruebas.como('E');
select is(public.guardar_contacto('prueba112:p1', '{"telefono": " +00 0 0000 9999 "}'::jsonb) -> 'antes',
  '{"telefono": "+00 0 0000 1121"}'::jsonb, 'SEG-1: equipo corrige el teléfono; devuelve lo de antes (para Deshacer)');
select is((select telefono from public.contactos where persona_id = 'prueba112:p1'), '+00 0 0000 9999',
  'SEG-1: el teléfono nuevo, sin espacios a los lados, está en contactos');
select is((select array[rut, direccion, email, tarifa::text] from public.contactos where persona_id = 'prueba112:p1'),
  array['FICTICIO-1121', 'Calle Ficticia 1121', 'ficticio1121@example.com', '150000'],
  'SEG-1: lo que no se mandó queda igual (RUT, dirección, correo y tarifa)');
select is((select extra from public.contactos where persona_id = 'prueba112:p1'),
  '{"nota_equipo": "de la planilla", "corregido": ["telefono"]}'::jsonb,
  'SEG-1: extra conserva lo de la planilla y marca el campo corregido (el importador no lo pisa)');
select is((select count(*)::int from public.ediciones where persona_id = 'prueba112:p1' and campo = 'telefono'), 0,
  'SEG-1: nada de esto va a ediciones');
select is(public.guardar_contacto('prueba112:p1', '{"rut": "FICTICIO-1122", "email": "ficticio-b@example.com"}'::jsonb)
    -> 'fila' -> 'extra' -> 'corregido', '["telefono", "rut", "email"]'::jsonb,
  'SEG-1: corregir dos más los suma a corregido, sin repetir');
select is(public.guardar_contacto('prueba112:p2', '{"direccion": "Pasaje Ficticio 7"}'::jsonb) -> 'fila',
  jsonb_build_object('persona_id', 'prueba112:p2', 'rut', null, 'telefono', null, 'direccion', 'Pasaje Ficticio 7',
    'email', null, 'tarifa', null, 'extra', '{"corregido": ["direccion"]}'::jsonb),
  'SEG-1: a quien no tenía fila de contactos se le crea; devuelve la fila con las columnas de la ficha');

-- Deshacer: con lo esperado; si otro lo cambió después, no se pisa
select is(public.guardar_contacto('prueba112:p1', '{"telefono": "+00 0 0000 1121"}'::jsonb,
    '{"telefono": "+00 0 0000 0000"}'::jsonb), '{"conflicto": ["telefono"]}'::jsonb,
  'SEG-1: Deshacer con un esperado que ya no está → conflicto, sin cambiar nada');
select is((select telefono from public.contactos where persona_id = 'prueba112:p1'), '+00 0 0000 9999',
  'SEG-1: el conflicto no tocó el teléfono');
select is(public.guardar_contacto('prueba112:p1', '{"telefono": "+00 0 0000 1121"}'::jsonb,
    '{"telefono": "+00 0 0000 9999"}'::jsonb) -> 'antes', '{"telefono": "+00 0 0000 9999"}'::jsonb,
  'SEG-1: Deshacer con lo esperado vuelve al de antes');
select is(public.guardar_contacto('prueba112:p2', '{"direccion": null}'::jsonb, '{"direccion": "Pasaje Ficticio 7"}'::jsonb)
    -> 'fila' ->> 'direccion', null, 'SEG-1: Deshacer puede volver a "sin dato" (null)');

-- lo que no se acepta
select throws_ok($$select public.guardar_contacto('prueba112:p1', '{"tarifa": 1}'::jsonb)$$, '22023', null::text,
  'SEG-1: la tarifa no va por acá');
select throws_ok($$select public.guardar_contacto('prueba112:p1', '{"extra": {}}'::jsonb)$$, '22023', null::text,
  'SEG-1: extra tampoco');
select throws_ok($$select public.guardar_contacto('prueba112:p1', '{}'::jsonb)$$, '22023', null::text,
  'SEG-1: sin campos, nada');
select throws_ok($$select public.guardar_contacto('prueba112:p1', '{"telefono": 56900000000}'::jsonb)$$, '22023',
  null::text, 'SEG-1: un valor que no es texto, no');
select throws_ok(format($$select public.guardar_contacto('prueba112:p1', '{"direccion": %s}'::jsonb)$$,
  to_jsonb(repeat('x', 301))), '22023', null::text, 'SEG-1: un texto de más de 300 caracteres, no');
select throws_ok($$select public.guardar_contacto('prueba112:nadie', '{"telefono": "1"}'::jsonb)$$, '23503',
  null::text, 'SEG-1: una persona que no existe, no');

-- lo que el equipo sigue sin poder hacer por la API
select is_empty($$update public.contactos set telefono = 'x' where persona_id = 'prueba112:p1' returning 1$$,
  'SEG-1: equipo no edita contactos directo (0 filas)');
select is_empty($$update public.contactos set tarifa = 1 where persona_id = 'prueba112:p1' returning 1$$,
  'SEG-1: ni la tarifa');
select is_empty($$delete from public.contactos where persona_id = 'prueba112:p1' returning 1$$,
  'SEG-1: ni borra contactos (0 filas)');

-- sin membresía y sin sesión
select pruebas.como('N');
select throws_ok($$select public.guardar_contacto('prueba112:p1', '{"telefono": "1"}'::jsonb)$$, '42501', null::text,
  'SEG-1: una cuenta que no es del equipo no corrige contactos');
reset role;
set local role anon;
select pruebas.claims('');
select throws_ok($$select public.guardar_contacto('prueba112:p1', '{"telefono": "1"}'::jsonb)$$, '42501', null::text,
  'SEG-1: sin sesión, no');
reset role;

select is((select telefono from public.contactos where persona_id = 'prueba112:p1'), '+00 0 0000 1121',
  'SEG-1: el teléfono quedó como lo dejó el último Deshacer');

-- =======================================================================================
-- 3. El historial dice qué campo cambió, nunca el valor
-- =======================================================================================
select is((select array_agg(detalle::text order by id) from public.historial
            where persona_id = 'prueba112:p1' and accion = 'edito' and detalle ->> 'campo' <> 'nicho'),
  array['{"campo": "telefono"}', '{"campo": "rut"}', '{"campo": "email"}', '{"campo": "telefono"}'],
  'SEG-1: cada cambio deja "editó el teléfono" (o el RUT, el correo), sin el valor; el conflicto no anota nada');
select is((select count(*)::int from public.historial where persona_id = 'prueba112:p1'
            and (detalle::text like '%9999%' or detalle::text like '%FICTICIO%' or detalle::text like '%example%')), 0,
  'SEG-1: ningún valor de contacto en el historial');
select is((select actor from public.historial where persona_id = 'prueba112:p2' order by id limit 1),
  'c1120000-0000-4000-8000-00000000000e'::uuid, 'SEG-1: el historial lo firma quien corrigió');

-- =======================================================================================
-- 4. Una sola lista: lo que ediciones rechaza es lo que calculo/cache.js deja fuera (CAMPOS_PERSONALES)
-- =======================================================================================
select is(private.campos_sensibles(),
  array['agente', 'agente_email', 'agente_tel', 'codigo_postal', 'correo', 'cp', 'depto', 'direccion', 'email', 'foto',
    'nombre_ficha', 'rut', 'telefono'],
  'SEG-1: private.campos_sensibles() es la lista de campo_sensible (scripts y vitest la comparan con la app)');
select ok((select bool_and(private.campo_sensible(c)) from unnest(private.campos_sensibles()) c)
  and not private.campo_sensible('nicho') and not private.campo_sensible('nom'),
  'SEG-1: campo_sensible dice que sí a cada uno de la lista y que no a los de la plantilla');

select * from finish();
rollback;
