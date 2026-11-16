-- S61 (H-bug 7) · guardar_estado_creador con una persona fundida de dos ids.
--
-- Una persona fundida tiene varias filas en campana_creadores (una por plantilla). La RPC cambiaba solo la del
-- primer id del arreglo: si una importación cambia el orden de la fusión, el Radar lee la otra fila y el estado
-- "vuelve atrás". Ahora cambia todas las filas de p_persona_ids en esa campaña, y nada fuera de ella.
--
-- Todo lo de acá es sintético y no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c6100000-0000-4000-8000-000000000001', 'prueba.equipo.s61@vonraab.com', 'authenticated', 'authenticated'),
  ('c6100000-0000-4000-8000-000000000002', 'prueba.sinacceso.s61@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba.equipo.s61@vonraab.com', 'equipo');

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('s61:fundida-a', 'fundidas61', 'fundidas61', 'import'),
  ('s61:fundida-b', 'fundidas61', 'fundidas61', 'import'),
  ('s61:otra', 'otras61', 'otras61', 'import');
insert into public.campanas (id, nombre, origen) values
  ('s61:camp', 'Campaña S61', 'radar'),
  ('s61:otra-camp', 'Otra campaña S61', 'radar');
insert into public.campana_creadores (campana_id, persona_id, piezas, extra) values
  ('s61:camp', 's61:fundida-a', 1, '{"canje":5000,"estado":"invitado"}'),
  ('s61:camp', 's61:fundida-b', 1, '{"redes":["INSTA"]}'),
  ('s61:camp', 's61:otra', 1, '{"estado":"invitado"}'),
  ('s61:otra-camp', 's61:fundida-a', 1, '{"estado":"invitado"}');

-- ---------------------------------------------------------------------------------------
-- equipo
-- ---------------------------------------------------------------------------------------
-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 's61:%' and m.email like 'prueba.equipo.s61@%' and m.user_id is not null;

set local role authenticated;
set local request.jwt.claims to '{"sub":"c6100000-0000-4000-8000-000000000001","role":"authenticated","email":"prueba.equipo.s61@vonraab.com"}';

select results_eq(
  $$select persona_id, extra from public.guardar_estado_creador('s61:camp', array['s61:fundida-a', 's61:fundida-b'], 'acepto')
    order by persona_id$$,
  $$values ('s61:fundida-a'::text, '{"canje":5000,"estado":"acepto"}'::jsonb),
           ('s61:fundida-b'::text, '{"redes":["INSTA"],"estado":"acepto"}'::jsonb)$$,
  'equipo: con una persona fundida de dos ids cambia las dos filas de la campaña y las devuelve'
);
select results_eq(
  $$select extra ->> 'estado' from public.guardar_estado_creador('s61:camp', array['s61:fundida-b', 's61:fundida-a'], 'publico')
    order by persona_id$$,
  $$values ('publico'::text), ('publico'::text)$$,
  'equipo: con los ids en el otro orden (otra fusión) también cambia las dos'
);
select is(
  (select extra ->> 'estado' from public.campana_creadores where campana_id = 's61:camp' and persona_id = 's61:otra'),
  'invitado', 'equipo: otra persona de la misma campaña no cambia'
);
select is(
  (select extra ->> 'estado' from public.campana_creadores where campana_id = 's61:otra-camp'),
  'invitado', 'equipo: la misma persona en otra campaña no cambia'
);
select is_empty(
  $$select * from public.guardar_estado_creador('s61:camp', array['s61:nadie'], 'acepto')$$,
  'equipo: si ningún id está en la campaña no toca nada'
);
select throws_ok(
  $$select * from public.guardar_estado_creador('s61:camp', array['s61:fundida-a'], 'cualquiera')$$,
  '22023', null::text, 'equipo: un estado que no existe se rechaza'
);
reset role;

-- ---------------------------------------------------------------------------------------
-- sin membresía y anon
-- ---------------------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"c6100000-0000-4000-8000-000000000002","role":"authenticated","email":"prueba.sinacceso.s61@vonraab.com"}';
select is_empty(
  $$select * from public.guardar_estado_creador('s61:camp', array['s61:fundida-a', 's61:fundida-b'], 'invitado')$$,
  'sin membresía: no toca nada'
);
reset role;
select is(
  (select count(*)::int from public.campana_creadores where campana_id = 's61:camp' and extra ->> 'estado' = 'publico'),
  2, 'sin membresía: las dos filas quedaron como estaban'
);

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select throws_ok(
  $$select * from public.guardar_estado_creador('s61:camp', array['s61:fundida-a'], 'acepto')$$,
  '42501', null::text, 'anon: no puede llamar a guardar_estado_creador'
);
reset role;

select ok(
  (select prosecdef = false from pg_proc where oid = 'public.guardar_estado_creador(text, text[], text)'::regprocedure),
  'guardar_estado_creador sigue siendo security invoker (aplica la RLS de miembros)'
);

select * from finish();
rollback;
