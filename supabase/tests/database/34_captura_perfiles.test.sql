-- S101 · Captura: perfiles y seguidores (migración captura_perfiles; docs/captura-automatica.md §5.4 y §9).
--
--   private.recalcular_seg_persona(persona)  personas.seg = la suma de sus cuentas y su tramo, con los cortes de
--                        tramoDe (src/calculo/personas.js): 10.000 Micro, 100.000 Macro, 1.000.000 Celebrity. Sin
--                        cuentas, no toca nada; si ya está igual, no escribe (no sube la versión). Security invoker.
--   public.recalcular_seg_personas(personas[])  lo que llama la función `captura` (service_role) después de escribir
--                        cuentas.seg. Solo service_role: ni anon ni authenticated pueden llamarla.
--
-- Todo sintético.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1010000-0000-4000-8000-00000000000a', 'prueba101.admin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values ('prueba101.admin@vonraab.com', 'admin', 'Admin Cientouno');

insert into public.personas (id, usuario, usuario_norm, origen, seg, tramo) values
  ('prueba101:p1', 'sintetica_1011', 'sintetica_1011', 'manual', 5000, 'Nano'),
  ('prueba101:p2', 'sintetica_1012', 'sintetica_1012', 'manual', 7, 'Nano'),
  ('prueba101:p3', 'sintetica_1013', 'sintetica_1013', 'manual', 42, 'Nano');
insert into public.cuentas (persona_id, red, usuario, usuario_norm, seg, extra) values
  ('prueba101:p1', 'INSTA', 'sintetica_1011', 'sintetica_1011', 12340, '{"seg_fuente": "apify", "seg_fecha": "2026-11-16"}'),
  ('prueba101:p1', 'TIK_TOK', 'sintetica_1011', 'sintetica_1011', 90000, '{}'),
  ('prueba101:p2', 'INSTA', 'sintetica_1012', 'sintetica_1012', 1250000, '{}');

-- ---------- la forma ----------
select has_function('private', 'recalcular_seg_persona', array['text'], 'private.recalcular_seg_persona(text) existe');
select has_function('public', 'recalcular_seg_personas', array['text[]'], 'public.recalcular_seg_personas(text[]) existe');
select is((select prosecdef from pg_proc where oid = 'private.recalcular_seg_persona(text)'::regprocedure), false,
  'recalcular_seg_persona es security invoker');
select is((select prosecdef from pg_proc where oid = 'public.recalcular_seg_personas(text[])'::regprocedure), false,
  'recalcular_seg_personas es security invoker');
select ok((select proconfig from pg_proc where oid = 'public.recalcular_seg_personas(text[])'::regprocedure)
  @> array['search_path=""'], 'recalcular_seg_personas con search_path vacío');
select ok((select proconfig from pg_proc where oid = 'private.recalcular_seg_persona(text)'::regprocedure)
  @> array['search_path=""'], 'recalcular_seg_persona con search_path vacío');

-- ---------- quién puede llamarla ----------
select ok(not has_function_privilege('anon', 'public.recalcular_seg_personas(text[])', 'EXECUTE'), 'anon no la llama');
select ok(not has_function_privilege('authenticated', 'public.recalcular_seg_personas(text[])', 'EXECUTE'),
  'authenticated no la llama (ni un admin)');
select ok(has_function_privilege('service_role', 'public.recalcular_seg_personas(text[])', 'EXECUTE'),
  'service_role (la función captura) sí');
select ok(not has_function_privilege('anon', 'private.recalcular_seg_persona(text)', 'EXECUTE'), 'el helper: anon no');
select ok(not has_function_privilege('authenticated', 'private.recalcular_seg_persona(text)', 'EXECUTE'),
  'el helper: authenticated no');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c1010000-0000-4000-8000-00000000000a',
  'role', 'authenticated', 'aal', 'aal2')::text, true);
select throws_ok($$select public.recalcular_seg_personas(array['prueba101:p1'])$$, '42501', null,
  'un admin desde el navegador no puede recalcular');
reset role;

-- ---------- lo que hace (como la función: service_role) ----------
set local role service_role;
select is(public.recalcular_seg_personas(array['prueba101:p1', 'prueba101:p2', 'prueba101:p3', 'prueba101:no-existe']), 2,
  'cuenta las personas que cambiaron (p3 no tiene cuentas: no se toca)');
reset role;

select is((select seg from public.personas where id = 'prueba101:p1'), 102340, 'p1: la suma de sus dos cuentas');
select is((select tramo from public.personas where id = 'prueba101:p1'), 'Macro', 'p1: tramo con los cortes de tramoDe');
select is((select seg from public.personas where id = 'prueba101:p2'), 1250000, 'p2: su única cuenta');
select is((select tramo from public.personas where id = 'prueba101:p2'), 'Celebrity', 'p2: Celebrity desde 1.000.000');
select is((select seg from public.personas where id = 'prueba101:p3'), 42, 'p3 sin cuentas: queda como estaba');

-- los cortes: 9.999 Nano, 10.000 Micro, 99.999 Micro, 100.000 Macro, 999.999 Macro
update public.cuentas set seg = 9999 where persona_id = 'prueba101:p2';
select private.recalcular_seg_persona('prueba101:p2');
select is((select tramo from public.personas where id = 'prueba101:p2'), 'Nano', '9.999 → Nano');
update public.cuentas set seg = 10000 where persona_id = 'prueba101:p2';
select private.recalcular_seg_persona('prueba101:p2');
select is((select tramo from public.personas where id = 'prueba101:p2'), 'Micro', '10.000 → Micro');
update public.cuentas set seg = 99999 where persona_id = 'prueba101:p2';
select private.recalcular_seg_persona('prueba101:p2');
select is((select tramo from public.personas where id = 'prueba101:p2'), 'Micro', '99.999 → Micro');
update public.cuentas set seg = 999999 where persona_id = 'prueba101:p2';
select private.recalcular_seg_persona('prueba101:p2');
select is((select tramo from public.personas where id = 'prueba101:p2'), 'Macro', '999.999 → Macro');

-- igual que antes: no escribe (no sube la versión ni deja una fila en el historial)
create temp table version_antes as select version from public.personas where id = 'prueba101:p1';
set local role service_role;
select is(public.recalcular_seg_personas(array['prueba101:p1']), 0, 'si ya está al día, no cambia ninguna');
reset role;
select is((select version from public.personas where id = 'prueba101:p1'), (select version from version_antes),
  'y no sube la versión');

-- la función escribe la lectura y la cuenta como service_role (lo que hace repo.js)
set local role service_role;
insert into public.perfiles_metricas (cuenta_id, fecha, seguidores, siguiendo, publicaciones, verificada, privada)
  select id, '2026-11-16', 12340, 512, 210, false, false from public.cuentas where persona_id = 'prueba101:p1' and red = 'INSTA';
insert into public.perfiles_metricas (cuenta_id, fecha, seguidores)
  select id, '2026-11-16', 12400 from public.cuentas where persona_id = 'prueba101:p1' and red = 'INSTA'
  on conflict (cuenta_id, fecha) do update set seguidores = excluded.seguidores;
update public.cuentas set seg = 12400, extra = extra || '{"seg_fuente": "apify", "seg_fecha": "2026-11-16"}'
  where persona_id = 'prueba101:p1' and red = 'INSTA';
reset role;
select is((select count(*)::int from public.perfiles_metricas pm join public.cuentas c on c.id = pm.cuenta_id
  where c.persona_id = 'prueba101:p1'), 1, 'una lectura por cuenta y día (la segunda la reemplaza)');
select is((select seguidores from public.perfiles_metricas pm join public.cuentas c on c.id = pm.cuenta_id
  where c.persona_id = 'prueba101:p1'), 12400, 'con la cifra de la segunda');

select * from finish();
rollback;
