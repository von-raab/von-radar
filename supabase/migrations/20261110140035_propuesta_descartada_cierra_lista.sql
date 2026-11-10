-- S75 · Una propuesta descartada cierra su lista para el cliente.
--
-- Antes, el enlace de una propuesta que el equipo descartó seguía mostrando la selección y dejaba responder (y
-- confirmar: quedaba la confirmación registrada sin aprobar nada). Ahora:
--   * lista_publica devuelve solo {disponible: false}, sin nombre ni creadores; la página pública dice "Esta
--     selección ya no está disponible" (src/publico/lista.js). Una abierta suma `disponible: true` a lo de siempre.
--   * responder_lista y confirmar_lista lanzan 'lista_no_disponible' (P0001) y no guardan nada.
-- Solo reemplaza las tres funciones, con la misma firma: create or replace conserva sus permisos (execute solo a
-- anon y authenticated), security definer y search_path vacío. pgTAP: 13_propuesta_descartada.test.sql.

-- =====================================================================================
-- 1. lista_publica (la de S64, sin foto)
-- =====================================================================================
create or replace function public.lista_publica(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_nombre text;
  v_fecha date;
  v_brief jsonb;
  v_seleccion jsonb;
  v_confirmada timestamptz;
  v_creadores jsonb;
  v_estado text;
begin
  select * into e from private.validar_enlace(p_token, 'lista');
  if e.id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;

  select pr.nombre, pr.created_at::date, pr.brief, pr.seleccion, pr.estado
    into v_nombre, v_fecha, v_brief, v_seleccion, v_estado
    from public.propuestas pr
   where pr.id = e.propuesta_id;
  -- S75: descartada, la selección ya no se muestra (ni su nombre)
  if v_estado = 'descartada' then
    return jsonb_build_object('disponible', false);
  end if;

  select c.created_at into v_confirmada from public.confirmaciones_cliente c where c.enlace_id = e.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id,
           'usuario', p.usuario,
           'red', cu.red,
           'seguidores', p.seg,
           'er', p.er,
           'tramo', p.tramo,
           'audiencia', au.resumen,
           'porque', case when jsonb_typeof(v_brief -> 'porque' -> p.id) = 'string'
                          then left(v_brief -> 'porque' ->> p.id, 500) end,
           'decision', r.decision,
           'comentario', r.comentario
         ) order by s.orden), '[]'::jsonb)
    into v_creadores
    from jsonb_array_elements_text(
           case when jsonb_typeof(v_seleccion) = 'array' then v_seleccion else '[]'::jsonb end
         ) with ordinality as s (persona_id, orden)
    join public.personas p on p.id = s.persona_id
    left join lateral (
      select c.red from public.cuentas c where c.persona_id = p.id order by c.seg desc, c.id limit 1
    ) cu on true
    left join lateral (
      select jsonb_strip_nulls(jsonb_build_object(
               'mujeres', case when jsonb_typeof(c.audiencia -> 'muj') = 'number' then (c.audiencia ->> 'muj')::numeric end,
               'pais', case when jsonb_typeof(c.audiencia -> 'paises' -> 0 -> 0) = 'string'
                            then left(c.audiencia -> 'paises' -> 0 ->> 0, 60) end,
               'pais_pct', case when jsonb_typeof(c.audiencia -> 'paises' -> 0 -> 1) = 'number'
                                then (c.audiencia -> 'paises' -> 0 ->> 1)::numeric end,
               'edad', (select (array['13-17', '18-24', '25-34', '35-44', '45-64', '65+'])[x.i]
                          from jsonb_array_elements(case when jsonb_typeof(c.audiencia -> 'edades') = 'array'
                                                         then c.audiencia -> 'edades' else '[]'::jsonb end)
                               with ordinality as x (v, i)
                         where jsonb_typeof(x.v) = 'number' and x.i <= 6
                         order by (x.v #>> '{}')::numeric desc, x.i
                         limit 1)
             )) as resumen
        from public.cuentas c
       where c.persona_id = p.id and c.audiencia <> '{}'::jsonb
       order by c.seg desc, c.id
       limit 1
    ) au on true
    left join public.respuestas_cliente r on r.enlace_id = e.id and r.persona_id = p.id;

  return jsonb_build_object(
    'disponible', true,
    'nombre', v_nombre,
    'fecha', v_fecha,
    'confirmada_en', v_confirmada,
    'creadores', v_creadores
  );
end;
$$;

-- =====================================================================================
-- 2. responder_lista (la de S54)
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
  r public.respuestas_cliente;
begin
  select * into e from private.validar_enlace(p_token, 'lista');
  if e.id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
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
-- 3. confirmar_lista (la de S64: aprueba solo desde borrador o enviada, sin subir la versión)
-- =====================================================================================
create or replace function public.confirmar_lista(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_en timestamptz;
begin
  select * into e from private.validar_enlace(p_token, 'lista');
  if e.id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;
  -- S75: una descartada no se confirma (antes quedaba la confirmación registrada sin aprobar nada)
  if exists (select 1 from public.propuestas pr where pr.id = e.propuesta_id and pr.estado = 'descartada') then
    raise exception 'lista_no_disponible' using errcode = 'P0001';
  end if;

  insert into public.confirmaciones_cliente (enlace_id, propuesta_id)
  values (e.id, e.propuesta_id)
  on conflict (enlace_id) do nothing
  returning created_at into v_en;

  if v_en is null then
    select c.created_at into v_en from public.confirmaciones_cliente c where c.enlace_id = e.id;
    return jsonb_build_object('confirmada_en', v_en);
  end if;

  perform private.usar_enlace(e.id);
  perform pg_catalog.set_config('radar.cambio_del_cliente', 'si', true);
  update public.propuestas set estado = 'aprobada'
   where id = e.propuesta_id and estado in ('borrador', 'enviada');
  perform pg_catalog.set_config('radar.cambio_del_cliente', '', true);
  return jsonb_build_object('confirmada_en', v_en);
end;
$$;
