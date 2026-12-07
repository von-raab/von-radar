-- S119, ajuste del 2026-12-02 (migración contactos_sin_tope_en_campanas): quien trabaja con los contactos no se topa
-- con barreras; el tope es para quien recorre la base entera (una sesión robada).
--
--   * Los creadores de las campañas que la persona ve (private.campanas_visibles(), la regla de la RLS de
--     campana_creadores, S81) se leen sin tope, de a uno o en grupo (hasta 1000 ids por llamada). Se anotan igual.
--   * Fuera de esas campañas, el tope sube de 200 a 2000 personas distintas por hora (VR016 sin devolver ni anotar).
--   * Un admin no tiene tope (se anota igual). Sin membresía, nada.
--
-- Todo sintético: A admin, E y F equipo, N sin membresía.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1191000-0000-4000-8000-00000000000a', 'prueba1191.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c1191000-0000-4000-8000-00000000000e', 'prueba1191.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c1191000-0000-4000-8000-0000000000f0', 'prueba1191.otra@vonraab.com', 'authenticated', 'authenticated'),
  ('c1191000-0000-4000-8000-00000000000f', 'prueba1191.nadie@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba1191.admin@vonraab.com', 'admin'),
  ('prueba1191.equipo@vonraab.com', 'equipo'),
  ('prueba1191.otra@vonraab.com', 'equipo');

\ir _como.psql
create function pruebas.como(p_quien text) returns void language sql as $$
  select pruebas.como_sub(case p_quien when 'A' then 'c1191000-0000-4000-8000-00000000000a'
    when 'E' then 'c1191000-0000-4000-8000-00000000000e' when 'F' then 'c1191000-0000-4000-8000-0000000000f0'
    else 'c1191000-0000-4000-8000-00000000000f' end,
    case p_quien when 'A' then 'aal2' else 'aal1' end) $$;
grant execute on function pruebas.como(text) to authenticated, anon;

-- 1200 creadores con contacto: 1..1000 en la campaña de E, 1001..1100 en la de F (E no la ve), 1101..1200 en ninguna
insert into public.personas (id, usuario, usuario_norm, origen)
select 'p1191:' || g, 'sintetica_1191_' || g, 'sintetica_1191_' || g, 'import' from generate_series(1, 1200) g;
insert into public.contactos (persona_id, telefono)
select 'p1191:' || g, '+00 0 0000 ' || g from generate_series(1, 1200) g;
-- cada una crea su campaña desde la app (la firma pone created_by) y suma sus creadores
set local role authenticated;
select pruebas.como('E');
insert into public.campanas (id, nombre) values ('c1191:e', 'Campaña sintética de E');
insert into public.campana_creadores (campana_id, persona_id) select 'c1191:e', 'p1191:' || g from generate_series(1, 1000) g;
select pruebas.como('F');
insert into public.campanas (id, nombre) values ('c1191:f', 'Campaña sintética de F');
insert into public.campana_creadores (campana_id, persona_id)
select 'c1191:f', 'p1191:' || g from generate_series(1001, 1100) g;
reset role;

-- E ya leyó 1999 personas fuera de sus campañas en la última hora (a una del tope)
insert into private.lecturas_contacto (user_id, persona_id)
select 'c1191000-0000-4000-8000-00000000000e', 'relleno1191:' || g from generate_series(1, 1999) g;

-- =======================================================================================
-- 1. Sus campañas: sin tope, en grupo
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
select is((select count(*)::int from public.contacto_de(array(select 'p1191:' || g from generate_series(1, 1000) g))),
  1000, 'S119b: con 1999 fuera en la hora, E lee de una vez los 1000 creadores de su campaña');
select is((select count(*)::int from public.contacto_de(array(select 'p1191:' || g from generate_series(1, 1000) g))),
  1000, 'S119b: y otra vez (los de sus campañas no suman al tope)');
select throws_ok($$select * from public.contacto_de(array(select 'x' || g from generate_series(1, 1001) g))$$,
  '22023', null::text, 'S119b: más de 1000 ids por llamada, error');
reset role;
select is((select count(*)::int from private.lecturas_contacto
            where user_id = 'c1191000-0000-4000-8000-00000000000e' and persona_id like 'p1191:%'), 2000,
  'S119b: lo leído de sus campañas queda anotado igual (Auditoría)');

-- =======================================================================================
-- 2. Fuera de sus campañas: el tope alto
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
select is((select count(*)::int from public.contacto_de(array['p1191:1101'])), 1,
  'S119b: fuera de sus campañas, la persona 2000 de la hora pasa');
select throws_ok($$select * from public.contacto_de(array['p1191:1102'])$$, 'VR016', null::text,
  'S119b: la 2001 fuera de sus campañas: VR016');
select throws_ok($$select * from public.contacto_de(array['p1191:1001'])$$, 'VR016', null::text,
  'S119b: la campaña de otra persona (que E no ve) cuenta como fuera');
select is((select count(*)::int from public.contacto_de(array['p1191:7', 'p1191:1101'])), 2,
  'S119b: en el tope, los de su campaña y los ya leídos siguen andando');
select pruebas.como('F');
select is((select count(*)::int from public.contacto_de(array(select 'p1191:' || g from generate_series(1001, 1100) g))),
  100, 'S119b: F lee los de su campaña');
reset role;
-- lo de hace más de una hora no cuenta: F leyó 2500 fuera de sus campañas hace dos horas
insert into private.lecturas_contacto (user_id, persona_id, en)
select 'c1191000-0000-4000-8000-0000000000f0', 'viejo1191:' || g, now() - interval '2 hours' from generate_series(1, 2500) g;
set local role authenticated;
select pruebas.como('F');
select is((select count(*)::int from public.contacto_de(array['p1191:1101'])), 1,
  'S119b: lo leído hace más de una hora no cuenta para el tope');
reset role;
select is((select count(*)::int from private.lecturas_contacto where persona_id in ('p1191:1102', 'p1191:1001')
            and user_id = 'c1191000-0000-4000-8000-00000000000e'), 0, 'S119b: lo que el tope frenó no se anota');

-- =======================================================================================
-- 3. Admin sin tope; sin membresía, nada
-- =======================================================================================
insert into private.lecturas_contacto (user_id, persona_id)
select 'c1191000-0000-4000-8000-00000000000a', 'relleno1191a:' || g from generate_series(1, 5000) g;
set local role authenticated;
select pruebas.como('A');
select is((select count(*)::int from public.contacto_de(array(select 'p1191:' || g from generate_series(1001, 1200) g))),
  200, 'S119b: un admin con 5000 en la hora sigue leyendo (sin tope)');
select pruebas.como('N');
select throws_ok($$select * from public.contacto_de(array['p1191:1'])$$, '42501', null::text,
  'S119b: sin membresía, nada (ni de una campaña)');
reset role;
select is((select count(*)::int from private.lecturas_contacto where user_id = 'c1191000-0000-4000-8000-00000000000a'
            and persona_id like 'p1191:%'), 200, 'S119b: lo del admin queda anotado');
select is((select count(*)::int from private.lecturas_contacto
            where user_id = 'c1191000-0000-4000-8000-00000000000f'), 0, 'S119b: ni lo del no miembro');

select * from finish();
rollback;
