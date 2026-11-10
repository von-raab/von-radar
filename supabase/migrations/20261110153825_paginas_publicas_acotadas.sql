-- S77 · Páginas públicas más acotadas (H-seg 7). En la base, sin servicios nuevos:
--
--   * private.usar_enlace no suma un uso si el último fue hace menos de 30 s (columna ultimo_uso): recargar el
--     reporte no cuenta como otra visita ni escribe en cada vista. El formulario sigue contando cada envío (su tope
--     de 3 envíos depende de eso), así que a él no se le aplica la espera.
--   * responder_lista: máximo 60 respuestas por enlace por minuto (ventana fija: respuestas_desde y
--     respuestas_en_minuto). Sobre eso lanza 'demasiadas_respuestas' (P0001) y no guarda nada; la página pública
--     dice "Vas muy rápido: espera un momento". Parte de la versión de S75 (propuesta_descartada_cierra_lista).
--   * crear_enlace_publico (la de S64, enlaces_solo_por_rpc): sin fecha, el enlace vence a los 14 días (antes 30);
--     el máximo sigue en 90. El reporte nace con max_usos 200 si no se pide otro. El formulario sigue venciendo con
--     la campaña (el Radar le pasa la fecha).
--
-- Solo agrega columnas y reemplaza funciones con la misma firma: create or replace conserva sus permisos, y las
-- columnas nuevas no se dan a nadie (authenticated tiene grants por columna en enlaces_publicos; anon, nada).
-- pgTAP: 14_paginas_publicas_acotadas.test.sql.

-- =====================================================================================
-- 1. Las columnas
-- =====================================================================================
alter table public.enlaces_publicos
  add column ultimo_uso timestamptz,
  add column respuestas_desde timestamptz,
  add column respuestas_en_minuto integer not null default 0;
comment on column public.enlaces_publicos.ultimo_uso is
  'S77: cuándo se contó el último uso. Dentro de 30 s no se cuenta otro (salvo el formulario: cada envío cuenta).';
comment on column public.enlaces_publicos.respuestas_desde is
  'S77: inicio del minuto en que se cuentan las respuestas de la lista (responder_lista: máximo 60 por minuto).';
comment on column public.enlaces_publicos.respuestas_en_minuto is
  'S77: respuestas de la lista desde respuestas_desde.';

-- =====================================================================================
-- 2. usar_enlace: 30 s entre usos contados
-- =====================================================================================
-- true si el enlace sigue vigente y le quedan usos (y entonces, si corresponde, suma uno); false si no.
create or replace function private.usar_enlace(p_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_ultimo timestamptz;
begin
  select e.tipo, e.ultimo_uso into v_tipo, v_ultimo
    from public.enlaces_publicos e
   where e.id = p_id
     and e.revocado_en is null
     and e.expira_en > now()
     and (e.max_usos is null or e.usos < e.max_usos)
     for update;
  if not found then
    return false;
  end if;
  -- una recarga dentro de 30 s no es otra visita: no suma ni escribe. El formulario cuenta envíos, no visitas.
  if v_tipo <> 'formulario' and v_ultimo is not null and v_ultimo > now() - interval '30 seconds' then
    return true;
  end if;
  update public.enlaces_publicos e
     set usos = e.usos + 1, ultimo_uso = now()
   where e.id = p_id;
  return true;
end;
$$;
comment on function private.usar_enlace(bigint) is
  'S53, S77: suma un uso si el enlace sigue vigente y le quedan; true si sirve. Dentro de 30 s del último uso no suma (salvo el formulario).';

-- =====================================================================================
-- 3. responder_lista (la de S75) con el tope de 60 por minuto
-- =====================================================================================
create or replace function public.responder_lista(
  p_token text,
  p_persona_id text,
  p_decision text default null,
  p_comentario text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_comentario text := nullif(btrim(p_comentario), '');
  v_n integer;
  r public.respuestas_cliente;
begin
  select * into e from private.validar_enlace(p_token, 'lista');
  if e.id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;
  -- S77: 60 respuestas por enlace por minuto. Si se pasa, el error deshace también el +1: el contador queda en 60.
  update public.enlaces_publicos x
     set respuestas_desde = case when x.respuestas_desde is null or x.respuestas_desde <= now() - interval '1 minute'
                                 then now() else x.respuestas_desde end,
         respuestas_en_minuto = case when x.respuestas_desde is null or x.respuestas_desde <= now() - interval '1 minute'
                                     then 1 else x.respuestas_en_minuto + 1 end
   where x.id = e.id
  returning x.respuestas_en_minuto into v_n;
  if v_n > 60 then
    raise exception 'demasiadas_respuestas' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.propuestas pr where pr.id = e.propuesta_id and pr.estado = 'descartada') then
    raise exception 'lista_no_disponible' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.confirmaciones_cliente c where c.enlace_id = e.id) then
    raise exception 'lista_confirmada' using errcode = 'P0001';
  end if;
  if p_persona_id is null or not exists (
    select 1 from public.propuestas pr
     where pr.id = e.propuesta_id
       and jsonb_typeof(pr.seleccion) = 'array'
       and pr.seleccion ? p_persona_id
  ) then
    raise exception 'persona_ajena' using errcode = 'P0001';
  end if;

  insert into public.respuestas_cliente (enlace_id, propuesta_id, persona_id, decision, comentario)
  values (e.id, e.propuesta_id, p_persona_id, p_decision, v_comentario)
  on conflict (enlace_id, persona_id)
  do update set decision = excluded.decision, comentario = excluded.comentario
  returning * into r;

  return jsonb_build_object('persona_id', r.persona_id, 'decision', r.decision,
    'comentario', r.comentario, 'updated_at', r.updated_at);
end;
$$;

-- =====================================================================================
-- 4. crear_enlace_publico (la de S64): 14 días por defecto, reporte con 200 usos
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
          least(coalesce(p_expira_en, now() + interval '14 days'), now() + interval '90 days'),
          case when p_tipo = 'reporte' then coalesce(p_max_usos, 200) else p_max_usos end,
          v_quien)
  returning id, expira_en into v_id, v_expira;
  return jsonb_build_object('id', v_id, 'token', v_token, 'expira_en', v_expira);
end;
$$;
comment on function public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer) is
  'S53: crea un enlace público y devuelve {id, token, expira_en}. S64: security definer, solo miembros, vence en 90 días como máximo. S77: sin fecha, 14 días; el reporte, 200 usos.';
