-- S57 · reporte_publico: el reporte final de una campaña por un enlace público (docs/historia/PRD-v3-tipo-lefty.md §2 fila 3 y §3).
--
--   * Estructura: security definer, search_path vacío, EXECUTE solo para anon y authenticated (no PUBLIC).
--   * Token válido: devuelve campana, creadores, piezas y vence, con las llaves escritas una por una; suma un uso.
--   * Token vencido, revocado, de otro tipo, inventado o mal formado: null.
--   * Nada sensible: ni RUT, ni teléfono, ni dirección, ni correo, ni tarifa, ni llaves de `extra` que no se piden,
--     ni ids de la base. anon sigue sin leer ninguna tabla.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e5700000-0000-4000-8000-000000000001', 'prueba57.a@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba57.a@vonraab.com', 'equipo');
insert into public.propuestas (id, nombre) overriding system value values (990057, 'Propuesta 57');
insert into public.campanas (id, nombre, tipo, cliente, desde, hasta, origen, extra) values
  ('prueba57:camp', 'Campaña 57', 'campana', 'Marca 57', '2026-10-01', '2026-10-31', 'radar',
   '{"objetivo": "Objetivo 57", "plataformas": ["INSTA"], "formatos": ["Reel"], "keywords": ["k57"], "presupuesto": 999123}'),
  ('prueba57:otra', 'Otra 57', 'campana', null, null, null, 'radar', '{}');
insert into public.personas (id, usuario, usuario_norm, seg, extra) values
  ('prueba57:p1', 'sint57_uno', 'sint57_uno', 1200, '{"nota_interna": "secreto57"}'),
  ('prueba57:p2', 'sint57_dos', 'sint57_dos', 3400, '{}');
insert into public.cuentas (persona_id, red, usuario, usuario_norm, seg) values
  ('prueba57:p1', 'INSTA', 'sint57_uno', 'sint57_uno', 1200),
  ('prueba57:p2', 'TIK_TOK', 'sint57_dos', 'sint57_dos', 3400);
-- datos de contacto y tarifa sintéticos: no pueden salir por la RPC
insert into public.contactos (persona_id, rut, telefono, direccion, email, tarifa) values
  ('prueba57:p1', '11.111.111-1', '+56 9 0000 5757', 'Calle Falsa 5757', 'contacto57@example.com', 575757);
insert into public.campana_creadores (campana_id, persona_id, piezas, activado, publico, impresiones, emv, extra) values
  ('prueba57:camp', 'prueba57:p1', 2, true, true, 5000, 100000, '{"canje": "producto57", "tarifa_acordada": 575757}'),
  ('prueba57:camp', 'prueba57:p2', 1, false, false, 0, 0, '{"estado": "publico", "piezas_por_formato": {"Reel": 1}}');
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link, impresiones, alcance, er, emv, extra) values
  ('prueba57:p2', 'prueba57:camp', 'TIK_TOK', 'video', '2026-10-10', 'https://www.tiktok.com/@sint57_dos/video/5757',
   2000, 1500, 0.05, 30000, '{"origen": "radar", "id_red": "5757"}'),
  ('prueba57:p1', 'prueba57:otra', 'INSTA', 'reel', '2026-10-11', 'https://www.instagram.com/reel/OTRA57/', 9, 9, 0.9, 9, '{"origen": "radar"}');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (campana_id, user_id)
  select c.id, m.user_id from public.campanas c cross join public.miembros m
   where c.id like 'prueba57:%' and m.email like 'prueba57.%' and m.user_id is not null;
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990057) and m.email like 'prueba57.%' and m.user_id is not null;

-- =======================================================================================
-- 1. Estructura y permisos
-- =======================================================================================
select has_function('public', 'reporte_publico', array['text'], 'existe reporte_publico(text)');
select is_definer('public', 'reporte_publico', array['text'], 'reporte_publico es security definer');
select ok(
  (select 'search_path=""' = any(p.proconfig) or 'search_path=' = any(p.proconfig)
     from pg_proc p where p.oid = 'public.reporte_publico(text)'::regprocedure),
  'reporte_publico fija search_path vacío'
);
select ok(has_function_privilege('anon', 'public.reporte_publico(text)', 'EXECUTE'), 'anon ejecuta reporte_publico');
select ok(has_function_privilege('authenticated', 'public.reporte_publico(text)', 'EXECUTE'), 'authenticated ejecuta reporte_publico');
select ok(
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid = 'public.reporte_publico(text)'::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE'),
  'PUBLIC no ejecuta reporte_publico'
);

-- =======================================================================================
-- 2. Los enlaces (los crea un miembro): válido, vencido, revocado y uno de otro tipo
-- =======================================================================================
set local role authenticated;
select pruebas.claims('{"sub":"e5700000-0000-4000-8000-000000000001","role":"authenticated"}');
do $$
begin
  perform set_config('prueba.valido', public.crear_enlace_publico('reporte', p_campana_id => 'prueba57:camp')->>'token', true);
  perform set_config('prueba.vencido', public.crear_enlace_publico('reporte', p_campana_id => 'prueba57:camp')->>'token', true);
  perform set_config('prueba.revocado', public.crear_enlace_publico('reporte', p_campana_id => 'prueba57:camp')->>'token', true);
  perform set_config('prueba.lista', public.crear_enlace_publico('lista', 990057)->>'token', true);
end $$;
reset role;
update public.enlaces_publicos set expira_en = now() - interval '1 minute', created_at = now() - interval '2 days'
 where token_hash = private.hash_token(current_setting('prueba.vencido'));
update public.enlaces_publicos set revocado_en = now()
 where token_hash = private.hash_token(current_setting('prueba.revocado'));

-- =======================================================================================
-- 3. Como anon
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';

do $$ begin perform set_config('prueba.r', coalesce(public.reporte_publico(current_setting('prueba.valido'))::text, ''), true); end $$;
select isnt(current_setting('prueba.r'), '', 'token válido: devuelve el reporte');
select is(
  (select array(select jsonb_object_keys(current_setting('prueba.r')::jsonb) order by 1)),
  array['campana', 'creadores', 'piezas', 'vence'], 'solo campana, creadores, piezas y vence'
);
select is(
  current_setting('prueba.r')::jsonb -> 'campana',
  '{"nombre": "Campaña 57", "cliente": "Marca 57", "desde": "2026-10-01", "hasta": "2026-10-31", "objetivo": "Objetivo 57",
    "plataformas": ["INSTA"], "formatos": ["Reel"], "keywords": ["k57"]}'::jsonb,
  'el brief: nombre, cliente, fechas, objetivo, plataformas, formatos y keywords (nada más de extra)'
);
select is(jsonb_array_length(current_setting('prueba.r')::jsonb -> 'creadores'), 2, 'los dos creadores de la campaña');
select is(
  (select array(select jsonb_object_keys(current_setting('prueba.r')::jsonb -> 'creadores' -> 0) order by 1)),
  array['activado', 'emv', 'estado', 'impresiones', 'n', 'piezas', 'piezas_por_formato', 'redes', 'seg', 'usuario'],
  'cada creador: solo esas llaves'
);
select is(
  current_setting('prueba.r')::jsonb -> 'creadores' -> 0,
  '{"n": 1, "usuario": "sint57_dos", "seg": 3400, "redes": ["TIK_TOK"], "activado": false, "piezas": 1, "impresiones": 0,
    "emv": 0, "estado": "publico", "piezas_por_formato": {"Reel": 1}}'::jsonb,
  'un creador invitado desde el Radar, con su estado y sus piezas por formato'
);
select is(
  (current_setting('prueba.r')::jsonb -> 'creadores' -> 1) ->> 'usuario', 'sint57_uno', 'numerados por usuario'
);
select is(jsonb_array_length(current_setting('prueba.r')::jsonb -> 'piezas'), 1, 'solo las piezas de esta campaña');
select is(
  current_setting('prueba.r')::jsonb -> 'piezas' -> 0,
  '{"n": 1, "usuario": "sint57_dos", "red": "TIK_TOK", "tipo": "video", "fecha": "2026-10-10",
    "link": "https://www.tiktok.com/@sint57_dos/video/5757", "impresiones": 2000, "alcance": 1500, "er": 0.05, "emv": 30000,
    "origen": "radar"}'::jsonb,
  'la pieza: con el número de su creador, sin id ni extra'
);
-- nada sensible en todo el texto de la respuesta
select ok(current_setting('prueba.r') !~ '11\.111\.111|0000 5757|Calle Falsa|contacto57|575757|producto57|secreto57|999123|prueba57:',
  'sin RUT, teléfono, dirección, correo, tarifa, canje, notas, presupuesto ni ids de la base');
select ok(current_setting('prueba.r') !~ '"(rut|telefono|direccion|email|tarifa|contacto|persona_id|id|extra|canje)"',
  'sin columnas sensibles ni ids por nombre');

select is(public.reporte_publico(current_setting('prueba.vencido')), null, 'token vencido: null');
select is(public.reporte_publico(current_setting('prueba.revocado')), null, 'token revocado: null');
select is(public.reporte_publico(current_setting('prueba.lista')), null, 'token de otro tipo (lista): null');
select is(public.reporte_publico(repeat('A', 43)), null, 'token inventado: null');
select is(public.reporte_publico('<script>'), null, 'token mal formado: null, sin error');
select is(public.reporte_publico(null), null, 'sin token: null');

select throws_ok('select 1 from public.campanas', '42501', null::text, 'anon sigue sin leer campanas');
select throws_ok('select 1 from public.piezas', '42501', null::text, 'anon sigue sin leer piezas');
select throws_ok('select 1 from public.contactos', '42501', null::text, 'anon sigue sin leer contactos');
reset role;

-- cada apertura válida suma un uso (las inválidas no)
select is(
  (select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.valido'))), 1,
  'abrir el reporte suma un uso al enlace'
);
select is(
  (select usos from public.enlaces_publicos where token_hash = private.hash_token(current_setting('prueba.vencido'))), 0,
  'el vencido no suma usos'
);

select * from finish();
rollback;
