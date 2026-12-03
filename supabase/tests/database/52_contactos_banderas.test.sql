-- Revisión del 2026-12-03 (migración contactos_banderas_corregidas): las banderas que las listas usan (ficha_envio,
-- tiene_email) vienen de la planilla (personas.extra) y no cambiaban con una corrección del editor (S112). Ahora
-- `contactos` las calcula sola, solo para quien tiene algo corregido (extra.corregido):
--
--   * Sin corrección: null (la app deja la de la planilla).
--   * Con corrección: ficha_envio = RUT, dirección y teléfono con dato; tiene_email = correo con dato ('' es sin dato).
--   * authenticated las lee (la carga) y sigue sin leer rut, telefono, direccion, email ni extra.
--
-- Todo sintético.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba52:p1', 'sintetica_521', 'sintetica_521', 'import'),
  ('prueba52:p2', 'sintetica_522', 'sintetica_522', 'import'),
  ('prueba52:p3', 'sintetica_523', 'sintetica_523', 'import');
insert into public.contactos (persona_id, rut, telefono, direccion, email, extra) values
  ('prueba52:p1', 'FICTICIO-521', '+00 0 0000 0521', 'Calle Ficticia 521', 'ficticio521@example.com', '{}'),
  ('prueba52:p2', 'FICTICIO-522', '+00 0 0000 0522', 'Calle Ficticia 522', null, '{"corregido": ["telefono"]}'),
  ('prueba52:p3', null, '+00 0 0000 0523', '', 'ficticio523@example.com', '{"corregido": ["email"]}');

select is((select ficha_envio from public.contactos where persona_id = 'prueba52:p1'), null::boolean,
  'sin corrección, ficha_envio es null: manda la planilla');
select is((select tiene_email from public.contactos where persona_id = 'prueba52:p1'), null::boolean,
  'sin corrección, tiene_email es null');
select is((select ficha_envio from public.contactos where persona_id = 'prueba52:p2'), true,
  'corregida, con RUT, dirección y teléfono: ficha_envio');
select is((select tiene_email from public.contactos where persona_id = 'prueba52:p2'), false,
  'corregida y sin correo: tiene_email false');
select is((select ficha_envio from public.contactos where persona_id = 'prueba52:p3'), false,
  'sin RUT y con la dirección vacía: ficha_envio false');
select is((select tiene_email from public.contactos where persona_id = 'prueba52:p3'), true,
  'con correo: tiene_email');

update public.contactos set extra = extra || '{"corregido": ["email"]}' where persona_id = 'prueba52:p1';
select is((select tiene_email from public.contactos where persona_id = 'prueba52:p1'), true,
  'apenas hay una corrección, las banderas se calculan');
update public.contactos set extra = '{"corregido": []}' where persona_id = 'prueba52:p1';
select is((select tiene_email from public.contactos where persona_id = 'prueba52:p1'), null::boolean,
  'con corregido vacío, null otra vez');

select ok(has_column_privilege('authenticated', 'public.contactos', 'ficha_envio', 'SELECT')
       and has_column_privilege('authenticated', 'public.contactos', 'tiene_email', 'SELECT'),
  'la carga las lee');
select ok(not has_column_privilege('authenticated', 'public.contactos', 'rut', 'SELECT')
       and not has_column_privilege('authenticated', 'public.contactos', 'extra', 'SELECT'),
  'y sigue sin leer los datos de contacto');
select ok(not has_column_privilege('anon', 'public.contactos', 'ficha_envio', 'SELECT'), 'anon no las lee');

select * from finish();
rollback;
