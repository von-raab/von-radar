-- Permisos mínimos · privilegios por defecto (migración permisos_minimos).
--
--   * Una función nueva que crea postgres (en public o en private) nace sin EXECUTE para anon ni authenticated:
--     quien la quiera abrir escribe su GRANT. Antes la heredaban por PUBLIC y quedaban llamables por /rpc sin login.
--   * Las 7 RPC de las páginas públicas siguen abiertas a anon por su GRANT explícito.
--   * Las tablas y secuencias nuevas de public tampoco nacen con nada para anon ni authenticated, y las secuencias
--     de hoy ya no dan UPDATE (setval) a nadie de la Data API. Todas son de columnas identity: insertar sigue andando.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- ---------------------------------------------------------------------------------------
-- 1. Lo que dicen los privilegios por defecto de postgres
-- ---------------------------------------------------------------------------------------
select is_empty(
  $$select 1 from pg_default_acl d, aclexplode(d.defaclacl) a
     where d.defaclrole = 'postgres'::regrole
       and d.defaclnamespace in (0, 'public'::regnamespace)
       and a.grantee in ('anon'::regrole, 'authenticated'::regrole)$$,
  'los privilegios por defecto de postgres (globales y en public) no dan nada a anon ni a authenticated'
);
select ok(
  exists (select 1 from pg_default_acl d
           where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f'
             and not exists (select 1 from aclexplode(d.defaclacl) a where a.grantee = 0)),
  'las funciones nuevas de postgres no heredan EXECUTE por PUBLIC (revocación global, sin "in schema")'
);

-- ---------------------------------------------------------------------------------------
-- 2. Una función, una tabla y una secuencia nuevas nacen cerradas
-- ---------------------------------------------------------------------------------------
create function public.prueba_privilegios_nueva() returns int language sql as $$ select 1 $$;
create function private.prueba_privilegios_helper() returns boolean language sql as $$ select true $$;
create table public.prueba_privilegios_tabla (id bigint generated always as identity primary key, nota text);
create sequence public.prueba_privilegios_secuencia;

select is(has_function_privilege('anon', 'public.prueba_privilegios_nueva()', 'EXECUTE'), false,
  'función nueva en public: anon no la puede ejecutar');
select is(has_function_privilege('authenticated', 'public.prueba_privilegios_nueva()', 'EXECUTE'), false,
  'función nueva en public: authenticated tampoco');
select is(has_function_privilege('authenticated', 'private.prueba_privilegios_helper()', 'EXECUTE'), false,
  'helper nuevo en private: authenticated no lo ejecuta sin un GRANT explícito (una política que lo use lo necesita)');

select is(has_table_privilege(r, 'public.prueba_privilegios_tabla', p), false,
  format('tabla nueva en public: %s no tiene %s', r, p))
from unnest(array['anon', 'authenticated']) r,
     unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p;

select is(has_sequence_privilege(r, 'public.prueba_privilegios_secuencia', p), false,
  format('secuencia nueva en public: %s no tiene %s', r, p))
from unnest(array['anon', 'authenticated']) r, unnest(array['USAGE', 'SELECT', 'UPDATE']) p;

-- ---------------------------------------------------------------------------------------
-- 3. Las secuencias de hoy: ni anon ni authenticated las tocan, y todas son de una columna identity
-- ---------------------------------------------------------------------------------------
select is_empty(
  $$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'S' and c.relname not like 'prueba_privilegios%'
       and (has_sequence_privilege('anon', c.oid, 'USAGE, SELECT, UPDATE')
         or has_sequence_privilege('authenticated', c.oid, 'USAGE, SELECT, UPDATE'))$$,
  'ninguna secuencia de public da USAGE, SELECT ni UPDATE (setval) a anon o authenticated'
);
select is_empty(
  $$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'S' and c.relname not like 'prueba_privilegios%'
       and not exists (select 1 from pg_depend d
                        where d.classid = 'pg_class'::regclass and d.objid = c.oid
                          and d.refclassid = 'pg_class'::regclass and d.deptype = 'i')$$,
  'todas las secuencias de public son de columnas identity (nextval no pide permiso sobre la secuencia)'
);

-- ---------------------------------------------------------------------------------------
-- 4. Las RPC de las páginas públicas siguen abiertas a anon
-- ---------------------------------------------------------------------------------------
select is(has_function_privilege('anon', f, 'EXECUTE'), true, 'anon sigue pudiendo llamar a ' || f)
from unnest(array[
  'public.confirmar_lista(text)',
  'public.enlace_publico_estado(text, text)',
  'public.enviar_formulario(text, boolean, jsonb)',
  'public.formulario_publico(text)',
  'public.lista_publica(text)',
  'public.reporte_publico(text)',
  'public.responder_lista(text, text, text, text)',
  'public.revision_publica(text)',
  'public.revisar_pieza(text, bigint, text, text, text)'
]) f;
select results_eq(
  $$select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname not like 'prueba_privilegios%'
       and has_function_privilege('anon', p.oid, 'EXECUTE')$$,
  array[9],
  'en public, anon ejecuta esas 9 y ninguna más'
);

-- ---------------------------------------------------------------------------------------
-- 5. Con identity, authenticated sigue insertando sin permiso sobre la secuencia
-- ---------------------------------------------------------------------------------------
grant insert, select on public.prueba_privilegios_tabla to authenticated;
set local role authenticated;
select lives_ok(
  $$insert into public.prueba_privilegios_tabla (nota) values ('ok')$$,
  'authenticated inserta en una tabla con identity aunque no tenga nada sobre su secuencia'
);
reset role;

select * from finish();
rollback;
