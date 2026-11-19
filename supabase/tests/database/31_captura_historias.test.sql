-- S100 · Captura automática: las historias de Instagram, lo que toca la base (docs/captura-automatica.md §5.4 y §8).
--
-- La función `captura` (service_role, la clave secreta) guarda una historia que coincide con una campaña así:
--   1. crea su `piezas` (tipo `story`, red INSTA, link /stories/<usuario>/<id>/, sin cifras) y el trigger de S87
--      (private.vincular_pieza) la vincula a la pieza comprometida Story pendiente de ese creador en esa campaña
--      (no a un Reel): queda **publicada**;
--   2. guarda la fila de `historias_capturadas` con su pieza, sin pisar (único por cuenta e historia);
--   3. al limpiar, deja `imagen = null`.
-- Lo lee quien ve la campaña; nadie más escribe. Sin migración nueva: esto prueba que alcanza con lo de S87 y S98.
--
-- Todo sintético: A admin, E equipo (crea c1), X equipo ajeno.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1000000-0000-4000-8000-00000000000a', 'prueba100.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c1000000-0000-4000-8000-00000000000e', 'prueba100.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c1000000-0000-4000-8000-00000000000f', 'prueba100.ajeno@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba100.admin@vonraab.com', 'admin', 'Admin Cien'),
  ('prueba100.equipo@vonraab.com', 'equipo', 'Equipo Cien'),
  ('prueba100.ajeno@vonraab.com', 'equipo', 'Ajeno Cien');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon, service_role;
create function pruebas.como(p_quien text) returns void language plpgsql as $$
begin
  if p_quien = 'S' then
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    return;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c1000000-0000-4000-8000-00000000000a'
                 when 'E' then 'c1000000-0000-4000-8000-00000000000e'
                 else 'c1000000-0000-4000-8000-00000000000f' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
end;
$$;
grant execute on function pruebas.como(text) to authenticated, anon, service_role;

-- c1 la crea E: la ven E y el admin, no X.
set local role authenticated;
select pruebas.como('E');
insert into public.campanas (id, nombre, origen, desde, hasta) values ('prueba100:c1', 'Campaña 100', 'radar', current_date - 5, current_date + 20);
reset role;
insert into public.personas (id, usuario, usuario_norm, origen) values
  ('prueba100:p1', 'sintetica_1001', 'sintetica_1001', 'manual'),
  ('prueba100:p2', 'sintetica_1002', 'sintetica_1002', 'manual');
insert into public.cuentas (persona_id, red, usuario, usuario_norm) values
  ('prueba100:p1', 'INSTA', 'sintetica_1001', 'sintetica_1001'),
  ('prueba100:p2', 'INSTA', 'sintetica_1002', 'sintetica_1002');
insert into public.campana_creadores (campana_id, persona_id, extra) values
  ('prueba100:c1', 'prueba100:p1', '{"estado": "acepto"}'),
  ('prueba100:c1', 'prueba100:p2', '{"estado": "acepto"}');
-- p1 comprometió un Reel (antes) y una Story; p2 solo un Reel.
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden) values
  ('prueba100:c1', 'prueba100:p1', 'INSTA', 'Reel', current_date, 1),
  ('prueba100:c1', 'prueba100:p1', 'INSTA', 'Story', current_date + 3, 2),
  ('prueba100:c1', 'prueba100:p2', 'INSTA', 'Reel', current_date, 1);

-- =======================================================================================
-- 1. Como la función: la pieza de la historia y su vínculo con la Story comprometida
-- =======================================================================================
set local role service_role;
select pruebas.como('S');
select lives_ok($$
  insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link, extra) values
    ('prueba100:p1', 'prueba100:c1', 'INSTA', 'story', current_date,
     'https://www.instagram.com/stories/sintetica_1001/3500000000000000001/',
     '{"captura": {"fecha": "2026-11-18", "captura_id": 1, "actor": "datavoyantlab/advanced-instagram-stories-scraper", "historia": true}}')
$$, 'service_role crea la pieza de una historia (tipo story, sin cifras)');
select is((select pp.estado from public.piezas_plan pp where pp.persona_id = 'prueba100:p1' and pp.formato = 'Story'), 'publicada',
  'el trigger de S87 deja publicada la Story comprometida');
select is((select pp.pieza_id from public.piezas_plan pp where pp.persona_id = 'prueba100:p1' and pp.formato = 'Story'),
  (select id from public.piezas where link = 'https://www.instagram.com/stories/sintetica_1001/3500000000000000001/'),
  'y la vincula con la pieza de la historia');
select is((select pp.estado from public.piezas_plan pp where pp.persona_id = 'prueba100:p1' and pp.formato = 'Reel'), 'pendiente',
  'el Reel comprometido sigue pendiente: una historia no lo cumple');

-- Una historia de p2, que no comprometió Story: queda como publicación de la campaña, sin cumplir el Reel.
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link) values
  ('prueba100:p2', 'prueba100:c1', 'INSTA', 'story', current_date, 'https://www.instagram.com/stories/sintetica_1002/3500000000000000003/');
select is((select pp.estado from public.piezas_plan pp where pp.persona_id = 'prueba100:p2'), 'pendiente',
  'una historia de quien comprometió solo un Reel no lo cumple');

-- La fila de la historia, con su pieza.
select lives_ok($$
  insert into public.historias_capturadas (campana_id, persona_id, cuenta_id, story_id, publicada_en, vence_en, tipo,
    menciona_marca, hashtag_campana, enlace_campana, pagada, imagen, pieza_id)
  select 'prueba100:c1', 'prueba100:p1', k.id, '3500000000000000001', now() - interval '3 hours', now() + interval '21 hours',
    'imagen', true, false, false, false, 'prueba100:c1/prueba100:p1/3500000000000000001.jpg', p.id
  from public.cuentas k, public.piezas p
  where k.usuario_norm = 'sintetica_1001' and p.link like '%3500000000000000001/'
$$, 'service_role guarda la historia con su pieza y la ruta de su imagen');
insert into public.historias_capturadas (campana_id, persona_id, cuenta_id, story_id, menciona_marca)
select 'prueba100:c1', 'prueba100:p1', k.id, '3500000000000000001', false from public.cuentas k where k.usuario_norm = 'sintetica_1001'
on conflict (cuenta_id, story_id) do nothing;
select results_eq($$select count(*)::int, bool_and(menciona_marca) from public.historias_capturadas where story_id = '3500000000000000001'$$,
  $$values (1, true)$$,
  'la misma historia (cuenta e id) no se guarda dos veces ni se pisa: on conflict do nothing (lo que hace guardarHistoria)');
select throws_ok($$
  insert into public.historias_capturadas (campana_id, persona_id, cuenta_id, story_id, imagen)
  select 'prueba100:c1', 'prueba100:p2', k.id, '3500000000000000003', 'otra-campana/p2/3500000000000000003.jpg'
  from public.cuentas k where k.usuario_norm = 'sintetica_1002'
$$, '23514', null, 'la imagen tiene que estar bajo la carpeta de su campaña (la política del bucket mira eso)');

-- limpiar: la imagen se borra por la API de Storage y la fila queda con imagen = null.
select lives_ok($$update public.historias_capturadas set imagen = null where story_id = '3500000000000000001'$$,
  'service_role deja imagen = null al limpiar');
reset role;

-- =======================================================================================
-- 2. Quién la ve
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
select is((select count(*)::int from public.historias_capturadas where campana_id = 'prueba100:c1'), 1, 'quien ve la campaña ve su historia');
select is((select count(*)::int from public.piezas_plan where campana_id = 'prueba100:c1' and estado = 'publicada'), 1,
  'y la Story comprometida publicada');
select throws_ok($$update public.historias_capturadas set menciona_marca = false$$, '42501', null,
  'el equipo no cambia una historia capturada');
select throws_ok($$delete from public.historias_capturadas$$, '42501', null, 'ni la borra');
select pruebas.como('X');
select is((select count(*)::int from public.historias_capturadas where campana_id = 'prueba100:c1'), 0,
  'quien no ve la campaña no ve sus historias');
select pruebas.como('A');
select is((select count(*)::int from public.historias_capturadas where campana_id = 'prueba100:c1'), 1, 'el admin la ve');
reset role;

select * from finish();
rollback;
