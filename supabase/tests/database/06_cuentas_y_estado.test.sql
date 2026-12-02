-- Revisión de la versión B · cuentas del equipo por rol y estado de creadores atómico
-- (migración cuentas_del_equipo_v2).
--
--   cuentas
--     equipo  → agrega una red nueva a cualquier creador, pero sin cifras: seg, er, tramo, audiencia y extra son del
--               importador (salvo en sus altas manuales, como siempre). Edita el link; no corrige el usuario.
--     admin   → además corrige el usuario.
--     políticas → una por comando (permisos mínimos): ya no hay una de INSERT para manuales y otra para redes sin
--               cifras, ni una de UPDATE "solo admin" que se sumaba con OR a la de miembros y no frenaba nada. El
--               único freno al cambio de usuario es el trigger cuentas_normalizar (private.normalizar_cuenta).
--     base    → `usuario_norm` lo calcula siempre el trigger (misma regla que normU0) y, si el usuario cambia, el
--               handle anterior queda en `extra.alias` para que el importador reconozca la cuenta.
--   guardar_estado_creador (RPC, security invoker)
--     miembros → cambian solo `extra.estado` de la fila exacta (campaña + persona), sin tocar lo demás de `extra`.
--     sin membresía → 0 filas. anon → no la puede llamar.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c0000000-0000-4000-8000-000000000001', 'prueba.equipo.b@vonraab.com', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000002', 'prueba.admin.b@vonraab.com', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000003', 'prueba.sinacceso.b@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba.equipo.b@vonraab.com', 'equipo'),
  ('prueba.admin.b@vonraab.com', 'admin');

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('pruebab:importada', 'importadab', 'importadab', 'import'),
  ('pruebab:manual', 'manualb', 'manualb', 'manual');
insert into public.cuentas (persona_id, red, usuario, usuario_norm, seg, extra) values
  ('pruebab:importada', 'INSTA', 'importadab', 'importadab', 5000, '{"sc":0}');
insert into public.campanas (id, nombre, origen) values
  ('pruebab:camp', 'Campaña B', 'radar'),
  ('pruebab:otra', 'Otra campaña B', 'radar');
insert into public.campana_creadores (campana_id, persona_id, piezas, extra) values
  ('pruebab:camp', 'pruebab:importada', 2, '{"canje":"producto","estado":"invitado"}'),
  ('pruebab:otra', 'pruebab:importada', 1, '{"estado":"invitado"}');

-- ---------------------------------------------------------------------------------------
-- Las políticas de cuentas: una por comando, todas permisivas y para authenticated
-- ---------------------------------------------------------------------------------------
select policies_are('public', 'cuentas', array[
  'cuentas: miembros leen',
  'cuentas: miembros agregan',
  'cuentas: miembros editan audiencia manual y link',
  'cuentas: miembros borran las de personas manuales'
], 'cuentas: una política por comando (sin pares permisivos que se suman con OR)');
select is_empty(
  $$select cmd from pg_policies where schemaname = 'public' and tablename = 'cuentas' group by cmd having count(*) > 1$$,
  'cuentas: ningún comando tiene dos políticas'
);
select policy_cmd_is('public', 'cuentas', 'cuentas: miembros agregan', 'INSERT', 'cuentas: la de agregar es de INSERT');
select policy_roles_are('public', 'cuentas', 'cuentas: miembros agregan', array['authenticated'],
  'cuentas: la de agregar es solo para authenticated');
select matches(
  obj_description('private.normalizar_cuenta()'::regprocedure, 'pg_proc'),
  'único freno',
  'private.normalizar_cuenta dice que es el único freno al cambio de usuario'
);

-- ---------------------------------------------------------------------------------------
-- La base normaliza el usuario (como postgres: vale para todos, también el importador)
-- ---------------------------------------------------------------------------------------
insert into public.cuentas (persona_id, red, usuario, usuario_norm) values
  ('pruebab:manual', 'TIK_TOK', '  @@Mixto.Handle// ', 'cualquier-cosa');
select is(
  (select usuario_norm from public.cuentas where persona_id = 'pruebab:manual' and red = 'TIK_TOK'),
  'mixto.handle',
  'usuario_norm lo calcula el trigger (trim, minúsculas, sin @ al inicio ni / al final), no el cliente'
);
select is(
  (select usuario_norm from public.cuentas where persona_id = 'pruebab:importada' and red = 'INSTA'),
  'importadab', 'un usuario ya normal queda igual'
);

-- ---------------------------------------------------------------------------------------
-- equipo
-- ---------------------------------------------------------------------------------------
-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'pruebab:%' and m.email like 'prueba.%.b@%' and m.user_id is not null;

set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.equipo.b@vonraab.com"}';

select lives_ok(
  $$insert into public.cuentas (persona_id, red, usuario, link) values ('pruebab:importada', 'YOUTUBE', '@NuevaRed', 'https://example.com/nuevared')$$,
  'equipo: agrega una red nueva a una persona importada, sin mandar usuario_norm'
);
select is(
  (select usuario_norm from public.cuentas where persona_id = 'pruebab:importada' and red = 'YOUTUBE'),
  'nuevared', 'equipo: la red nueva queda con usuario_norm normalizado por la base'
);
select lives_ok(
  $$insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('pruebab:importada', 'TWEET', 'otraB', 'inventado-por-el-cliente')$$,
  'equipo: si manda usuario_norm, la base igual lo acepta…'
);
select is(
  (select usuario_norm from public.cuentas where persona_id = 'pruebab:importada' and red = 'TWEET'),
  'otrab', '…y lo sobrescribe con el normalizado'
);

select throws_ok(sql, '42501', null::text, 'equipo: no puede agregar a una persona importada una red con ' || que)
from (values
  ('seguidores inventados', $$insert into public.cuentas (persona_id, red, usuario, seg) values ('pruebab:importada', 'TIK_TOK', 'segb', 999999)$$),
  ('engagement inventado', $$insert into public.cuentas (persona_id, red, usuario, er) values ('pruebab:importada', 'TIK_TOK', 'erb', 0.5)$$),
  ('tramo inventado', $$insert into public.cuentas (persona_id, red, usuario, tramo) values ('pruebab:importada', 'TIK_TOK', 'tramob', 'Celebrity')$$),
  ('audiencia inventada', $$insert into public.cuentas (persona_id, red, usuario, audiencia) values ('pruebab:importada', 'TIK_TOK', 'audb', '{"muj":90}')$$),
  ('extra inventado', $$insert into public.cuentas (persona_id, red, usuario, extra) values ('pruebab:importada', 'TIK_TOK', 'extrab', '{"posts":9}')$$)
) as v(que, sql);
select throws_ok(
  $$insert into public.cuentas (persona_id, red, usuario, created_at) values ('pruebab:importada', 'TIK_TOK', 'fechab', now())$$,
  '42501', null::text, 'equipo: no puede fijar columnas que pone la base (created_at)'
);
select lives_ok(
  $$insert into public.cuentas (persona_id, red, usuario, seg, tramo) values ('pruebab:manual', 'INSTA', 'manualb', 1200, 'Nano')$$,
  'equipo: en su alta manual sí escribe los seguidores (como siempre)'
);
select lives_ok(
  $$insert into public.cuentas (persona_id, red, usuario, extra) values ('pruebab:manual', 'YOUTUBE', 'manualyt', '{"posts":3,"alias":["importadab"]}')$$,
  'equipo: en su alta manual escribe extra…'
);
select is(
  (select extra from public.cuentas where persona_id = 'pruebab:manual' and red = 'YOUTUBE'),
  '{"posts":3}'::jsonb, '…pero el alias lo pone solo la base (si lo manda, se descarta)'
);

select isnt_empty(
  $$update public.cuentas set link = 'https://example.com/importadab' where persona_id = 'pruebab:importada' and red = 'INSTA' returning 1$$,
  'equipo: edita el link de una red'
);
select isnt_empty(
  $$update public.cuentas set usuario_norm = 'basura' where persona_id = 'pruebab:importada' and red = 'INSTA' returning 1$$,
  'equipo: tocar solo usuario_norm no cambia nada…'
);
select is(
  (select usuario_norm from public.cuentas where persona_id = 'pruebab:importada' and red = 'INSTA'),
  'importadab', '…la base lo vuelve a calcular desde el usuario'
);
select throws_ok(
  $$update public.cuentas set usuario = 'robadob' where persona_id = 'pruebab:importada' and red = 'INSTA'$$,
  '42501', null::text, 'equipo: no puede corregir el usuario de una red'
);
select throws_ok(
  $$update public.cuentas set seg = 1 where persona_id = 'pruebab:importada'$$,
  '42501', null::text, 'equipo: tampoco los seguidores'
);
select is(
  (select usuario from public.cuentas where persona_id = 'pruebab:importada' and red = 'INSTA'),
  'importadab', 'equipo: el usuario sigue igual'
);

-- estado de un creador (RPC)
select results_eq(
  $$select persona_id, extra from public.guardar_estado_creador('pruebab:camp', array['pruebab:otro-id', 'pruebab:importada'], 'acepto')$$,
  $$values ('pruebab:importada'::text, '{"canje":"producto","estado":"acepto"}'::jsonb)$$,
  'equipo: guardar_estado_creador cambia solo extra.estado de esa fila y la devuelve'
);
select is(
  (select extra from public.campana_creadores where campana_id = 'pruebab:otra'),
  '{"estado":"invitado"}'::jsonb, 'equipo: la misma persona en otra campaña no cambia'
);
select throws_ok(
  $$select * from public.guardar_estado_creador('pruebab:camp', array['pruebab:importada'], 'cualquiera')$$,
  '22023', null::text, 'equipo: un estado que no existe se rechaza'
);
select is_empty(
  $$select * from public.guardar_estado_creador('pruebab:camp', array['pruebab:nadie'], 'publico')$$,
  'equipo: si la persona no está en la campaña no toca nada'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- admin: corrige el usuario; el handle anterior queda como alias
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.admin.b@vonraab.com"}';
select isnt_empty(
  $$update public.cuentas set usuario = '@CorregidoB', link = 'https://example.com/corregidob'
    where persona_id = 'pruebab:importada' and red = 'INSTA' returning 1$$,
  'admin: corrige el usuario de una red'
);
reset role;

select results_eq(
  $$select usuario, usuario_norm, extra from public.cuentas where persona_id = 'pruebab:importada' and red = 'INSTA'$$,
  $$values ('@CorregidoB'::text, 'corregidob'::text, '{"sc":0,"alias":["importadab"]}'::jsonb)$$,
  'admin: queda el usuario nuevo, normalizado por la base, y el handle anterior en extra.alias'
);

set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.admin.b@vonraab.com"}';
select isnt_empty(
  $$update public.cuentas set usuario = 'otraVezB' where persona_id = 'pruebab:importada' and red = 'INSTA' returning 1$$,
  'admin: lo corrige otra vez'
);
reset role;
select is(
  (select extra -> 'alias' from public.cuentas where persona_id = 'pruebab:importada' and red = 'INSTA'),
  '["importadab","corregidob"]'::jsonb, 'los alias se acumulan, sin repetirse'
);

-- el importador (service_role) reescribe extra sin alias: la base no lo pierde
set local role service_role;
set local request.jwt.claims to '{"role":"service_role"}';
update public.cuentas set extra = '{"sc":1}' where persona_id = 'pruebab:importada' and red = 'INSTA';
reset role;
select is(
  (select extra from public.cuentas where persona_id = 'pruebab:importada' and red = 'INSTA'),
  '{"sc":1,"alias":["importadab","corregidob"]}'::jsonb,
  'una carga que reescribe extra conserva el alias'
);

-- ---------------------------------------------------------------------------------------
-- sin membresía y anon
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000003","role":"authenticated","email":"prueba.sinacceso.b@vonraab.com"}';
select throws_ok(
  $$insert into public.cuentas (persona_id, red, usuario) values ('pruebab:importada', 'TIK_TOK', 'sinb')$$,
  '42501', null::text, 'sin membresía: no agrega redes'
);
select is_empty(
  $$select * from public.guardar_estado_creador('pruebab:camp', array['pruebab:importada'], 'publico')$$,
  'sin membresía: guardar_estado_creador no toca nada'
);
reset role;
select is(
  (select extra ->> 'estado' from public.campana_creadores where campana_id = 'pruebab:camp'),
  'acepto', 'sin membresía: el estado quedó como estaba'
);

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok(
  $$select * from public.guardar_estado_creador('pruebab:camp', array['pruebab:importada'], 'publico')$$,
  '42501', null::text, 'anon: no puede llamar a guardar_estado_creador'
);
reset role;

select * from finish();
rollback;
