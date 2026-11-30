-- C3 (v5.1, S108) · linea_de_tiempo de un creador lee el Historial de toda la familia (private.familia): las filas de
-- `personas` que el Radar funde en una (misma clave de usuario). Una nota o un cambio guardado con el id de una fila se
-- ve en la ficha pedida con el id de la otra; los de otra persona, no. Docs: docs/salida-v5.md (historial_familia).
--
-- Todo sintético y sin depender del seed: E equipo.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1080000-0000-4000-8000-00000000000e', 'prueba108.equipo@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values ('prueba108.equipo@vonraab.com', 'equipo', 'Equipo Cientoocho');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas108;
grant usage on schema pruebas108 to authenticated;
create function pruebas108.como() returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'c1080000-0000-4000-8000-00000000000e',
    'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
grant execute on function pruebas108.como() to authenticated;

-- =======================================================================================
-- 1. La firma no cambia (el Radar llama igual) y sigue siendo security invoker
-- =======================================================================================
select has_function('public', 'linea_de_tiempo',
  array['text', 'text', 'timestamp with time zone', 'integer', 'boolean', 'text', 'bigint'],
  'linea_de_tiempo mantiene su firma');
select isnt_definer('public', 'linea_de_tiempo',
  array['text', 'text', 'timestamp with time zone', 'integer', 'boolean', 'text', 'bigint'],
  'sigue siendo security invoker: la RLS decide');
select ok(has_function_privilege('authenticated',
  'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE'), 'authenticated la llama');
select ok(not has_function_privilege('anon',
  'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE'), 'anon no la llama');

-- =======================================================================================
-- 2. Una familia (ig: y tt: del mismo usuario, escrito distinto) y otra persona
-- =======================================================================================
insert into public.personas (id, usuario, usuario_norm, origen) values
  ('ig:s108_fundida', 'sintetica_108', 'sintetica_108', 'import'),
  ('tt:s108_fundida', '@Sintetica_108/', 'sintetica_108', 'import'),
  ('ig:s108_otra', 'otra_108', 'otra_108', 'import');
insert into public.notas (persona_id, texto, autor, creado) values
  ('ig:s108_fundida', 'Nota sintética en la fila de Instagram', 'c1080000-0000-4000-8000-00000000000e', '2027-02-01 10:00+00'),
  ('tt:s108_fundida', 'Nota sintética en la fila de TikTok', 'c1080000-0000-4000-8000-00000000000e', '2027-02-01 11:00+00'),
  ('ig:s108_otra', 'Nota sintética de otra persona', 'c1080000-0000-4000-8000-00000000000e', '2027-02-01 12:00+00');
insert into public.historial (persona_id, origen, accion, creado) values
  ('ig:s108_fundida', 'equipo', 'edito', '2027-02-01 09:00+00'),
  ('ig:s108_otra', 'equipo', 'edito', '2027-02-01 09:30+00');

set local role authenticated;
select pruebas108.como();

select is(
  (select array_agg(clase || ':' || persona_id order by creado)
     from public.linea_de_tiempo('persona', 'tt:s108_fundida', p_limite => 50)),
  array['cambio:ig:s108_fundida', 'nota:ig:s108_fundida', 'nota:tt:s108_fundida'],
  'pedida con tt:, trae la nota y el cambio guardados con ig: (misma familia), con la ficha de cada uno');
select is(
  (select count(*)::int from public.linea_de_tiempo('persona', 'ig:s108_fundida', p_limite => 50)), 3,
  'pedida con ig:, lo mismo');
select is(
  (select count(*)::int from public.linea_de_tiempo('persona', 'tt:s108_fundida', p_limite => 50)
    where persona_id = 'ig:s108_otra'), 0,
  'lo de otra persona no entra');
select is(
  (select array_agg(clase order by creado) from public.linea_de_tiempo('persona', 'ig:s108_otra', p_limite => 50)),
  array['cambio', 'nota'],
  'la otra persona ve solo lo suyo');

-- El cursor de "Ver más" sigue andando con la familia: de a 1, las tres, sin repetir.
select is(
  (select array_agg(t.persona_id order by t.creado desc)
     from public.linea_de_tiempo('persona', 'tt:s108_fundida', p_limite => 2) t),
  array['tt:s108_fundida', 'ig:s108_fundida'],
  'la primera página de 2 son las dos notas, una de cada fila (lo más nuevo de la familia)');
select is(
  (select count(*)::int from public.linea_de_tiempo('persona', 'tt:s108_fundida', '2027-02-01 10:00+00', 50, false,
    'nota', (select id from public.notas where persona_id = 'ig:s108_fundida'))), 1,
  '"Ver más" después de la nota de ig: trae el cambio');

-- Una persona sin familia (sin otra fila con su usuario) se ve como siempre.
select is((select count(*)::int from public.linea_de_tiempo('persona', 'no-existe', p_limite => 50)), 0,
  'un id que no es persona no trae nada (private.familia lo devuelve solo)');

-- Las campañas y propuestas no cambian.
reset role;
insert into public.campanas (id, nombre, origen, created_by)
  values ('s108:c1', 'Campaña 108', 'radar', 'c1080000-0000-4000-8000-00000000000e');
insert into public.notas (campana_id, texto, autor) values ('s108:c1', 'Nota sintética de campaña', 'c1080000-0000-4000-8000-00000000000e');
set local role authenticated;
select pruebas108.como();
select is((select count(*)::int from public.linea_de_tiempo('campana', 's108:c1', p_limite => 50) where clase = 'nota'), 1,
  'una campaña sigue trayendo sus notas');
select is((select count(*)::int from public.linea_de_tiempo('persona', 'tt:s108_fundida', p_limite => 50)
  where campana_id is not null), 0, 'y la persona no trae las de la campaña');
reset role;

select * from finish();
rollback;
