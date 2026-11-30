-- S53 · enlaces_publicos: la base de las páginas públicas (docs/historia/PRD-v3-tipo-lefty.md §2 fila 0 y §3).
--
--   * Estructura: la tabla, el hash único, la coherencia tipo ↔ recurso, el vencimiento de 30 días por defecto.
--   * crear_enlace_publico (security definer desde S64, ver 10_crear_enlace_publico): solo miembros; devuelve el token una vez; la base guarda el sha256.
--   * private.validar_enlace: token válido, vencido, revocado, agotado, de otro tipo, mal formado o inventado.
--   * enlace_publico_estado (la RPC pública de ejemplo): anon la ejecuta y recibe {tipo, valido, vence, motivo},
--     sin datos del recurso.
--   * RLS: anon no lee la tabla; un miembro lee pero no ve el hash; revoca quien lo creó o un admin, nadie más;
--     revocar no tiene vuelta atrás y la fecha la pone la base.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e0000000-0000-4000-8000-000000000001', 'prueba53.a@vonraab.com', 'authenticated', 'authenticated'),
  ('e0000000-0000-4000-8000-000000000002', 'prueba53.b@vonraab.com', 'authenticated', 'authenticated'),
  ('e0000000-0000-4000-8000-000000000003', 'prueba53.sin@vonraab.com', 'authenticated', 'authenticated'),
  ('e0000000-0000-4000-8000-000000000004', 'prueba53.admin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba53.a@vonraab.com', 'equipo'),
  ('prueba53.b@vonraab.com', 'equipo'),
  ('prueba53.admin@vonraab.com', 'admin');
insert into public.propuestas (id, nombre) overriding system value values (990053, 'Propuesta 53');
insert into public.campanas (id, nombre, origen) values ('prueba53:camp', 'Campaña 53', 'radar');
insert into public.personas (id, usuario, usuario_norm) values ('prueba53:p1', 'sintetica_53', 'sintetica_53');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba53:%' and m.email like 'prueba53.%' and m.user_id is not null;
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990053) and m.email like 'prueba53.%' and m.user_id is not null;

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_table('public', 'enlaces_publicos', 'existe enlaces_publicos');
select col_type_is('public', 'enlaces_publicos', 'token_hash', 'bytea', 'el token se guarda como hash (bytea)');
select col_is_unique('public', 'enlaces_publicos', 'token_hash', 'token_hash es único');
select col_hasnt_default('public', 'enlaces_publicos', 'revocado_en', 'revocado_en arranca en null');
select col_default_is('public', 'enlaces_publicos', 'created_by', 'auth.uid()', 'el autor lo pone la base');
select col_is_fk('public', 'enlaces_publicos', 'propuesta_id', 'propuesta_id apunta a propuestas');
select col_is_fk('public', 'enlaces_publicos', 'campana_id', 'campana_id apunta a campanas');
select col_is_fk('public', 'enlaces_publicos', 'persona_id', 'persona_id apunta a personas');
select has_function('public', 'crear_enlace_publico',
  array['text', 'bigint', 'text', 'text', 'timestamp with time zone', 'integer'], 'existe crear_enlace_publico');
select is_definer('public', 'crear_enlace_publico',
  array['text', 'bigint', 'text', 'text', 'timestamp with time zone', 'integer'], 'crear_enlace_publico es security definer (S64)');
select is_definer('public', 'enlace_publico_estado', array['text', 'text'], 'enlace_publico_estado es security definer');
select is_definer('private', 'validar_enlace', array['text', 'text'], 'validar_enlace es security definer');

select throws_ok(
  $$insert into public.enlaces_publicos (tipo, token_hash) values ('lista', '\x01')$$,
  '23514', null::text, 'una lista sin propuesta no entra'
);
select throws_ok(
  $$insert into public.enlaces_publicos (tipo, token_hash, propuesta_id, campana_id) values ('lista', '\x02', 990053, 'prueba53:camp')$$,
  '23514', null::text, 'una lista no lleva campaña'
);
select throws_ok(
  $$insert into public.enlaces_publicos (tipo, token_hash, campana_id) values ('formulario', '\x03', 'prueba53:camp')$$,
  '23514', null::text, 'un formulario necesita campaña y creador'
);
select throws_ok(
  $$insert into public.enlaces_publicos (tipo, token_hash, propuesta_id) values ('reporte', '\x04', 990053)$$,
  '23514', null::text, 'un reporte es de una campaña, no de una propuesta'
);
select throws_ok(
  $$insert into public.enlaces_publicos (tipo, token_hash, propuesta_id) values ('otro', '\x05', 990053)$$,
  '23514', null::text, 'un tipo desconocido no entra'
);
select lives_ok(
  $$insert into public.enlaces_publicos (tipo, token_hash, campana_id, persona_id) values ('formulario', '\x06', 'prueba53:camp', 'prueba53:p1')$$,
  'un formulario con campaña y creador entra'
);
select is(
  (select expira_en - created_at from public.enlaces_publicos where token_hash = '\x06'),
  interval '30 days', 'vence a los 30 días por defecto'
);
delete from public.enlaces_publicos where token_hash = '\x06';

-- =======================================================================================
-- 2. anon: no ve la tabla, no crea enlaces, no llega a private
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.enlaces_publicos', '42501', null::text, 'anon: no lee enlaces_publicos');
select throws_ok(
  $$select public.crear_enlace_publico('lista', 990053)$$,
  '42501', null::text, 'anon: no crea enlaces'
);
select throws_ok(
  $$select private.validar_enlace('x', 'lista')$$,
  '42501', null::text, 'anon: no llama a private.validar_enlace'
);
reset role;
select ok(has_function_privilege('anon', 'public.enlace_publico_estado(text, text)', 'EXECUTE'), 'anon ejecuta enlace_publico_estado');
select ok(not has_function_privilege('anon', 'public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)', 'EXECUTE'),
  'anon no ejecuta crear_enlace_publico');
select ok(not has_function_privilege('authenticated', 'private.validar_enlace(text, text)', 'EXECUTE'),
  'validar_enlace solo la llaman las RPC públicas (no authenticated)');

-- =======================================================================================
-- 3. Sin membresía: no crea
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select throws_ok(
  $$select public.crear_enlace_publico('lista', 990053)$$,
  '42501', null::text, 'sin membresía: no crea enlaces'
);
select is_empty('select 1 from public.enlaces_publicos', 'sin membresía: no ve enlaces');
reset role;

-- =======================================================================================
-- 4. Miembro A crea enlaces: el token sale una vez, la base guarda el hash
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}';
-- Los tokens quedan en variables de la transacción para usarlos más abajo.
do $$
begin
  perform set_config('prueba.lista', public.crear_enlace_publico('lista', 990053)->>'token', true);
  perform set_config('prueba.vencido', public.crear_enlace_publico('lista', 990053)->>'token', true);
  perform set_config('prueba.revocado', public.crear_enlace_publico('lista', 990053)->>'token', true);
  perform set_config('prueba.agotado', public.crear_enlace_publico('lista', 990053, p_max_usos => 1)->>'token', true);
  perform set_config('prueba.reporte', public.crear_enlace_publico('reporte', p_campana_id => 'prueba53:camp')->>'token', true);
end $$;
select matches(current_setting('prueba.lista'), '^[A-Za-z0-9_-]{43}$', 'el token es base64url de 32 bytes (43 caracteres)');
select isnt(current_setting('prueba.lista'), current_setting('prueba.vencido'), 'cada enlace tiene su token');
select results_eq(
  $$select count(*)::int from public.enlaces_publicos where created_by = 'e0000000-0000-4000-8000-000000000001'$$,
  array[5], 'A ve sus 5 enlaces, a su nombre'
);
select throws_ok('select token_hash from public.enlaces_publicos', '42501', null::text, 'un miembro no lee el hash');
select throws_ok(
  $$select public.crear_enlace_publico('lista', p_campana_id => 'prueba53:camp')$$,
  '23514', null::text, 'crear revisa la coherencia tipo ↔ recurso'
);
select throws_ok(
  $$insert into public.enlaces_publicos (tipo, token_hash, propuesta_id, created_by)
    values ('lista', '\x07', 990053, 'e0000000-0000-4000-8000-000000000002')$$,
  '42501', null::text, 'A no inserta enlaces directo, tampoco a nombre de otro (S64: solo por la RPC)'
);
select throws_ok(
  $$update public.enlaces_publicos set usos = 99$$,
  '42501', null::text, 'A no cambia el contador de usos'
);
select throws_ok(
  $$update public.enlaces_publicos set expira_en = now() + interval '900 days'$$,
  '42501', null::text, 'A no estira el vencimiento a mano'
);
reset role;

select is(
  (select token_hash from public.enlaces_publicos where tipo = 'reporte' and campana_id = 'prueba53:camp'),
  sha256(decode(translate(current_setting('prueba.reporte'), '-_', '+/') || '=', 'base64')),
  'la base guarda el sha256 del token, no el token'
);

-- Preparar los casos: uno vencido, uno revocado (como superusuario) y uno agotado.
update public.enlaces_publicos set expira_en = now() - interval '1 minute', created_at = now() - interval '2 days'
 where token_hash = private.hash_token(current_setting('prueba.vencido'));
update public.enlaces_publicos set revocado_en = now()
 where token_hash = private.hash_token(current_setting('prueba.revocado'));
update public.enlaces_publicos set usos = 1
 where token_hash = private.hash_token(current_setting('prueba.agotado'));

-- =======================================================================================
-- 5. private.validar_enlace
-- =======================================================================================
select is((private.validar_enlace(current_setting('prueba.lista'), 'lista')).propuesta_id, 990053::bigint,
  'token válido: devuelve la fila, con su propuesta');
select is((private.validar_enlace(current_setting('prueba.lista'), 'reporte')).id, null, 'token de otro tipo: nada');
select is((private.validar_enlace(current_setting('prueba.vencido'), 'lista')).id, null, 'token vencido: nada');
select is((private.validar_enlace(current_setting('prueba.revocado'), 'lista')).id, null, 'token revocado: nada');
select is((private.validar_enlace(current_setting('prueba.agotado'), 'lista')).id, null, 'token con los usos agotados: nada');
select is((private.validar_enlace(repeat('A', 43), 'lista')).id, null, 'token inventado: nada');
select is((private.validar_enlace('no-es-un-token', 'lista')).id, null, 'token mal formado: nada, sin error');
select is((private.validar_enlace(null, 'lista')).id, null, 'sin token: nada');
select is((private.validar_enlace(current_setting('prueba.reporte'), 'reporte')).campana_id, 'prueba53:camp',
  'el reporte valida con su tipo');

-- usar_enlace suma un uso y respeta el máximo
select ok(private.usar_enlace((private.validar_enlace(current_setting('prueba.lista'), 'lista')).id), 'usar_enlace suma un uso');
select is((select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.lista'))), 1,
  'el contador quedó en 1');
select ok(not private.usar_enlace((select id from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.agotado')))),
  'usar_enlace no pasa del máximo');

-- =======================================================================================
-- 6. enlace_publico_estado, como anon
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(
  (select public.enlace_publico_estado(current_setting('prueba.lista'), 'lista') - 'vence'),
  '{"tipo":"lista","valido":true,"motivo":null}'::jsonb, 'válido: tipo y valido, nada del recurso'
);
select isnt((public.enlace_publico_estado(current_setting('prueba.lista'), 'lista')->>'vence'), null, 'válido: trae el vencimiento');
select is(
  (select array(select jsonb_object_keys(public.enlace_publico_estado(current_setting('prueba.lista'), 'lista')) order by 1)),
  array['motivo', 'tipo', 'valido', 'vence'], 'solo esas cuatro llaves'
);
select is(public.enlace_publico_estado(current_setting('prueba.vencido'), 'lista')->>'motivo', 'vencido', 'vencido');
select is(public.enlace_publico_estado(current_setting('prueba.revocado'), 'lista')->>'motivo', 'revocado', 'revocado');
select is(public.enlace_publico_estado(current_setting('prueba.agotado'), 'lista')->>'motivo', 'agotado', 'agotado');
select is(
  public.enlace_publico_estado(current_setting('prueba.lista'), 'reporte'),
  '{"tipo":null,"valido":false,"vence":null,"motivo":"no_existe"}'::jsonb, 'de otro tipo: no existe, sin decir de qué tipo es'
);
select is(public.enlace_publico_estado(repeat('A', 43), 'lista')->>'motivo', 'no_existe', 'inventado: no existe');
select is(public.enlace_publico_estado('<script>', 'lista')->>'motivo', 'no_existe', 'mal formado: no existe, sin error');
select is((public.enlace_publico_estado(current_setting('prueba.vencido'), 'lista')->>'valido')::boolean, false, 'vencido no es válido');
reset role;

-- =======================================================================================
-- 7. Revocar: quien lo creó o un admin; B no; sin vuelta atrás
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select results_eq('select count(*)::int from public.enlaces_publicos', array[5], 'B (equipo) lee los enlaces del equipo');
select is_empty(
  $$update public.enlaces_publicos set revocado_en = now() where true returning 1$$,
  'B no revoca enlaces de A'
);
reset role;
select is(
  (select count(*)::int from public.enlaces_publicos where revocado_en is not null and campana_id is null),
  1, 'siguen revocados solo los que estaban'
);

set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}';
select isnt_empty(
  $$update public.enlaces_publicos set revocado_en = '2000-01-01' where tipo = 'reporte' returning 1$$,
  'A revoca el suyo'
);
select throws_ok(
  $$update public.enlaces_publicos set revocado_en = null where tipo = 'reporte'$$,
  '22023', null::text, 'un enlace revocado no se reactiva'
);
reset role;
select ok(
  (select revocado_en > now() - interval '1 minute' from public.enlaces_publicos where tipo = 'reporte'),
  'la fecha de revocación la pone la base (now), no el cliente'
);

set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-000000000004","role":"authenticated"}';
select isnt_empty(
  $$update public.enlaces_publicos set revocado_en = now()
     where id = (select e.id from public.enlaces_publicos e where e.revocado_en is null and e.expira_en > now() and e.max_usos is null) returning 1$$,
  'un admin revoca el de otro'
);
reset role;

select * from finish();
rollback;
