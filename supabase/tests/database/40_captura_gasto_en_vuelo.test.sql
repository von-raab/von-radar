-- S109 · Captura: lo comprometido en vuelo cuenta y "Actualizar cifras" no se pide dos veces (migración
-- captura_gasto_en_vuelo; PRD v5.1 §2.4, R4 y R5).
--
--   * private.gasto_mes y private.gasto_campana suman, de cada corrida, su costo_usd o, si todavía no lo tiene y está
--     pendiente o corriendo, su tope_usd (lo que Apify puede llegar a cobrar). En el reparto de una corrida de varias
--     campañas en vuelo, la parte del tope que le toca por ítems.
--   * capturas_manual_en_vuelo_uidx: una sola "Actualizar cifras" en vuelo por campaña (el insert es el candado; las
--     corridas siguientes del mismo pedido llevan detalle.lote = 1, 2…).
--   * public.reservar_captura(id, pedido, minimo, tope_campana): con pg_advisory_xact_lock relee lo gastado y le deja
--     a la corrida pendiente lo que de verdad queda (o la pasa a sin_presupuesto). Solo service_role (la función
--     captura).
--
-- Todo sintético.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1090000-0000-4000-8000-00000000000a', 'prueba109.admin@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values ('prueba109.admin@vonraab.com', 'admin', 'Admin Cientonueve');
insert into public.campanas (id, nombre, origen) values
  ('prueba109:c1', 'Campaña 109 uno', 'radar'), ('prueba109:c2', 'Campaña 109 dos', 'radar'),
  ('prueba109:c3', 'Campaña 109 tres', 'radar');
-- que lo de otros archivos no cuente: este mes, solo lo de acá
delete from public.capturas;
update public.captura_config set tope_mes_usd = 10, tope_campana_usd = 6, tope_corrida_usd = 2 where id;

-- =======================================================================================
-- 1. La forma
-- =======================================================================================
\set pub 'public.reservar_captura(bigint, numeric, numeric, numeric)'
\set priv 'private.reservar_captura(bigint, numeric, numeric, numeric)'
\set args 'array[''bigint'', ''numeric'', ''numeric'', ''numeric'']'
select has_index('public', 'capturas', 'capturas_manual_en_vuelo_uidx', 'existe el índice de la manual en vuelo');
select ok((select indisunique from pg_index where indexrelid = 'public.capturas_manual_en_vuelo_uidx'::regclass),
  'es único');
select ok((select pg_get_expr(indpred, indrelid) from pg_index
            where indexrelid = 'public.capturas_manual_en_vuelo_uidx'::regclass) ~ 'manual',
  'es parcial: solo las manuales');
select has_function('private', 'reservar_captura', :args, 'private.reservar_captura existe');
select has_function('public', 'reservar_captura', :args, 'public.reservar_captura existe');
select is((select prosecdef from pg_proc where oid = :'pub'::regprocedure),
  false, 'reservar_captura es security invoker');
select is((select prosecdef from pg_proc where oid = :'priv'::regprocedure),
  false, 'el helper es security invoker');
select ok((select proconfig from pg_proc where oid = :'pub'::regprocedure)
  @> array['search_path=""'], 'reservar_captura con search_path vacío');
select ok((select proconfig from pg_proc where oid = :'priv'::regprocedure)
  @> array['search_path=""'], 'el helper con search_path vacío');
select ok(not has_function_privilege('anon', :'pub', 'EXECUTE'),
  'anon no la llama');
select ok(not has_function_privilege('authenticated', :'pub', 'EXECUTE'),
  'authenticated no la llama (ni un admin)');
select ok(has_function_privilege('service_role', :'pub', 'EXECUTE'),
  'service_role (la función captura) sí');
select ok(not has_function_privilege('authenticated', :'priv', 'EXECUTE')
  and not has_function_privilege('anon', :'priv', 'EXECUTE'),
  'el helper: ni anon ni authenticated');

-- =======================================================================================
-- 2. R4: lo comprometido en vuelo cuenta en el mes y en la campaña
-- =======================================================================================
insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd) values
  ('posts', 'semanal', 'prueba109:c1', 'pendiente', 1.5),
  ('posts', 'cierre', 'prueba109:c1', 'corriendo', 2);
select is(private.gasto_mes(null), 3.5::numeric, 'dos corridas en vuelo cuentan su tope en el mes');
select is(private.gasto_campana('prueba109:c1'), 3.5::numeric, 'y en su campaña');

insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd, costo_usd) values
  ('posts', 'cierre', 'prueba109:c1', 'terminada', 2, 0.25),
  ('posts', 'cierre', 'prueba109:c1', 'fallida', 2, 0),
  ('posts', 'cierre', 'prueba109:c1', 'sin_presupuesto', 0, null),
  ('posts', 'cierre', 'prueba109:c1', 'perdida', 2, 2);
select is(private.gasto_mes(null), 5.75::numeric,
  'una terminada cuenta su costo (no su tope); fallida con 0 y sin_presupuesto no suman; la perdida, lo anotado');
select is(private.gasto_campana('prueba109:c1'), 5.75::numeric, 'lo mismo en la campaña');

-- una corrida de varias campañas en vuelo: el tope se reparte por ítems
with k as (insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
           values ('posts', 'semanal', null, 'corriendo', 2) returning id)
insert into public.capturas_reparto (captura_id, campana_id, items)
  select k.id, x.c, x.n from k, (values ('prueba109:c2', 1), ('prueba109:c3', 3)) x(c, n);
select is(private.gasto_mes(null), 7.75::numeric, 'la de varias campañas en vuelo cuenta su tope en el mes');
select is(private.gasto_campana('prueba109:c2'), 0.5::numeric, 'c2: su parte del tope (1 de 4 ítems)');
select is(private.gasto_campana('prueba109:c3'), 1.5::numeric, 'c3: su parte del tope (3 de 4 ítems)');

-- al terminar, cuenta lo repartido de verdad
update public.capturas set estado = 'terminada', costo_usd = 0.4 where campana_id is null and tipo = 'posts';
update public.capturas_reparto set costo_usd = 0.1 where campana_id = 'prueba109:c2';
update public.capturas_reparto set costo_usd = 0.3 where campana_id = 'prueba109:c3';
select is(private.gasto_mes(null), 6.15::numeric, 'terminada: su costo, no su tope');
select is(private.gasto_campana('prueba109:c2'), 0.1::numeric, 'c2: lo repartido');

-- lo mismo por la RPC del Radar (estado_captura) y gasto_campana
select is((public.estado_captura() ->> 'gastado_mes')::numeric, 6.15::numeric, 'estado_captura lo dice igual');

-- =======================================================================================
-- 3. R5: una sola "Actualizar cifras" en vuelo por campaña
-- =======================================================================================
delete from public.capturas;
select lives_ok($$insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
    values ('posts', 'manual', 'prueba109:c1', 'pendiente', 0)$$, 'el primer pedido manual crea su fila');
select throws_ok($$insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
    values ('posts', 'manual', 'prueba109:c1', 'pendiente', 0)$$, '23505', null,
  'un segundo pedido manual de la misma campaña en vuelo choca con el índice');
select lives_ok($$insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd, detalle)
    values ('posts', 'manual', 'prueba109:c1', 'pendiente', 0, '{"lote": 1}')$$,
  'la segunda corrida del mismo pedido (detalle.lote = 1) sí entra');
select lives_ok($$insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
    values ('posts', 'manual', 'prueba109:c2', 'pendiente', 0)$$, 'otra campaña, sí');
select lives_ok($$insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
    values ('posts', 'semanal', 'prueba109:c1', 'pendiente', 0)$$, 'una programada de la misma campaña, sí');
update public.capturas set estado = 'corriendo', run_id = 'run_sint_109'
 where motivo = 'manual' and campana_id = 'prueba109:c1' and detalle = '{}'::jsonb;
select throws_ok($$insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
    values ('posts', 'manual', 'prueba109:c1', 'pendiente', 0)$$, '23505', null, 'corriendo también es en vuelo');
update public.capturas set estado = 'terminada' where run_id = 'run_sint_109';
select lives_ok($$insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
    values ('posts', 'manual', 'prueba109:c1', 'pendiente', 0)$$, 'terminada la anterior, se puede pedir otra');

-- =======================================================================================
-- 4. reservar_captura: lo que de verdad queda, con el candado
-- =======================================================================================
delete from public.capturas;
insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd, costo_usd) values
  ('posts', 'semanal', 'prueba109:c1', 'terminada', 2, 8.5);   -- quedan US$1,50 del mes

set local role service_role;
-- dos pedidos que leyeron el mismo saldo y piden US$1 cada uno (la fila nace con tope 0)
with k as (insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
           values ('posts', 'manual', 'prueba109:c2', 'pendiente', 0) returning id)
select set_config('pruebas.k1', k.id::text, true) from k;
with k as (insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
           values ('posts', 'manual', 'prueba109:c3', 'pendiente', 0) returning id)
select set_config('pruebas.k2', k.id::text, true) from k;
select is(public.reservar_captura(current_setting('pruebas.k1')::bigint, 1, 0.1, 6), 1::numeric,
  'el primero se queda con lo que pidió');
select is(public.reservar_captura(current_setting('pruebas.k2')::bigint, 1, 0.1, 6), 0.5::numeric,
  'el segundo, solo con lo que queda del mes');
select is(private.gasto_mes(null), 10::numeric, 'entre los dos no pasan el tope del mes');
-- un tercero ya no tiene saldo: queda sin_presupuesto, sin tope
with k as (insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
           values ('posts', 'semanal', 'prueba109:c1', 'pendiente', 0) returning id)
select set_config('pruebas.k3', k.id::text, true) from k;
select is(public.reservar_captura(current_setting('pruebas.k3')::bigint, 2, 0.1, null), 0::numeric, 'sin saldo: 0');
select is((select estado || ' ' || tope_usd::text from public.capturas
            where id = current_setting('pruebas.k3')::bigint),
  'sin_presupuesto 0.00', 'y la fila queda sin_presupuesto con tope 0');
reset role;

-- el tope de la campaña también manda (y lo de esa misma fila no se cuenta dos veces)
delete from public.capturas;
insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd, costo_usd) values
  ('posts', 'semanal', 'prueba109:c1', 'terminada', 2, 5.2);
with k as (insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd)
           values ('posts', 'manual', 'prueba109:c1', 'pendiente', 0) returning id)
select set_config('pruebas.k4', k.id::text, true) from k;
select is(public.reservar_captura(current_setting('pruebas.k4')::bigint, 2, 0.1, 6), 0.8::numeric,
  'con US$5,20 gastados de US$6 en la campaña, le quedan US$0,80');
select is((select tope_usd from public.capturas where id = current_setting('pruebas.k4')::bigint), 0.8::numeric(8, 2),
  'y ese es su tope');
-- debajo del mínimo del actor: no corre
with k as (insert into public.capturas (tipo, motivo, campana_id, estado, tope_usd, detalle)
           values ('posts', 'manual', 'prueba109:c1', 'pendiente', 0, '{"lote": 1}') returning id)
select set_config('pruebas.k5', k.id::text, true) from k;
select is(public.reservar_captura(current_setting('pruebas.k5')::bigint, 2, 0.15, 6), 0::numeric,
  'lo que queda (0) es menos que el mínimo: no corre');
-- una que ya corre (o que no existe) no se toca
update public.capturas set run_id = 'run_sint_109b', estado = 'corriendo'
 where id = current_setting('pruebas.k4')::bigint;
select is(public.reservar_captura(current_setting('pruebas.k4')::bigint, 2, 0.1, 6), 0::numeric, 'ya corriendo: 0');
select is((select tope_usd from public.capturas where id = current_setting('pruebas.k4')::bigint), 0.8::numeric(8, 2),
  'y su tope sigue igual');
select is(public.reservar_captura(-1, 2, 0.1, 6), 0::numeric, 'una que no existe: 0');

select * from finish();
rollback;
