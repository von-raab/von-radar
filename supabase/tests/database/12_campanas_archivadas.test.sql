-- S68 · campanas.archivada_en: archivar una campaña (nunca borrarla desde la UI).
--
--   * Estructura: la columna existe, es timestamptz y admite null (null = no archivada).
--   * La fecha la pone la base: al archivar queda en now() mande lo que mande el cliente; si ya estaba archivada
--     no cambia; desarchivar (null) la deja en null. Archivar sube la versión y firma updated_by, como cualquier
--     edición (la RLS de UPDATE de siempre: un miembro sí, sin membresía no).
--   * Al crear una campaña ya archivada, también firma la base.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c6800000-0000-4000-8000-000000000001', 'prueba68.a@vonraab.com', 'authenticated', 'authenticated'),
  ('c6800000-0000-4000-8000-000000000003', 'prueba68.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba68.a@vonraab.com', 'equipo');
insert into public.campanas (id, nombre, origen, desde, hasta) values
  ('prueba68:camp', 'Campaña 68', 'radar', '2026-10-01', '2026-10-30');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba68:%' and m.email like 'prueba68.%' and m.user_id is not null;

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_column('public', 'campanas', 'archivada_en', 'existe campanas.archivada_en');
select col_type_is('public', 'campanas', 'archivada_en', 'timestamp with time zone', 'campanas.archivada_en es timestamptz');
select col_is_null('public', 'campanas', 'archivada_en', 'campanas.archivada_en admite null (no archivada)');
select is((select archivada_en from public.campanas where id = 'prueba68:camp'), null, 'una campaña nace sin archivar');

-- =======================================================================================
-- 2. Sin membresía: no archiva
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"c6800000-0000-4000-8000-000000000003","role":"authenticated"}';
select is_empty(
  $$update public.campanas set archivada_en = now() where id = 'prueba68:camp' returning 1$$,
  'sin membresía: no puede archivar'
);
reset role;

-- =======================================================================================
-- 3. Un miembro archiva: la fecha la pone la base, y sube la versión con su firma
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"c6800000-0000-4000-8000-000000000001","role":"authenticated"}';

select isnt_empty(
  $$update public.campanas set archivada_en = '2000-01-01' where id = 'prueba68:camp' returning 1$$,
  'equipo: puede archivar una campaña'
);
select is(
  (select array[(archivada_en > now() - interval '1 minute')::text, version::text, updated_by::text]
     from public.campanas where id = 'prueba68:camp'),
  array['true', '2', 'c6800000-0000-4000-8000-000000000001'],
  'archivada con la hora de la base, una versión más y firmada por quien archivó'
);

-- volver a mandar otra fecha no la cambia
select lives_ok(
  $$update public.campanas set archivada_en = '2001-01-01' where id = 'prueba68:camp'$$,
  'equipo: puede volver a mandar la fecha'
);
select is(
  (select (archivada_en > now() - interval '1 minute') from public.campanas where id = 'prueba68:camp'),
  true, 'ya archivada: la fecha no se cambia'
);

-- editar otra cosa no la desarchiva
select lives_ok(
  $$update public.campanas set nombre = 'Campaña 68 editada' where id = 'prueba68:camp'$$,
  'equipo: puede editar una archivada'
);
select isnt(
  (select archivada_en from public.campanas where id = 'prueba68:camp'), null,
  'editar el nombre no la desarchiva'
);

-- desarchivar
select isnt_empty(
  $$update public.campanas set archivada_en = null where id = 'prueba68:camp' returning 1$$,
  'equipo: puede desarchivar'
);
select is(
  (select archivada_en from public.campanas where id = 'prueba68:camp'), null,
  'desarchivada: vuelve a null'
);

-- creada ya archivada: también la fecha de la base
select lives_ok(
  $$insert into public.campanas (id, nombre, origen, archivada_en) values ('prueba68:otra', 'Otra 68', 'radar', '2000-01-01')$$,
  'equipo: puede crear una campaña archivada'
);
select is(
  (select (archivada_en > now() - interval '1 minute') from public.campanas where id = 'prueba68:otra'),
  true, 'al crearla archivada, la fecha es la de la base'
);
reset role;

select * from finish();
rollback;
