-- Acceso por identidad: qué puede leer y escribir cada una en cada tabla y en el bucket `fotos`.
--
--   anon                    → nada (ni siquiera ve las tablas: no tiene GRANT).
--   autenticado sin miembro → nada (ve 0 filas, no puede escribir). Sobre todo contactos y despachos.
--   equipo                  → lee todo menos la actividad; guarda su trabajo; no toca miembros ni la configuración.
--                             Contactos: lee y agrega (el alta). Ninguna pantalla los edita ni los borra, y un
--                             borrado en masa de lo que vino del formulario no se puede reimportar. Despachos: nada
--                             (S104: solo los lee un admin). Campañas: crea y edita, no borra (S104: solo admin).
--   admin                   → todo lo de equipo, más miembros, configuración, actividad, limpiar ediciones y
--                             corregir el usuario de una cuenta.
--   service_role            → el importador de S17: lee y escribe saltándose RLS.
--
-- Este archivo crea sus propios usuarios y filas (todo sintético) y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- =======================================================================================
-- Datos de la prueba (como postgres)
-- =======================================================================================
insert into auth.users (id, email, aud, role) values
  ('a0000000-0000-4000-8000-000000000001', 'prueba.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('a0000000-0000-4000-8000-000000000002', 'prueba.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('a0000000-0000-4000-8000-000000000003', 'prueba.sinacceso@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba.equipo@vonraab.com', 'equipo'),
  ('prueba.admin@vonraab.com', 'admin');

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba:importada', 'importada', 'importada', 'import'),
  ('prueba:manual', 'manual', 'manual', 'manual');
insert into public.cuentas (persona_id, red, usuario, usuario_norm) values
  ('prueba:importada', 'INSTA', 'importada', 'prueba-importada'),
  ('prueba:manual', 'INSTA', 'manual', 'prueba-manual');
insert into public.contactos (persona_id, email, telefono) values
  ('prueba:importada', 'importada@example.com', '+00 0 0000 0000');
insert into public.campanas (id, nombre, origen) values ('prueba:camp', 'Campaña de prueba', 'import');
insert into public.campana_creadores (campana_id, persona_id, piezas) values ('prueba:camp', 'prueba:importada', 2);
insert into public.piezas (persona_id, campana_id, link) values ('prueba:importada', 'prueba:camp', 'https://example.com/prueba/1');
insert into public.propuestas (owner, nombre) values ('a0000000-0000-4000-8000-000000000002', 'Propuesta de prueba');
-- S81: el equipo ve y edita las propuestas donde es responsable (la campaña de esta prueba es importada: esas las
-- ve todo el equipo). Quién ve qué, caso por caso: 16_responsables.test.sql.
insert into public.responsables (propuesta_id, user_id)
  select p.id, 'a0000000-0000-4000-8000-000000000001' from public.propuestas p where p.nombre = 'Propuesta de prueba';
insert into public.ediciones (persona_id, campo, valor, autor) values
  ('prueba:importada', 'nombre', '"Nombre editado"', 'a0000000-0000-4000-8000-000000000001');
insert into public.despachos (persona_id, producto) values ('prueba:importada', 'Producto de prueba');
-- Lo de una persona manual: al borrarla, su contacto se va en cascada y el despacho queda sin persona.
insert into public.contactos (persona_id, telefono) values ('prueba:manual', '+00 0 0000 0002');
insert into public.despachos (persona_id, producto) values ('prueba:manual', 'Despacho de la manual');
insert into public.actividad (user_id, tipo) values
  ('a0000000-0000-4000-8000-000000000001', 'ficha'),
  ('a0000000-0000-4000-8000-000000000002', 'sesion');
insert into storage.objects (bucket_id, name) values ('fotos', 'personas/prueba-fija.webp');

-- Cuántas filas hay en cada tabla, para comparar con lo que ve cada identidad.
create schema pruebas;
grant usage on schema pruebas to authenticated, service_role;
create table pruebas.esperado (tabla text primary key, n bigint not null);
grant select on pruebas.esperado to authenticated, service_role;
create procedure pruebas.recontar()
language plpgsql
as $$
declare t text;
begin
  delete from pruebas.esperado;
  foreach t in array array[
    'miembros', 'personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas',
    'propuestas', 'ediciones', 'despachos', 'config_equipo', 'actividad', 'campana_pasos'
  ] loop
    execute format('insert into pruebas.esperado select %L, count(*) from public.%I', t, t);
  end loop;
  -- S81: lo que ve un miembro equipo que no creó nada ni está a cargo de ninguna campaña: las importadas, lo que
  -- cuelga de ellas y las piezas sin campaña. De las propuestas, solo aquella donde es responsable (la de arriba).
  insert into pruebas.esperado values
    ('equipo:campanas', (select count(*) from public.campanas c where c.origen = 'import')),
    ('equipo:campana_creadores', (select count(*) from public.campana_creadores cc
       join public.campanas c on c.id = cc.campana_id where c.origen = 'import')),
    ('equipo:piezas', (select count(*) from public.piezas z where z.campana_id is null
       or exists (select 1 from public.campanas c where c.id = z.campana_id and c.origen = 'import'))),
    ('equipo:propuestas', 1);
end;
$$;
call pruebas.recontar();

-- Contactos y despachos: solo las políticas que la app usa (permisos mínimos).
select policies_are('public', 'contactos', array['contactos: miembros leen', 'contactos: miembros agregan'],
  'contactos: miembros leen y agregan; no hay políticas de editar ni de borrar');
select policies_are('public', 'despachos', array['despachos: solo admin lee'],
  'despachos: solo un admin lee (S104); los escribe el importador');

-- =======================================================================================
-- 1. anon: sin GRANT, no ve ni escribe nada
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';

select throws_ok(
  format('select 1 from public.%I', t), '42501', format('permission denied for table %s', t),
  'anon: no puede leer ' || t
)
from unnest(array[
  'miembros', 'personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas',
  'propuestas', 'ediciones', 'despachos', 'config_equipo', 'actividad', 'campana_pasos'
]) as t;

select throws_ok(sql, '42501', null::text, 'anon: no puede ' || que)
from (values
  ('dar de alta personas', $$insert into public.personas (id, usuario, usuario_norm, origen) values ('prueba:anon', 'anon', 'anon', 'manual')$$),
  ('agregar cuentas', $$insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('prueba:manual', 'TIK_TOK', 'anon', 'anon')$$),
  ('agregar contactos', $$insert into public.contactos (persona_id, email) values ('prueba:manual', 'anon@example.com')$$),
  ('crear campañas', $$insert into public.campanas (id, nombre) values ('prueba:anon', 'Anon')$$),
  ('sumar creadores a campañas', $$insert into public.campana_creadores (campana_id, persona_id) values ('prueba:camp', 'prueba:manual')$$),
  ('agregar piezas', $$insert into public.piezas (persona_id, link) values ('prueba:manual', 'https://example.com/anon')$$),
  ('crear propuestas', $$insert into public.propuestas (nombre) values ('Anon')$$),
  ('agregar ediciones', $$insert into public.ediciones (persona_id, campo, valor) values ('prueba:importada', 'nombre', '"Anon"')$$),
  ('agregar despachos', $$insert into public.despachos (producto) values ('Anon')$$),
  ('registrar actividad', $$insert into public.actividad (tipo) values ('sesion')$$),
  ('agregarse a miembros', $$insert into public.miembros (email, rol) values ('prueba.anon@vonraab.com', 'admin')$$),
  ('cambiar la configuración', $$update public.config_equipo set cfg = '{"x":1}'$$),
  ('borrar personas', $$delete from public.personas$$),
  ('borrar contactos', $$delete from public.contactos$$),
  ('borrar despachos', $$delete from public.despachos$$)
) as v(que, sql);

select throws_ok('select private.es_miembro()', '42501', null::text, 'anon: no puede llamar a los helpers de private');
select is_empty($$select 1 from storage.objects where bucket_id = 'fotos'$$, 'anon: no ve fotos');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('fotos', 'personas/anon.webp')$$,
  '42501', null::text, 'anon: no puede subir fotos'
);

reset role;

-- =======================================================================================
-- 2. Autenticado sin membresía: ve 0 filas y no escribe
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated","email":"prueba.sinacceso@vonraab.com"}';

select is(private.es_miembro(), false, 'sin membresía: es_miembro() es false');
select is(private.rol_actual(), null::text, 'sin membresía: rol_actual() es null');

select is_empty(format('select 1 from public.%I', t), 'sin membresía: no ve ' || t)
from unnest(array[
  'miembros', 'personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas',
  'propuestas', 'ediciones', 'despachos', 'config_equipo', 'actividad', 'campana_pasos'
]) as t;

select throws_ok(sql, '42501', null::text, 'sin membresía: no puede ' || que)
from (values
  ('dar de alta personas', $$insert into public.personas (id, usuario, usuario_norm, origen) values ('prueba:sin', 'sin', 'sin', 'manual')$$),
  ('agregar cuentas', $$insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('prueba:manual', 'TIK_TOK', 'sin', 'sin')$$),
  ('agregar contactos', $$insert into public.contactos (persona_id, email) values ('prueba:manual', 'sin@example.com')$$),
  ('crear campañas', $$insert into public.campanas (id, nombre) values ('prueba:sin', 'Sin')$$),
  ('sumar creadores a campañas', $$insert into public.campana_creadores (campana_id, persona_id) values ('prueba:camp', 'prueba:manual')$$),
  ('agregar piezas', $$insert into public.piezas (persona_id, link) values ('prueba:manual', 'https://example.com/sin')$$),
  ('crear propuestas', $$insert into public.propuestas (nombre) values ('Sin')$$),
  ('agregar ediciones', $$insert into public.ediciones (persona_id, campo, valor) values ('prueba:importada', 'nombre', '"Sin"')$$),
  ('agregar despachos', $$insert into public.despachos (producto) values ('Sin')$$),
  ('registrar actividad', $$insert into public.actividad (tipo) values ('sesion')$$),
  ('agregarse a miembros como admin', $$insert into public.miembros (email, rol) values ('prueba.sinacceso@vonraab.com', 'admin')$$)
) as v(que, sql);

select is_empty(sql, 'sin membresía: no puede ' || que)
from (values
  ('editar personas', $$update public.personas set personalidad = '["x"]' where id = 'prueba:importada' returning 1$$),
  ('editar la audiencia manual', $$update public.cuentas set audiencia_manual = '{"x":1}' where persona_id = 'prueba:importada' returning 1$$),
  ('editar contactos', $$update public.contactos set telefono = 'x' where persona_id = 'prueba:importada' returning 1$$),
  ('editar campañas', $$update public.campanas set nombre = 'x' where id = 'prueba:camp' returning 1$$),
  ('editar creadores de campañas', $$update public.campana_creadores set piezas = 9 where campana_id = 'prueba:camp' returning 1$$),
  ('editar piezas', $$update public.piezas set likes = 1 where link = 'https://example.com/prueba/1' returning 1$$),
  ('editar propuestas', $$update public.propuestas set estado = 'enviada' where nombre = 'Propuesta de prueba' returning 1$$),
  ('editar despachos', $$update public.despachos set producto = 'x' where producto = 'Producto de prueba' returning 1$$),
  ('cambiar la configuración', $$update public.config_equipo set cfg = '{"x":1}' returning 1$$),
  ('cambiar roles en miembros', $$update public.miembros set rol = 'admin' where email = 'prueba.equipo@vonraab.com' returning 1$$),
  ('borrar personas manuales', $$delete from public.personas where id = 'prueba:manual' returning 1$$),
  ('borrar cuentas', $$delete from public.cuentas returning 1$$),
  ('borrar contactos', $$delete from public.contactos returning 1$$),
  ('borrar campañas', $$delete from public.campanas returning 1$$),
  ('borrar creadores de campañas', $$delete from public.campana_creadores returning 1$$),
  ('borrar piezas', $$delete from public.piezas returning 1$$),
  ('borrar propuestas', $$delete from public.propuestas returning 1$$),
  ('borrar ediciones', $$delete from public.ediciones returning 1$$),
  ('borrar despachos', $$delete from public.despachos returning 1$$),
  ('borrar miembros', $$delete from public.miembros returning 1$$)
) as v(que, sql);

select is_empty($$select 1 from storage.objects where bucket_id = 'fotos'$$, 'sin membresía: no ve fotos');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('fotos', 'personas/sin.webp')$$,
  '42501', null::text, 'sin membresía: no puede subir fotos'
);
select is_empty(
  $$update storage.objects set metadata = '{}' where bucket_id = 'fotos' returning 1$$,
  'sin membresía: no puede reemplazar fotos'
);

reset role;

-- =======================================================================================
-- 3. equipo: lee todo (menos actividad), guarda su trabajo, no administra
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.equipo@vonraab.com"}';

select is(private.es_miembro(), true, 'equipo: es_miembro() es true');
select is(private.rol_actual(), 'equipo', 'equipo: rol_actual() es equipo');

select results_eq(
  format('select count(*) from public.%I', t),
  format('select n from pruebas.esperado where tabla = %L',
    case when t in ('campanas', 'campana_creadores', 'piezas', 'propuestas') then 'equipo:' || t else t end),
  'equipo: ve ' || case when t in ('campanas', 'campana_creadores', 'piezas', 'propuestas')
    then 'lo que le toca de ' || t || ' (S81: las importadas y lo que tiene a cargo)' else 'todas las filas de ' || t end
)
from unnest(array[
  'personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas',
  'propuestas', 'ediciones', 'config_equipo'
]) as t;

select is_empty('select 1 from public.actividad', 'equipo: no lee la actividad (ni la propia)');
select is_empty('select id from public.despachos', 'equipo: no lee despachos (S104, SB-05: solo un admin)');
select results_eq(
  'select email from public.miembros',
  $$values ('prueba.equipo@vonraab.com'::text)$$,
  'equipo: en miembros ve solo su propia fila'
);

-- Guardar trabajo
select lives_ok(sql, 'equipo: puede ' || que)
from (values
  ('dar de alta una persona manual', $$insert into public.personas (id, usuario, usuario_norm, origen) values ('prueba:alta', 'alta', 'alta', 'manual')$$),
  ('agregar una cuenta a su alta manual', $$insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('prueba:alta', 'TIK_TOK', 'alta', 'prueba-alta')$$),
  ('agregar una red a una persona importada (S35)', $$insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('prueba:importada', 'TIK_TOK', 'otra', 'prueba-otra')$$),
  ('agregar contactos', $$insert into public.contactos (persona_id, email) values ('prueba:alta', 'alta@example.com')$$),
  ('crear campañas', $$insert into public.campanas (id, nombre) values ('prueba:camp2', 'Campaña del equipo')$$),
  ('sumar creadores a una campaña', $$insert into public.campana_creadores (campana_id, persona_id, piezas) values ('prueba:camp2', 'prueba:alta', 1)$$),
  ('agregar piezas', $$insert into public.piezas (persona_id, campana_id, link) values ('prueba:alta', 'prueba:camp2', 'https://example.com/prueba/2')$$),
  ('crear propuestas', $$insert into public.propuestas (nombre) values ('Propuesta del equipo')$$),
  ('agregar ediciones', $$insert into public.ediciones (persona_id, campo, valor) values ('prueba:importada', 'nicho', '"moda"')$$),
  ('registrar su actividad', $$insert into public.actividad (tipo) values ('ficha')$$)
) as v(que, sql);

select is(
  (select owner from public.propuestas where nombre = 'Propuesta del equipo'),
  'a0000000-0000-4000-8000-000000000001'::uuid,
  'equipo: la propuesta nueva queda a su nombre'
);
select is(
  (select autor from public.ediciones where campo = 'nicho' and persona_id = 'prueba:importada'),
  'a0000000-0000-4000-8000-000000000001'::uuid,
  'equipo: la edición queda firmada por quien la hizo'
);

select isnt_empty(sql, 'equipo: puede ' || que)
from (values
  ('editar la personalidad', $$update public.personas set personalidad = '["cercana"]' where id = 'prueba:importada' returning 1$$),
  ('poner la foto', $$update public.personas set foto = 'personas/prueba-importada.webp' where id = 'prueba:importada' returning 1$$),
  ('editar la audiencia manual', $$update public.cuentas set audiencia_manual = '{"muj":"60"}' where persona_id = 'prueba:importada' returning 1$$),
  ('editar el link de una red (S35)', $$update public.cuentas set link = 'https://example.com/prueba/otra2' where persona_id = 'prueba:importada' and red = 'TIK_TOK' returning 1$$),
  ('editar campañas', $$update public.campanas set nombre = 'Campaña renombrada' where id = 'prueba:camp' returning 1$$),
  ('editar creadores de campañas', $$update public.campana_creadores set piezas = 3 where campana_id = 'prueba:camp' returning 1$$),
  ('editar piezas', $$update public.piezas set likes = 10 where link = 'https://example.com/prueba/1' returning 1$$),
  ('editar propuestas de otros donde es responsable (S81)', $$update public.propuestas set estado = 'enviada' where nombre = 'Propuesta de prueba' returning 1$$)
) as v(que, sql);

-- Concurrencia (S19): cada cambio sube la versión; guardar con una versión vieja no pisa.
select is(
  (select version from public.propuestas where nombre = 'Propuesta de prueba'), 2,
  'equipo: editar una propuesta sube su versión'
);
select is_empty(
  $$update public.propuestas set estado = 'aprobada' where nombre = 'Propuesta de prueba' and version = 1 returning 1$$,
  'equipo: guardar con una versión vieja afecta 0 filas (conflicto)'
);
select results_eq(
  $$update public.propuestas set estado = 'aprobada' where nombre = 'Propuesta de prueba' and version = 2 returning version$$,
  array[3],
  'equipo: guardar con la versión leída funciona y devuelve la nueva'
);
select results_eq(
  $$update public.propuestas set estado = 'aprobada' where nombre = 'Propuesta de prueba' returning version$$,
  array[3],
  'equipo: guardar sin cambios no sube la versión'
);

-- Lo que no puede hacer
select throws_ok(sql, '42501', null::text, 'equipo: no puede ' || que)
from (values
  ('dar de alta una persona como importada', $$insert into public.personas (id, usuario, usuario_norm, origen) values ('prueba:falsa', 'falsa', 'falsa', 'import')$$),
  ('crear propuestas a nombre de otro', $$insert into public.propuestas (owner, nombre) values ('a0000000-0000-4000-8000-000000000002', 'Ajena')$$),
  ('firmar ediciones como otro', $$insert into public.ediciones (persona_id, campo, valor, autor) values ('prueba:importada', 'nombre', '"x"', 'a0000000-0000-4000-8000-000000000002')$$),
  ('registrar actividad de otro', $$insert into public.actividad (user_id, tipo) values ('a0000000-0000-4000-8000-000000000002', 'sesion')$$),
  ('agregar miembros', $$insert into public.miembros (email, rol) values ('prueba.nueva@vonraab.com', 'equipo')$$),
  ('cambiar columnas del importador en personas', $$update public.personas set seg = 1 where id = 'prueba:importada'$$),
  ('cambiar el origen de una persona', $$update public.personas set origen = 'manual' where id = 'prueba:importada'$$),
  ('cambiar la audiencia del importador', $$update public.cuentas set audiencia = '{}' where persona_id = 'prueba:importada'$$),
  ('cambiar los seguidores de una cuenta', $$update public.cuentas set seg = 1 where persona_id = 'prueba:importada'$$),
  ('corregir el usuario de una red (solo admin)', $$update public.cuentas set usuario = 'otra2' where persona_id = 'prueba:importada' and red = 'TIK_TOK'$$),
  ('agregar una red con seguidores a una persona importada', $$insert into public.cuentas (persona_id, red, usuario, seg) values ('prueba:importada', 'YOUTUBE', 'inventada', 99999)$$),
  ('reasignar el dueño de una propuesta', $$update public.propuestas set owner = null$$),
  ('fijar la versión a mano', $$update public.propuestas set version = 99$$),
  ('reescribir ediciones', $$update public.ediciones set valor = '"x"'$$),
  ('vincularse a mano en miembros', $$update public.miembros set user_id = 'a0000000-0000-4000-8000-000000000002'$$),
  ('crear otra configuración', $$insert into public.config_equipo (id) values (true)$$),
  ('agregar despachos (llegan del importador)', $$insert into public.despachos (persona_id, producto) values ('prueba:alta', 'Despacho del equipo')$$)
) as v(que, sql);

select is_empty(sql, 'equipo: no puede ' || que)
from (values
  ('cambiar la configuración del equipo', $$update public.config_equipo set cfg = '{"x":1}' returning 1$$),
  ('darse rol de admin', $$update public.miembros set rol = 'admin' where email = 'prueba.equipo@vonraab.com' returning 1$$),
  ('borrarse de miembros', $$delete from public.miembros returning 1$$),
  ('borrar personas importadas', $$delete from public.personas where id = 'prueba:importada' returning 1$$),
  ('borrar cuentas de personas importadas', $$delete from public.cuentas where persona_id = 'prueba:importada' returning 1$$),
  ('borrar el historial de ediciones', $$delete from public.ediciones returning 1$$),
  ('editar contactos', $$update public.contactos set telefono = '+00 0 0000 0001' where persona_id = 'prueba:importada' returning 1$$),
  ('editar despachos', $$update public.despachos set producto = 'Producto cambiado' where producto = 'Producto de prueba' returning 1$$),
  ('borrar contactos (ni el de su alta)', $$delete from public.contactos where persona_id = 'prueba:alta' returning 1$$),
  ('borrar contactos en masa', $$delete from public.contactos returning 1$$),
  ('borrar despachos en masa', $$delete from public.despachos returning 1$$),
  ('borrar campañas, ni la que creó (S104, SB-01: solo admin)', $$delete from public.campanas where id = 'prueba:camp2' returning 1$$)
) as v(que, sql);
select results_eq(
  'select count(*) from public.contactos',
  $$select (select n from pruebas.esperado where tabla = 'contactos') + 1$$,
  'equipo: los contactos siguen todos (más el contacto de su alta)'
);
select is(
  (select telefono from public.contactos where persona_id = 'prueba:importada'), '+00 0 0000 0000',
  'equipo: el teléfono sigue como estaba'
);

select isnt_empty(sql, 'equipo: puede ' || que)
from (values
  ('borrar una cuenta de su alta manual', $$delete from public.cuentas where persona_id = 'prueba:alta' returning 1$$),
  ('sacar creadores de una campaña', $$delete from public.campana_creadores where campana_id = 'prueba:camp2' returning 1$$),
  ('borrar piezas', $$delete from public.piezas where link = 'https://example.com/prueba/2' returning 1$$),
  ('borrar propuestas', $$delete from public.propuestas where nombre = 'Propuesta del equipo' returning 1$$),
  ('borrar una persona manual', $$delete from public.personas where id = 'prueba:alta' returning 1$$),
  ('borrar otra persona manual, con contacto y despacho', $$delete from public.personas where id = 'prueba:manual' returning 1$$)
) as v(que, sql);

-- Las FK no pasan por los permisos de quien borra: el contacto se va en cascada y el despacho queda sin persona.
select is_empty(
  $$select 1 from public.contactos where persona_id in ('prueba:alta', 'prueba:manual')$$,
  'equipo: al borrar una persona manual, su contacto se borra en cascada'
);

-- Fotos: ve, sube y reemplaza (upsert = INSERT + SELECT + UPDATE), solo en personas/.
select isnt_empty($$select 1 from storage.objects where bucket_id = 'fotos'$$, 'equipo: ve las fotos');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('fotos', 'personas/prueba-importada.webp')$$,
  'equipo: puede subir una foto a personas/'
);
select isnt_empty(
  $$update storage.objects set metadata = '{"mimetype":"image/webp"}' where bucket_id = 'fotos' and name = 'personas/prueba-importada.webp' returning 1$$,
  'equipo: puede reemplazar una foto (upsert)'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('fotos', 'otra-carpeta/prueba.webp')$$,
  '42501', null::text, 'equipo: no puede subir fuera de personas/'
);

reset role;
-- Lo que el equipo ya no ve (S104), mirado como postgres.
select results_eq(
  $$select persona_id from public.despachos where producto = 'Despacho de la manual'$$,
  array[null::text],
  'equipo: al borrar una persona manual, su despacho queda con persona_id en null'
);
select results_eq(
  'select count(*) from public.despachos',
  $$select n from pruebas.esperado where tabla = 'despachos'$$,
  'equipo: los despachos siguen todos'
);

-- =======================================================================================
-- 4. admin: lo de equipo, más miembros, configuración, actividad y limpiar ediciones
-- =======================================================================================
call pruebas.recontar();
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.admin@vonraab.com"}';

select is(private.rol_actual(), 'admin', 'admin: rol_actual() es admin');

select results_eq(
  format('select count(*) from public.%I', t),
  format('select n from pruebas.esperado where tabla = %L', t),
  'admin: ve todas las filas de ' || t
)
from unnest(array[
  'miembros', 'personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas',
  'propuestas', 'ediciones', 'despachos', 'config_equipo', 'actividad', 'campana_pasos'
]) as t;

select isnt_empty(
  $$update public.config_equipo set cfg = '{"costo_creador":1}' returning 1$$,
  'admin: puede cambiar la configuración del equipo'
);
select is(
  (select updated_by from public.config_equipo), 'a0000000-0000-4000-8000-000000000002'::uuid,
  'admin: la configuración queda firmada por quien la guardó'
);

select lives_ok(
  $$insert into public.miembros (email, rol) values ('prueba.nueva@vonraab.com', 'equipo')$$,
  'admin: puede agregar miembros'
);
select isnt_empty(
  $$update public.miembros set rol = 'admin' where email = 'prueba.nueva@vonraab.com' returning 1$$,
  'admin: puede cambiar roles'
);
select isnt_empty(
  $$delete from public.miembros where email = 'prueba.nueva@vonraab.com' returning 1$$,
  'admin: puede quitar miembros'
);
select isnt_empty(
  $$delete from public.ediciones where persona_id = 'prueba:importada' returning 1$$,
  'admin: puede limpiar el historial de ediciones'
);
select isnt_empty(
  $$update public.cuentas set usuario = 'otra2' where persona_id = 'prueba:importada' and red = 'TIK_TOK' returning 1$$,
  'admin: puede corregir el usuario de una red'
);
select lives_ok(
  $$insert into public.actividad (tipo) values ('sesion')$$,
  'admin: registra su propia actividad'
);

select throws_ok(sql, '42501', null::text, 'admin: tampoco puede ' || que)
from (values
  ('fijar user_id a mano en miembros', $$insert into public.miembros (email, rol, user_id) values ('prueba.otra@vonraab.com', 'equipo', 'a0000000-0000-4000-8000-000000000003')$$),
  ('crear otra fila de configuración', $$insert into public.config_equipo (id) values (true)$$),
  ('borrar la configuración', $$delete from public.config_equipo$$),
  ('reescribir la actividad', $$update public.actividad set tipo = 'x'$$)
) as v(que, sql);

reset role;

-- =======================================================================================
-- 5. Quitar a alguien de miembros le corta el acceso al instante (sin esperar al JWT)
-- =======================================================================================
delete from public.miembros where email = 'prueba.equipo@vonraab.com';
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.equipo@vonraab.com"}';

select is_empty(format('select 1 from public.%I', t), 'ex miembro: ya no ve ' || t)
from unnest(array['personas', 'contactos', 'despachos']) as t;
select is_empty($$select 1 from storage.objects where bucket_id = 'fotos'$$, 'ex miembro: ya no ve fotos');

reset role;

-- =======================================================================================
-- 6. service_role (importador de S17): salta RLS; la versión igual se mueve sola
-- =======================================================================================
call pruebas.recontar();
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';

select results_eq(
  'select count(*) from public.contactos',
  $$select n from pruebas.esperado where tabla = 'contactos'$$,
  'service_role: lee todos los contactos'
);
select lives_ok(
  $$insert into public.personas (id, usuario, usuario_norm) values ('prueba:importada2', 'importada2', 'importada2')$$,
  'service_role: da de alta personas importadas'
);
select results_eq(
  $$update public.personas set seg = 12345 where id = 'prueba:importada' returning version$$,
  array[(select version + 1 from public.personas where id = 'prueba:importada')],
  'service_role: actualiza personas y la versión sube sola'
);

reset role;

select * from finish();
rollback;
