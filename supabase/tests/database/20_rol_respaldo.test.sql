-- Respaldo con rol propio (docs/operacion.md, "Un rol propio para el respaldo").
--
-- El secreto SUPABASE_DB_URL del respaldo semanal deja de ser la URI de postgres (control total) y pasa a ser la de
-- un rol `respaldo` que solo lee. Acá se crea un rol con los MISMOS atributos y el MISMO grant que el procedimiento
-- (nologin para que no lleve contraseña; dentro de la transacción, que se deshace al final) y se prueba:
--   * que puede leer todo lo que vuelca scripts/respaldo.sh (public, private y auth) con row_security = off, que es
--     como lee pg_dump: sin BYPASSRLS, pg_dump falla en cada tabla con RLS;
--   * que no puede escribir, borrar, vaciar ni crear nada en esos esquemas ni en ningún otro del proyecto.
-- No reduce la exposición de lectura: el rol lee todos los datos personales. Lo que quita es borrar, crear y escalar.
-- Fuera de estos esquemas queda lo que Supabase abre a todos y no se puede cambiar como postgres (prevuelo del
-- 2026-11-18): cron.job_run_details, el historial de pg_cron, tiene DELETE para PUBLIC. Ver docs/operacion.md.
--
-- Todo es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create role respaldo_prueba nologin bypassrls;
grant pg_read_all_data to respaldo_prueba;
-- En Supabase postgres no es superusuario: para el `set role` de la parte 2 tiene que ser miembro del rol de prueba.
grant respaldo_prueba to current_user;

-- ---------------------------------------------------------------------------------------
-- 1. Lo que tiene el rol: solo leer
-- ---------------------------------------------------------------------------------------
select is_empty(
  $$select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'private', 'auth') and c.relkind in ('r', 'p', 'v', 'm', 'S')
       and not has_table_privilege('respaldo_prueba', c.oid, 'SELECT')$$,
  'el rol del respaldo lee todas las tablas, vistas y secuencias de public, private y auth'
);

select is_empty(
  format($$select n.nspname || '.' || c.relname || ' ' || p from pg_class c join pg_namespace n on n.oid = c.relnamespace,
            unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
     where c.relkind in ('r', 'p', 'v', 'm', 'f') and n.nspname in ('public', 'private', 'auth', 'storage')
       and has_table_privilege(%L, c.oid, p)$$, 'respaldo_prueba'),
  'el rol del respaldo no escribe, borra, vacía ni referencia ninguna tabla de public, private, auth ni storage'
);

select is_empty(
  $$select n.nspname from pg_namespace n
     where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\_%'
       and has_schema_privilege('respaldo_prueba', n.oid, 'CREATE')$$,
  'el rol del respaldo no puede crear objetos en ningún esquema'
);

select is(has_database_privilege('respaldo_prueba', current_database(), 'CREATE'), false,
  'el rol del respaldo no puede crear esquemas');

select ok(r.rolbypassrls, 'el rol del respaldo tiene BYPASSRLS (sin eso pg_dump falla en las tablas con RLS)')
from pg_roles r where r.rolname = 'respaldo_prueba';

select ok(not r.rolsuper and not r.rolcreaterole and not r.rolcreatedb and not r.rolreplication,
  'el rol del respaldo no es superusuario ni crea roles, bases o réplicas')
from pg_roles r where r.rolname = 'respaldo_prueba';

select is(
  (select array_agg(g.rolname::text order by g.rolname) from pg_auth_members m join pg_roles g on g.oid = m.roleid
    where m.member = 'respaldo_prueba'::regrole),
  array['pg_read_all_data'],
  'el rol del respaldo es miembro de pg_read_all_data y de nada más'
);

-- ---------------------------------------------------------------------------------------
-- 2. Con el rol puesto: lee como pg_dump, y escribir o crear da permiso denegado (42501)
-- ---------------------------------------------------------------------------------------
set local role respaldo_prueba;
set local row_security = off;  -- lo que hace pg_dump: si la RLS filtrara, falla en vez de volcar a medias

select lives_ok($$select count(*) from public.campanas$$,
  'lee public.campanas (con RLS) como pg_dump, con row_security = off');
select lives_ok($$select count(*) from public.contactos$$,
  'lee public.contactos (con RLS) como pg_dump');
select lives_ok($$select count(*) from auth.users$$, 'lee auth.users');

select throws_ok($$delete from public.campanas$$, '42501', null,
  'delete from public.campanas: permiso denegado');
select throws_ok($$update public.personas set nombre = nombre$$, '42501', null,
  'update de public.personas: permiso denegado');
select throws_ok($$truncate public.campanas$$, '42501', null, 'truncate: permiso denegado');
select throws_ok($$delete from auth.users$$, '42501', null, 'delete from auth.users: permiso denegado');
select throws_ok($$create table x ()$$, '42501', null, 'create table x (): permiso denegado');
select throws_ok($$create table private.x ()$$, '42501', null, 'create table private.x (): permiso denegado');
select throws_ok($$create schema x$$, '42501', null, 'create schema: permiso denegado');

reset role;

select * from finish();
rollback;
