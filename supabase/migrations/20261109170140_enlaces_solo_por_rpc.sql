-- S64 · H-seg 9: los enlaces públicos se crean solo por crear_enlace_publico.
--
-- Antes, `authenticated` tenía INSERT directo sobre enlaces_publicos (token_hash, expira_en hasta 366 días y
-- max_usos) y crear_enlace_publico era security invoker (el insert pasaba por esa misma política). Un miembro podía
-- crear por la API un enlace con un hash elegido por él o que durara un año. Ahora:
--   * se quita el INSERT directo (grant y política);
--   * crear_enlace_publico es security definer con search_path = '': comprueba que quien llama es miembro, que el
--     tipo es lista / formulario / reporte y que la fecha está en el futuro; una fecha más allá de 90 días queda en
--     90 días (la respuesta trae la fecha real). El token lo arma siempre la base y el autor es auth.uid().
--   * La coherencia tipo ↔ recurso y max_usos > 0 siguen en los checks de la tabla. Revocar no cambia.
-- Los enlaces que ya existen no se tocan (alguno de formulario puede durar más de 90 días: vence solo).

-- =====================================================================================
-- 1. Sin INSERT directo
-- =====================================================================================
revoke insert on table public.enlaces_publicos from authenticated;
drop policy if exists "enlaces_publicos: miembros crean a su nombre" on public.enlaces_publicos;

-- =====================================================================================
-- 2. crear_enlace_publico, security definer
-- =====================================================================================
create or replace function public.crear_enlace_publico(
  p_tipo text,
  p_propuesta_id bigint default null,
  p_campana_id text default null,
  p_persona_id text default null,
  p_expira_en timestamptz default null,
  p_max_usos integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quien uuid := (select auth.uid());
  v_bytes bytea;
  v_token text;
  v_id bigint;
  v_expira timestamptz;
begin
  if v_quien is null or not (select private.es_miembro()) then
    raise exception 'solo los miembros del equipo crean enlaces' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('lista', 'formulario', 'reporte') then
    raise exception 'tipo de enlace desconocido' using errcode = '22023';
  end if;
  if p_expira_en is not null and p_expira_en <= now() then
    raise exception 'el enlace tiene que vencer en el futuro' using errcode = '22023';
  end if;

  v_bytes := extensions.gen_random_bytes(32);
  v_token := pg_catalog.rtrim(pg_catalog.translate(pg_catalog.encode(v_bytes, 'base64'), '+/', '-_'), '=');
  insert into public.enlaces_publicos
    (tipo, token_hash, propuesta_id, campana_id, persona_id, expira_en, max_usos, created_by)
  values (p_tipo, pg_catalog.sha256(v_bytes), p_propuesta_id, p_campana_id, p_persona_id,
          least(coalesce(p_expira_en, now() + interval '30 days'), now() + interval '90 days'), p_max_usos, v_quien)
  returning id, expira_en into v_id, v_expira;
  return jsonb_build_object('id', v_id, 'token', v_token, 'expira_en', v_expira);
end;
$$;
revoke execute on function public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)
  to authenticated, service_role;
comment on function public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer) is
  'S53: crea un enlace público y devuelve {id, token, expira_en}. S64: security definer, solo miembros, vence en 90 días como máximo.';
