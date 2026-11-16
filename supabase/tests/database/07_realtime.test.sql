-- S47 · Cambios en vivo: la publicación de Realtime y la firma de campana_creadores y campana_pasos.
--
--   * La publicación `supabase_realtime` existe, publica INSERT, UPDATE y DELETE y tiene las cuatro tablas del
--     trabajo compartido (campanas, campana_creadores, campana_pasos, propuestas), y ninguna con datos de contacto.
--   * Las cuatro siguen con la identidad de réplica por defecto (un DELETE trae solo la clave primaria).
--   * `updated_by` de campana_creadores y campana_pasos lo pone la base con auth.uid(), mande lo que mande el cliente.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c0000000-0000-4000-8000-000000000001', 'prueba47.a@vonraab.com', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000002', 'prueba47.b@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba47.a@vonraab.com', 'equipo'),
  ('prueba47.b@vonraab.com', 'equipo');
insert into public.campanas (id, nombre, origen) values ('prueba47:camp', 'Campaña 47', 'radar');
insert into public.personas (id, usuario, usuario_norm, origen) values ('prueba47:p1', 'prueba47_uno', 'prueba47_uno', 'manual');
insert into public.campana_creadores (campana_id, persona_id) values ('prueba47:camp', 'prueba47:p1');
insert into public.campana_pasos (campana_id, paso) values ('prueba47:camp', 'Paso 47');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba47:%' and m.email like 'prueba47.%' and m.user_id is not null;

-- =======================================================================================
-- 1. La publicación
-- =======================================================================================
select ok(exists (select 1 from pg_publication where pubname = 'supabase_realtime'), 'existe la publicación supabase_realtime');
select ok((select pubinsert and pubupdate and pubdelete from pg_publication where pubname = 'supabase_realtime'),
  'supabase_realtime publica INSERT, UPDATE y DELETE');
select set_has(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  $$values ('campanas'), ('campana_creadores'), ('campana_pasos'), ('propuestas')$$,
  'supabase_realtime tiene las cuatro tablas del trabajo compartido');
select set_hasnt(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  $$values ('contactos'), ('despachos'), ('miembros'), ('personas'), ('ediciones')$$,
  'supabase_realtime no publica datos de contacto ni otras tablas');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('campanas', 'campana_creadores', 'campana_pasos', 'propuestas')
      and c.relreplident = 'd'),
  4, 'las cuatro tablas siguen con replica identity por defecto (un DELETE trae solo la clave)');

-- =======================================================================================
-- 2. La firma de updated_by
-- =======================================================================================
select col_type_is('public', 'campana_creadores', 'updated_by', 'uuid', 'campana_creadores.updated_by es uuid');
select col_is_fk('public', 'campana_creadores', 'updated_by', 'campana_creadores.updated_by apunta a auth.users');
select has_index('public', 'campana_creadores', 'campana_creadores_updated_by_idx', 'índice en campana_creadores.updated_by');
select col_type_is('public', 'campana_pasos', 'updated_by', 'uuid', 'campana_pasos.updated_by es uuid');
select col_is_fk('public', 'campana_pasos', 'updated_by', 'campana_pasos.updated_by apunta a auth.users');
select has_index('public', 'campana_pasos', 'campana_pasos_updated_by_idx', 'índice en campana_pasos.updated_by');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c0000000-0000-4000-8000-000000000001","email":"prueba47.a@vonraab.com","role":"authenticated"}', true);

-- A cambia la participación queriendo firmar como B: la base pone a A.
update public.campana_creadores set piezas = 2, updated_by = 'c0000000-0000-4000-8000-000000000002'
  where campana_id = 'prueba47:camp' and persona_id = 'prueba47:p1';
select is((select updated_by from public.campana_creadores where campana_id = 'prueba47:camp'),
  'c0000000-0000-4000-8000-000000000001'::uuid, 'campana_creadores: updated_by es quien cambió, no lo que mandó');

update public.campana_pasos set hecho_at = now(), updated_by = 'c0000000-0000-4000-8000-000000000002'
  where campana_id = 'prueba47:camp';
select is((select updated_by from public.campana_pasos where campana_id = 'prueba47:camp'),
  'c0000000-0000-4000-8000-000000000001'::uuid, 'campana_pasos: updated_by es quien cambió');
select is((select hecho_por from public.campana_pasos where campana_id = 'prueba47:camp'),
  'c0000000-0000-4000-8000-000000000001'::uuid, 'campana_pasos: la firma de "hecho" sigue igual');

-- B agrega un paso: queda a su nombre.
select set_config('request.jwt.claims',
  '{"sub":"c0000000-0000-4000-8000-000000000002","email":"prueba47.b@vonraab.com","role":"authenticated"}', true);
insert into public.campana_pasos (campana_id, paso) values ('prueba47:camp', 'Paso 47 de B');
select is((select updated_by from public.campana_pasos where paso = 'Paso 47 de B'),
  'c0000000-0000-4000-8000-000000000002'::uuid, 'campana_pasos: un paso nuevo queda a nombre de quien lo agrega');

reset role;
select * from finish();
rollback;
