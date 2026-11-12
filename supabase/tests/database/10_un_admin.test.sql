-- S64 · H-seg 10: siempre queda al menos un admin (migración siempre_un_admin).
--
-- La regla vivía solo en la Edge Function admin-usuarios. Ahora un trigger BEFORE UPDATE OR DELETE en miembros
-- falla (SQLSTATE VR001) si el cambio deja la tabla sin ningún admin: bajar de rol o borrar al último, también en
-- un solo UPDATE que baja a varios y entre dos admins que se bajan a la vez (el trigger toma un candado).
--
-- Todo sintético: crea sus admins y baja los del seed solo dentro de esta transacción. Desde el cierre de H-seg 10
-- (migración admin_con_cuenta) solo cuenta un admin con cuenta: por eso los de la prueba tienen la suya.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('a6400000-0000-4000-8000-000000000001', 'prueba64.admin.a@vonraab.com', 'authenticated', 'authenticated'),
  ('a6400000-0000-4000-8000-000000000002', 'prueba64.admin.b@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba64.admin.a@vonraab.com', 'admin'),
  ('prueba64.admin.b@vonraab.com', 'admin'),
  ('prueba64.equipo@vonraab.com', 'equipo');

select has_trigger('public', 'miembros', 'miembros_siempre_un_admin', 'miembros tiene el trigger "siempre un admin"');
select ok(not has_function_privilege('authenticated', 'private.siempre_un_admin()', 'EXECUTE')
          and not has_function_privilege('anon', 'private.siempre_un_admin()', 'EXECUTE'),
  'el trigger no se puede llamar desde la API');

-- Solo quedan los dos admins de la prueba.
select lives_ok(
  $$update public.miembros set rol = 'equipo' where rol = 'admin' and email not like 'prueba64.admin.%'$$,
  'bajar admins mientras quede otro: se puede'
);
select is((select count(*)::int from public.miembros where rol = 'admin'), 2, 'quedan los dos admins de la prueba');

select throws_ok(
  $$update public.miembros set rol = 'equipo' where email in ('prueba64.admin.a@vonraab.com', 'prueba64.admin.b@vonraab.com')$$,
  'VR001', null::text, 'un UPDATE que baja a los dos últimos admins falla'
);
select throws_ok(
  $$delete from public.miembros where rol = 'admin'$$,
  'VR001', null::text, 'borrar a todos los admins falla'
);
select lives_ok(
  $$update public.miembros set rol = 'equipo' where email = 'prueba64.admin.a@vonraab.com'$$,
  'bajar a uno de los dos: se puede'
);
select throws_ok(
  $$update public.miembros set rol = 'equipo' where email = 'prueba64.admin.b@vonraab.com'$$,
  'VR001', null::text, 'bajar al último admin falla'
);
select throws_ok(
  $$delete from public.miembros where email = 'prueba64.admin.b@vonraab.com'$$,
  'VR001', null::text, 'borrar al último admin falla'
);
select lives_ok(
  $$update public.miembros set nombre = 'Admin Ficticia' where email = 'prueba64.admin.b@vonraab.com'$$,
  'editar otra cosa del último admin: se puede'
);
select lives_ok(
  $$delete from public.miembros where email = 'prueba64.equipo@vonraab.com'$$,
  'borrar a alguien del equipo: se puede'
);
select lives_ok(
  $$update public.miembros set rol = 'admin' where email = 'prueba64.admin.a@vonraab.com'$$,
  'subir a alguien a admin: se puede'
);
select lives_ok(
  $$delete from public.miembros where email = 'prueba64.admin.b@vonraab.com'$$,
  'con otro admin, borrar a uno: se puede'
);
select is((select count(*)::int from public.miembros where rol = 'admin'), 1, 'siempre quedó al menos uno');

select * from finish();
rollback;
