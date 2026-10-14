-- Registro público desactivado: al Radar entra solo quien está en `miembros`.
-- Lo hace el Auth Hook "before user created", que Supabase Auth llama con el
-- usuario que está por crear. Acá se prueba la función tal como la llama el
-- hook, con el payload que manda Auth.

begin;
select plan(9);

create function pg_temp.sobre(correo text) returns jsonb
language sql as $$
  select jsonb_build_object(
    'metadata', jsonb_build_object('name', 'before-user-created'),
    'user', jsonb_build_object('email', correo, 'aud', 'authenticated')
  );
$$;

-- ===== Quién pasa y quién no =====

select is(
  private.hook_registro_solo_miembros(pg_temp.sobre('editor@ejemplo.test')),
  '{}'::jsonb,
  'Un correo que está en `miembros` entra');

select is(
  private.hook_registro_solo_miembros(pg_temp.sobre('EDITOR@Ejemplo.Test')),
  '{}'::jsonb,
  'Da lo mismo cómo lo escriba: el correo se compara en minúsculas');

select is(
  private.hook_registro_solo_miembros(pg_temp.sobre('cualquiera@internet.test'))
    -> 'error' ->> 'http_code',
  '403',
  'Un correo de afuera queda rechazado con 403');

select matches(
  private.hook_registro_solo_miembros(pg_temp.sobre('cualquiera@internet.test'))
    -> 'error' ->> 'message',
  'lista del equipo',
  'Y el mensaje explica por qué, sin tecnicismos');

select is(
  private.hook_registro_solo_miembros(
    '{"metadata": {}, "user": {"aud": "authenticated"}}'::jsonb
  ) -> 'error' ->> 'http_code',
  '403',
  'Un alta sin correo también queda rechazada');

-- ===== Permisos de la función =====

select ok(
  has_function_privilege('supabase_auth_admin',
    'private.hook_registro_solo_miembros(jsonb)', 'execute'),
  'Supabase Auth puede ejecutar el hook');

select ok(
  not has_function_privilege('anon',
    'private.hook_registro_solo_miembros(jsonb)', 'execute'),
  'anon no puede ejecutar el hook');

-- ===== El enlace con auth.users =====
-- El magic link crea el usuario recién en el primer ingreso; ahí el trigger le
-- pega el `user_id` a la fila de `miembros`, que es lo que mira `rol_actual()`.

insert into public.miembros (email, nombre, rol)
  values ('recien@ejemplo.test', 'Recién llegada', 'editor');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          '00000000-0000-4000-c000-000000000001',
          'authenticated', 'authenticated', 'recien@ejemplo.test', now(), now());

select is(
  (select user_id from public.miembros where email = 'recien@ejemplo.test'),
  '00000000-0000-4000-c000-000000000001'::uuid,
  'Al crearse el usuario, se enlaza con su fila de `miembros`');

select is(
  (select count(*)::int from public.miembros where email = 'fuera@ejemplo.test'),
  0,
  'Y quien no está en la lista no aparece en `miembros` por haber entrado');

select * from finish();
rollback;
