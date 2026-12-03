-- Revisión del 2026-12-02 · Lo corregido de contacto pasa de `ediciones` a `contactos` antes de la v5
-- (migración contactos_corregidos_a_contactos, private.mover_contactos_de_ediciones).
--
--   * Por persona y campo, la última corrección: rut, telefono, email y direccion a su columna; el resto a `extra`.
--   * Un "volver a la base" (valor null) como última no cambia nada.
--   * El campo queda en extra.corregido; lo demás de `extra` se conserva.
--   * Sin fila en `contactos`, se crea.
--   * Las filas sensibles salen de `ediciones`; las demás (nicho) se quedan.
--   * Con una foto vieja se detiene sin cambiar nada.
--
-- El check de S112 ya está aplicado: esta prueba lo quita dentro de su transacción para poder sembrar las filas de
-- antes de la v5. Todo sintético.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

alter table public.ediciones drop constraint ediciones_sin_contacto;
alter table public.ediciones disable trigger user;   -- firmas e historial: no son lo que se prueba

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba50:p1', 'sintetica_501', 'sintetica_501', 'import'),
  ('prueba50:p2', 'sintetica_502', 'sintetica_502', 'import');
insert into public.contactos (persona_id, rut, telefono, direccion, email, extra) values
  ('prueba50:p1', 'FICTICIO-501', '+00 0 0000 0501', 'Calle Ficticia 501', 'ficticio501@example.com',
   '{"nota_equipo": "de la planilla", "corregido": ["email"]}');

insert into public.ediciones (persona_id, campo, valor) values
  ('prueba50:p1', 'telefono', '"+00 0 0000 0001"'),
  ('prueba50:p1', 'telefono', '"+00 0 0000 0002"'),   -- la última gana
  ('prueba50:p1', 'rut', '"FICTICIO-NUEVO"'),
  ('prueba50:p1', 'rut', null),                       -- la última es "volver a la base": queda el de contactos
  ('prueba50:p1', 'depto', '"Depto ficticio 5"'),
  ('prueba50:p1', 'nicho', '"Cocina"'),
  ('prueba50:p2', 'email', '"ficticio502@example.com"');

select is(private.mover_contactos_de_ediciones(), 3, 'mueve 3 campos: teléfono y depto de p1, correo de p2');

select is((select telefono from public.contactos where persona_id = 'prueba50:p1'), '+00 0 0000 0002',
  'el teléfono queda con la última corrección');
select is((select rut from public.contactos where persona_id = 'prueba50:p1'), 'FICTICIO-501',
  'un "volver a la base" como última deja el RUT de contactos');
select is((select direccion from public.contactos where persona_id = 'prueba50:p1'), 'Calle Ficticia 501',
  'lo que no se corrigió no cambia');
select is((select extra ->> 'depto' from public.contactos where persona_id = 'prueba50:p1'), 'Depto ficticio 5',
  'depto va a extra, con la misma clave');
select is((select extra ->> 'nota_equipo' from public.contactos where persona_id = 'prueba50:p1'), 'de la planilla',
  'lo demás de extra se conserva');
select is((select extra -> 'corregido' from public.contactos where persona_id = 'prueba50:p1'),
  '["email", "depto", "telefono"]'::jsonb, 'extra.corregido suma los campos movidos, sin repetir');
select is((select email from public.contactos where persona_id = 'prueba50:p2'), 'ficticio502@example.com',
  'sin fila en contactos, se crea con lo corregido');
select is((select count(*)::int from public.ediciones where persona_id like 'prueba50:%' and private.campo_sensible(campo)),
  0, 'no quedan campos sensibles en ediciones');
select is((select count(*)::int from public.ediciones where persona_id like 'prueba50:%' and campo = 'nicho'),
  1, 'lo que no es de contacto se queda en ediciones');
select is(private.mover_contactos_de_ediciones(), 0, 'una segunda vuelta no mueve nada');

insert into public.ediciones (persona_id, campo, valor) values ('prueba50:p2', 'foto', '"data:image/png;base64,AAAA"'),
  ('prueba50:p2', 'telefono', '"+00 0 0000 0503"');
select throws_ok('select private.mover_contactos_de_ediciones()', 'P0001', null::text,
  'con una foto vieja se detiene');
select is((select telefono from public.contactos where persona_id = 'prueba50:p2'), null::text,
  'y no cambió nada');

select ok(not has_function_privilege('authenticated', 'private.mover_contactos_de_ediciones()', 'EXECUTE'),
  'nadie de la API la llama');

select * from finish();
rollback;
