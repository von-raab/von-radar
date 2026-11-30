-- S86 · Historial en pantalla: linea_de_tiempo devuelve también de qué ficha es cada evento (persona, campaña,
-- propuesta), para que la pantalla diga "pasó a @ana … en «Verano»". Sigue siendo security invoker: la RLS de S85
-- decide qué se ve. Docs: docs/historia/slices/S86-historial-y-notas.md.
--
-- Todo sintético y sin depender del seed: E equipo (crea la campaña), D equipo2 (no la ve).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c8600000-0000-4000-8000-00000000000e', 'prueba86.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c8600000-0000-4000-8000-00000000000d', 'prueba86.equipo2@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba86.equipo@vonraab.com', 'equipo', 'Equipo Ochentayseis'),
  ('prueba86.equipo2@vonraab.com', 'equipo', 'Otra Ochentayseis');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas86;
grant usage on schema pruebas86 to authenticated;
create function pruebas86.como(p_quien text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', case p_quien
      when 'E' then 'c8600000-0000-4000-8000-00000000000e' else 'c8600000-0000-4000-8000-00000000000d' end,
    'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
grant execute on function pruebas86.como(text) to authenticated;

-- =======================================================================================
-- 1. La firma
-- =======================================================================================
select function_returns('public', 'linea_de_tiempo', array['text', 'text', 'timestamp with time zone', 'integer', 'boolean', 'text', 'bigint'],
  'setof record', 'linea_de_tiempo sigue devolviendo filas');
select is(
  (select array_agg(n order by o) from pg_proc p, unnest(p.proargnames) with ordinality a (n, o)
    where p.oid = 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)'::regprocedure
      and p.proargmodes[o] = 't'),
  array['clase', 'id', 'actor', 'origen', 'accion', 'detalle', 'texto', 'menciones', 'creado', 'editada_en', 'recuperado',
        'borrada_en', 'persona_id', 'campana_id', 'propuesta_id'],
  'linea_de_tiempo devuelve lo de S85 más persona_id, campana_id y propuesta_id, al final');
select isnt_definer('public', 'linea_de_tiempo', array['text', 'text', 'timestamp with time zone', 'integer', 'boolean', 'text', 'bigint'],
  'sigue siendo security invoker: la RLS decide');
select ok(has_function_privilege('authenticated', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE'),
  'authenticated la llama');
select ok(not has_function_privilege('anon', 'public.linea_de_tiempo(text, text, timestamptz, integer, boolean, text, bigint)', 'EXECUTE'),
  'anon no la llama');

-- =======================================================================================
-- 2. Los ids de cada evento
-- =======================================================================================
insert into public.personas (id, usuario, usuario_norm, origen) values ('p86:p1', 'sintetica_861', 'sintetica_861', 'manual');
select pruebas86.como('E');
insert into public.campanas (id, nombre, origen, created_by)
  values ('p86:c1', 'Campaña 86', 'radar', 'c8600000-0000-4000-8000-00000000000e');
insert into public.responsables (campana_id, user_id) values ('p86:c1', 'c8600000-0000-4000-8000-00000000000e')
  on conflict do nothing;
insert into public.campana_creadores (campana_id, persona_id, extra) values ('p86:c1', 'p86:p1', '{"estado": "invitado"}');
update public.campana_creadores set extra = extra || '{"estado": "acepto"}' where campana_id = 'p86:c1' and persona_id = 'p86:p1';
insert into public.notas (persona_id, texto, autor) values ('p86:p1', 'Nota sintética', 'c8600000-0000-4000-8000-00000000000e');

set local role authenticated;
select pruebas86.como('E');
select is(
  (select jsonb_agg(jsonb_build_array(accion, persona_id, campana_id) order by id)
     from public.linea_de_tiempo('persona', 'p86:p1') where clase = 'cambio'),
  '[["agrego", "p86:p1", "p86:c1"], ["estado", "p86:p1", "p86:c1"]]'::jsonb,
  'en la ficha del creador, cada cambio en una campaña trae la persona y la campaña');
select is(
  (select jsonb_build_array(persona_id, campana_id, propuesta_id) from public.linea_de_tiempo('persona', 'p86:p1') where clase = 'nota'),
  '["p86:p1", null, null]'::jsonb, 'una nota trae su ficha');
select is(
  (select persona_id from public.linea_de_tiempo('campana', 'p86:c1') where accion = 'estado'),
  'p86:p1', 'en la campaña, el cambio de estado dice de qué creador es');
select is((select campana_id from public.linea_de_tiempo('campana', 'p86:c1') where accion = 'alta'), 'p86:c1',
  'el alta de la campaña trae su id');

-- Quien no ve la campaña ve la nota del creador, pero no lo de la campaña (la RLS de S85, sin cambios).
select pruebas86.como('D');
select is((select count(*)::int from public.linea_de_tiempo('persona', 'p86:p1') where clase = 'cambio'), 0,
  'equipo2 no ve en la ficha del creador lo de una campaña que no ve');
select is((select count(*)::int from public.linea_de_tiempo('persona', 'p86:p1') where clase = 'nota'), 1,
  'equipo2 sí ve la nota del creador');
reset role;

select * from finish();
rollback;
