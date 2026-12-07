-- S102 · El tope de captura propio de una campaña (docs/captura-automatica.md §6; docs/historia/slices/S102).
--
-- Un admin le puede dar a una campaña su propio tope de gasto del mes para la captura automática, distinto del
-- general (captura_config.tope_campana_usd). Vive en `campanas.extra.tope_captura_usd` (la función `captura` lo lee:
-- topes.js, topeDeCampana) y lo guarda el Radar con editarCampana, que junta el `extra`.
--
-- La política de UPDATE de campanas deja editar a quien creó la campaña, a sus responsables y, en las importadas, a
-- cualquier miembro (S81): sin esta regla, un `equipo` podría subirle el tope a su campaña por la Data API. Por eso un
-- trigger (no una política: la RLS no mira una llave de un jsonb):
--   * Desde la API (`authenticated`), poner, cambiar o quitar esa llave es solo de un admin (`private.rol_actual()`:
--     con "Exigir código", con su código). Una edición que no la toca (el brief, cerrar la campaña) pasa como siempre:
--     editarCampana junta el `extra` de la base, así que la llave llega igual. null cuenta como "sin tope propio".
--   * Para todos (también el importador y postgres): si está, es un número entre 0 y 100 (el rango de
--     tope_campana_usd), o null.
-- Security invoker y search_path vacío, como private.normalizar_cuenta (la regla de "solo un admin corrige el usuario
-- de una cuenta"): rol_actual() se prepara solo si se llega a ella (service_role no tiene USAGE en `private`).
-- No cambia ninguna fila: en producción ninguna campaña tiene esa llave (prevuelo en docs/salida-v5.md).

create or replace function private.tope_captura_campana()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  nuevo jsonb := nullif(coalesce(new.extra, '{}'::jsonb) -> 'tope_captura_usd', 'null'::jsonb);
  viejo jsonb;
begin
  if tg_op = 'UPDATE' then
    viejo := nullif(coalesce(old.extra, '{}'::jsonb) -> 'tope_captura_usd', 'null'::jsonb);
  end if;
  if current_user = 'authenticated' and nuevo is distinct from viejo then
    if (select private.rol_actual()) is distinct from 'admin' then
      raise exception 'solo un admin cambia el tope de captura de una campaña' using errcode = '42501';
    end if;
  end if;
  if nuevo is not null then
    if jsonb_typeof(nuevo) <> 'number' then
      raise exception 'el tope de captura de una campaña es un número' using errcode = '23514';
    end if;
    if (nuevo #>> '{}')::numeric not between 0 and 100 then
      raise exception 'el tope de captura de una campaña va entre 0 y 100 dólares' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.tope_captura_campana() from public, anon, authenticated;
comment on function private.tope_captura_campana() is
  'S102: trigger de campanas. extra.tope_captura_usd lo cambia solo un admin desde la API; entre 0 y 100, o null.';

create trigger campanas_tope_captura
  before insert or update of extra on public.campanas
  for each row execute function private.tope_captura_campana();
