-- S98 · Captura automática: la base, apagada (migración captura_base; docs/captura-automatica.md §6, §7, §8 y §10).
--
--   captura_config        fila única, todo apagado. La leen los miembros; la cambia solo un admin (con "Exigir
--                         código", un admin sin aal2 no), con `version` para el conflicto. `ultimo_aviso` lo escribe
--                         la base o la función, nunca el navegador, y no sube la versión.
--   capturas              las corridas, con su costo. Las ve quien ve su campaña (las sin campaña, todo miembro).
--   capturas_reparto      el costo de una corrida de varias campañas, repartido por campaña.
--   historias_capturadas  las historias que coinciden con una campaña. Quien ve la campaña.
--   perfiles_metricas     seguidores por cuenta y día. Todos los miembros.
--   Nadie escribe desde la API salvo captura_config (admin): escribe la función `captura` con la clave secreta.
--   private.disparar_captura(tipo)  lo que llaman los 6 jobs de pg_cron: apagada → nada (salvo `limpiar`); sin los
--                         dos secretos de Vault → nada y ultimo_aviso = 'falta_vault'; si no, un net.http_post con el
--                         header x-radar-cron (nunca la clave secreta ni apikey).
--   private.gasto_mes / gasto_campana, public.estado_captura / gasto_campana.
--   Storage `historias`: privado, 2 MB, jpeg/webp/png; lo lee quien ve la campaña (primer segmento de la ruta).
--
-- Corre igual en la base local (pg_net y Vault de mentira de imitacion.sql) y en el Supabase de la CI (los de
-- verdad: el pedido queda en net.http_request_queue y el rollback del final lo borra sin que salga nada).
--
-- Todo sintético: A admin, E equipo (crea c1), E2 equipo (responsable de c1), X equipo ajeno, N con cuenta y sin
-- membresía.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c9800000-0000-4000-8000-00000000000a', 'prueba98.admin@vonraab.com', 'authenticated', 'authenticated'),
  ('c9800000-0000-4000-8000-00000000000e', 'prueba98.equipo@vonraab.com', 'authenticated', 'authenticated'),
  ('c9800000-0000-4000-8000-0000000000e2', 'prueba98.equipo2@vonraab.com', 'authenticated', 'authenticated'),
  ('c9800000-0000-4000-8000-00000000000f', 'prueba98.ajeno@vonraab.com', 'authenticated', 'authenticated'),
  ('c9800000-0000-4000-8000-000000000000', 'prueba98.nadie@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values
  ('prueba98.admin@vonraab.com', 'admin', 'Admin Noventayocho'),
  ('prueba98.equipo@vonraab.com', 'equipo', 'Equipo Noventayocho'),
  ('prueba98.equipo2@vonraab.com', 'equipo', 'Equipo Dos Noventayocho'),
  ('prueba98.ajeno@vonraab.com', 'equipo', 'Ajeno Noventayocho');
update public.config_equipo set exigir_codigo_admins = false where id;

create schema pruebas;
grant usage on schema pruebas to authenticated, anon;
create function pruebas.como(p_quien text, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub',
    case p_quien when 'A' then 'c9800000-0000-4000-8000-00000000000a'
                 when 'E' then 'c9800000-0000-4000-8000-00000000000e'
                 when 'E2' then 'c9800000-0000-4000-8000-0000000000e2'
                 when 'X' then 'c9800000-0000-4000-8000-00000000000f'
                 else 'c9800000-0000-4000-8000-000000000000' end,
    'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;
grant execute on function pruebas.como(text, text) to authenticated, anon;

-- Los pedidos que dejó net.http_post: en la imitación, net.pedidos_imitados; con pg_net de verdad, la cola.
create function pruebas.pedidos() returns table (url text, headers jsonb, body jsonb, timeout_ms integer)
language plpgsql as $$
begin
  if to_regclass('net.pedidos_imitados') is not null then
    return query execute 'select url, headers, body, timeout_milliseconds from net.pedidos_imitados order by id';
  else
    return query execute
      'select url, headers, convert_from(body, ''utf8'')::jsonb, timeout_milliseconds from net.http_request_queue order by id';
  end if;
end;
$$;
create function pruebas.n_pedidos() returns integer language sql as $$ select count(*)::int from pruebas.pedidos() $$;

-- =======================================================================================
-- 1. Estructura
-- =======================================================================================
select has_table('public', t, 'existe ' || t)
from unnest(array['captura_config', 'capturas', 'capturas_reparto', 'historias_capturadas', 'perfiles_metricas']) t;

select is((select count(*)::int from public.captura_config), 1, 'captura_config tiene su fila, creada por la migración');
select results_eq(
  $$select encendida, historias, posts, perfiles_activos, perfiles_base, actor_historias, tope_mes_usd, tope_campana_usd,
           tope_corrida_usd, cierre_dias, enfriar_horas, guardar_imagen_historias, dias_imagen, ultimo_aviso, version
      from public.captura_config$$,
  $$values (false, true, true, true, false, 'principal'::text, 20::numeric, 6::numeric, 2::numeric, 2::smallint,
            6::smallint, true, 180::smallint, null::text, 1)$$,
  'nace APAGADA, con los valores por defecto de §8');
select throws_ok($$insert into public.captura_config (id) values (true)$$, '23505', null, 'una sola fila (la clave)');
select throws_ok($$insert into public.captura_config (id) values (false)$$, '23514', null, 'una sola fila (el check)');

select col_is_fk('public', 'capturas', 'campana_id', 'capturas.campana_id apunta a campanas');
select col_is_fk('public', 'capturas', 'pedida_por', 'capturas.pedida_por apunta a auth.users');
select col_is_unique('public', 'capturas', 'run_id', 'un run de Apify, una corrida');
select col_default_is('public', 'capturas', 'estado', 'pendiente', 'una corrida nace pendiente');
select col_default_is('public', 'capturas', 'costo_final', 'false', 'el costo nace preliminar');
select has_index('public', 'capturas', 'capturas_creada_idx', 'índice capturas (creada desc)');
select has_index('public', 'capturas', 'capturas_en_curso_idx', 'índice parcial de las pendientes y corriendo');
select has_index('public', 'capturas', 'capturas_campana_creada_idx', 'índice capturas (campana_id, creada)');
select col_is_pk('public', 'capturas_reparto', array['captura_id', 'campana_id'], 'reparto: una fila por corrida y campaña');
select col_is_unique('public', 'historias_capturadas', array['cuenta_id', 'story_id'], 'una historia, una vez por cuenta');
select col_is_unique('public', 'perfiles_metricas', array['cuenta_id', 'fecha'], 'una lectura por cuenta y día');
select col_default_is('public', 'perfiles_metricas', 'fuente', 'apify', 'perfiles_metricas.fuente es apify');
select hasnt_column('public', 'historias_capturadas', c, 'historias_capturadas sin ' || c || ' (sin textos ni otras cuentas)')
from unnest(array['texto', 'caption', 'menciones', 'hashtags', 'enlaces', 'vistas']) c;

-- RLS y permisos
select ok((select bool_and(c.relrowsecurity) from pg_class c
            where c.oid in ('public.captura_config'::regclass, 'public.capturas'::regclass,
                            'public.capturas_reparto'::regclass, 'public.historias_capturadas'::regclass,
                            'public.perfiles_metricas'::regclass)), 'las cinco tienen RLS');
select results_eq(
  $$select tablename::text collate "default", cmd::text collate "default", count(*)::int from pg_policies
     where schemaname = 'public'
       and tablename in ('captura_config', 'capturas', 'capturas_reparto', 'historias_capturadas', 'perfiles_metricas')
     group by 1, 2 order by 1, 2$$,
  $$values ('captura_config', 'SELECT', 1), ('captura_config', 'UPDATE', 1), ('capturas', 'SELECT', 1),
           ('capturas_reparto', 'SELECT', 1), ('historias_capturadas', 'SELECT', 1), ('perfiles_metricas', 'SELECT', 1)$$,
  'una política por comando: leer en las cinco y editar solo en captura_config');
select is_empty($$
  select policyname from pg_policies
   where schemaname = 'public'
     and tablename in ('capturas', 'capturas_reparto', 'historias_capturadas')
     and (roles <> '{authenticated}' or coalesce(qual, '') !~ 'SELECT private\.campanas_visibles')
$$, 'las de capturas, reparto e historias son TO authenticated y miran las campañas visibles en un (select …)');
select ok(not has_table_privilege('anon', 'public.' || t, 'SELECT') and not has_any_column_privilege('anon', 'public.' || t, 'SELECT, INSERT, UPDATE'),
  'anon no toca ' || t)
from unnest(array['captura_config', 'capturas', 'capturas_reparto', 'historias_capturadas', 'perfiles_metricas']) t;
select ok(has_table_privilege('authenticated', 'public.' || t, 'SELECT')
          and not has_table_privilege('authenticated', 'public.' || t, 'INSERT')
          and not has_table_privilege('authenticated', 'public.' || t, 'DELETE')
          and not has_any_column_privilege('authenticated', 'public.' || t, 'INSERT, UPDATE'),
  'authenticated solo lee ' || t || ' (la escribe la función con la clave secreta)')
from unnest(array['capturas', 'capturas_reparto', 'historias_capturadas', 'perfiles_metricas']) t;
select ok(has_table_privilege('service_role', 'public.' || t, 'SELECT, INSERT, UPDATE, DELETE'),
  'service_role (la función captura) escribe ' || t)
from unnest(array['capturas', 'capturas_reparto', 'historias_capturadas', 'perfiles_metricas']) t;
select ok(has_column_privilege('authenticated', 'public.captura_config', c, 'UPDATE'),
  'authenticated puede editar captura_config.' || c || ' (la RLS deja solo al admin)')
from unnest(array['encendida', 'historias', 'posts', 'perfiles_activos', 'perfiles_base', 'actor_historias',
  'tope_mes_usd', 'tope_campana_usd', 'tope_corrida_usd', 'cierre_dias', 'enfriar_horas', 'guardar_imagen_historias',
  'dias_imagen']) c;
select ok(not has_column_privilege('authenticated', 'public.captura_config', c, 'UPDATE'),
  'captura_config.' || c || ' no se escribe desde el navegador')
from unnest(array['id', 'ultimo_aviso', 'version', 'updated_by', 'updated_at']) c;
select ok(not has_table_privilege('authenticated', 'public.captura_config', 'INSERT')
          and not has_table_privilege('authenticated', 'public.captura_config', 'DELETE'),
  'captura_config: nadie la crea ni la borra desde la API');

-- Realtime: la vista espera su corrida
select set_has(
  $$select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'$$,
  $$values ('capturas')$$, 'supabase_realtime publica capturas');

-- Funciones
select is_definer('private', 'disparar_captura', array['text'], 'disparar_captura es security definer (lee Vault)');
select ok((select 'search_path=""' = any(p.proconfig) from pg_proc p
            where p.oid = 'private.disparar_captura(text)'::regprocedure), 'disparar_captura con search_path vacío');
select ok(not has_function_privilege(r, 'private.disparar_captura(text)', 'EXECUTE'), r || ' no ejecuta disparar_captura')
from unnest(array['public', 'anon', 'authenticated', 'service_role']) r;
select is_empty($$
  select p.oid::regprocedure::text from pg_proc p
   where p.oid in ('private.gasto_mes(date)'::regprocedure, 'private.gasto_campana(text)'::regprocedure,
                   'public.estado_captura()'::regprocedure, 'public.gasto_campana(text)'::regprocedure)
     and (p.prosecdef or not 'search_path=""' = any(p.proconfig))
$$, 'gasto_mes, gasto_campana y estado_captura son security invoker (la RLS decide) con search_path vacío');
select ok(has_function_privilege('authenticated', f, 'EXECUTE') and not has_function_privilege('anon', f, 'EXECUTE'),
  'authenticated ejecuta ' || f || ' y anon no')
from unnest(array['public.estado_captura()', 'public.gasto_campana(text)', 'private.gasto_mes(date)',
  'private.gasto_campana(text)']) f;

-- Los 6 jobs, siempre programados (apagados por dentro)
select results_eq(
  $$select jobname::text collate "default", schedule::text collate "default", command::text collate "default" from cron.job where jobname like 'captura-%' order by jobname$$,
  $$values ('captura-historias', '0 23 * * *', 'select private.disparar_captura(''historias'')'),
           ('captura-limpiar', '0 4 * * 0', 'select private.disparar_captura(''limpiar'')'),
           ('captura-perfiles', '0 12 * * 1', 'select private.disparar_captura(''perfiles'')'),
           ('captura-posts-cierre', '0 11 * * *', 'select private.disparar_captura(''posts_cierre'')'),
           ('captura-posts-semanal', '0 10 * * 1', 'select private.disparar_captura(''posts_semanal'')'),
           ('captura-reconciliar', '30 12 * * *', 'select private.disparar_captura(''reconciliar'')')$$,
  'los 6 jobs de §7, con su horario (UTC), y ninguno más con ese prefijo');

-- Storage
select results_eq(
  $$select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'historias'$$,
  $$values (false, 2097152::bigint, array['image/jpeg', 'image/webp', 'image/png']::text[])$$,
  'el bucket historias es privado, de 2 MB como máximo, solo jpeg, webp y png');
select results_eq(
  $$select cmd::text collate "default", roles::text collate "default" from pg_policies
     where schemaname = 'storage' and tablename = 'objects' and policyname like 'historias:%'$$,
  $$values ('SELECT', '{authenticated}')$$,
  'historias: solo una política de lectura TO authenticated (subir y borrar, solo service_role)');

-- =======================================================================================
-- 2. Los topes y los demás checks
-- =======================================================================================
select throws_ok(format('update public.captura_config set %s = %s', c, v), '23514', null, c || ' = ' || v || ' no pasa')
from (values ('tope_mes_usd', '-1'), ('tope_mes_usd', '500.01'), ('tope_campana_usd', '-0.01'),
             ('tope_campana_usd', '101'), ('tope_corrida_usd', '-1'), ('tope_corrida_usd', '51'),
             ('cierre_dias', '-1'), ('cierre_dias', '15'), ('enfriar_horas', '0'), ('enfriar_horas', '49'),
             ('dias_imagen', '29'), ('dias_imagen', '731'), ('actor_historias', '''otro'''),
             ('ultimo_aviso', '''con espacios y texto libre''')) x (c, v);
select lives_ok($$update public.captura_config set tope_mes_usd = 500, tope_campana_usd = 0, tope_corrida_usd = 50,
                    cierre_dias = 14, enfriar_horas = 48, dias_imagen = 730$$, 'los bordes de cada rango pasan');
select lives_ok($$update public.captura_config set tope_mes_usd = 20, tope_campana_usd = 6, tope_corrida_usd = 2,
                    cierre_dias = 2, enfriar_horas = 6, dias_imagen = 180$$, 'y se vuelve a los de siempre');

-- =======================================================================================
-- 3. captura_config: los miembros leen, solo un admin cambia
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
select is((select encendida from public.captura_config), false, 'equipo lee la configuración');
select is_empty($$update public.captura_config set encendida = true returning 1$$, 'equipo no la cambia (0 filas)');
select pruebas.como('N');
select is_empty($$select 1 from public.captura_config$$, 'sin membresía no la ve');
select pruebas.como('A');
-- La sección 2 ya la cambió dos veces (versión 3).
select is((select version from public.captura_config), 3, 'versión antes del cambio');
select isnt_empty($$update public.captura_config set tope_mes_usd = 25 where version = 3 returning 1$$,
  'un admin la cambia con la versión que leyó');
select results_eq($$select tope_mes_usd, version, updated_by from public.captura_config$$,
  $$values (25::numeric, 4, 'c9800000-0000-4000-8000-00000000000a'::uuid)$$,
  'la base sube la versión y firma quién la cambió');
select is_empty($$update public.captura_config set tope_mes_usd = 30 where version = 3 returning 1$$,
  'con una versión vieja no cambia nada (el conflicto de datos/config.js)');
select throws_ok($$update public.captura_config set ultimo_aviso = null$$, '42501', null,
  'ni un admin escribe ultimo_aviso');
reset role;
update public.config_equipo set exigir_codigo_admins = true where id;
set local role authenticated;
select pruebas.como('A', 'aal1');
select is_empty($$update public.captura_config set tope_mes_usd = 30 returning 1$$,
  'con "Exigir código", un admin sin aal2 no la cambia');
select pruebas.como('A', 'aal2');
select isnt_empty($$update public.captura_config set tope_mes_usd = 20 returning 1$$, 'con aal2, sí');
reset role;
update public.config_equipo set exigir_codigo_admins = false where id;
set local role anon;
select throws_ok($$select 1 from public.captura_config$$, '42501', null, 'anon no lee la configuración');
reset role;

-- =======================================================================================
-- 4. Corridas, reparto, historias y perfiles: quién ve qué
-- =======================================================================================
-- c1 la crea E (E queda de responsable) y E2 es responsable; c2 la crea el admin; ci es importada (la ven todos).
set local role authenticated;
select pruebas.como('E');
insert into public.campanas (id, nombre, origen) values ('prueba98:c1', 'Campaña 98', 'radar');
select pruebas.como('A');
insert into public.campanas (id, nombre, origen) values ('prueba98:c2', 'Campaña 98 del admin', 'radar');
reset role;
insert into public.campanas (id, nombre, origen) values ('prueba98:ci', 'Campaña 98 importada', 'import');
insert into public.responsables (campana_id, user_id, agregado_por)
values ('prueba98:c1', 'c9800000-0000-4000-8000-0000000000e2', 'c9800000-0000-4000-8000-00000000000e');
insert into public.personas (id, usuario, usuario_norm, origen) values ('prueba98:p1', 'sintetica_981', 'sintetica_981', 'manual');
insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('prueba98:p1', 'INSTA', 'sintetica_981', 'sintetica_981');

-- Como la función (postgres no pasa por la RLS): k1 de c1, k2 de varias (reparto c1 y ci), k3 de ci, k4 de c1 hace
-- 40 días (otro mes), k5 de c2. Costos inventados.
insert into public.capturas (tipo, motivo, campana_id, actor, run_id, estado, items_pedidos, costo_usd, creada) values
  ('posts', 'manual', 'prueba98:c1', 'apify/instagram-scraper', 'prueba98-run-1', 'terminada', 3, 1.50, now()),
  ('historias', 'diaria', null, 'principal', 'prueba98-run-2', 'terminada', 10, 2.00, now()),
  ('posts', 'semanal', 'prueba98:ci', 'apify/instagram-scraper', 'prueba98-run-3', 'terminada', 2, 0.50, now()),
  ('posts', 'semanal', 'prueba98:c1', 'apify/instagram-scraper', 'prueba98-run-4', 'terminada', 5, 3.00, now() - interval '40 days'),
  ('perfiles', 'semanal', 'prueba98:c2', 'apify/instagram-profile-scraper', 'prueba98-run-5', 'corriendo', 4, null, now());
insert into public.capturas_reparto (captura_id, campana_id, items, costo_usd)
select id, c, i, v from public.capturas, (values ('prueba98:c1', 4, 0.80), ('prueba98:ci', 6, 1.20)) x (c, i, v)
where run_id = 'prueba98-run-2';
insert into public.historias_capturadas (captura_id, campana_id, persona_id, cuenta_id, story_id, tipo, menciona_marca)
select k.id, c, 'prueba98:p1', (select id from public.cuentas where usuario_norm = 'sintetica_981'), s, 'imagen', true
from public.capturas k, (values ('prueba98:c1', '9801'), ('prueba98:ci', '9802')) x (c, s)
where k.run_id = 'prueba98-run-2';
insert into public.perfiles_metricas (cuenta_id, fecha, seguidores, siguiendo, publicaciones, verificada, privada)
select id, current_date, 12345, 100, 50, false, false from public.cuentas where usuario_norm = 'sintetica_981';

select throws_ok($$insert into public.capturas (tipo, motivo) values ('posts', 'otro')$$, '23514', null, 'motivo fuera de la lista');
select throws_ok($$insert into public.capturas (tipo, motivo) values ('reels', 'manual')$$, '23514', null, 'tipo fuera de la lista');
select throws_ok($$insert into public.capturas (tipo, motivo, estado) values ('posts', 'manual', 'rara')$$, '23514', null,
  'estado fuera de la lista');
select throws_ok($$insert into public.capturas (tipo, motivo, costo_usd) values ('posts', 'manual', -1)$$, '23514', null,
  'costo negativo no');
select throws_ok($$insert into public.perfiles_metricas (cuenta_id, fecha, seguidores)
                   select id, current_date - 1, -5 from public.cuentas where usuario_norm = 'sintetica_981'$$,
  '23514', null, 'seguidores negativos no');

set local role authenticated;
select pruebas.como('A');
select set_eq($$select run_id from public.capturas where run_id like 'prueba98-%'$$,
  array['prueba98-run-1', 'prueba98-run-2', 'prueba98-run-3', 'prueba98-run-4', 'prueba98-run-5'], 'admin ve todas las corridas');
select is((select count(*)::int from public.historias_capturadas where story_id like '98%'), 2, 'admin ve todas las historias');
select pruebas.como('E');
select set_eq($$select run_id from public.capturas where run_id like 'prueba98-%'$$,
  array['prueba98-run-1', 'prueba98-run-2', 'prueba98-run-3', 'prueba98-run-4'],
  'equipo ve las de sus campañas, las importadas y las sin campaña; no la de c2');
select set_eq($$select campana_id from public.capturas_reparto$$, array['prueba98:c1', 'prueba98:ci'],
  'equipo ve el reparto de las campañas que ve');
select set_eq($$select story_id from public.historias_capturadas where story_id like '98%'$$, array['9801', '9802'],
  'equipo ve las historias de las campañas que ve');
select pruebas.como('E2');
select set_eq($$select run_id from public.capturas where run_id like 'prueba98-%'$$,
  array['prueba98-run-1', 'prueba98-run-2', 'prueba98-run-3', 'prueba98-run-4'], 'el responsable de c1 ve las de c1');
select pruebas.como('X');
select set_eq($$select run_id from public.capturas where run_id like 'prueba98-%'$$,
  array['prueba98-run-2', 'prueba98-run-3'], 'el ajeno ve solo la sin campaña y la importada');
select set_eq($$select campana_id from public.capturas_reparto$$, array['prueba98:ci'], 'el ajeno no ve el reparto de c1');
select set_eq($$select story_id from public.historias_capturadas where story_id like '98%'$$, array['9802'],
  'el ajeno no ve la historia de c1');
select is((select count(*)::int from public.perfiles_metricas where seguidores = 12345), 1, 'perfiles_metricas: todo miembro');
select pruebas.como('N');
select is_empty($$select 1 from public.capturas where run_id like 'prueba98-%'$$, 'sin membresía no ve corridas');
select is_empty($$select 1 from public.perfiles_metricas$$, 'sin membresía no ve perfiles');
select pruebas.como('A');
select throws_ok($$insert into public.capturas (tipo, motivo) values ('posts', 'manual')$$, '42501', null,
  'ni un admin crea corridas desde la API');
select throws_ok($$update public.capturas set estado = 'terminada'$$, '42501', null, 'ni las edita');
select throws_ok($$delete from public.perfiles_metricas$$, '42501', null, 'ni borra perfiles');
select throws_ok($$insert into public.historias_capturadas (campana_id, persona_id, cuenta_id, story_id)
                   values ('prueba98:c1', 'prueba98:p1', 1, 'x')$$, '42501', null, 'ni crea historias');
reset role;
set local role anon;
select throws_ok($$select 1 from public.capturas$$, '42501', null, 'anon no lee corridas');
select throws_ok($$select 1 from public.historias_capturadas$$, '42501', null, 'anon no lee historias');
select throws_ok($$select 1 from public.perfiles_metricas$$, '42501', null, 'anon no lee perfiles');
reset role;

-- =======================================================================================
-- 5. Lo gastado: mes calendario de Chile; por campaña, sus corridas + su parte del reparto
-- =======================================================================================
select is(private.gasto_mes((now() at time zone 'America/Santiago')::date), 4.00::numeric, 'gasto del mes: 1,50 + 2,00 + 0,50 (+ la de c2 sin costo)');
select is(private.gasto_mes(null), 4.00::numeric, 'sin mes, el de hoy en Chile');
select is(private.gasto_mes(((now() - interval '40 days') at time zone 'America/Santiago')::date), 3.00::numeric,
  'el mes de hace 40 días tiene solo la k4');
select is(private.gasto_campana('prueba98:c1'), 2.30::numeric, 'c1: su corrida (1,50) + su reparto (0,80); la k4 es de otro mes');
select is(private.gasto_campana('prueba98:ci'), 1.70::numeric, 'ci: su corrida (0,50) + su reparto (1,20)');
select is(private.gasto_campana('prueba98:c2'), 0::numeric, 'c2: una corrida sin costo todavía');
select is(private.gasto_campana('no-existe'), 0::numeric, 'una campaña sin corridas: 0');

-- El mes es el de Chile: 2026-03-01 02:00 UTC es todavía 28 de febrero en Santiago (UTC−3).
insert into public.capturas (tipo, motivo, run_id, estado, costo_usd, creada)
values ('posts', 'prueba', 'prueba98-run-borde', 'terminada', 0.25, '2026-03-01 02:00:00+00');
select is(private.gasto_mes('2026-02-10'), 0.25::numeric, 'cuenta en febrero (hora de Chile)');
select is(private.gasto_mes('2026-03-20'), 0::numeric, 'y no en marzo');

set local role authenticated;
select pruebas.como('E');
select is(public.gasto_campana('prueba98:c1'), 2.30::numeric, 'public.gasto_campana: quien ve c1 ve su gasto');
select pruebas.como('X');
select is(public.gasto_campana('prueba98:c1'), 0::numeric, 'el ajeno no ve nada de c1 (la RLS decide): 0');

-- estado_captura: lo que necesita el Radar, sin secretos
select pruebas.como('E');
select is(public.estado_captura() -> 'encendida', 'false'::jsonb, 'estado_captura: apagada');
select is(public.estado_captura() -> 'topes', '{"mes": 20, "campana": 6, "corrida": 2}'::jsonb, 'estado_captura: los topes');
select is(public.estado_captura() -> 'tipos',
  '{"historias": true, "posts": true, "perfiles_activos": true, "perfiles_base": false}'::jsonb, 'estado_captura: los tipos');
select is((public.estado_captura() ->> 'gastado_mes')::numeric, 4.00::numeric,
  'estado_captura: gastado del mes (lo que ve quien pregunta)');
select is(public.estado_captura() #>> '{ultimas,posts,estado}', 'terminada', 'estado_captura: la última de posts');
select is(public.estado_captura() #>> '{ultimas,perfiles}', null, 'la de perfiles es de c2: equipo no la ve');
select ok(public.estado_captura() ? 'ultimo_aviso', 'estado_captura trae ultimo_aviso');
select ok(public.estado_captura()::text !~* '(secret|vault|token|http)', 'estado_captura no trae secretos ni URLs');
select pruebas.como('A');
select is(public.estado_captura() #>> '{ultimas,perfiles,estado}', 'corriendo', 'el admin ve la de perfiles');
select pruebas.como('N');
select is(public.estado_captura(), null, 'sin membresía: null');
reset role;

-- =======================================================================================
-- 6. private.disparar_captura: lo que llaman los jobs
-- =======================================================================================
select is(pruebas.n_pedidos(), 0, 'al empezar no hay pedidos');
select is(private.disparar_captura(t), null, 'apagada: ' || t || ' no hace nada')
from unnest(array['historias', 'posts_semanal', 'posts_cierre', 'perfiles', 'reconciliar', 'limpiar']) t;
select is(pruebas.n_pedidos(), 0, 'apagada y sin Vault: 0 pedidos (ni limpiar)');
select is((select ultimo_aviso from public.captura_config), null, 'apagada, no avisa nada: el Radar no cambia');
select throws_ok($$select private.disparar_captura('otra')$$, '22023', null, 'un tipo que no existe es un error');

update public.captura_config set encendida = true;
select is((select version from public.captura_config), 6, 'versión después de encender');
select is(private.disparar_captura('historias'), null, 'encendida sin Vault: no hace nada');
select is(pruebas.n_pedidos(), 0, 'encendida sin Vault: 0 pedidos');
select is((select ultimo_aviso from public.captura_config), 'falta_vault', 'y deja ultimo_aviso = falta_vault');
select is((select version from public.captura_config), 6, 'ultimo_aviso no sube la versión (no choca con el admin)');

-- Los dos secretos de Vault (inventados). Con uno solo sigue faltando.
select vault.create_secret('https://example.com/functions/v1/captura', 'captura_url');
select is(private.disparar_captura('historias'), null, 'con un solo secreto, nada');
select is(pruebas.n_pedidos(), 0, 'con un solo secreto: 0 pedidos');
select vault.create_secret('secreto-de-prueba-98', 'captura_cron_secret');

select isnt(private.disparar_captura('historias'), null, 'encendida y con Vault: pide la captura de historias');
select is(pruebas.n_pedidos(), 1, 'un pedido');
select results_eq(
  $$select url, body, timeout_ms, headers ->> 'x-radar-cron', headers ->> 'Content-Type' from pruebas.pedidos()$$,
  $$values ('https://example.com/functions/v1/captura'::text, '{"accion": "programada", "tipo": "historias"}'::jsonb,
            10000, 'secreto-de-prueba-98'::text, 'application/json'::text)$$,
  'a captura_url, con {accion, tipo}, el header x-radar-cron y 10 s de espera');
select is_empty($$select 1 from pruebas.pedidos() p, jsonb_object_keys(p.headers) k
                   where lower(k) in ('apikey', 'authorization')$$,
  'sin apikey ni Authorization: la clave secreta del proyecto nunca viaja');
select is((select ultimo_aviso from public.captura_config), null, 'con Vault, el aviso falta_vault se borra');

update public.captura_config set historias = false;
select is(private.disparar_captura('historias'), null, 'con historias apagadas, nada');
update public.captura_config set posts = false;
select is(private.disparar_captura('posts_semanal'), null, 'con posts apagados, nada (semanal)');
select is(private.disparar_captura('posts_cierre'), null, 'ni al cierre');
update public.captura_config set perfiles_activos = false;
select is(private.disparar_captura('perfiles'), null, 'con los dos perfiles apagados, nada');
update public.captura_config set perfiles_base = true;
select isnt(private.disparar_captura('perfiles'), null, 'con la rotación de la base encendida, perfiles corre');
select isnt(private.disparar_captura('reconciliar'), null, 'reconciliar corre con la captura encendida');
select is(pruebas.n_pedidos(), 3, 'tres pedidos en total');

update public.captura_config set encendida = false;
select is(private.disparar_captura('reconciliar'), null, 'apagada, reconciliar no');
select isnt(private.disparar_captura('limpiar'), null, 'apagada, limpiar corre igual (la retención no espera)');
select is((select array_agg(body ->> 'tipo') from pruebas.pedidos()), array['historias', 'perfiles', 'reconciliar', 'limpiar'],
  'los pedidos, en orden: historias, perfiles, reconciliar y limpiar');
select is(pruebas.n_pedidos(), 4, 'cuatro pedidos en total');

-- =======================================================================================
-- 7. Storage: la imagen de una historia la ve quien ve la campaña
-- =======================================================================================
insert into storage.objects (bucket_id, name) values
  ('historias', 'prueba98:c1/prueba98:p1/9801.jpg'),
  ('historias', 'prueba98:ci/prueba98:p1/9802.jpg');
set local role authenticated;
select pruebas.como('E');
select set_eq($$select name from storage.objects where bucket_id = 'historias'$$,
  array['prueba98:c1/prueba98:p1/9801.jpg', 'prueba98:ci/prueba98:p1/9802.jpg'], 'equipo ve las imágenes de sus campañas');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('historias', 'prueba98:c1/x/y.jpg')$$,
  '42501', null, 'equipo no sube imágenes de historias');
-- Borrar: sin política de DELETE (la revisa la sección 1). No se prueba con un delete: Storage de verdad no deja
-- borrar filas de storage.objects con SQL.
select pruebas.como('X');
select set_eq($$select name from storage.objects where bucket_id = 'historias'$$,
  array['prueba98:ci/prueba98:p1/9802.jpg'], 'el ajeno ve solo la de la importada');
select pruebas.como('A');
select is((select count(*)::int from storage.objects where bucket_id = 'historias'), 2, 'el admin ve todas');
select pruebas.como('N');
select is_empty($$select 1 from storage.objects where bucket_id = 'historias'$$, 'sin membresía, ninguna');
reset role;

select * from finish();
rollback;
