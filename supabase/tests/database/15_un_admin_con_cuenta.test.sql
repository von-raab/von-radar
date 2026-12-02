-- H-seg 10 (cierre) · siempre queda al menos un admin CON CUENTA (migración admin_con_cuenta).
--
-- El trigger de S64 contaba filas con rol admin aunque no tuvieran cuenta (user_id null). Como cambiar el correo de
-- una fila la desvincula (completar_user_id pone user_id en null si el correo nuevo no tiene cuenta), quedaban rutas
-- por REST para dejar el Radar sin nadie que administre: el único admin se cambia el correo; con dos, uno le cambia
-- el correo al otro y después se baja el rol; o agrega un admin sin cuenta y se baja. Ahora el trigger mira el rol y
-- la cuenta: una fila admin sin cuenta no cuenta, y el UPDATE que deja al último admin con cuenta sin rol, sin
-- cuenta o borrado falla con VR001. Todo como authenticated con el JWT del admin, por la RLS, como por la Data API.
--
-- Todo sintético: baja los admins del seed solo dentro de esta transacción.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('a1000000-0000-4000-8000-000000000001', 'prueba10.admin.a@vonraab.com', 'authenticated', 'authenticated'),
  ('a1000000-0000-4000-8000-000000000002', 'prueba10.admin.b@vonraab.com', 'authenticated', 'authenticated'),
  ('a1000000-0000-4000-8000-000000000003', 'prueba10.equipo@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba10.admin.a@vonraab.com', 'admin'),
  ('prueba10.admin.b@vonraab.com', 'admin'),
  ('prueba10.equipo@vonraab.com', 'equipo');
-- solo quedan los admins de la prueba (los dos con cuenta)
update public.miembros set rol = 'equipo' where rol = 'admin' and email not like 'prueba10.admin.%';
select is((select count(*)::int from public.miembros where rol = 'admin' and user_id is not null), 2, 'dos admins con cuenta');

set local role authenticated;
select pruebas.claims('{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba10.admin.a@vonraab.com"}');

-- =======================================================================================
-- 1. Con dos admins: cambiarle el correo al otro lo desvincula; después ya no se puede bajar el que queda
-- =======================================================================================
select lives_ok(
  $$update public.miembros set email = 'prueba10.sin.cuenta@vonraab.com' where email = 'prueba10.admin.b@vonraab.com'$$,
  'admin A: puede cambiarle el correo a B (queda otro admin con cuenta: A)'
);
select is((select user_id from public.miembros where email = 'prueba10.sin.cuenta@vonraab.com'), null, 'B quedó sin cuenta');
select throws_ok(
  $$update public.miembros set rol = 'equipo' where email = 'prueba10.admin.a@vonraab.com'$$,
  'VR001', null::text, 'admin A: bajarse el rol falla, la fila admin de B no tiene cuenta'
);
select throws_ok(
  $$delete from public.miembros where email = 'prueba10.admin.a@vonraab.com'$$,
  'VR001', null::text, 'admin A: borrarse falla por lo mismo'
);

-- =======================================================================================
-- 2. El único admin con cuenta no se puede cambiar el correo a uno sin cuenta
-- =======================================================================================
select throws_ok(
  $$update public.miembros set email = 'prueba10.otro.correo@vonraab.com' where email = 'prueba10.admin.a@vonraab.com'$$,
  'VR001', null::text, 'admin A: cambiarse el correo a uno sin cuenta falla (se quedaría sin admin con cuenta)'
);
select is((select user_id::text from public.miembros where email = 'prueba10.admin.a@vonraab.com'),
  'a1000000-0000-4000-8000-000000000001', 'A sigue con su cuenta');

-- =======================================================================================
-- 3. Agregar un admin sin cuenta no sirve de respaldo
-- =======================================================================================
select lives_ok(
  $$insert into public.miembros (email, rol) values ('prueba10.admin.nuevo@vonraab.com', 'admin')$$,
  'admin A: agrega una fila admin para alguien que todavía no tiene cuenta (se puede)'
);
select throws_ok(
  $$update public.miembros set rol = 'equipo' where email = 'prueba10.admin.a@vonraab.com'$$,
  'VR001', null::text, 'admin A: bajarse el rol sigue fallando, la fila nueva no tiene cuenta'
);

-- =======================================================================================
-- 4. Lo que sí se puede
-- =======================================================================================
select lives_ok(
  $$update public.miembros set nombre = 'Admin A Ficticia' where email = 'prueba10.admin.a@vonraab.com'$$,
  'admin A: editar otra cosa de su fila se puede'
);
select lives_ok(
  $$update public.miembros set email = 'prueba10.admin.b@vonraab.com' where email = 'prueba10.sin.cuenta@vonraab.com'$$,
  'admin A: volver a ponerle a B su correo con cuenta se puede'
);
select is((select user_id::text from public.miembros where email = 'prueba10.admin.b@vonraab.com'),
  'a1000000-0000-4000-8000-000000000002', 'B recuperó su cuenta');
select lives_ok(
  $$update public.miembros set rol = 'equipo' where email = 'prueba10.admin.nuevo@vonraab.com'$$,
  'admin A: bajar o limpiar una fila admin sin cuenta se puede'
);
select lives_ok(
  $$delete from public.miembros where email = 'prueba10.admin.nuevo@vonraab.com'$$,
  'admin A: y borrarla también'
);
select lives_ok(
  $$update public.miembros set rol = 'equipo' where email = 'prueba10.admin.a@vonraab.com'$$,
  'admin A: con B de vuelta con cuenta, bajarse el rol se puede'
);
reset role;
select is((select count(*)::int from public.miembros where rol = 'admin' and user_id is not null), 1, 'siempre quedó un admin con cuenta');

select * from finish();
rollback;
