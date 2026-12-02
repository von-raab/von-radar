-- S76 · Segundo factor para admins y sesiones (migración segundo_factor_admins).
--
--   config_equipo.exigir_codigo_admins  "Exigir código a los admins" (por defecto sí; Ajustes, solo admin).
--   config_equipo.inactividad_horas     horas sin uso antes de cerrar la sesión de un aparato (12; entre 1 y 72).
--   private.rol_actual()                con la exigencia encendida, un admin cuya sesión no es aal2 (entró solo con
--                                       la clave) cuenta como 'equipo': la RLS de lo que es solo de admin no le deja
--                                       nada hasta que confirme su código. Con la exigencia apagada, como antes.
--   actividad                           nadie escribe tipos admin_* desde la API: solo la Edge Function admin-usuarios
--                                       (clave secreta), así Auditoría no muestra acciones de admin inventadas.
--   private.es_miembro()                quien tiene un código activo (un factor verificado en auth.mfa_factors) es
--                                       miembro solo con una sesión aal2: con la clave sola (aal1) no es miembro para
--                                       ninguna política (contactos, campañas, Storage, Realtime, RPC). Sin código,
--                                       como siempre. rol_actual() sigue a es_miembro(): null si no es miembro.
--   La fila existente de config_equipo queda con la exigencia APAGADA: la enciende un admin en Ajustes → Seguridad
--   cuando todos los admins tengan su código (si la migración la encendiera, entre el db push y el deploy ningún
--   admin podría administrar).
--
-- Todo sintético: crea su admin y su equipo y fija la exigencia solo dentro de esta transacción.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c7600000-0000-4000-8000-000000000001', 'prueba.s76.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c7600000-0000-4000-8000-000000000002', 'prueba.s76.equipo@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba.s76.admin@vonraab.com', 'admin'),
  ('prueba.s76.equipo@vonraab.com', 'equipo');

-- ---------------------------------------------------------------------------------------
-- 1. Las columnas nuevas de config_equipo
-- ---------------------------------------------------------------------------------------
select has_column('public', 'config_equipo', 'exigir_codigo_admins', 'config_equipo tiene exigir_codigo_admins');
select col_not_null('public', 'config_equipo', 'exigir_codigo_admins', 'exigir_codigo_admins no es null');
select col_default_is('public', 'config_equipo', 'exigir_codigo_admins', 'true', 'por defecto se exige el código');
-- La fila existente queda apagada (el seed local también la deja así): se enciende desde Ajustes → Seguridad.
select is((select c.exigir_codigo_admins from public.config_equipo c where c.id), false,
  'la migración deja la exigencia apagada en la fila existente: la enciende un admin cuando todos tengan su código');
select has_column('public', 'config_equipo', 'inactividad_horas', 'config_equipo tiene inactividad_horas');
select col_not_null('public', 'config_equipo', 'inactividad_horas', 'inactividad_horas no es null');
select col_default_is('public', 'config_equipo', 'inactividad_horas', '12', 'por defecto, 12 horas');

select throws_ok($$update public.config_equipo set inactividad_horas = 0 where id$$, '23514', null::text,
  'menos de 1 hora: no');
select throws_ok($$update public.config_equipo set inactividad_horas = 73 where id$$, '23514', null::text,
  'más de 72 horas: no');
select lives_ok($$update public.config_equipo set inactividad_horas = 1 where id$$, '1 hora: sí');
select lives_ok($$update public.config_equipo set inactividad_horas = 72 where id$$, '72 horas: sí');

select ok(has_column_privilege('authenticated', 'public.config_equipo', 'exigir_codigo_admins', 'UPDATE'),
  'authenticated puede intentar cambiar exigir_codigo_admins (la RLS decide: solo admin)');
select ok(has_column_privilege('authenticated', 'public.config_equipo', 'inactividad_horas', 'UPDATE'),
  'authenticated puede intentar cambiar inactividad_horas (la RLS decide: solo admin)');

select is_definer('private', 'rol_actual', array[]::text[], 'rol_actual sigue siendo security definer');
select ok(
  (select 'search_path=""' = any(p.proconfig) from pg_proc p where p.oid = 'private.rol_actual()'::regprocedure),
  'rol_actual sigue con search_path vacío'
);

-- ---------------------------------------------------------------------------------------
-- 2. Con la exigencia encendida
-- ---------------------------------------------------------------------------------------
update public.config_equipo set exigir_codigo_admins = true, inactividad_horas = 12 where id;

-- 2a. admin que entró solo con la clave (aal1)
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is(private.rol_actual(), 'equipo', 'exigencia encendida + aal1: el admin cuenta como equipo');
select is_empty($$update public.config_equipo set inactividad_horas = 24 where id returning 1$$,
  'exigencia encendida + aal1: el admin no cambia la configuración');
select is_empty($$update public.config_equipo set exigir_codigo_admins = false where id returning 1$$,
  'exigencia encendida + aal1: el admin no puede apagar la exigencia');
select is((select count(*)::int from public.miembros), 1, 'exigencia encendida + aal1: solo ve su fila de miembros');
select is((select count(*)::int from public.config_equipo), 1, 'exigencia encendida + aal1: igual lee la configuración (es miembro)');
reset role;

-- 2b. un JWT sin aal cuenta como aal1
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000001","role":"authenticated"}';
select is(private.rol_actual(), 'equipo', 'sin aal en el JWT: tampoco es admin');
reset role;

-- 2c. admin con el código confirmado (aal2)
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
select is(private.rol_actual(), 'admin', 'exigencia encendida + aal2: admin');
select isnt_empty($$update public.config_equipo set inactividad_horas = 24 where id returning 1$$,
  'exigencia encendida + aal2: cambia las horas de inactividad');
select ok((select count(*)::int from public.miembros) >= 2, 'exigencia encendida + aal2: ve a todos los miembros');
reset role;

-- 2d. equipo con aal2 sigue siendo equipo
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
select is(private.rol_actual(), 'equipo', 'un equipo con código sigue siendo equipo');
reset role;

-- ---------------------------------------------------------------------------------------
-- 3. Con la exigencia apagada: como antes de S76
-- ---------------------------------------------------------------------------------------
update public.config_equipo set exigir_codigo_admins = false where id;
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is(private.rol_actual(), 'admin', 'exigencia apagada + aal1: admin');
select isnt_empty($$update public.config_equipo set exigir_codigo_admins = true where id returning 1$$,
  'exigencia apagada + aal1: un admin la puede encender');
select is(private.rol_actual(), 'equipo', 'recién encendida, esa misma sesión aal1 deja de ser admin');
reset role;

-- ---------------------------------------------------------------------------------------
-- 4. actividad: los tipos admin_* solo los escribe la Edge Function (clave secreta)
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select lives_ok(
  $$insert into public.actividad (user_id, tipo, detalle) values ('c7600000-0000-4000-8000-000000000002', 'vista', '{"vista":"home"}')$$,
  'un miembro sigue registrando su actividad'
);
select throws_ok(
  $$insert into public.actividad (user_id, tipo, detalle) values ('c7600000-0000-4000-8000-000000000002', 'admin_eliminar', '{"usuario":"x"}')$$,
  '42501', null::text, 'un miembro no puede inventar una acción de admin'
);
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
select throws_ok(
  $$insert into public.actividad (user_id, tipo, detalle) values ('c7600000-0000-4000-8000-000000000001', 'admin_crear', '{"usuario":"x"}')$$,
  '42501', null::text, 'un admin tampoco la escribe desde la API: solo la función'
);
reset role;

set local role service_role;
select lives_ok(
  $$insert into public.actividad (user_id, tipo, detalle) values ('c7600000-0000-4000-8000-000000000001', 'admin_crear', '{"usuario":"x","rol":"equipo"}')$$,
  'service_role (la Edge Function) sí registra acciones de admin'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- 5. Quien tiene un código activo es miembro solo con aal2 (es_miembro mira auth.mfa_factors)
-- ---------------------------------------------------------------------------------------
update public.config_equipo set exigir_codigo_admins = false where id;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values
  ('c7600000-0000-4000-8000-0000000000f2', 'c7600000-0000-4000-8000-000000000002', 'Radar Von-Raab', 'totp', 'verified', now(), now()),
  ('c7600000-0000-4000-8000-0000000000f1', 'c7600000-0000-4000-8000-000000000001', 'Radar Von-Raab', 'totp', 'unverified', now(), now());
insert into public.personas (id, usuario, usuario_norm, origen) values ('prueba-s76:persona', 'persona.s76', 'persona.s76', 'import');
insert into public.contactos (persona_id, email, telefono) values ('prueba-s76:persona', 'persona.s76@example.com', '+00 0 0000 0000');

select volatility_is('private', 'es_miembro', array[]::text[], 'stable', 'es_miembro sigue stable: una vez por consulta');
select is_definer('private', 'es_miembro', array[]::text[], 'es_miembro sigue siendo security definer (lee auth.mfa_factors)');

-- 5a. equipo con código activo, sesión aal1 (solo la clave): no es miembro para nada
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select is(private.es_miembro(), false, 'equipo con código + aal1: no es miembro');
select is(private.rol_actual(), null::text, 'equipo con código + aal1: rol_actual es null');
select is((select count(*)::int from public.contactos), 0, 'equipo con código + aal1: no ve contactos');
select is((select count(*)::int from public.campanas), 0, 'equipo con código + aal1: no ve campañas');
select is((select count(*)::int from public.config_equipo), 0, 'equipo con código + aal1: no lee la configuración');
select is((select count(*)::int from public.miembros), 1, 'equipo con código + aal1: ve solo su fila de miembros (la app la necesita para pedir el código)');
select throws_ok(
  $$insert into public.campanas (id, nombre, origen) values ('prueba-s76:camp', 'No debe entrar', 'radar')$$,
  '42501', null::text, 'equipo con código + aal1: no escribe'
);
select throws_ok($$select public.errores_recientes()$$, '42501', null::text, 'equipo con código + aal1: tampoco las RPC de miembros');
reset role;

-- 5b. un JWT sin aal con código activo cuenta como aal1
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000002","role":"authenticated"}';
select is(private.es_miembro(), false, 'equipo con código y JWT sin aal: no es miembro');
reset role;

-- 5c. el mismo equipo con el código confirmado (aal2): miembro como siempre
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
select is(private.es_miembro(), true, 'equipo con código + aal2: miembro');
select is(private.rol_actual(), 'equipo', 'equipo con código + aal2: equipo');
-- (se cuenta el de esta prueba: con el seed cargado, como en la CI, hay más contactos)
select is((select count(*)::int from public.contactos where persona_id = 'prueba-s76:persona'), 1,
  'equipo con código + aal2: ve los contactos');
reset role;

-- 5d. un factor sin verificar (un QR que nadie confirmó) no cuenta: el admin sigue entrando solo con la clave
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is(private.es_miembro(), true, 'admin con un factor sin verificar + aal1: miembro');
select is(private.rol_actual(), 'admin', 'admin con un factor sin verificar + aal1 + exigencia apagada: admin');
reset role;

-- 5e. con el código activado, la clave sola de un admin no es nada, aunque la exigencia esté apagada
update auth.mfa_factors set status = 'verified' where id = 'c7600000-0000-4000-8000-0000000000f1';
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select is(private.es_miembro(), false, 'admin con código + aal1 + exigencia apagada: no es miembro');
select is(private.rol_actual(), null::text, 'admin con código + aal1 + exigencia apagada: rol_actual es null (ni admin ni equipo)');
select is((select count(*)::int from public.miembros), 1, 'admin con código + aal1: ve solo su fila de miembros');
select is_empty($$update public.config_equipo set exigir_codigo_admins = true where id returning 1$$,
  'admin con código + aal1: no toca la configuración');
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
select is(private.rol_actual(), 'admin', 'admin con código + aal2 + exigencia apagada: admin');
select ok((select count(*)::int from public.miembros) >= 2, 'admin con código + aal2: ve a todos los miembros');
reset role;

-- 5f. quitado el código (Quitar código en Usuarios), la clave sola vuelve a servir
delete from auth.mfa_factors where user_id = 'c7600000-0000-4000-8000-000000000002';
set local role authenticated;
set local request.jwt.claims to '{"sub":"c7600000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select is(private.es_miembro(), true, 'equipo sin código + aal1: miembro otra vez');
reset role;

select * from finish();
rollback;
