-- S77 · "Renovar" corre la fecha del mismo enlace (renovar_enlace).
--
-- Antes, "Renovar" en "Copiar enlace" creaba un enlace nuevo y revocaba el viejo. Eso rompía dos cosas: las
-- respuestas y la confirmación del cliente son por enlace (respuestas_cliente.enlace_id, confirmaciones_cliente),
-- así que la lista nueva salía vacía y sin confirmar; y en el formulario, que vence con la campaña, el "nuevo"
-- vencía el mismo día y el creador perdía el que ya tenía.
--
-- renovar_enlace(p_id, p_dias) deja el enlace donde está y mueve expira_en a now() + p_dias: mismo token, mismas
-- respuestas, nada que reenviar. Reglas:
--   * solo miembros; quien lo creó o un admin (las mismas de revocar); si no, 42501;
--   * solo lista y reporte: el formulario vence con la campaña (22023);
--   * un enlace desactivado no se renueva (22023); uno que no existe, P0002;
--   * p_dias de 1 a 90 (más de 90 queda en 90), y nunca más allá de los 366 días desde created_at que exige la
--     tabla (enlaces_publicos_vigencia): si eso ya no da un día más, 22023 y hay que crear otro.
-- Devuelve {id, expira_en}. security definer con search_path vacío, como crear_enlace_publico; execute solo a
-- authenticated y service_role. pgTAP: 15_renovar_enlace.test.sql.

create or replace function public.renovar_enlace(p_id bigint, p_dias integer default 14)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quien uuid := (select auth.uid());
  e public.enlaces_publicos;
  v_expira timestamptz;
begin
  if v_quien is null or not (select private.es_miembro()) then
    raise exception 'solo los miembros del equipo renuevan enlaces' using errcode = '42501';
  end if;
  if p_dias is null or p_dias < 1 then
    raise exception 'los días tienen que ser 1 o más' using errcode = '22023';
  end if;

  select * into e from public.enlaces_publicos x where x.id = p_id for update;
  if not found then
    raise exception 'el enlace no existe' using errcode = 'P0002';
  end if;
  if e.created_by is distinct from v_quien and (select private.rol_actual()) is distinct from 'admin' then
    raise exception 'solo quien lo creó o un admin puede renovarlo' using errcode = '42501';
  end if;
  if e.tipo = 'formulario' then
    raise exception 'el formulario vence con la campaña: no se renueva' using errcode = '22023';
  end if;
  if e.revocado_en is not null then
    raise exception 'un enlace desactivado no se renueva' using errcode = '22023';
  end if;

  v_expira := least(now() + least(p_dias, 90) * interval '1 day', e.created_at + interval '366 days');
  if v_expira <= now() then
    raise exception 'este enlace ya no se puede renovar: crea otro' using errcode = '22023';
  end if;

  update public.enlaces_publicos x set expira_en = v_expira where x.id = p_id;
  return jsonb_build_object('id', p_id, 'expira_en', v_expira);
end;
$$;
revoke execute on function public.renovar_enlace(bigint, integer) from public, anon, authenticated, service_role;
grant execute on function public.renovar_enlace(bigint, integer) to authenticated, service_role;
comment on function public.renovar_enlace(bigint, integer) is
  'S77: corre expira_en del enlace a now() + p_dias (máximo 90, y hasta 366 días desde created_at). Solo quien lo creó o un admin; solo lista y reporte; no un desactivado. Devuelve {id, expira_en}.';
