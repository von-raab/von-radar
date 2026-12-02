-- S32 · campana_pasos: los pasos manuales de cada campaña con su fecha.
--
--   * Estructura: la tabla, sus columnas, la FK a campanas (en cascada) y el índice de lo pendiente.
--   * RLS como campana_creadores: anon nada; autenticado sin membresía ve 0 y no escribe; un miembro
--     lee, agrega, marca y borra los pasos de cualquier campaña.
--   * La marca de "hecho" la firma la base: `hecho_at` queda en now() y `hecho_por` en auth.uid(),
--     mande lo que mande el cliente; desmarcar deja los dos en null; volver a marcar no cambia la firma.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c0000000-0000-4000-8000-000000000001', 'prueba32.a@vonraab.com', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000002', 'prueba32.b@vonraab.com', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-000000000003', 'prueba32.sin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba32.a@vonraab.com', 'equipo'),
  ('prueba32.b@vonraab.com', 'equipo');
insert into public.campanas (id, nombre, origen, desde, hasta) values
  ('prueba32:camp', 'Campaña 32', 'radar', '2026-10-01', '2026-10-30');
insert into public.campana_pasos (campana_id, paso, vence) values
  ('prueba32:camp', 'Dejar la campaña bajo seguimiento', '2026-10-02');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba32:%' and m.email like 'prueba32.%' and m.user_id is not null;

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_table('public', 'campana_pasos', 'existe campana_pasos');
select col_is_pk('public', 'campana_pasos', 'id', 'campana_pasos.id es la clave');
select col_is_fk('public', 'campana_pasos', 'campana_id', 'campana_pasos.campana_id apunta a campanas');
select col_not_null('public', 'campana_pasos', 'paso', 'campana_pasos.paso es obligatorio');
select col_type_is('public', 'campana_pasos', 'vence', 'date', 'campana_pasos.vence es date');
select col_type_is('public', 'campana_pasos', 'hecho_at', 'timestamp with time zone', 'campana_pasos.hecho_at es timestamptz');
select col_type_is('public', 'campana_pasos', 'responsable', 'uuid', 'campana_pasos.responsable es uuid');
select col_type_is('public', 'campana_pasos', 'hecho_por', 'uuid', 'campana_pasos.hecho_por es uuid');
select col_is_fk('public', 'campana_pasos', 'responsable', 'campana_pasos.responsable apunta a auth.users');
select col_is_fk('public', 'campana_pasos', 'hecho_por', 'campana_pasos.hecho_por apunta a auth.users');
select has_index('public', 'campana_pasos', 'campana_pasos_pendientes_idx', 'índice de los pasos pendientes por fecha');
select throws_ok(
  $$insert into public.campana_pasos (campana_id, paso) values ('prueba32:camp', '   ')$$,
  '23514', null::text, 'un paso sin texto no entra'
);
select throws_ok(
  $$insert into public.campana_pasos (campana_id, paso) values ('prueba32:no-existe', 'x')$$,
  '23503', null::text, 'un paso de una campaña que no existe no entra'
);

-- =======================================================================================
-- 2. anon: nada
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok('select 1 from public.campana_pasos', '42501', null::text, 'anon: no puede leer campana_pasos');
select throws_ok(
  $$insert into public.campana_pasos (campana_id, paso) values ('prueba32:camp', 'anon')$$,
  '42501', null::text, 'anon: no puede agregar pasos'
);
reset role;

-- =======================================================================================
-- 3. Autenticado sin membresía: ve 0 filas y no escribe
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select is_empty('select 1 from public.campana_pasos', 'sin membresía: no ve pasos');
select throws_ok(
  $$insert into public.campana_pasos (campana_id, paso) values ('prueba32:camp', 'sin')$$,
  '42501', null::text, 'sin membresía: no puede agregar pasos'
);
select is_empty(
  $$update public.campana_pasos set hecho_at = now() returning 1$$,
  'sin membresía: no puede marcar pasos'
);
select is_empty($$delete from public.campana_pasos returning 1$$, 'sin membresía: no puede borrar pasos');
reset role;

-- =======================================================================================
-- 4. Miembro A: lee, agrega y marca; la firma la pone la base
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}';

select results_eq(
  'select count(*)::int from public.campana_pasos where campana_id = ''prueba32:camp''',
  array[1], 'equipo: ve los pasos de la campaña'
);
select lives_ok(
  $$insert into public.campana_pasos (campana_id, paso, vence, responsable)
    values ('prueba32:camp', 'Despachar los productos', '2026-10-20', 'c0000000-0000-4000-8000-000000000002')$$,
  'equipo: puede agregar pasos (con responsable)'
);
select is(
  (select hecho_at from public.campana_pasos where paso = 'Despachar los productos'), null,
  'un paso nuevo nace pendiente'
);

-- al crear con hecho_at, también lo firma la base
select lives_ok(
  $$insert into public.campana_pasos (campana_id, paso, hecho_at, hecho_por)
    values ('prueba32:camp', 'Ya hecho al crear', '2000-01-01', 'c0000000-0000-4000-8000-000000000002')$$,
  'equipo: puede crear un paso ya hecho'
);
select is(
  (select array[hecho_por::text, (hecho_at > now() - interval '1 minute')::text]
     from public.campana_pasos where paso = 'Ya hecho al crear'),
  array['c0000000-0000-4000-8000-000000000001', 'true'],
  'al crearlo hecho, la base firma con quien lo creó y con la hora de ahora'
);

-- marcar: el cliente manda una fecha cualquiera y otro autor; la base pone la suya
select isnt_empty(
  $$update public.campana_pasos set hecho_at = '2000-01-01', hecho_por = 'c0000000-0000-4000-8000-000000000002'
    where paso = 'Dejar la campaña bajo seguimiento' returning 1$$,
  'equipo: puede marcar un paso como hecho'
);
select is(
  (select array[hecho_por::text, (hecho_at > now() - interval '1 minute')::text]
     from public.campana_pasos where paso = 'Dejar la campaña bajo seguimiento'),
  array['c0000000-0000-4000-8000-000000000001', 'true'],
  'la marca queda firmada por quien marcó y con la hora de la base'
);
reset role;

-- =======================================================================================
-- 5. Miembro B: ve lo de A, no puede cambiar la firma, sí desmarcar y volver a marcar
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}';

select results_eq(
  'select count(*)::int from public.campana_pasos where campana_id = ''prueba32:camp''',
  array[3], 'otro miembro ve los mismos pasos'
);
select isnt_empty(
  $$update public.campana_pasos set hecho_por = 'c0000000-0000-4000-8000-000000000002'
    where paso = 'Dejar la campaña bajo seguimiento' returning 1$$,
  'B puede tocar la fila'
);
select is(
  (select hecho_por from public.campana_pasos where paso = 'Dejar la campaña bajo seguimiento'),
  'c0000000-0000-4000-8000-000000000001'::uuid,
  'pero la firma de un paso ya hecho no cambia'
);
select isnt_empty(
  $$update public.campana_pasos set hecho_at = null where paso = 'Dejar la campaña bajo seguimiento' returning 1$$,
  'B puede desmarcar un paso'
);
select is(
  (select array[hecho_at::text, hecho_por::text] from public.campana_pasos where paso = 'Dejar la campaña bajo seguimiento'),
  array[null, null],
  'desmarcado: sin fecha ni autor'
);
select isnt_empty(
  $$update public.campana_pasos set hecho_at = now() where paso = 'Dejar la campaña bajo seguimiento' returning 1$$,
  'B puede volver a marcarlo'
);
select is(
  (select hecho_por from public.campana_pasos where paso = 'Dejar la campaña bajo seguimiento'),
  'c0000000-0000-4000-8000-000000000002'::uuid,
  'y ahora la firma es de B'
);
select isnt_empty(
  $$delete from public.campana_pasos where paso = 'Ya hecho al crear' returning 1$$,
  'equipo: puede borrar pasos'
);
reset role;

-- =======================================================================================
-- 6. Borrar la campaña se lleva sus pasos
-- =======================================================================================
delete from public.campanas where id = 'prueba32:camp';
select is_empty(
  $$select 1 from public.campana_pasos where campana_id = 'prueba32:camp'$$,
  'sin la campaña no quedan pasos'
);

select * from finish();
rollback;
