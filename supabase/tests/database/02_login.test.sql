-- Login: el hook "before user created" solo deja crear cuentas cuyo correo esté en `miembros`
-- (desde S18 no mira el dominio), y `miembros.user_id` queda vinculado sin importar el orden.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into public.miembros (email, rol) values ('prueba.login@vonraab.com', 'equipo');

-- ---------------------------------------------------------------------------------------
-- Lo que necesita Supabase Auth (rol supabase_auth_admin) para correr el hook. Que de verdad lo
-- corre al registrarse lo prueba scripts/supabase-acceso-api.mjs contra la API de Auth.
-- ---------------------------------------------------------------------------------------
select ok(has_schema_privilege('supabase_auth_admin', 'private', 'USAGE'), 'Auth puede usar el esquema private');
select ok(has_table_privilege('supabase_auth_admin', 'public.miembros', 'SELECT'), 'Auth puede leer miembros');
select ok(not has_table_privilege('supabase_auth_admin', 'public.miembros', 'INSERT, UPDATE, DELETE'),
  'Auth no puede escribir miembros directamente');
select policy_roles_are('public', 'miembros', 'miembros: Auth los lee para el hook de registro',
  array['supabase_auth_admin'], 'la política que deja a Auth leer miembros es solo para Auth');

-- ---------------------------------------------------------------------------------------
-- La lógica del hook
-- ---------------------------------------------------------------------------------------

select is(
  private.antes_de_crear_usuario('{"user":{"email":"prueba.login@vonraab.com"}}'),
  '{}'::jsonb,
  'hook: deja pasar a un miembro'
);
select is(
  private.antes_de_crear_usuario('{"user":{"email":" Prueba.Login@VonRaab.com "}}'),
  '{}'::jsonb,
  'hook: no le importan mayúsculas ni espacios'
);
select is(
  private.antes_de_crear_usuario('{"user":{"email":"prueba.otro@vonraab.com"}}') #>> '{error,http_code}',
  '403',
  'hook: rechaza un @vonraab.com que no está en miembros'
);
select is(
  private.antes_de_crear_usuario('{"user":{"email":"alguien@example.com"}}') #>> '{error,http_code}',
  '403',
  'hook: rechaza un correo de otro dominio que no está en miembros'
);
select is(
  private.antes_de_crear_usuario('{"user":{"email":"prueba.login@vonraab.com.example.com"}}') #>> '{error,http_code}',
  '403',
  'hook: rechaza un correo parecido al de un miembro (otro dominio)'
);
select is(
  private.antes_de_crear_usuario('{"user":{"email":"prueba.login@notvonraab.com"}}') #>> '{error,http_code}',
  '403',
  'hook: rechaza un correo parecido al de un miembro (otro dominio, mismo final)'
);
select is(
  private.antes_de_crear_usuario('{"user":{"email":"","phone":"+0000000000"}}') #>> '{error,http_code}',
  '403',
  'hook: rechaza un registro sin correo (teléfono, anónimo)'
);
select isnt(
  private.antes_de_crear_usuario('{"user":{"email":"alguien@example.com"}}') #>> '{error,message}',
  null,
  'hook: el rechazo trae un mensaje para la persona'
);

-- S18: el hook ya no exige @vonraab.com, solo mira `miembros`. La tabla sí mantiene su CHECK de
-- dominio (abajo); para ver que el hook no depende de él, acá se quita dentro de esta transacción,
-- que termina en rollback.
alter table public.miembros drop constraint miembros_email_vonraab;
insert into public.miembros (email, rol) values ('externa.prueba@example.com', 'equipo');
select is(
  private.antes_de_crear_usuario('{"user":{"email":"externa.prueba@example.com"}}'),
  '{}'::jsonb,
  'hook: deja pasar a un miembro de otro dominio (el hook ya no mira el dominio)'
);
delete from public.miembros where email = 'externa.prueba@example.com';
alter table public.miembros add constraint miembros_email_vonraab
  check (email = lower(email) and email ~ '^[^@[:space:]]+@vonraab\.com$');

-- Nadie más puede llamarlo.
set local role authenticated;
select pruebas.claims('{"sub":"b0000000-0000-4000-8000-000000000009","role":"authenticated"}');
select throws_ok(
  $$select private.antes_de_crear_usuario('{"user":{"email":"prueba.login@vonraab.com"}}')$$,
  '42501', null::text,
  'hook: authenticated no lo puede llamar'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- miembros: solo correos @vonraab.com, guardados en minúsculas
-- ---------------------------------------------------------------------------------------
select throws_ok(
  $$insert into public.miembros (email, rol) values ('alguien@example.com', 'equipo')$$,
  '23514', null::text,
  'miembros: no admite correos de otro dominio'
);
select throws_ok(
  $$insert into public.miembros (email, rol) values ('prueba.rol@vonraab.com', 'jefe')$$,
  '23514', null::text,
  'miembros: el rol es equipo o admin'
);
insert into public.miembros (email, rol) values (' Prueba.Mayus@VonRaab.COM ', 'equipo');
select ok(
  exists (select 1 from public.miembros where email = 'prueba.mayus@vonraab.com'),
  'miembros: el correo se guarda limpio y en minúsculas'
);

-- ---------------------------------------------------------------------------------------
-- Vincular miembros.user_id
-- ---------------------------------------------------------------------------------------
-- a) Primero el miembro, después la persona entra.
insert into auth.users (id, email, aud, role)
values ('b0000000-0000-4000-8000-000000000001', 'prueba.login@vonraab.com', 'authenticated', 'authenticated');
select is(
  (select user_id from public.miembros where email = 'prueba.login@vonraab.com'),
  'b0000000-0000-4000-8000-000000000001'::uuid,
  'vincular: al entrar por primera vez, su fila de miembros queda con su user_id'
);

-- b) La persona ya tenía usuario y un admin la agrega (o la vuelve a agregar).
insert into auth.users (id, email, aud, role)
values ('b0000000-0000-4000-8000-000000000002', 'prueba.previa@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba.previa@vonraab.com', 'equipo');
select is(
  (select user_id from public.miembros where email = 'prueba.previa@vonraab.com'),
  'b0000000-0000-4000-8000-000000000002'::uuid,
  'vincular: al agregar a alguien que ya tiene usuario, queda vinculado'
);

-- c) Si un admin corrige el correo, el vínculo sigue al correo nuevo.
select throws_ok(
  $$update public.miembros set email = 'prueba.previa@example.com' where email = 'prueba.previa@vonraab.com'$$,
  '23514', null::text,
  'miembros: tampoco se puede cambiar a un correo de otro dominio'
);
update public.miembros set email = 'prueba.mayus2@vonraab.com' where email = 'prueba.previa@vonraab.com';
select is(
  (select user_id from public.miembros where email = 'prueba.mayus2@vonraab.com'),
  null::uuid,
  'vincular: al cambiar el correo a uno sin usuario, el vínculo se suelta'
);

-- d) Borrar el usuario deja la fila de miembros sin vínculo (no la borra).
delete from auth.users where id = 'b0000000-0000-4000-8000-000000000001';
select is(
  (select user_id from public.miembros where email = 'prueba.login@vonraab.com'),
  null::uuid,
  'vincular: si se borra el usuario, la fila de miembros queda sin user_id'
);

select * from finish();
rollback;
