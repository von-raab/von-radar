-- S63 (H-bug 6) · reporte_publico junta a una persona fundida en un solo creador.
--
-- En una campaña importada la misma persona puede tener una fila por red (dos `personas` con el mismo usuario
-- normalizado, la regla normU0 de src/calculo/personas.js). El Radar las funde (fundirPersonas) y cuenta un creador;
-- la RPC tiene que decir lo mismo: un creador, con las cifras sumadas, las redes de los dos, los seguidores de sus
-- cuentas, el usuario de la plantilla base (la medida con más seguidores) y las piezas con su número.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e6300000-0000-4000-8000-000000000001', 'prueba63.a@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba63.a@vonraab.com', 'equipo');
insert into public.campanas (id, nombre, tipo, cliente, desde, hasta, origen, extra) values
  ('prueba63:camp', 'Campaña 63', 'campana', 'Marca 63', '2026-10-01', '2026-10-31', 'import', '{}');
insert into public.personas (id, usuario, usuario_norm, seg, extra) values
  ('prueba63:ig', 'Sint63_Fus', 'sint63_fus', 5000, '{}'),
  ('prueba63:tt', '@sint63_fus', 'sint63_fus', 2000, '{}'),
  ('prueba63:otro', 'sint63_otro', 'sint63_otro', 800, '{}');
insert into public.cuentas (persona_id, red, usuario, usuario_norm, seg) values
  ('prueba63:ig', 'INSTA', 'sint63_fus', 'sint63_fus', 5000),
  ('prueba63:tt', 'TIK_TOK', 'sint63_fus', 'sint63_fus', 2000),
  ('prueba63:otro', 'INSTA', 'sint63_otro', 'sint63_otro', 800);
insert into public.campana_creadores (campana_id, persona_id, piezas, activado, publico, impresiones, emv, extra) values
  ('prueba63:camp', 'prueba63:ig', 2, true, true, 1000, 500, '{"estado": "publico"}'),
  ('prueba63:camp', 'prueba63:tt', 1, false, false, 300, 200, '{"estado": "publico"}'),
  ('prueba63:camp', 'prueba63:otro', 0, false, false, 0, 0, '{}');
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link, impresiones, alcance, er, emv, extra) values
  ('prueba63:tt', 'prueba63:camp', 'TIK_TOK', 'video', '2026-10-10', 'https://www.tiktok.com/@sint63_fus/video/6363',
   400, 300, 0.05, 900, '{"origen": "radar"}');

set local role authenticated;
select pruebas.claims('{"sub":"e6300000-0000-4000-8000-000000000001","role":"authenticated"}');
do $$
begin
  perform set_config('prueba.token', public.crear_enlace_publico('reporte', p_campana_id => 'prueba63:camp')->>'token', true);
end $$;
reset role;

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
do $$ begin perform set_config('prueba.r', public.reporte_publico(current_setting('prueba.token'))::text, true); end $$;
reset role;

select is(jsonb_array_length(current_setting('prueba.r')::jsonb -> 'creadores'), 2,
  'dos creadores: la persona con una fila por red cuenta una vez');
select is(
  (select count(*)::int from jsonb_array_elements(current_setting('prueba.r')::jsonb -> 'creadores') x
    where lower(ltrim(x ->> 'usuario', '@')) = 'sint63_fus'), 1,
  'el usuario fundido aparece una sola vez');
select is(
  (select x - 'n' from jsonb_array_elements(current_setting('prueba.r')::jsonb -> 'creadores') x
    where x ->> 'usuario' = 'Sint63_Fus'),
  '{"usuario": "Sint63_Fus", "seg": 7000, "redes": ["INSTA", "TIK_TOK"], "activado": true, "piezas": 3,
    "impresiones": 1300, "emv": 700, "estado": "publico", "piezas_por_formato": null}'::jsonb,
  'el fundido: usuario de la base (más seguidores), seguidores de sus cuentas, las dos redes y las cifras sumadas');
select is(
  (select x - 'n' from jsonb_array_elements(current_setting('prueba.r')::jsonb -> 'creadores') x
    where x ->> 'usuario' = 'sint63_otro'),
  '{"usuario": "sint63_otro", "seg": 800, "redes": ["INSTA"], "activado": false, "piezas": 0,
    "impresiones": 0, "emv": 0, "estado": null, "piezas_por_formato": null}'::jsonb,
  'quien no está fundido queda igual que antes');
select is(
  (select array_agg(distinct (x ->> 'n')::int) from jsonb_array_elements(current_setting('prueba.r')::jsonb -> 'creadores') x),
  array[1, 2], 'numerados 1 y 2, sin huecos');
select is(
  (current_setting('prueba.r')::jsonb -> 'piezas' -> 0) ->> 'n',
  (select x ->> 'n' from jsonb_array_elements(current_setting('prueba.r')::jsonb -> 'creadores') x
    where x ->> 'usuario' = 'Sint63_Fus'),
  'la pieza de la cuenta de TikTok lleva el número del creador fundido');
select is((current_setting('prueba.r')::jsonb -> 'piezas' -> 0) ->> 'usuario', 'Sint63_Fus',
  'y su usuario es el del creador fundido');
select ok(current_setting('prueba.r') !~ 'prueba63:', 'sin ids de la base');

select * from finish();
rollback;
