-- 2026-11-17 · "No aceptó" y "Quitar de la campaña" (aprobado por el usuario el 2026-11-17).
--
-- Hasta acá un creador que decía que no seguía contando como invitado y con sus piezas comprometidas: los estados eran
-- invitado | acepto | publico (guardar_estado_creador rechazaba cualquier otro), enviar_formulario solo anotaba el "no"
-- y no había cómo sacar de una campaña ya creada a alguien que se agregó por error. Ahora:
--
--   1. guardar_estado_creador acepta 'rechazo' ("No aceptó" en el Radar). Lo demás igual (invoker, RLS de S81).
--   2. enviar_formulario: la última palabra del creador manda. Un "sí" deja 'acepto' y un "no", 'rechazo', en todas
--      las filas de la persona fundida, salvo que ya haya publicado (alguna fila en 'publico' o, sin estado válido,
--      activado por el export): ahí no cambia ninguna. Antes el "sí" solo movía a quien estaba en 'invitado'.
--   3. quitar_creador(campaña, ids): borra las filas de una persona (todos sus ids) en una campaña armada en el Radar
--      y las devuelve enteras, para que Deshacer las vuelva a crear tal como estaban. No deja si tiene publicaciones
--      en la campaña (piezas, o algo medido en su fila: VR002) ni en una campaña del export (VR003: la próxima
--      importación la volvería a poner). Security invoker: la RLS decide quién. Las respuestas del formulario, los
--      enlaces y las piezas no se tocan.
--   4. RLS de borrar en campana_creadores: con S81 un equipo podía borrar filas de cualquier campaña importada (las ve
--      y edita todo el equipo). Ahora borra, como dice el modelo de S81, en las que creó o tiene a cargo; el admin, en
--      todas. Leer, agregar y editar no cambian.
--   5. reporte_publico no manda a quien no aceptó y no tiene nada medido (el reporte final del Radar tampoco lo
--      muestra ni lo cuenta como invitado).
--
-- Compatibilidad en la ventana (el Radar viejo contra esta base): el viejo nunca manda 'rechazo' y lee un estado que no
-- conoce como "invitado" (o "publicó" si el export dice que publicó), como hasta hoy; no borra filas de campana_creadores.
-- Todo es create or replace con la misma firma, salvo quitar_creador (nueva) y la política de borrar (se cambia por
-- nombre).

-- =====================================================================================
-- 1. guardar_estado_creador acepta 'rechazo'
-- =====================================================================================
create or replace function public.guardar_estado_creador(p_campana_id text, p_persona_ids text[], p_estado text)
returns table (campana_id text, persona_id text, extra jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_estado is null or p_estado not in ('invitado', 'acepto', 'publico', 'rechazo') then
    raise exception 'estado no válido' using errcode = '22023';
  end if;
  return query
  update public.campana_creadores cc
     set extra = cc.extra || pg_catalog.jsonb_build_object('estado', p_estado)
   where cc.campana_id = p_campana_id
     and cc.persona_id = any (p_persona_ids)
  returning cc.campana_id, cc.persona_id, cc.extra;
end;
$$;
revoke execute on function public.guardar_estado_creador(text, text[], text) from public, anon;
grant execute on function public.guardar_estado_creador(text, text[], text) to authenticated, service_role;
comment on function public.guardar_estado_creador(text, text[], text) is
  'S38/B, S61, 2026-11-17: cambia solo extra.estado (invitado | acepto | publico | rechazo) de un creador en una campaña, en todas las filas de sus ids (persona fundida). RLS de S81.';

-- =====================================================================================
-- 2. enviar_formulario: "sí" → acepto, "no" → rechazo, sin pisar Publicó
-- =====================================================================================
create or replace function public.enviar_formulario(p_token text, p_acepta boolean, p_datos jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_malos text[];
  v_nombre text;
  v_direccion text;
  v_comuna text;
  v_telefono text;
  v_nota text;
  v_ids text[];
begin
  select * into e from private.validar_enlace(p_token, 'formulario');
  if e.id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'enlace');
  end if;
  if p_acepta is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'datos', 'campos', '[]'::jsonb);
  end if;

  if p_acepta then
    if p_datos is null or pg_catalog.jsonb_typeof(p_datos) <> 'object' or pg_catalog.octet_length(p_datos::text) > 4000 then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'datos', 'campos', '[]'::jsonb);
    end if;
    v_malos := private.campos_formulario_malos(p_datos);
    if pg_catalog.cardinality(v_malos) > 0 then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'datos', 'campos', pg_catalog.to_jsonb(v_malos));
    end if;
    if (p_datos -> 'consiente') is distinct from 'true'::jsonb then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'consentimiento');
    end if;
    v_nombre := pg_catalog.btrim(p_datos ->> 'nombre');
    v_direccion := pg_catalog.btrim(p_datos ->> 'direccion');
    v_comuna := pg_catalog.btrim(p_datos ->> 'comuna');
    v_telefono := pg_catalog.btrim(p_datos ->> 'telefono');
    v_nota := nullif(pg_catalog.btrim(coalesce(p_datos ->> 'nota', '')), '');
  end if;

  -- el uso se cuenta en la misma transacción: si dos envíos llegan a la vez, el que no alcanza cupo no guarda nada
  if not private.usar_enlace(e.id) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'enlace');
  end if;

  insert into public.respuestas_formulario
    (campana_id, persona_id, enlace_id, acepta, nombre, direccion, comuna, telefono, nota, consentimiento_en)
  values
    (e.campana_id, e.persona_id, e.id, p_acepta, v_nombre, v_direccion, v_comuna, v_telefono, v_nota,
     case when p_acepta then now() end);

  -- Las filas: todas las de la campaña de las personas que el Radar funde con la del enlace (H-bug 7): la misma
  -- clave que reporte_publico, private.clave_usuario (normU0 del usuario; sin usuario, solo ella misma).
  v_ids := array(
    select p2.id
      from public.personas p1
      join public.personas p2 on private.clave_usuario(p2.usuario, p2.id) = private.clave_usuario(p1.usuario, p1.id)
     where p1.id = e.persona_id);

  -- El estado (2026-11-17): la última palabra del creador manda. Un "sí" deja 'acepto' y un "no", 'rechazo' (No
  -- aceptó), salvo que ya haya publicado: si alguna de sus filas está en 'publico' (o, sin un estado válido, el export
  -- dice que publicó: activado, como estadoDe en el Radar), no cambia ninguna. Todas sus filas cambian juntas, así el
  -- estado no depende de cuál sea la fila base. La respuesta se anota siempre.
  update public.campana_creadores cc
     set extra = cc.extra
       || pg_catalog.jsonb_build_object('formulario',
            pg_catalog.jsonb_build_object('respuesta', case when p_acepta then 'si' else 'no' end, 'en', now()))
       || case when exists (
                   select 1 from public.campana_creadores o
                    where o.campana_id = e.campana_id and o.persona_id = any (v_ids)
                      and case when o.extra ->> 'estado' in ('invitado', 'acepto', 'publico', 'rechazo') then o.extra ->> 'estado'
                               when o.activado then 'publico' else 'invitado' end = 'publico')
            then '{}'::jsonb
            else pg_catalog.jsonb_build_object('estado', case when p_acepta then 'acepto' else 'rechazo' end) end
   where cc.campana_id = e.campana_id
     and cc.persona_id = any (v_ids);

  -- contactos: completa solo lo vacío
  if p_acepta then
    insert into public.contactos as k (persona_id, telefono, direccion)
    values (e.persona_id, v_telefono, v_direccion || ', ' || v_comuna)
    on conflict (persona_id) do update
      set telefono = coalesce(nullif(pg_catalog.btrim(k.telefono), ''), excluded.telefono),
          direccion = coalesce(nullif(pg_catalog.btrim(k.direccion), ''), excluded.direccion)
    where nullif(pg_catalog.btrim(k.telefono), '') is null or nullif(pg_catalog.btrim(k.direccion), '') is null;
  end if;

  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.enviar_formulario(text, boolean, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.enviar_formulario(text, boolean, jsonb) to anon, authenticated, service_role;
comment on function public.enviar_formulario(text, boolean, jsonb) is
  'S55 (pública), H-bug 7, 2026-11-17: guarda la respuesta del creador (acepta y datos de envío con consentimiento), cuenta un uso (máx. 3) y devuelve {ok} o {ok:false, motivo, campos}. Nunca devuelve lo enviado. El formulario va a todas las filas de la persona fundida en esa campaña; el estado pasa a acepto (sí) o rechazo (no) en todas, salvo que alguna ya esté en publico.';

-- =====================================================================================
-- 3. quitar_creador
-- =====================================================================================
create or replace function public.quitar_creador(p_campana_id text, p_persona_ids text[])
returns setof public.campana_creadores
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  if p_campana_id is null or p_persona_ids is null or pg_catalog.cardinality(p_persona_ids) = 0 then
    raise exception 'faltan la campaña o los creadores' using errcode = '22023';
  end if;
  -- una campaña del export: la próxima importación volvería a poner la fila
  if exists (select 1 from public.campanas c where c.id = p_campana_id and c.origen = 'import') then
    raise exception 'campana_importada' using errcode = 'VR003';
  end if;
  -- las filas quedan tomadas hasta el final: lo que se revisa abajo no cambia entre medio (marcar "Publicó" al
  -- registrar una pieza espera a este borrado)
  perform 1 from public.campana_creadores cc
    where cc.campana_id = p_campana_id and cc.persona_id = any (p_persona_ids)
    for update;
  -- con publicaciones en la campaña no: se perderían. En una campaña del Radar `piezas` es lo comprometido; lo
  -- medido es publicó/activado, impresiones y EMV, y las piezas registradas.
  if exists (select 1 from public.piezas x where x.campana_id = p_campana_id and x.persona_id = any (p_persona_ids))
     or exists (select 1 from public.campana_creadores cc
                 where cc.campana_id = p_campana_id and cc.persona_id = any (p_persona_ids)
                   and (coalesce(cc.activado, false) or coalesce(cc.publico, false)
                        or coalesce(cc.impresiones, 0) > 0 or coalesce(cc.emv, 0) > 0)) then
    raise exception 'tiene_publicaciones' using errcode = 'VR002';
  end if;
  return query
  delete from public.campana_creadores cc
   where cc.campana_id = p_campana_id and cc.persona_id = any (p_persona_ids)
  returning cc.*;
end;
$$;
revoke execute on function public.quitar_creador(text, text[]) from public, anon;
grant execute on function public.quitar_creador(text, text[]) to authenticated, service_role;
comment on function public.quitar_creador(text, text[]) is
  '2026-11-17: quita a un creador (todas las filas de sus ids) de una campaña armada en el Radar y devuelve las filas enteras (Deshacer las vuelve a crear). VR002 si tiene publicaciones en la campaña, VR003 si la campaña es del export. Security invoker: RLS de borrar de campana_creadores.';

-- =====================================================================================
-- 4. Quién borra en campana_creadores: admin, o equipo en las campañas que creó o tiene a cargo
-- =====================================================================================
-- Como campanas_visibles (S81), sin las importadas que no tiene a cargo. Vacío si no es miembro (S76 incluida).
create or replace function private.campanas_propias()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.campanas c
  where (select private.es_miembro()) and c.created_by = (select auth.uid())
  union
  select r.campana_id
  from public.responsables r
  where (select private.es_miembro())
    and r.user_id = (select auth.uid()) and r.campana_id is not null;
$$;
comment on function private.campanas_propias() is
  '2026-11-17: ids de las campañas que quien llama creó o tiene a cargo (sin las importadas que no tiene a cargo). Para borrar en campana_creadores.';
revoke execute on function private.campanas_propias() from public, anon;
grant execute on function private.campanas_propias() to authenticated;

drop policy "campana_creadores: quien ve la campaña (borrar)" on public.campana_creadores;
create policy "campana_creadores: quien la creó o la tiene a cargo (borrar)"
  on public.campana_creadores for delete to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_propias())));

-- =====================================================================================
-- 5. reporte_publico sin quien no aceptó y no tiene nada medido
-- =====================================================================================
create or replace function public.reporte_publico(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_campana jsonb;
  v_creadores jsonb;
  v_piezas jsonb;
begin
  select * into e from private.validar_enlace(p_token, 'reporte');
  if e.id is null or e.campana_id is null then
    return null;
  end if;

  select jsonb_build_object(
           'nombre', c.nombre,
           'cliente', c.cliente,
           'desde', c.desde,
           'hasta', c.hasta,
           'objetivo', c.extra ->> 'objetivo',
           'plataformas', case when jsonb_typeof(c.extra -> 'plataformas') = 'array' then c.extra -> 'plataformas' end,
           'formatos', case when jsonb_typeof(c.extra -> 'formatos') = 'array' then c.extra -> 'formatos' end,
           'keywords', case when jsonb_typeof(c.extra -> 'keywords') = 'array' then c.extra -> 'keywords' end)
    into v_campana
    from public.campanas c
   where c.id = e.campana_id;
  if v_campana is null then
    return null;
  end if;

  with claves as (
    -- las claves de los creadores de la campaña
    select distinct private.clave_usuario(p.usuario, p.id) as clave
      from public.campana_creadores cc
      join public.personas p on p.id = cc.persona_id
     where cc.campana_id = e.campana_id
  ),
  gente as (
    -- todas las personas que el Radar funde con algún creador de la campaña, en el orden de fundirPersonas
    select g.*,
           row_number() over (partition by g.clave
                              order by g.ficha, g.seg desc nulls last, g.id) as orden,
           count(*) over (partition by g.clave) as cuantas
      from (select p.id, p.usuario, p.seg, p.extra, private.clave_usuario(p.usuario, p.id) as clave,
                   case when coalesce(p.extra ->> 'sc', '0') in ('0', 'false', '') then 0 else 1 end as ficha
              from public.personas p) g
     where g.clave in (select claves.clave from claves)
  ),
  filas as (
    -- las filas de campana_creadores de esas personas, con su orden en la fusión
    select g.clave, g.orden, cc.activado, cc.piezas, cc.impresiones, cc.emv,
           cc.extra ->> 'estado' as estado,
           case when jsonb_typeof(cc.extra -> 'piezas_por_formato') = 'object' then cc.extra -> 'piezas_por_formato' end
             as piezas_por_formato
      from public.campana_creadores cc
      join gente g on g.id = cc.persona_id
     where cc.campana_id = e.campana_id
  ),
  sumas as (
    select f.clave,
           bool_or(f.activado) as activado,
           sum(f.piezas) as piezas,
           sum(f.impresiones) as impresiones,
           sum(f.emv) as emv,
           (array_agg(f.estado order by f.orden))[1] as estado,
           (array_agg(f.piezas_por_formato order by f.orden))[1] as piezas_por_formato
      from filas f
     group by f.clave
  ),
  cre as (
    -- un creador por clave, numerado por usuario (el número reemplaza al id de la base)
    select b.clave,
           row_number() over (order by b.usuario, b.clave) as n,
           b.usuario,
           case when b.cuantas = 1 then b.seg
                else (select nullif(sum(k.seg), 0) from public.cuentas k join gente o on o.id = k.persona_id
                       where o.clave = b.clave) end as seg,
           case when b.cuantas = 1 then coalesce(
                  case when jsonb_typeof(b.extra -> 'redes') = 'array' then b.extra -> 'redes' end,
                  (select jsonb_agg(distinct k.red) from public.cuentas k where k.persona_id = b.id),
                  '[]'::jsonb)
                else coalesce((select jsonb_agg(distinct k.red) from public.cuentas k join gente o on o.id = k.persona_id
                                where o.clave = b.clave), '[]'::jsonb) end as redes,
           s.activado, s.piezas, s.impresiones, s.emv, s.estado, s.piezas_por_formato
      from gente b
      join sumas s on s.clave = b.clave
     where b.orden = 1
       -- 2026-11-17: quien no aceptó y no tiene nada medido ni piezas en la campaña no va (reporteFinal tampoco lo
       -- muestra ni lo cuenta); con algo medido sí, porque suma. Va antes de numerar: los números siguen corridos.
       and not (s.estado is not distinct from 'rechazo'
                and coalesce(s.impresiones, 0) = 0 and coalesce(s.emv, 0) = 0
                and (s.piezas_por_formato is not null or coalesce(s.piezas, 0) = 0)
                and not exists (select 1 from public.piezas x join gente o on o.id = x.persona_id
                                 where x.campana_id = e.campana_id and o.clave = b.clave))
  ),
  pz as (
    select cre.n, coalesce(cre.usuario, p.usuario) as usuario, x.red, x.tipo, x.fecha, x.link, x.impresiones,
           x.alcance, x.er, x.emv, x.extra ->> 'origen' as origen, x.id
      from public.piezas x
      join public.personas p on p.id = x.persona_id
      left join gente g on g.id = x.persona_id
      left join cre on cre.clave = g.clave
     where x.campana_id = e.campana_id
  )
  select
    coalesce((select jsonb_agg(jsonb_build_object(
                'n', cre.n, 'usuario', cre.usuario, 'seg', cre.seg, 'redes', cre.redes, 'activado', cre.activado,
                'piezas', cre.piezas, 'impresiones', cre.impresiones, 'emv', cre.emv, 'estado', cre.estado,
                'piezas_por_formato', cre.piezas_por_formato) order by cre.n) from cre), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object(
                'n', pz.n, 'usuario', pz.usuario, 'red', pz.red, 'tipo', pz.tipo, 'fecha', pz.fecha, 'link', pz.link,
                'impresiones', pz.impresiones, 'alcance', pz.alcance, 'er', pz.er, 'emv', pz.emv,
                'origen', pz.origen) order by pz.id) from pz), '[]'::jsonb)
    into v_creadores, v_piezas;

  perform private.usar_enlace(e.id);

  return jsonb_build_object('campana', v_campana, 'creadores', v_creadores, 'piezas', v_piezas,
    'vence', e.expira_en);
end;
$$;

revoke execute on function public.reporte_publico(text) from public, anon, authenticated, service_role;
grant execute on function public.reporte_publico(text) to anon, authenticated, service_role;
comment on function public.reporte_publico(text) is
  'S57, S63, 2026-11-17 (pública): el reporte final de la campaña de un enlace de tipo reporte (brief, creadores y piezas, columna por columna, sin contacto ni tarifas), con una persona fundida como un solo creador y sin quien no aceptó y no tiene nada medido. null si el token no sirve. La ejecuta anon.';
