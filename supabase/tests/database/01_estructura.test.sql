-- Estructura: las tablas, las columnas que piden S16 y S19, y las reglas de seguridad que deben
-- cumplir todas las tablas de `public` (RLS, GRANT, políticas, índices en las FK).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- ---------------------------------------------------------------------------------------
-- Tablas y columnas clave
-- ---------------------------------------------------------------------------------------
select tables_are('public', array[
  'miembros', 'personas', 'cuentas', 'contactos', 'campanas', 'campana_creadores', 'piezas',
  'propuestas', 'ediciones', 'despachos', 'config_equipo', 'actividad', 'importaciones',
  'campana_pasos', 'errores_cliente', 'filtros_guardados', 'enlaces_publicos', 'respuestas_formulario',
  'respuestas_cliente', 'confirmaciones_cliente', 'responsables', 'historial', 'notas', 'piezas_plan', 'recordatorios', 'favoritos', 'avisos', 'pieza_comentarios',
  'captura_config', 'capturas', 'capturas_reparto', 'historias_capturadas', 'perfiles_metricas', 'comunas_cl'
], 'public tiene exactamente las 34 tablas del modelo (12 de S16, importaciones de S33, campana_pasos de S32, errores_cliente de S48, filtros_guardados de S42, enlaces_publicos de S53, respuestas_formulario de S55, respuestas_cliente y confirmaciones_cliente de S54, responsables de S81, historial y notas de S85, piezas_plan de S87, recordatorios de S89, favoritos de S91, las cinco de la captura de S98, avisos de S92, pieza_comentarios de S96, comunas_cl de S95)');

select col_type_is('public', 'importaciones', 'detalle', 'jsonb', 'importaciones.detalle es jsonb (S33)');
select col_not_null('public', 'importaciones', 'ok', 'importaciones.ok es obligatoria (S33)');
select has_index('public', 'importaciones', 'importaciones_inicio_idx', 'índice en importaciones.inicio (S33)');

select col_is_pk('public', 'personas', 'id', 'personas.id es la clave');
select col_type_is('public', 'personas', 'id', 'text', 'personas.id es text (el mismo id de hoy)');
select col_type_is('public', 'personas', 'personalidad', 'jsonb', 'personas.personalidad es jsonb (S19)');
select col_default_is('public', 'personas', 'personalidad', '[]'::text, 'personas.personalidad arranca vacía');
select col_not_null('public', 'personas', 'version', 'personas.version es obligatoria');
select has_column('public', 'personas', 'foto', 'personas.foto guarda la ruta en Storage (S21)');

select col_is_unique('public', 'cuentas', array['red', 'usuario_norm'], 'cuentas es única por (red, usuario_norm)');
select col_type_is('public', 'cuentas', 'er', 'numeric', 'cuentas.er es numeric (fracción)');
select col_type_is('public', 'cuentas', 'audiencia', 'jsonb', 'cuentas.audiencia es jsonb (la del import)');
select col_type_is('public', 'cuentas', 'audiencia_manual', 'jsonb', 'cuentas.audiencia_manual es jsonb aparte (S19)');
select col_default_is('public', 'cuentas', 'audiencia_manual', '{}'::text, 'cuentas.audiencia_manual arranca vacía');

select col_is_pk('public', 'contactos', 'persona_id', 'contactos es 1 a 1 con personas');
select col_is_fk('public', 'contactos', 'persona_id', 'contactos.persona_id apunta a personas');
select col_is_pk('public', 'miembros', 'email', 'miembros.email es la clave');
select col_is_fk('public', 'miembros', 'user_id', 'miembros.user_id apunta a auth.users');

select col_not_null('public', 'propuestas', 'version', 'propuestas.version es obligatoria (S19)');
select col_not_null('public', 'propuestas', 'updated_at', 'propuestas.updated_at es obligatoria (S19)');
select col_not_null('public', 'campanas', 'version', 'campanas.version es obligatoria (S19)');
select col_not_null('public', 'campanas', 'updated_at', 'campanas.updated_at es obligatoria (S19)');
select has_column('public', 'propuestas', 'owner', 'propuestas tiene owner');

select results_eq(
  'select count(*)::int from public.config_equipo',
  array[1],
  'config_equipo tiene exactamente una fila'
);
select throws_ok(
  'insert into public.config_equipo (id) values (false)',
  '23514', null::text,
  'config_equipo no admite una segunda fila'
);

-- ---------------------------------------------------------------------------------------
-- Reglas de seguridad para todas las tablas de public
-- ---------------------------------------------------------------------------------------
select is_empty($$
  select c.relname from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity
$$, 'RLS activa en todas las tablas de public');

select is_empty($$
  select c.relname from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
    and (has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
         or has_any_column_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES'))
$$, 'anon no tiene ningún privilegio sobre las tablas de public');

-- S53: las security definer de public son las RPC de las páginas públicas (enlace_publico_estado y las de S54, S55 y
-- S57) y, desde S64, crear_enlace_publico (valida que quien llama es miembro). Cada una fija search_path = '' y no la ejecuta PUBLIC: el EXECUTE va escrito a anon y authenticated.
select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.proname <> 'rls_auto_enable'
    and (not exists (select 1 from unnest(p.proconfig) c where c in ('search_path=""', 'search_path='))
         or p.proacl is null
         or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'))
$$, 'las security definer de public fijan search_path vacío y no las ejecuta PUBLIC');
select ok(
  (select p.prosecdef from pg_proc p where p.oid = 'public.enlace_publico_estado(text, text)'::regprocedure),
  'enlace_publico_estado es la RPC pública de S53 (security definer)'
);

select is_empty($$
  select tablename || ': ' || policyname from pg_policies
  where schemaname = 'public'
    and roles <> array['authenticated']::name[]
    and not (tablename = 'miembros' and roles = array['supabase_auth_admin']::name[] and cmd = 'SELECT')
$$, 'todas las políticas de public son TO authenticated (salvo la lectura de Auth para el hook)');

select is_empty($$
  select schemaname || '.' || tablename || ': ' || policyname from pg_policies
  where schemaname in ('public', 'storage') and cmd = 'UPDATE' and (qual is null or with_check is null)
$$, 'toda política de UPDATE tiene USING y WITH CHECK');

select is_empty($$
  select distinct c.relname from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and has_any_column_privilege('authenticated', c.oid, 'UPDATE')
    and not exists (
      select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = c.relname and p.cmd in ('SELECT', 'ALL')
    )
$$, 'toda tabla que authenticated puede editar tiene política de SELECT');

select is_empty($$
  select c.conrelid::regclass::text || ' (' || c.conname || ')'
  from pg_constraint c
  where c.contype = 'f' and c.connamespace = 'public'::regnamespace
    and not exists (
      select 1 from pg_index i
      where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1]
    )
$$, 'todas las FK de public tienen índice');

select has_index('public', 'personas', 'personas_usuario_norm_idx', 'índice en personas.usuario_norm');
select has_index('public', 'cuentas', 'cuentas_usuario_norm_idx', 'índice en cuentas.usuario_norm');

-- ---------------------------------------------------------------------------------------
-- Helpers de autorización en `private`
-- ---------------------------------------------------------------------------------------
select has_function('private', 'rol_actual', array[]::text[], 'existe private.rol_actual()');
select has_function('private', 'es_miembro', array[]::text[], 'existe private.es_miembro()');
select is_definer('private', 'rol_actual', array[]::text[], 'rol_actual es security definer (lee miembros sin recursión)');
select is_definer('private', 'es_miembro', array[]::text[], 'es_miembro es security definer (lee miembros sin recursión)');

select is_empty($$
  select p.proname from pg_proc p
  where p.pronamespace = 'private'::regnamespace
    and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
$$, 'todas las funciones de private fijan search_path');

select ok(not has_function_privilege('anon', 'private.es_miembro()', 'EXECUTE'), 'anon no ejecuta es_miembro');
select ok(not has_function_privilege('anon', 'private.rol_actual()', 'EXECUTE'), 'anon no ejecuta rol_actual');
select ok(has_function_privilege('authenticated', 'private.es_miembro()', 'EXECUTE'), 'authenticated ejecuta es_miembro (lo usan las políticas)');
select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anon no usa el esquema private');

select ok(
  not has_function_privilege('authenticated', 'private.antes_de_crear_usuario(jsonb)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.antes_de_crear_usuario(jsonb)', 'EXECUTE'),
  'el hook de registro no se puede llamar desde la API'
);
select ok(has_function_privilege('supabase_auth_admin', 'private.antes_de_crear_usuario(jsonb)', 'EXECUTE'),
  'Supabase Auth puede ejecutar el hook de registro');
select ok(
  not has_function_privilege('authenticated', 'private.vincular_miembro()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.completar_user_id()', 'EXECUTE'),
  'los triggers security definer no se pueden llamar desde la API'
);

-- ---------------------------------------------------------------------------------------
-- Storage
-- ---------------------------------------------------------------------------------------
select results_eq(
  $$select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'fotos'$$,
  $$values (false, 524288::bigint, array['image/webp', 'image/jpeg']::text[])$$,
  'el bucket fotos es privado, de 512 KB como máximo, solo webp y jpeg'
);
select policy_cmd_is('storage', 'objects', 'fotos: miembros ven', 'SELECT', 'fotos: política de lectura');
select policy_cmd_is('storage', 'objects', 'fotos: miembros suben', 'INSERT', 'fotos: política de subida');
select policy_cmd_is('storage', 'objects', 'fotos: miembros reemplazan', 'UPDATE', 'fotos: política de reemplazo (upsert)');
select policy_cmd_is('storage', 'objects', 'fotos: miembros borran', 'DELETE', 'fotos: política de borrado');
select is_empty($$
  select policyname from pg_policies
  where schemaname = 'storage' and tablename = 'objects' and policyname like 'fotos:%'
    and roles <> array['authenticated']::name[]
$$, 'las políticas de fotos son TO authenticated');

select * from finish();
rollback;
