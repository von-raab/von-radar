-- S97 · Aprobación de contenido: el enlace del cliente (docs/PRD-v5-trabajo-diario.md, decisión U11;
-- docs/historia/slices/S97-aprobacion-enlace-cliente.md).
--
-- El cliente revisa y aprueba las piezas de una campaña sin crear cuenta, con el mismo cuidado que la lista del
-- cliente (S54): ve solo lo de su enlace y nunca contactos, tarifas, comentarios internos ni nombres del equipo.
--
--   * enlaces_publicos suma el tipo `revision` (recurso: una campaña). crear_enlace_publico lo acepta (pide ver la
--     campaña, como siempre desde S81; vence a los 14 días si no se pide otra fecha) y renovar_enlace ya lo aceptaba
--     (todo lo que no es formulario).
--   * revision_publica(p_token) (anon): {disponible, campana: {nombre, cliente}, piezas: [{id, creador: {usuario, red},
--     formato, fecha, estado, borrador_link, comentarios: [{texto, origen, creado}]}]}. Solo las piezas en Por revisar,
--     Cambios pedidos o Aprobada, y solo los comentarios que no son internos; el comentario del equipo sale con origen
--     `equipo` (la página dice "Von Raab"), nunca con su autor. Campaña archivada: {disponible: false}. Token ajeno,
--     vencido o revocado: 'enlace_no_valido'. Cuenta la visita con private.usar_enlace (30 s, S77).
--   * revisar_pieza(p_token, p_pieza, p_decision, p_comentario) (anon): `aprobada` o `cambios` sobre una pieza de la
--     campaña del enlace que esté en Por revisar; `cambios` exige comentario (hasta 1.000). El comentario queda del
--     cliente (autor null, origen cliente, no interno, con la acción). Usa la marca de transacción de S96
--     (radar.estado_pieza) para que el trigger de piezas_plan acepte el cambio de estado y `radar.cambio_del_cliente`
--     para que el historial lo anote del cliente. Tope: 60 decisiones por enlace por minuto (las columnas de S77, como
--     responder_lista): 'demasiadas_respuestas'. Errores (P0001, el código como mensaje): enlace_no_valido,
--     demasiadas_respuestas, revision_no_disponible, decision_no_valida, falta_comentario, comentario_largo,
--     pieza_ajena, pieza_no_por_revisar.
--   * Avisos (S92): tipo `cliente_reviso`, agrupado por campaña (avisos_agrupados_key), a quienes están a cargo de la
--     campaña y al responsable del creador (S84). El detalle es {decision, aprobadas, con_cambios, n}: nunca el
--     comentario. Lo deja un trigger de piezas_plan (private.avisos_revision) solo cuando el cambio es del cliente.
--   * Historial (S85): el cambio de estado y el comentario quedan con origen `cliente` y sin actor.
--
-- Las dos RPC son security definer (anon no lee ni escribe ninguna tabla) con search_path vacío, como las de S54; EXECUTE
-- solo a anon y authenticated. Nada más cambia de permisos. Lo existente no cambia: no hay enlaces de revisión hasta que
-- alguien los cree, y los avisos agrupados de antes siguen agrupándose igual.

-- =====================================================================================
-- 1. enlaces_publicos: el tipo `revision` (una campaña)
-- =====================================================================================
alter table public.enlaces_publicos drop constraint enlaces_publicos_tipo_valido;
alter table public.enlaces_publicos drop constraint enlaces_publicos_recurso;
alter table public.enlaces_publicos
  add constraint enlaces_publicos_tipo_valido check (tipo in ('lista', 'formulario', 'reporte', 'revision')),
  add constraint enlaces_publicos_recurso check (
    (tipo = 'lista' and propuesta_id is not null and campana_id is null and persona_id is null)
    or (tipo = 'formulario' and propuesta_id is null and campana_id is not null and persona_id is not null)
    or (tipo in ('reporte', 'revision') and propuesta_id is null and campana_id is not null and persona_id is null)
  );

-- crear_enlace_publico (la de S81, responsables): el mismo cuerpo, con `revision` entre los tipos.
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
  if p_tipo is null or p_tipo not in ('lista', 'formulario', 'reporte', 'revision') then
    raise exception 'tipo de enlace desconocido' using errcode = '22023';
  end if;
  if p_expira_en is not null and p_expira_en <= now() then
    raise exception 'el enlace tiene que vencer en el futuro' using errcode = '22023';
  end if;
  -- S81: solo de una campaña o una propuesta que quien llama ve. Uno que no existe sigue cayendo en la FK.
  if (p_campana_id is not null and exists (select 1 from public.campanas c where c.id = p_campana_id)
        and not private.ve_campana(p_campana_id))
     or (p_propuesta_id is not null and exists (select 1 from public.propuestas p where p.id = p_propuesta_id)
        and not private.ve_propuesta(p_propuesta_id)) then
    raise exception 'solo quien ve la campaña o la propuesta crea sus enlaces' using errcode = '42501';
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
  'S53: crea un enlace público y devuelve {id, token, expira_en}. S64: security definer, solo miembros, vence en 90 días como máximo. S77: sin fecha, 14 días; el reporte, 200 usos. S81: solo de una campaña o propuesta que quien llama ve. S97: también la revisión de una campaña.';

-- =====================================================================================
-- 2. Avisos: el tipo `cliente_reviso`, agrupado por campaña
-- =====================================================================================
alter table public.avisos drop constraint avisos_tipo_valido;
alter table public.avisos add constraint avisos_tipo_valido check (tipo in ('cliente_respondio', 'cliente_confirmo',
  'creador_respondio', 'asignacion', 'mencion', 'cliente_reviso'));
comment on column public.avisos.detalle is
  '{n, acepta?, aceptan?, que?, paso_id?, decision?, aprobadas?, con_cambios?}: conteos e ids. Nunca lo que escribió el cliente o el creador.';

drop index public.avisos_agrupados_key;
create unique index avisos_agrupados_key on public.avisos (para, tipo, propuesta_id, campana_id) nulls not distinct
  where leido_en is null
    and (tipo in ('cliente_respondio', 'creador_respondio', 'cliente_reviso') or (tipo = 'asignacion' and detalle ->> 'que' = 'creadores'));

-- private.avisar (la de S92) con cliente_reviso entre los agrupados; aprobadas y con_cambios suman como aceptan.
create or replace function private.avisar(
  p_para uuid[],
  p_tipo text,
  p_detalle jsonb,
  p_persona_id text,
  p_campana_id text,
  p_propuesta_id bigint,
  p_nota_id bigint default null,
  p_suma integer default 1
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quien uuid := (select auth.uid());
  v_de uuid := v_quien;
  v_detalle jsonb := coalesce(p_detalle, '{}'::jsonb) || jsonb_build_object('n', 1);
begin
  if p_para is null or cardinality(p_para) = 0 then
    return;
  end if;
  -- Lo que se está borrando (en cascada desde la ficha) no avisa: se iría con ella.
  if (p_persona_id is not null and not exists (select 1 from public.personas x where x.id = p_persona_id))
     or (p_campana_id is not null and not exists (select 1 from public.campanas x where x.id = p_campana_id))
     or (p_propuesta_id is not null and not exists (select 1 from public.propuestas x where x.id = p_propuesta_id)) then
    return;
  end if;
  -- Una sesión de una cuenta ya borrada (su token sigue vivo hasta que vence) no traba lo que hace.
  if v_de is not null and not exists (select 1 from auth.users u where u.id = v_de) then
    v_de := null;
  end if;
  -- Asignar y mencionar son cosas del equipo: sin sesión (importador, SQL Editor) no avisan.
  if p_tipo in ('asignacion', 'mencion') and v_de is null then
    return;
  end if;

  if p_tipo in ('cliente_respondio', 'creador_respondio', 'cliente_reviso')
     or (p_tipo = 'asignacion' and v_detalle ->> 'que' = 'creadores') then
    insert into public.avisos as a (para, tipo, de, persona_id, campana_id, propuesta_id, nota_id, detalle)
    select distinct d.u, p_tipo, v_de, p_persona_id, p_campana_id, p_propuesta_id, p_nota_id, v_detalle
      from unnest(p_para) d (u)
     where d.u is not null and d.u is distinct from v_quien and private.es_del_equipo(d.u)
    on conflict (para, tipo, propuesta_id, campana_id) where leido_en is null
      and (tipo in ('cliente_respondio', 'creador_respondio', 'cliente_reviso') or (tipo = 'asignacion' and detalle ->> 'que' = 'creadores'))
    do update set
      detalle = a.detalle || excluded.detalle
        || jsonb_build_object('n', coalesce((a.detalle ->> 'n')::integer, 1) + greatest(p_suma, 0))
        || case when excluded.detalle ? 'aceptan'
             then jsonb_build_object('aceptan',
               coalesce((a.detalle ->> 'aceptan')::integer, 0) + (excluded.detalle ->> 'aceptan')::integer)
             else '{}'::jsonb end
        || case when excluded.detalle ? 'aprobadas'
             then jsonb_build_object('aprobadas',
               coalesce((a.detalle ->> 'aprobadas')::integer, 0) + (excluded.detalle ->> 'aprobadas')::integer)
             else '{}'::jsonb end
        || case when excluded.detalle ? 'con_cambios'
             then jsonb_build_object('con_cambios',
               coalesce((a.detalle ->> 'con_cambios')::integer, 0) + (excluded.detalle ->> 'con_cambios')::integer)
             else '{}'::jsonb end,
      de = excluded.de,
      persona_id = excluded.persona_id,
      creado = now();
  else
    insert into public.avisos (para, tipo, de, persona_id, campana_id, propuesta_id, nota_id, detalle)
    select distinct d.u, p_tipo, v_de, p_persona_id, p_campana_id, p_propuesta_id, p_nota_id, v_detalle
      from unnest(p_para) d (u)
     where d.u is not null and d.u is distinct from v_quien and private.es_del_equipo(d.u);
  end if;
end;
$$;
comment on function private.avisar(uuid[], text, jsonb, text, text, bigint, bigint, integer) is
  'S92: deja un aviso a cada destinatario (del equipo, menos quien hizo la acción); los agrupados suman detalle.n. S97: cliente_reviso también se agrupa (por campaña).';

-- private.marcar_aviso (la de S92) con cliente_reviso entre los agrupados (Deshacer "leído").
create or replace function private.marcar_aviso()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.archivado_en is not null then
    new.archivado_en := coalesce(old.archivado_en, now());
    new.leido_en := coalesce(new.leido_en, old.leido_en, now());
  end if;
  if new.leido_en is not null then
    new.leido_en := coalesce(old.leido_en, now());
  -- Deshacer "leído": si mientras tanto llegó otro del mismo grupo sin leer, este queda leído (el nuevo ya lo cuenta).
  -- Corre con el rol de quien marca: su RLS le deja ver justo los suyos.
  elsif old.leido_en is not null
     and (new.tipo in ('cliente_respondio', 'creador_respondio', 'cliente_reviso')
          or (new.tipo = 'asignacion' and new.detalle ->> 'que' = 'creadores'))
     and exists (select 1 from public.avisos a
                  where a.id <> new.id and a.para = new.para and a.tipo = new.tipo and a.leido_en is null
                    and a.propuesta_id is not distinct from new.propuesta_id
                    and a.campana_id is not distinct from new.campana_id
                    and (a.tipo <> 'asignacion' or a.detalle ->> 'que' = 'creadores')) then
    new.leido_en := old.leido_en;
  end if;
  return new;
end;
$$;
revoke execute on function private.marcar_aviso() from public, anon, authenticated, service_role;

-- El cliente revisó una pieza: a quienes están a cargo de la campaña y al responsable del creador en ella.
create or replace function private.avisos_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_para uuid[];
begin
  if coalesce(pg_catalog.current_setting('radar.cambio_del_cliente', true), '') <> 'si' then
    return null;   -- lo movió el equipo (cambiar_estado_pieza): no avisa
  end if;
  select coalesce(array_agg(cc.responsable), '{}') into v_para
    from public.campana_creadores cc
   where cc.campana_id = new.campana_id and cc.persona_id = new.persona_id and cc.responsable is not null;
  perform private.avisar(private.a_cargo(new.campana_id, null) || v_para, 'cliente_reviso',
    jsonb_build_object('decision', new.estado,
                       'aprobadas', case when new.estado = 'aprobada' then 1 else 0 end,
                       'con_cambios', case when new.estado = 'cambios' then 1 else 0 end),
    new.persona_id, new.campana_id, null);
  return null;
end;
$$;
revoke execute on function private.avisos_revision() from public, anon, authenticated, service_role;
comment on function private.avisos_revision() is
  'S97: trigger de avisos de piezas_plan. Cuando el cliente aprueba o pide cambios (revisar_pieza), cliente_reviso a quienes están a cargo y al responsable del creador.';

create trigger piezas_plan_avisos_revision
  after update of estado on public.piezas_plan
  for each row
  when (old.estado = 'por_revisar' and new.estado in ('aprobada', 'cambios'))
  execute function private.avisos_revision();

-- =====================================================================================
-- 3. revision_publica: lo que ve el cliente
-- =====================================================================================
create or replace function public.revision_publica(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_nombre text;
  v_cliente text;
  v_archivada timestamptz;
  v_piezas jsonb;
begin
  select * into e from private.validar_enlace(p_token, 'revision');
  if e.id is null or e.campana_id is null or not private.usar_enlace(e.id) then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;
  select c.nombre, c.cliente, c.archivada_en into v_nombre, v_cliente, v_archivada
    from public.campanas c where c.id = e.campana_id;
  if not found or v_archivada is not null then
    return jsonb_build_object('disponible', false);
  end if;

  -- Columna por columna: nada de la persona fuera de su usuario; de los comentarios, ni el autor ni los internos.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', pp.id,
           'creador', jsonb_build_object('usuario', p.usuario, 'red', pp.red),
           'formato', pp.formato,
           'fecha', pp.fecha,
           'estado', pp.estado,
           'borrador_link', pp.borrador_link,
           'comentarios', coalesce((
             select jsonb_agg(jsonb_build_object('texto', pc.texto, 'origen', pc.origen, 'creado', pc.creado)
                              order by pc.creado, pc.id)
               from public.pieza_comentarios pc
              where pc.pieza_plan_id = pp.id and not pc.interno), '[]'::jsonb))
         order by pp.fecha nulls last, p.usuario, pp.orden, pp.id), '[]'::jsonb)
    into v_piezas
    from public.piezas_plan pp
    join public.personas p on p.id = pp.persona_id
   where pp.campana_id = e.campana_id
     and pp.estado in ('por_revisar', 'cambios', 'aprobada');

  return jsonb_build_object('disponible', true,
    'campana', jsonb_build_object('nombre', v_nombre, 'cliente', v_cliente),
    'piezas', v_piezas);
end;
$$;
revoke execute on function public.revision_publica(text) from public, anon, authenticated, service_role;
grant execute on function public.revision_publica(text) to anon, authenticated;
comment on function public.revision_publica(text) is
  'S97 (pública): la campaña de un enlace de revisión y sus piezas por revisar, con cambios pedidos o aprobadas, con los comentarios que no son internos. Sin contactos, tarifas ni nombres del equipo. La ejecuta anon.';

-- =====================================================================================
-- 4. revisar_pieza: el cliente aprueba o pide cambios
-- =====================================================================================
create or replace function public.revisar_pieza(
  p_token text,
  p_pieza bigint,
  p_decision text,
  p_comentario text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_texto text := nullif(btrim(coalesce(p_comentario, '')), '');
  v_n integer;
  v_estado text;
  v_com public.pieza_comentarios;
begin
  select * into e from private.validar_enlace(p_token, 'revision');
  if e.id is null or e.campana_id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;
  -- 60 decisiones por enlace por minuto (como responder_lista). Un error deshace también el +1.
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
  if not exists (select 1 from public.campanas c where c.id = e.campana_id and c.archivada_en is null) then
    raise exception 'revision_no_disponible' using errcode = 'P0001';
  end if;
  if p_decision is null or p_decision not in ('aprobada', 'cambios') then
    raise exception 'decision_no_valida' using errcode = 'P0001';
  end if;
  if p_decision = 'cambios' and v_texto is null then
    raise exception 'falta_comentario' using errcode = 'P0001';
  end if;
  if length(v_texto) > 1000 then
    raise exception 'comentario_largo' using errcode = 'P0001';
  end if;

  select pp.estado into v_estado
    from public.piezas_plan pp
   where pp.id = p_pieza and pp.campana_id = e.campana_id
     for update;
  if not found then
    raise exception 'pieza_ajena' using errcode = 'P0001';
  end if;
  if v_estado <> 'por_revisar' then
    raise exception 'pieza_no_por_revisar' using errcode = 'P0001';
  end if;
  perform private.usar_enlace(e.id);

  -- La marca de S96 (el trigger de piezas_plan acepta la transición) y la del cliente (historial y avisos).
  perform pg_catalog.set_config('radar.estado_pieza', p_pieza::text, true);
  perform pg_catalog.set_config('radar.cambio_del_cliente', 'si', true);
  update public.piezas_plan set estado = p_decision where id = p_pieza;
  if v_texto is not null then
    insert into public.pieza_comentarios (pieza_plan_id, texto, interno, origen, accion, autor)
      values (p_pieza, v_texto, false, 'cliente', p_decision, null)
      returning * into v_com;
  end if;
  perform pg_catalog.set_config('radar.estado_pieza', '', true);
  perform pg_catalog.set_config('radar.cambio_del_cliente', '', true);

  return jsonb_build_object('id', p_pieza, 'estado', p_decision,
    'comentario', case when v_com.id is null then null
                       else jsonb_build_object('texto', v_com.texto, 'origen', v_com.origen, 'creado', v_com.creado) end);
end;
$$;
revoke execute on function public.revisar_pieza(text, bigint, text, text) from public, anon, authenticated, service_role;
grant execute on function public.revisar_pieza(text, bigint, text, text) to anon, authenticated;
comment on function public.revisar_pieza(text, bigint, text, text) is
  'S97 (pública): el cliente aprueba o pide cambios (con comentario, hasta 1.000) en una pieza por revisar de la campaña de su enlace. 60 por minuto. Errores P0001 con el código como mensaje. La ejecuta anon.';
