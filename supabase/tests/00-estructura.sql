-- Estructura: que estén las tablas, que todas tengan RLS, que los índices que
-- pide el plan existan y que no haya quedado nada peligroso en `public`.

begin;
select plan(27);

-- ===== Tablas =====

select has_table('public', t, 'Existe la tabla ' || t)
from unnest(array[
  'miembros', 'personas', 'cuentas', 'contactos', 'ediciones',
  'campanas', 'campana_creadores', 'piezas', 'propuestas',
  'despachos', 'config_equipo', 'actividad'
]) as t;

-- ===== RLS en todas =====

select is_empty(
  $$ select c.relname
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity $$,
  'Todas las tablas de public tienen RLS activa'
);

-- `force row level security` rompería los helpers `security definer`, que leen
-- `miembros` justamente porque el dueño no pasa por sus propias políticas.
select is_empty(
  $$ select c.relname
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relforcerowsecurity $$,
  'Ninguna tabla de public usa force row level security'
);

-- Cada tabla con RLS tiene al menos una política, y ninguna apunta a `public`
-- (el rol) ni a `anon`.
select is_empty(
  $$ select c.relname
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
        and not exists (select 1 from pg_policy p where p.polrelid = c.oid) $$,
  'Toda tabla con RLS tiene al menos una política'
);

select is_empty(
  $$ select tablename || ': ' || policyname
       from pg_policies
      where schemaname = 'public'
        and (roles::text[] @> array['anon'] or roles::text[] @> array['public']) $$,
  'Ninguna política de public se aplica a anon ni a public'
);

-- ===== Seguridad del esquema public =====

select is_empty(
  $$ select p.proname
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prosecdef $$,
  'En public no hay ninguna función security definer'
);

select has_schema('private', 'El esquema private existe');

select is_empty(
  $$ select p.proname
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private' and p.prosecdef
        and coalesce(array_to_string(p.proconfig, ','), '') not like '%search_path=%' $$,
  'Las funciones security definer de private fijan search_path'
);

select ok(
  not has_schema_privilege('anon', 'private', 'usage'),
  'anon no tiene usage sobre private'
);

-- ===== Índices =====

select is_empty(
  $$ select con.conname
       from pg_constraint con
       join pg_class c on c.oid = con.conrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and con.contype = 'f'
        and not exists (
          select 1 from pg_index i
           where i.indrelid = con.conrelid
             and (i.indkey::smallint[])[0 : array_length(con.conkey, 1) - 1]
                 @> con.conkey::smallint[]
        ) $$,
  'Todas las claves foráneas tienen índice'
);

select has_index('public', 'personas', 'personas_usuario_norm_idx',
  'personas.usuario_norm tiene índice');
select has_index('public', 'cuentas', 'cuentas_usuario_norm_idx',
  'cuentas.usuario_norm tiene índice');

select col_is_unique('public', 'cuentas', array['red', 'usuario_norm'],
  'Una cuenta por red y usuario normalizado');

-- ===== Tipos que importan =====

select col_type_is('public', 'personas', 'id', 'text',
  'personas.id es text, el mismo id de hoy');
select col_type_is('public', 'cuentas', 'er', 'numeric',
  'cuentas.er es numeric (fracción, no porcentaje)');
select col_type_is('public', 'propuestas', 'owner', 'uuid',
  'propuestas.owner es uuid');

select * from finish();
rollback;
