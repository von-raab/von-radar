-- lista_publica no le manda al cliente un engagement imposible (mejoras, paquete er-imposible-a-revisar; hallazgos
-- datos-y-calculos-2 y hueco-entregables-al-cliente-3; migración lista_publica_er_imposible).
--
-- En producción 72 personas tienen guardado un ER de 100 % o más (hasta 30,75, es decir 3.075 %): casi siempre un
-- porcentaje que se guardó sin dividir por 100. La lista para el cliente lo devolvía tal cual y la tarjeta decía
-- "Engagement 3.075,0 %". Decisión: no se borra ningún dato; el cliente no lo ve (er null, la página escribe «—») y el
-- ER de una persona fundida se pondera sin las cuentas imposibles, como fundirPersonas en el Radar. Un ER sobre el tope
-- del Radar (25 %) pero bajo 100 % es posible y sigue llegando. Las claves de la respuesta no cambian: los enlaces ya
-- enviados siguen abriendo igual.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e8500000-0000-4000-8000-000000000001', 'prueba85.er@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba85.er@vonraab.com', 'equipo');

insert into public.personas (id, usuario, usuario_norm, seg, er, tramo, extra) values
  -- un ER guardado sin dividir por 100 (3.075 %), uno justo en 100 % y uno alto pero posible (62 %)
  ('prueba85:raro', 'sint85_raro', 'sint85_raro', 12000, 30.75, 'Micro', '{}'),
  ('prueba85:cien', 'sint85_cien', 'sint85_cien', 5000, 1, 'Nano', '{}'),
  ('prueba85:alto', 'sint85_alto', 'sint85_alto', 3000, 0.62, 'Nano', '{}'),
  -- una fundida: Instagram (la base, 4 %) y TikTok con 2,23 (223 %): el ponderado es solo el de Instagram
  ('prueba85:mix_ig', 'Sint85_Mix', 'sint85_mix', 30000, 0.04, 'Micro', '{}'),
  ('prueba85:mix_tt', '@sint85_mix', 'sint85_mix', 10000, 2.23, 'Micro', '{}'),
  -- una fundida con las dos imposibles: no hay ER que mostrar
  ('prueba85:dos_ig', 'sint85_dos', 'sint85_dos', 8000, 1.5, 'Nano', '{}'),
  ('prueba85:dos_tt', 'sint85_dos', 'sint85_dos', 6000, 4, 'Nano', '{}');
insert into public.cuentas (persona_id, red, usuario, usuario_norm, seg, er) values
  ('prueba85:raro', 'INSTA', 'sint85_raro', 'sint85_raro', 12000, 30.75),
  ('prueba85:cien', 'INSTA', 'sint85_cien', 'sint85_cien', 5000, 1),
  ('prueba85:alto', 'TIK_TOK', 'sint85_alto', 'sint85_alto', 3000, 0.62),
  ('prueba85:mix_ig', 'INSTA', 'sint85_mix', 'sint85_mix', 30000, 0.04),
  ('prueba85:mix_tt', 'TIK_TOK', 'sint85_mix', 'sint85_mix', 10000, 2.23),
  ('prueba85:dos_ig', 'INSTA', 'sint85_dos', 'sint85_dos', 8000, 1.5),
  ('prueba85:dos_tt', 'TIK_TOK', 'sint85_dos', 'sint85_dos', 6000, 4);

insert into public.propuestas (id, nombre, estado, brief, seleccion) overriding system value values
  (990851, 'Prueba 85 ER imposible', 'enviada', '{}',
   '["prueba85:raro","prueba85:cien","prueba85:alto","prueba85:mix_ig","prueba85:dos_ig"]');
-- S81: el equipo de esta prueba queda a cargo de su propuesta
insert into public.responsables (propuesta_id, user_id)
  select 990851, m.user_id from public.miembros m where m.email = 'prueba85.er@vonraab.com' and m.user_id is not null;

set local role authenticated;
select pruebas.claims('{"sub":"e8500000-0000-4000-8000-000000000001","role":"authenticated"}');
do $$
begin
  perform set_config('prueba.token', public.crear_enlace_publico('lista', 990851)->>'token', true);
end $$;
reset role;

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
do $$
begin
  perform set_config('prueba.lista', public.lista_publica(current_setting('prueba.token'))::text, true);
end $$;
reset role;

create temp table creadores_er on commit drop as
  select x ->> 'id' as id, x as fila
    from jsonb_array_elements(current_setting('prueba.lista')::jsonb -> 'creadores') x;

-- =======================================================================================
-- 1. El cliente no recibe un ER imposible
-- =======================================================================================
select is((select jsonb_typeof(fila -> 'er') from creadores_er where id = 'prueba85:raro'), 'null',
  '30,75 (3.075 %): llega er null, no la cifra');
select is((select jsonb_typeof(fila -> 'er') from creadores_er where id = 'prueba85:cien'), 'null',
  'justo 100 % también es imposible: er null');
select is((select (fila ->> 'er')::numeric from creadores_er where id = 'prueba85:alto'), 0.62,
  '62 % (sobre el tope del Radar, pero posible) sigue llegando tal cual');
select is((select round((fila ->> 'er')::numeric, 6) from creadores_er where id = 'prueba85:mix_ig'), 0.04,
  'fundida: el ponderado deja fuera la cuenta imposible (2,23) y queda el 4 % de Instagram');
select is((select jsonb_typeof(fila -> 'er') from creadores_er where id = 'prueba85:dos_ig'), 'null',
  'fundida con todas sus cuentas imposibles: er null');
select ok(current_setting('prueba.lista') !~ '30\.75|2\.23', 'la cifra imposible no aparece en ninguna parte de la respuesta');

-- =======================================================================================
-- 2. Lo demás no cambia: los enlaces ya enviados abren igual
-- =======================================================================================
select is((select count(*) from creadores_er), 5::bigint, 'los cinco creadores siguen en la lista');
select is(
  (select array_agg(distinct k order by k) from creadores_er, jsonb_object_keys(fila) k),
  array['audiencia', 'comentario', 'decision', 'er', 'id', 'porque', 'red', 'redes', 'seguidores', 'tramo', 'usuario'],
  'las mismas claves de siempre (la clave er sigue, con null): la página de los enlaces ya enviados la lee igual');
select is((select fila - 'audiencia' - 'porque' - 'decision' - 'comentario' from creadores_er where id = 'prueba85:mix_ig'),
  '{"id": "prueba85:mix_ig", "usuario": "Sint85_Mix", "red": "INSTA", "redes": ["INSTA", "TIK_TOK"],
    "seguidores": 40000, "tramo": "Micro", "er": 0.04}'::jsonb,
  'la fundida: seguidores sumados (también los de la cuenta imposible), tramo de la suma y sus dos redes');
select is((select (fila ->> 'seguidores')::int from creadores_er where id = 'prueba85:raro'), 12000,
  'los seguidores de quien tiene el ER imposible no cambian');
select is((current_setting('prueba.lista')::jsonb ->> 'disponible')::boolean, true, 'el enlace abre');

-- =======================================================================================
-- 3. No se borra ningún dato
-- =======================================================================================
select is((select er from public.personas where id = 'prueba85:raro'), 30.75::numeric, 'personas.er queda como estaba');
select is((select er from public.cuentas where persona_id = 'prueba85:mix_tt'), 2.23::numeric, 'cuentas.er también');

-- =======================================================================================
-- 4. Los permisos de siempre
-- =======================================================================================
select has_function('public', 'lista_publica', array['text'], 'la misma firma: lista_publica(text)');
select is((select prorettype::regtype::text from pg_proc where oid = 'public.lista_publica(text)'::regprocedure), 'jsonb',
  'devuelve jsonb, como antes');
select is_definer('public', 'lista_publica', array['text'], 'sigue siendo security definer');
select is((select proconfig from pg_proc where oid = 'public.lista_publica(text)'::regprocedure),
  array['search_path=""'], 'con search_path vacío');
select ok(has_function_privilege('anon', 'public.lista_publica(text)', 'EXECUTE'), 'anon la ejecuta');
select ok(has_function_privilege('authenticated', 'public.lista_publica(text)', 'EXECUTE'), 'authenticated la ejecuta');
select ok(not has_function_privilege('service_role', 'public.lista_publica(text)', 'EXECUTE'), 'service_role no');
select is_empty($$
  select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = 'public.lista_publica(text)'::regprocedure and a.grantee = 0
$$, 'PUBLIC no');

select * from finish();
rollback;
