-- Revisión v5 · linea_de_tiempo pagina con (creado, clase, id): un lote deja muchas filas con la misma hora y "Ver más"
-- no se salta ninguna. Docs: docs/salida-v5.md (migración linea_de_tiempo_cursor).
--
-- Todo sintético y sin depender del seed: E equipo (crea la campaña), D equipo2 (no la ve).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c9900000-0000-4000-8000-00000000000e', 'prueba99.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c9900000-0000-4000-8000-00000000000d', 'prueba99.equipo2@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba99.equipo@vonraab.com', 'equipo', 'Equipo Noventaynueve'),
  ('prueba99.equipo2@vonraab.com', 'equipo', 'Otra Noventaynueve');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas99;
grant usage on schema pruebas99 to authenticated;
create function pruebas99.como(p_quien text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', case p_quien
      when 'E' then 'c9900000-0000-4000-8000-00000000000e' else 'c9900000-0000-4000-8000-00000000000d' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
grant execute on function pruebas99.como(text) to authenticated;
-- Recorre la línea de tiempo página a página con el cursor del último evento, como "Ver más" del Radar.
create function pruebas99.todas(p_tipo text, p_id text, p_limite integer)
returns table (clase text, id bigint, pagina integer) language plpgsql as $$
declare
  v_antes timestamptz; v_clase text; v_id bigint; v_pag integer := 0; v_n integer; r record;
begin
  loop
    v_pag := v_pag + 1; v_n := 0;
    for r in select * from public.linea_de_tiempo(p_tipo, p_id, v_antes, p_limite, true, v_clase, v_id) loop
      v_n := v_n + 1; clase := r.clase; id := r.id; pagina := v_pag; return next;
      v_antes := r.creado; v_clase := r.clase; v_id := r.id;
    end loop;
    exit when v_n < p_limite or v_pag > 50;
  end loop;
end;
$$;
grant execute on function pruebas99.todas(text, text, integer) to authenticated;

-- =======================================================================================
-- 1. La firma
-- =======================================================================================
select hasnt_function('public', 'linea_de_tiempo', array['text', 'text', 'timestamp with time zone', 'integer', 'boolean'],
  'la firma de 5 argumentos ya no está (PostgREST no tiene dos para elegir)');
select has_function('public', 'linea_de_tiempo',
  array['text', 'text', 'timestamp with time zone', 'integer', 'boolean', 'text', 'bigint'],
  'linea_de_tiempo recibe el cursor: p_antes_clase y p_antes_id');
select isnt_definer('public', 'linea_de_tiempo',
  array['text', 'text', 'timestamp with time zone', 'integer', 'boolean', 'text', 'bigint'],
  'sigue siendo security invoker: la RLS decide');
select ok(has_function_privilege('authenticated',
  'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE'), 'authenticated la llama');
select ok(not has_function_privilege('anon',
  'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE'), 'anon no la llama');

-- =======================================================================================
-- 2. Un lote: 60 cambios y 3 notas con la misma hora, más uno antes y uno después
-- =======================================================================================
insert into public.personas (id, usuario, usuario_norm, origen) values ('p99:p1', 'sintetica_991', 'sintetica_991', 'manual');
select pruebas99.como('E');
insert into public.campanas (id, nombre, origen, created_by)
  values ('p99:c1', 'Campaña 99', 'radar', 'c9900000-0000-4000-8000-00000000000e');
insert into public.historial (campana_id, origen, accion, creado)
  select 'p99:c1', 'equipo', 'estado', '2027-01-10 12:00:00+00' from generate_series(1, 60);
insert into public.historial (campana_id, origen, accion, creado) values
  ('p99:c1', 'equipo', 'estado', '2027-01-10 12:00:01+00'),
  ('p99:c1', 'equipo', 'estado', '2027-01-10 11:59:59+00');
insert into public.notas (campana_id, texto, autor, creado)
  select 'p99:c1', 'Nota sintética ' || g, 'c9900000-0000-4000-8000-00000000000e', '2027-01-10 12:00:00+00'
    from generate_series(1, 3) g;

set local role authenticated;
select pruebas99.como('E');
select is(
  (select count(*)::int from pruebas99.todas('campana', 'p99:c1', 20)),
  (select count(*)::int from public.linea_de_tiempo('campana', 'p99:c1', p_limite => 200, p_sistema => true)),
  'de a 20, "Ver más" trae todos: ninguno con la misma hora se pierde');
select is(
  (select count(*)::int from (select distinct clase, id from pruebas99.todas('campana', 'p99:c1', 20)) x),
  (select count(*)::int from pruebas99.todas('campana', 'p99:c1', 20)),
  'y ninguno viene dos veces');
select is(
  (select array_agg(clase || ':' || id order by pagina, ord) from (
     select clase, id, pagina, row_number() over () ord from pruebas99.todas('campana', 'p99:c1', 7)) x),
  (select array_agg(clase || ':' || id) from public.linea_de_tiempo('campana', 'p99:c1', p_limite => 200, p_sistema => true)),
  'de a 7, en el mismo orden que sin paginar (creado desc, cambios antes que notas, id desc)');
select is((select count(*)::int from pruebas99.todas('campana', 'p99:c1', 20) where clase = 'nota'), 3,
  'las tres notas con la hora del lote están');

-- Sin cursor (p_antes solo) se comporta como antes: lo estrictamente anterior.
select is((select count(*)::int from public.linea_de_tiempo('campana', 'p99:c1', '2027-01-10 12:00:00+00', 200, true)),
  (select count(*)::int from public.linea_de_tiempo('campana', 'p99:c1', p_limite => 200, p_sistema => true)
    where creado < '2027-01-10 12:00:00+00'),
  'sin p_antes_id, p_antes sigue siendo "antes de esa hora"');

-- Quien no ve la campaña no ve nada, pagine como pagine (la RLS de S85, sin cambios).
select pruebas99.como('D');
select is((select count(*)::int from pruebas99.todas('campana', 'p99:c1', 20)), 0, 'equipo2 no ve la campaña');
reset role;

select * from finish();
rollback;
