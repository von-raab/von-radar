-- Pulido de la base de la v5: lo que la revisión integral de S83–S91 dejó dudoso. Siete arreglos, cada uno con su
-- pgTAP en supabase/tests/database/30_pulido_base_v5.test.sql:
--
--   1. guardar_estado_creadores (S84): el lote devuelve además, por grupo, el estado GUARDADO de cada fila antes del
--      cambio (`previos`: {persona_id: estado | null}; null = no tenía, el Radar lo derivaba de activado). Un grupo de
--      Deshacer puede traer esos `previos` y cada fila vuelve a lo suyo: sin estado guardado si así estaba. Hasta acá
--      Deshacer escribía el estado visto ("invitado") y un import posterior con activado=true ya no lo pasaba a
--      «Publicó». Sin `previos`, igual que antes.
--   2. quitar_agregados (nueva): Deshacer de «Agregar a campaña…» (S83) quita solo las filas que siguen como se
--      crearon y dice por qué quedan las demás: publicaciones, plan, formulario, responsable, estado, cambios (otra
--      edición: updated_at > created_at), sin_permiso (la RLS no deja borrar) o no_esta (ya no está o no se ve).
--   3. esperando_cliente (S88): la última respuesta y la confirmación cuentan en cualquier enlace de lista de la
--      propuesta, también uno revocado o vencido. enviada_en sigue siendo el enlace activo más viejo.
--   4. notas (S85): la política de SELECT deja ver una nota borrada solo a su autor y a un admin (los que pueden
--      devolverla). Antes la tabla se la mostraba por REST a todo el que veía la ficha; linea_de_tiempo ya la filtraba.
--   5. personas_clave_usuario_idx y private.familia: los triggers de piezas_plan (S87) llamaban
--      private.misma_persona por cada publicación de la campaña (600 piezas comprometidas: ~9 s con 30 mil personas);
--      ahora buscan una vez las filas que se funden con esa persona, con un índice de la clave de fusión. El mismo
--      índice acelera la CTE `gente` de reporte_publico (55 ms → 5 ms en el mismo volumen).
--   6. reporte_publico: a un creador invitado desde el Radar (con piezas_por_formato) que tiene piezas comprometidas,
--      sus piezas por formato salen de piezas_plan, como cuenta el reporte interno. Misma firma, mismos permisos y la
--      misma forma del JSON (ninguna llave nueva). Una fila del export (sin piezas_por_formato) queda igual: ahí
--      `piezas` es lo publicado y mezclarlo cambiaría lo medido.
--   7. quitar_creador se lleva las piezas comprometidas del creador en esa campaña (antes quedaban huérfanas) y
--      quitar_de_campana (nueva) hace lo mismo devolviendo {filas, plan}: el Radar vuelve a crear las dos en Deshacer.
--
-- Nada nace con EXECUTE (permisos mínimos): las funciones nuevas lo reciben solo para authenticated. Todo es security
-- invoker salvo reporte_publico, que ya era definer (pública, por token). Ninguna firma existente cambia.
--
-- Compatibilidad en la ventana (el Radar de producción, antes de la v5, contra esta base): guardar_estado_creadores,
-- quitar_agregados, quitar_de_campana, esperando_cliente, notas y piezas_plan son de la v5 (el Radar de antes no los
-- usa). quitar_creador y reporte_publico conservan firma y forma; reporte_publico solo cambia si hay piezas_plan.

-- =====================================================================================
-- 1. guardar_estado_creadores: Deshacer vuelve también a "sin estado guardado"
-- =====================================================================================
create or replace function public.guardar_estado_creadores(p_campana text, p_grupos jsonb, p_estado text)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_estados constant text[] := array['invitado', 'acepto', 'publico', 'rechazo'];
  g jsonb;
  v_ids text[];
  v_estado text;
  v_si text;
  v_previos jsonb;
  v_n integer;
  v_cambia boolean;
  v_otro boolean;
  v_antes text;
  v_guardados jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  if p_estado is null or not (p_estado = any (v_estados)) then
    raise exception 'estado no válido' using errcode = '22023';
  end if;
  if p_campana is null or p_grupos is null or pg_catalog.jsonb_typeof(p_grupos) <> 'array' then
    raise exception 'faltan la campaña o los creadores' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(p_grupos) > 500 then
    raise exception 'demasiados' using errcode = 'VR010';
  end if;

  for g in select e.value from pg_catalog.jsonb_array_elements(p_grupos) as e(value) loop
    -- un grupo: ["id", …] o {"ids": [...], "estado": "...", "si": "...", "previos": {"id": "estado" | null}}
    v_previos := null;
    if pg_catalog.jsonb_typeof(g) = 'array' then
      v_ids := array(select pg_catalog.jsonb_array_elements_text(g));
      v_estado := p_estado;
      v_si := null;
    elsif pg_catalog.jsonb_typeof(g) = 'object' and pg_catalog.jsonb_typeof(g -> 'ids') = 'array' then
      v_ids := array(select pg_catalog.jsonb_array_elements_text(g -> 'ids'));
      v_estado := coalesce(g ->> 'estado', p_estado);
      v_si := g ->> 'si';
      if not (v_estado = any (v_estados)) or (v_si is not null and not (v_si = any (v_estados))) then
        raise exception 'estado no válido' using errcode = '22023';
      end if;
      if g ? 'previos' then
        v_previos := g -> 'previos';
        if pg_catalog.jsonb_typeof(v_previos) <> 'object' or exists (
             select 1 from pg_catalog.jsonb_each(v_previos) as p(k, v)
              where pg_catalog.jsonb_typeof(p.v) <> 'null'
                and (pg_catalog.jsonb_typeof(p.v) <> 'string' or not ((p.v #>> '{}') = any (v_estados)))) then
          raise exception 'estado no válido' using errcode = '22023';
        end if;
      end if;
    else
      raise exception 'grupo no válido' using errcode = '22023';
    end if;
    if pg_catalog.cardinality(v_ids) = 0 then
      raise exception 'grupo vacío' using errcode = '22023';
    end if;

    -- Sus filas quedan tomadas hasta el final. El estado que se ve, como estadoDe del Radar: el guardado si es válido;
    -- si no, publicó cuando el export dice que publicó. El de antes es el de su primer id (la ficha base). `guardado`
    -- es el estado guardado válido de cada fila, o null. Con `previos`, la meta de cada fila es su previo (null = sin
    -- estado guardado); una fila que no está en `previos` va al estado del grupo.
    with filas as (
      select cc.persona_id,
             case when cc.extra ->> 'estado' = any (v_estados) then cc.extra ->> 'estado' end as guardado,
             case when cc.extra ->> 'estado' = any (v_estados) then cc.extra ->> 'estado'
                  when cc.activado then 'publico' else 'invitado' end as visto,
             pg_catalog.array_position(v_ids, cc.persona_id) as orden
        from public.campana_creadores cc
       where cc.campana_id = p_campana and cc.persona_id = any (v_ids)
         for update
    )
    select pg_catalog.count(*)::integer,
           case when v_previos is null then coalesce(bool_or(f.visto <> v_estado), false)
                else coalesce(bool_or(f.guardado is distinct from
                       (case when v_previos ? f.persona_id then v_previos ->> f.persona_id else v_estado end)), false) end,
           coalesce(bool_or(v_si is not null and f.visto <> v_si), false),
           (pg_catalog.array_agg(f.visto order by f.orden))[1],
           pg_catalog.jsonb_object_agg(f.persona_id, f.guardado)
      into v_n, v_cambia, v_otro, v_antes, v_guardados
      from filas f;

    if v_n = 0 then
      -- no está en la campaña (o quien llama no la ve): ninguno cambia
      raise exception 'no está en la campaña' using errcode = 'VR011';
    end if;
    -- Deshacer: si alguna fila ya no está como la dejó el lote, ese grupo no se toca. Si ya está así, tampoco (y no
    -- vuelve: Deshacer no lo toca).
    if v_otro or not v_cambia then
      continue;
    end if;

    update public.campana_creadores cc
       set extra = case
             when v_previos is not null and v_previos ? cc.persona_id
                  and pg_catalog.jsonb_typeof(v_previos -> cc.persona_id) = 'null' then cc.extra - 'estado'
             when v_previos is not null and v_previos ? cc.persona_id
               then cc.extra || pg_catalog.jsonb_build_object('estado', v_previos ->> cc.persona_id)
             else cc.extra || pg_catalog.jsonb_build_object('estado', v_estado) end
     where cc.campana_id = p_campana and cc.persona_id = any (v_ids);

    v_out := v_out || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('ids', pg_catalog.to_jsonb(v_ids), 'antes', v_antes, 'previos', v_guardados));
  end loop;
  return v_out;
end;
$$;
comment on function public.guardar_estado_creadores(text, jsonb, text) is
  'S84 y pulido v5: el estado (invitado | acepto | publico | rechazo) de muchos creadores de una campaña en un paso. p_grupos: [[ids de una persona fundida], …] (hasta 500; VR010) o {ids, estado, si, previos} (Deshacer: solo si sigue en `si`; con previos, cada fila vuelve a su estado guardado o a no tener). Devuelve [{ids, antes, previos}] de los que cambiaron. Atómica: un grupo que no está (VR011) deja todo igual. RLS de S81.';

-- =====================================================================================
-- 2. quitar_agregados: Deshacer de «Agregar a campaña…» sin llevarse trabajo hecho
-- =====================================================================================
create function public.quitar_agregados(p_campana text, p_persona_ids text[])
returns table (persona_id text, motivo text)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_motivos jsonb;
  v_borrados text[];
begin
  if p_campana is null or p_persona_ids is null or pg_catalog.cardinality(p_persona_ids) = 0 then
    raise exception 'faltan la campaña o los creadores' using errcode = '22023';
  end if;
  if pg_catalog.cardinality(p_persona_ids) > 2000 then
    raise exception 'demasiados' using errcode = 'VR010';
  end if;

  -- las filas quedan tomadas hasta el final: lo que se revisa abajo no cambia entre medio
  perform 1 from public.campana_creadores cc
    where cc.campana_id = p_campana and cc.persona_id = any (p_persona_ids)
    for update;

  -- por qué se queda cada una (null = sigue como se creó: se quita), en este orden
  select coalesce(pg_catalog.jsonb_object_agg(x.id, x.motivo), '{}'::jsonb)
    into v_motivos
    from (
      select u.id,
             case
               when cc.persona_id is null then 'no_esta'
               when coalesce(cc.activado, false) or coalesce(cc.publico, false)
                    or coalesce(cc.impresiones, 0) > 0 or coalesce(cc.emv, 0) > 0
                    or exists (select 1 from public.piezas x where x.campana_id = p_campana and x.persona_id = cc.persona_id)
                 then 'publicaciones'
               when exists (select 1 from public.piezas_plan q where q.campana_id = p_campana and q.persona_id = cc.persona_id)
                 then 'plan'
               when cc.extra ? 'formulario'
                    or exists (select 1 from public.enlaces_publicos e
                                where e.tipo = 'formulario' and e.campana_id = p_campana and e.persona_id = cc.persona_id)
                 then 'formulario'
               when cc.responsable is not null then 'responsable'
               when cc.extra ? 'estado' then 'estado'
               when cc.updated_at > cc.created_at then 'cambios'
             end as motivo
        from (select distinct t.id from pg_catalog.unnest(p_persona_ids) as t(id)) u
        left join public.campana_creadores cc on cc.campana_id = p_campana and cc.persona_id = u.id
    ) x;

  with fuera as (
    delete from public.campana_creadores cc
     where cc.campana_id = p_campana
       and cc.persona_id in (select m.key from pg_catalog.jsonb_each_text(v_motivos) as m(key, value) where m.value is null)
    returning cc.persona_id
  )
  select coalesce(pg_catalog.array_agg(f.persona_id), '{}') into v_borrados from fuera f;

  -- la RLS dejó verla pero no borrarla (el equipo en una campaña importada o que no es suya)
  return query
  select m.key, case when m.value is null and not (m.key = any (v_borrados)) then 'sin_permiso' else m.value end
    from pg_catalog.jsonb_each_text(v_motivos) as m(key, value);
end;
$$;
revoke execute on function public.quitar_agregados(text, text[]) from public, anon;
grant execute on function public.quitar_agregados(text, text[]) to authenticated;
comment on function public.quitar_agregados(text, text[]) is
  'Pulido v5: Deshacer de «Agregar a campaña…». Quita de la campaña las filas de esos persona_id que siguen como se crearon y devuelve (persona_id, motivo): null = quitada; si no, por qué queda (publicaciones, plan, formulario, responsable, estado, cambios, sin_permiso, no_esta). Hasta 2000 ids (VR010). Security invoker: RLS de S81.';

-- =====================================================================================
-- 3. esperando_cliente: la respuesta cuenta en cualquier enlace de lista de la propuesta
-- =====================================================================================
create or replace function public.esperando_cliente()
returns table (propuesta_id bigint, enviada_en timestamptz, ultima_respuesta timestamptz, confirmada boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id,
         a.enviada_en,
         r.ultima_respuesta,
         coalesce(r.confirmada, false)
    from public.propuestas p
    -- cuándo se envió: el enlace de lista activo más viejo (la regla de private.validar_enlace)
    left join lateral (
      select min(e.created_at) as enviada_en
        from public.enlaces_publicos e
       where e.propuesta_id = p.id
         and e.tipo = 'lista'
         and e.revocado_en is null
         and e.expira_en > now()
         and (e.max_usos is null or e.usos < e.max_usos)
    ) a on true
    -- lo que respondió el cliente: en cualquier enlace de lista de la propuesta (también uno revocado o vencido)
    left join lateral (
      select max(rr.ultima) as ultima_respuesta,
             bool_or(c.enlace_id is not null) as confirmada
        from public.enlaces_publicos e
        left join lateral (
          select max(rc.updated_at) as ultima from public.respuestas_cliente rc where rc.enlace_id = e.id
        ) rr on true
        left join public.confirmaciones_cliente c on c.enlace_id = e.id
       where e.propuesta_id = p.id
         and e.tipo = 'lista'
    ) r on true
   where p.estado = 'enviada'
   order by p.id;
$$;
comment on function public.esperando_cliente() is
  'S88 y pulido v5: por propuesta enviada que se ve, cuándo se envió (enlace de lista activo más viejo), la última respuesta del cliente y si confirmó (en cualquier enlace de lista de la propuesta, también revocado o vencido). Security invoker.';

-- =====================================================================================
-- 4. notas: una borrada la ven solo su autor y un admin
-- =====================================================================================
-- Los mismos que pueden devolverla (política de UPDATE y private.firmar_nota). Ojo con Realtime: el UPDATE que la
-- borra ya no llega a los demás (no pueden leer la fila nueva); la ficha abierta de otro la sigue mostrando hasta que
-- se vuelva a abrir. Devolverla sí llega a todos.
drop policy "notas: quien ve la ficha (leer)" on public.notas;
create policy "notas: quien ve la ficha (leer)"
  on public.notas for select to authenticated
  using (
    (select private.es_miembro())
    and (borrada_en is null or autor = (select auth.uid()) or (select private.rol_actual()) = 'admin')
    and (
      (select private.rol_actual()) = 'admin'
      or persona_id is not null
      or campana_id in (select private.campanas_visibles())
      or propuesta_id in (select private.propuestas_visibles())
    )
  );

-- =====================================================================================
-- 5. La familia de una persona con índice (los triggers de piezas_plan)
-- =====================================================================================
-- private.clave_usuario es immutable (S63). Si algún día cambia su definición, este índice se reconstruye
-- (`reindex index public.personas_clave_usuario_idx`) en la misma migración.
create index personas_clave_usuario_idx on public.personas (private.clave_usuario(usuario, id));

-- Las filas de personas que el Radar funde con esta (ella incluida), por la clave de fusión. Un id que no existe es
-- solo él mismo. Security invoker (lee personas con la RLS de quien llama, como misma_persona).
create function private.familia(p_persona text)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select pg_catalog.array_agg(y.id order by y.id)
       from public.personas x
       join public.personas y on private.clave_usuario(y.usuario, y.id) = private.clave_usuario(x.usuario, x.id)
      where x.id = p_persona),
    array[p_persona]);
$$;
revoke execute on function private.familia(text) from public, anon;
grant execute on function private.familia(text) to authenticated, service_role;
comment on function private.familia(text) is
  'Pulido v5: los ids de personas que el Radar funde con este (misma clave de fusión, con índice), él incluido.';

create or replace function private.estado_plan()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_familia text[];
begin
  -- Nueva: si ya hay una publicación de la campaña que no cumple ninguna pieza, es esta (la más cercana a su fecha).
  if tg_op = 'INSERT' and new.pieza_id is null then
    v_familia := private.familia(new.persona_id);
    select x.id into new.pieza_id
    from public.piezas x
    where x.campana_id = new.campana_id
      and x.persona_id = any (v_familia)
      and (new.red is null or x.red is null or x.red not in ('INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET') or x.red = new.red)
      and (private.formato_de(x.tipo) is null or private.formato_de(x.tipo) = private.formato_de(new.formato))
      and not exists (select 1 from public.piezas_plan q where q.pieza_id = x.id)
    order by (x.persona_id = new.persona_id) desc,
             (private.formato_de(x.tipo) is not null) desc,
             abs(coalesce(x.fecha, current_date) - coalesce(new.fecha, x.fecha, current_date)),
             x.id
    limit 1;
  end if;
  if new.pieza_id is not null and (tg_op = 'INSERT' or new.pieza_id is distinct from old.pieza_id) then
    if not exists (select 1 from public.piezas x where x.id = new.pieza_id and x.campana_id = new.campana_id) then
      raise exception 'La publicación no es de la campaña de esta pieza.' using errcode = '23514';
    end if;
    new.estado := 'publicada';
  elsif new.pieza_id is null and tg_op = 'UPDATE' and old.pieza_id is not null then
    new.estado := 'pendiente';   -- se borró su publicación o salió de la campaña
  end if;
  return new;
end;
$$;

create or replace function private.vincular_pieza()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_plan bigint;
  v_familia text[];
begin
  -- Salió de su campaña (a otra o a ninguna): la pieza que cumplía vuelve a pendiente (private.estado_plan).
  if tg_op = 'UPDATE' and new.campana_id is distinct from old.campana_id then
    update public.piezas_plan set pieza_id = null where pieza_id = new.id;
  end if;
  if new.campana_id is null or exists (select 1 from public.piezas_plan q where q.pieza_id = new.id) then
    return null;
  end if;
  v_familia := private.familia(new.persona_id);
  select pp.id into v_plan
  from public.piezas_plan pp
  where pp.campana_id = new.campana_id
    and pp.pieza_id is null
    and pp.persona_id = any (v_familia)
    and (pp.red is null or new.red is null or new.red not in ('INSTA', 'TIK_TOK', 'YOUTUBE', 'TWEET') or pp.red = new.red)
    and (private.formato_de(new.tipo) is null or private.formato_de(pp.formato) = private.formato_de(new.tipo))
  order by (pp.persona_id = new.persona_id) desc,
           pp.fecha is null,
           abs(pp.fecha - coalesce(new.fecha, current_date)),
           pp.fecha, pp.orden nulls last, pp.id
  limit 1
  for update skip locked;
  if v_plan is not null then
    update public.piezas_plan set pieza_id = new.id where id = v_plan;
  end if;
  return null;
end;
$$;

-- =====================================================================================
-- 6. reporte_publico: las piezas por formato de quien tiene piezas comprometidas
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
    -- todas las personas que el Radar funde con algún creador de la campaña, en el orden de fundirPersonas (la clave
    -- sale del índice personas_clave_usuario_idx)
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
  plan as (
    -- pulido v5: las piezas comprometidas (piezas_plan) de cada creador, por formato, de cualquiera de sus filas
    select k.clave, jsonb_object_agg(k.formato, k.n) as por_formato
      from (select g.clave, pp.formato, count(*) as n
              from public.piezas_plan pp
              join gente g on g.id = pp.persona_id
             where pp.campana_id = e.campana_id
             group by g.clave, pp.formato) k
     group by k.clave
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
           s.activado, s.piezas, s.impresiones, s.emv, s.estado,
           -- una invitación del Radar con piezas comprometidas: lo comprometido es el plan (como el reporte interno);
           -- una fila del export (sin piezas por formato) queda igual: ahí `piezas` es lo publicado
           case when s.piezas_por_formato is not null then coalesce(pl.por_formato, s.piezas_por_formato) end
             as piezas_por_formato
      from gente b
      join sumas s on s.clave = b.clave
      left join plan pl on pl.clave = b.clave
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
-- create or replace conserva los permisos; se dejan escritos igual que antes
revoke execute on function public.reporte_publico(text) from public, anon, authenticated, service_role;
grant execute on function public.reporte_publico(text) to anon, authenticated, service_role;
comment on function public.reporte_publico(text) is
  'S57, S63, 2026-11-17, pulido v5 (pública): el reporte final de la campaña de un enlace de tipo reporte (brief, creadores y piezas, columna por columna, sin contacto ni tarifas), con una persona fundida como un solo creador, sin quien no aceptó y no tiene nada medido, y con las piezas por formato del plan (piezas_plan) de quien lo tiene. null si el token no sirve. La ejecuta anon.';

-- =====================================================================================
-- 7. Quitar a un creador se lleva sus piezas comprometidas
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
  -- pulido v5: sus piezas comprometidas en la campaña se van con él (las de todos sus ids), solo si la RLS dejó
  -- borrar alguna de sus filas
  return query
  with fuera as (
    delete from public.campana_creadores cc
     where cc.campana_id = p_campana_id and cc.persona_id = any (p_persona_ids)
    returning cc.*
  ), plan_fuera as (
    delete from public.piezas_plan q
     where q.campana_id = p_campana_id and q.persona_id = any (p_persona_ids)
       and exists (select 1 from fuera)
    returning q.id
  )
  select f.* from fuera f;
end;
$$;
comment on function public.quitar_creador(text, text[]) is
  '2026-11-17 y pulido v5: quita a un creador (todas las filas de sus ids) de una campaña armada en el Radar, con sus piezas comprometidas, y devuelve las filas enteras (Deshacer las vuelve a crear). VR002 si tiene publicaciones en la campaña, VR003 si la campaña es del export. Security invoker: RLS de borrar de campana_creadores y piezas_plan.';

create function public.quitar_de_campana(p_campana_id text, p_persona_ids text[])
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_plan jsonb;
  v_filas jsonb;
begin
  if p_campana_id is null or p_persona_ids is null or pg_catalog.cardinality(p_persona_ids) = 0 then
    raise exception 'faltan la campaña o los creadores' using errcode = '22023';
  end if;
  -- las filas del creador y sus piezas comprometidas quedan tomadas: lo que se devuelve es lo que se borra
  perform 1 from public.campana_creadores cc
    where cc.campana_id = p_campana_id and cc.persona_id = any (p_persona_ids)
    for update;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', q.id, 'campana_id', q.campana_id, 'persona_id', q.persona_id, 'red', q.red, 'formato', q.formato,
           'fecha', q.fecha, 'orden', q.orden) order by q.persona_id, q.orden nulls last, q.id), '[]'::jsonb)
    into v_plan
    from (select pp.id, pp.campana_id, pp.persona_id, pp.red, pp.formato, pp.fecha, pp.orden
            from public.piezas_plan pp
           where pp.campana_id = p_campana_id and pp.persona_id = any (p_persona_ids)
             for update) q;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f)), '[]'::jsonb)
    into v_filas
    from public.quitar_creador(p_campana_id, p_persona_ids) f;
  if pg_catalog.jsonb_array_length(v_filas) = 0 then
    v_plan := '[]'::jsonb;   -- no se quitó nada (no la ve o no puede): su plan tampoco se tocó
  end if;
  return pg_catalog.jsonb_build_object('filas', v_filas, 'plan', v_plan);
end;
$$;
revoke execute on function public.quitar_de_campana(text, text[]) from public, anon;
grant execute on function public.quitar_de_campana(text, text[]) to authenticated;
comment on function public.quitar_de_campana(text, text[]) is
  'Pulido v5: quitar_creador que devuelve además las piezas comprometidas que se llevó: {filas: [campana_creadores enteras], plan: [{id, campana_id, persona_id, red, formato, fecha, orden}]}. Deshacer vuelve a crear las dos. Mismos errores que quitar_creador (VR002, VR003). Security invoker.';
