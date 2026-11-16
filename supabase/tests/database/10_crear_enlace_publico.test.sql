-- S64 · H-seg 9: los enlaces públicos se crean solo por crear_enlace_publico (migración enlaces_solo_por_rpc).
--
--   * authenticated ya no tiene INSERT directo sobre enlaces_publicos (antes elegía token_hash, expira_en hasta 366
--     días y max_usos): un INSERT por la API falla.
--   * crear_enlace_publico es security definer con search_path = '': valida que quien llama es miembro, el tipo y
--     la vigencia (en el futuro, máximo 90 días: una fecha más lejana queda en 90 días). El autor es quien llama.
--   * Revocar sigue igual: quien lo creó o un admin.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e6400000-0000-4000-8000-000000000021', 'prueba64.enl.a@vonraab.com', 'authenticated', 'authenticated'),
  ('e6400000-0000-4000-8000-000000000022', 'prueba64.enl.sin@vonraab.com', 'authenticated', 'authenticated'),
  ('e6400000-0000-4000-8000-000000000023', 'prueba64.enl.b@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values
  ('prueba64.enl.a@vonraab.com', 'equipo'),
  ('prueba64.enl.b@vonraab.com', 'equipo');
insert into public.propuestas (id, nombre) overriding system value values (990644, 'Propuesta 64');
insert into public.campanas (id, nombre, origen) values ('prueba64:camp', 'Campaña 64', 'radar');
insert into public.personas (id, usuario, usuario_norm) values ('prueba64:e1', 'sintetica_64e', 'sintetica_64e');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba64:%' and m.email like 'prueba64.enl.%' and m.user_id is not null;
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990644) and m.email like 'prueba64.enl.%' and m.user_id is not null;

-- =======================================================================================
-- 1. Estructura y permisos
-- =======================================================================================
select is_definer('public', 'crear_enlace_publico',
  array['text', 'bigint', 'text', 'text', 'timestamp with time zone', 'integer'], 'crear_enlace_publico es security definer');
select ok(
  (select p.proconfig && array['search_path=""', 'search_path='] from pg_proc p
    where p.oid = 'public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)'::regprocedure),
  'crear_enlace_publico fija search_path vacío'
);
select ok(not has_any_column_privilege('authenticated', 'public.enlaces_publicos', 'INSERT'),
  'authenticated no tiene INSERT sobre enlaces_publicos');
select is_empty(
  $$select policyname from pg_policies where schemaname = 'public' and tablename = 'enlaces_publicos' and cmd = 'INSERT'$$,
  'enlaces_publicos ya no tiene política de INSERT'
);
select ok(has_function_privilege('authenticated', 'public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)', 'EXECUTE'),
  'authenticated ejecuta crear_enlace_publico');
select ok(not has_function_privilege('anon', 'public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)', 'EXECUTE'),
  'anon no ejecuta crear_enlace_publico');

-- =======================================================================================
-- 2. Un miembro: el INSERT directo falla, la RPC funciona
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e6400000-0000-4000-8000-000000000021","role":"authenticated"}';
select throws_ok(
  $$insert into public.enlaces_publicos (tipo, token_hash, propuesta_id, expira_en)
    values ('lista', '\x6401', 990644, now() + interval '300 days')$$,
  '42501', null::text, 'un miembro no inserta enlaces directo (ni con su propio hash ni con 300 días)'
);
do $$
begin
  perform set_config('prueba.lista', public.crear_enlace_publico('lista', 990644)->>'token', true);
end $$;
select matches(current_setting('prueba.lista'), '^[A-Za-z0-9_-]{43}$', 'la RPC devuelve el token');
select results_eq(
  $$select created_by from public.enlaces_publicos where propuesta_id = 990644$$,
  $$values ('e6400000-0000-4000-8000-000000000021'::uuid)$$,
  'el enlace queda a nombre de quien lo pidió'
);
select ok(
  (select expira_en between now() + interval '14 days' - interval '1 minute' and now() + interval '14 days'
     from public.enlaces_publicos where propuesta_id = 990644),
  'sin fecha, vence a los 14 días (S77)'
);
select ok(
  ((public.crear_enlace_publico('reporte', p_campana_id => 'prueba64:camp', p_expira_en => now() + interval '60 days')
    ->>'expira_en')::timestamptz between now() + interval '60 days' - interval '1 minute' and now() + interval '60 days'),
  'una fecha dentro de 90 días se respeta'
);
select ok(
  ((public.crear_enlace_publico('formulario', p_campana_id => 'prueba64:camp', p_persona_id => 'prueba64:e1',
      p_expira_en => now() + interval '365 days', p_max_usos => 3)->>'expira_en')::timestamptz <= now() + interval '90 days'),
  'una fecha más allá de 90 días queda en 90 días'
);
select throws_ok(
  $$select public.crear_enlace_publico('lista', 990644, p_expira_en => now() - interval '1 day')$$,
  '22023', null::text, 'una fecha pasada no sirve'
);
select throws_ok(
  $$select public.crear_enlace_publico('otro', 990644)$$,
  '22023', null::text, 'un tipo desconocido no sirve'
);
select throws_ok(
  $$select public.crear_enlace_publico(null, 990644)$$,
  '22023', null::text, 'sin tipo no sirve'
);
select throws_ok(
  $$select public.crear_enlace_publico('lista', p_campana_id => 'prueba64:camp')$$,
  '23514', null::text, 'sigue revisando la coherencia tipo ↔ recurso'
);
select throws_ok(
  $$select public.crear_enlace_publico('lista', 990644, p_max_usos => 0)$$,
  '23514', null::text, 'max_usos tiene que ser positivo'
);
reset role;

-- =======================================================================================
-- 3. Sin membresía: no crea
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e6400000-0000-4000-8000-000000000022","role":"authenticated"}';
select throws_ok(
  $$select public.crear_enlace_publico('lista', 990644)$$,
  '42501', null::text, 'sin membresía: no crea enlaces'
);
reset role;
select is((select count(*)::int from public.enlaces_publicos where created_by = 'e6400000-0000-4000-8000-000000000022'), 0,
  'sin membresía: no quedó nada a su nombre');

-- =======================================================================================
-- 4. Revocar sigue igual
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e6400000-0000-4000-8000-000000000023","role":"authenticated"}';
select is_empty(
  $$update public.enlaces_publicos set revocado_en = now() where propuesta_id = 990644 returning 1$$,
  'otro miembro no revoca el enlace de A'
);
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e6400000-0000-4000-8000-000000000021","role":"authenticated"}';
select isnt_empty(
  $$update public.enlaces_publicos set revocado_en = now() where propuesta_id = 990644 returning 1$$,
  'quien lo creó lo revoca'
);
reset role;
select is((public.enlace_publico_estado(current_setting('prueba.lista'), 'lista')->>'motivo'), 'revocado',
  'el enlace revocado ya no sirve');

select * from finish();
rollback;
