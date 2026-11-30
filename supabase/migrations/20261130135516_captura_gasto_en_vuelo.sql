-- S109 · Captura: lo comprometido en vuelo cuenta y "Actualizar cifras" no se pide dos veces (PRD v5.1 §2.4, R4 y
-- R5; docs/captura-automatica.md §3, §6 y §8). La captura sigue apagada: nada de esto corre hasta encenderla.
--
--   * private.gasto_mes y private.gasto_campana (nuevas versiones; las de S98 sumaban solo costo_usd, que se llena
--     al terminar): de cada corrida suman su costo_usd o, si todavía no lo tiene y está pendiente o corriendo, su
--     tope_usd (lo que Apify puede llegar a cobrar). En el reparto de una corrida de varias campañas en vuelo, a cada
--     campaña le toca la parte del tope por sus ítems. Así dos pedidos distintos ven lo que el otro ya comprometió.
--   * capturas_manual_en_vuelo_uidx: una sola "Actualizar cifras" en vuelo por campaña. La función crea la fila antes
--     de resolver los links cortos; un segundo pedido choca con el índice (23505) y responde "muy seguido". Las
--     corridas siguientes del mismo pedido (otra red, o más de 100 links) llevan detalle.lote = 1, 2…
--   * private.reservar_captura(id, pedido, minimo, tope_campana) y public.reservar_captura (lo que llama la función
--     captura; PostgREST no expone `private`): la fila nace pendiente con tope 0 y, con
--     pg_advisory_xact_lock(hashtext('captura')), esto relee lo gastado y le deja lo que de verdad queda:
--     min(lo pedido, tope del mes − gastado, tope de la campaña − gastado de la campaña), al centavo hacia abajo. Si es menos que `minimo`, la pasa a sin_presupuesto con tope 0
--     y devuelve 0. Dos pedidos a la vez se ordenan en el candado: el segundo ve lo que tomó el primero.
--     **Solo service_role**: ni anon ni authenticated.
--
-- Ninguna fila existente cambia. Vuelta atrás: docs/salida-v5.md (las versiones de S98 y drop index / drop function).

-- =====================================================================================
-- 1. Lo gastado, con lo comprometido en vuelo
-- =====================================================================================
create or replace function private.gasto_mes(p_mes date default null)
returns numeric
language sql
stable
set search_path = ''
as $$
  with m as (
    select date_trunc('month', coalesce(p_mes, (now() at time zone 'America/Santiago')::date)::timestamp) as inicio
  )
  select coalesce(sum(coalesce(k.costo_usd,
                               case when k.estado in ('pendiente', 'corriendo') then k.tope_usd end,
                               0)), 0)
  from public.capturas k, m
  where k.creada >= (m.inicio at time zone 'America/Santiago')
    and k.creada < ((m.inicio + interval '1 month') at time zone 'America/Santiago');
$$;
comment on function private.gasto_mes(date) is
  'S98/S109: lo gastado en el mes calendario de Chile que contiene p_mes (null: el de hoy): costo_usd o, en vuelo '
  '(pendiente o corriendo, sin costo todavía), tope_usd. Invoker.';

create or replace function private.gasto_campana(p_campana text)
returns numeric
language sql
stable
set search_path = ''
as $$
  with m as (
    select date_trunc('month', (now() at time zone 'America/Santiago')::date::timestamp) as inicio
  ), r as (
    select (m.inicio at time zone 'America/Santiago') as desde,
           ((m.inicio + interval '1 month') at time zone 'America/Santiago') as hasta
    from m
  )
  select coalesce((select sum(coalesce(k.costo_usd,
                                       case when k.estado in ('pendiente', 'corriendo') then k.tope_usd end,
                                       0))
                     from public.capturas k, r
                    where k.campana_id = p_campana and k.creada >= r.desde and k.creada < r.hasta), 0)
       + coalesce((select sum(case
                                when k.costo_usd is null and k.estado in ('pendiente', 'corriendo')
                                  then coalesce(k.tope_usd, 0) * x.items
                                       / nullif((select sum(y.items) from public.capturas_reparto y
                                                  where y.captura_id = k.id), 0)
                                else x.costo_usd
                              end)
                     from public.capturas_reparto x
                     join public.capturas k on k.id = x.captura_id
                     cross join r
                    where x.campana_id = p_campana and k.campana_id is distinct from p_campana
                      and k.creada >= r.desde and k.creada < r.hasta), 0);
$$;
comment on function private.gasto_campana(text) is
  'S98/S109: lo gastado este mes (Chile) en una campaña: sus corridas más su parte de capturas_reparto; en vuelo, el '
  'tope (y su parte por ítems). Invoker.';

-- =====================================================================================
-- 2. Una sola "Actualizar cifras" en vuelo por campaña
-- =====================================================================================
create unique index capturas_manual_en_vuelo_uidx
  on public.capturas (campana_id, (coalesce(detalle ->> 'lote', '0')))
  where motivo = 'manual' and estado in ('pendiente', 'corriendo');
comment on index public.capturas_manual_en_vuelo_uidx is
  'S109: el candado de "Actualizar cifras": una en vuelo por campaña (y por lote del mismo pedido).';

-- =====================================================================================
-- 3. Reservar lo que queda, con el candado
-- =====================================================================================
create or replace function private.reservar_captura(p_id bigint, p_pedido numeric, p_minimo numeric,
  p_tope_campana numeric default null)
returns numeric
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_k     public.capturas;
  v_mes   numeric;
  v_queda numeric;
begin
  -- todos los que reservan pasan de a uno: el siguiente relee con lo que tomó el anterior ya escrito
  perform pg_advisory_xact_lock(hashtext('captura'));
  select * into v_k from public.capturas where id = p_id for update;
  if not found or v_k.estado <> 'pendiente' or v_k.run_id is not null then
    return 0;
  end if;
  select c.tope_mes_usd into v_mes from public.captura_config c where c.id;
  v_queda := least(coalesce(p_pedido, 0),
                   -- lo de esta misma fila no cuenta: su tope se está decidiendo
                   coalesce(v_mes, 0) - (private.gasto_mes(null) - coalesce(v_k.tope_usd, 0)),
                   case when v_k.campana_id is not null and p_tope_campana is not null
                        then p_tope_campana - (private.gasto_campana(v_k.campana_id) - coalesce(v_k.tope_usd, 0)) end);
  v_queda := floor(greatest(v_queda, 0) * 100) / 100;
  if v_queda <= 0 or v_queda < greatest(coalesce(p_minimo, 0), 0.1) then
    update public.capturas set estado = 'sin_presupuesto', tope_usd = 0 where id = p_id;
    return 0;
  end if;
  update public.capturas set tope_usd = v_queda where id = p_id;
  return v_queda;
end;
$$;
comment on function private.reservar_captura(bigint, numeric, numeric, numeric) is
  'S109: con el candado de la captura, deja a la corrida pendiente p_id lo que de verdad queda de p_pedido (o la '
  'pasa a sin_presupuesto y devuelve 0). Invoker.';

create or replace function public.reservar_captura(p_id bigint, p_pedido numeric, p_minimo numeric,
  p_tope_campana numeric default null)
returns numeric
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.reservar_captura(p_id, p_pedido, p_minimo, p_tope_campana);
$$;
comment on function public.reservar_captura(bigint, numeric, numeric, numeric) is
  'S109: private.reservar_captura por la API. Solo service_role (la función captura).';

revoke execute on function private.reservar_captura(bigint, numeric, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.reservar_captura(bigint, numeric, numeric, numeric) from public, anon, authenticated;
grant execute on function private.reservar_captura(bigint, numeric, numeric, numeric) to service_role;
grant execute on function public.reservar_captura(bigint, numeric, numeric, numeric) to service_role;
