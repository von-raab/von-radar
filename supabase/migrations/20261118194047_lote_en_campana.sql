-- S84 · Acciones en lote en la campaña y responsable por creador.
--
-- En la vista de una campaña (solo en B) se eligen varios creadores y se les cambia el estado, se les asigna quién les
-- escribe y los sigue, o se quitan, en un paso y con un solo Deshacer. Hasta acá el estado se cambiaba de a uno
-- (guardar_estado_creador) y no había a quién asignarle cada creador. Esta migración agrega:
--
--   1. campana_creadores.responsable: la persona del equipo a cargo de ese creador en esa campaña (además de los
--      responsables de la campaña de S81). null = sin responsable. Si se elimina su cuenta, queda en null. El trigger
--      private.validar_responsable_creador exige que sea del equipo (VR004 "esa persona no es del equipo"). El
--      importador no la toca (no está en sus columnas de campana_creadores). El historial (S85) ya anota sus cambios.
--   2. guardar_estado_creadores(campaña, grupos, estado): el estado de muchos en un paso. Cada grupo son los ids de una
--      persona fundida (todas sus filas cambian o ninguna) y devuelve [{ids, antes}] de los que cambiaron, para
--      Deshacer. Atómica: si un grupo no está en la campaña (o la RLS no lo deja ver), ninguno cambia (VR011). Hasta
--      500 grupos (VR010). Un grupo puede ser {"ids": [...], "estado": "...", "si": "..."}: su propio estado y, con
--      `si`, solo cambia si todas sus filas siguen en ese estado (Deshacer no pisa lo que otra persona cambió después).
--   3. asignar_creadores(campaña, personas, user, revisar, era): el responsable de muchos en un paso; devuelve
--      (persona_id, antes) de las filas que cambió. Con p_revisar, solo las que todavía tienen p_era (Deshacer).
--      Hasta 2000 ids (500 creadores fundidos de hasta 4 ids; VR010).
--
-- Las dos funciones son security invoker: la RLS de S81 sobre campana_creadores decide quién (el admin en todas; el
-- equipo en las campañas que ve: las que creó, las que tiene a cargo y las importadas). Nacen sin EXECUTE (permisos
-- mínimos) y se les da solo a authenticated.
--
-- Compatibilidad en la ventana (el Radar de antes contra esta base): la columna nueva acepta null y no tiene valor por
-- defecto (agregarla no reescribe la tabla); el Radar de antes pide sus columnas por nombre y no la ve, y al volver a
-- crear filas (Deshacer "Quitar") no la manda. Nada existente cambia de firma.

-- =====================================================================================
-- 1. El responsable de cada creador en la campaña
-- =====================================================================================
alter table public.campana_creadores
  add column responsable uuid references auth.users (id) on delete set null;
comment on column public.campana_creadores.responsable is
  'S84: quién del equipo le escribe y sigue a este creador en esta campaña (null = sin responsable). Lo valida private.validar_responsable_creador.';

-- "Solo los míos" dentro de una campaña
create index campana_creadores_campana_responsable_idx on public.campana_creadores (campana_id, responsable);
-- la FK: borrar una cuenta busca sus filas por responsable (y "Mi día" de S88: mis creadores en todas las campañas)
create index campana_creadores_responsable_idx on public.campana_creadores (responsable) where responsable is not null;

-- La tabla ya da UPDATE entero a authenticated (la RLS de S81 decide en qué filas); se deja escrito para la columna.
grant update (responsable) on table public.campana_creadores to authenticated;

-- null o alguien del equipo. Security invoker: es_del_equipo (definer, S81) ya la puede llamar authenticated. Si se
-- elimina la cuenta, el "on delete set null" deja null y pasa. Nunca repone un valor, así que no necesita
-- private.cuenta_borrada.
create function private.validar_responsable_creador()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.responsable is not null then
    if not (select private.es_del_equipo(new.responsable)) then
      raise exception 'esa persona no es del equipo' using errcode = 'VR004';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function private.validar_responsable_creador() from public, anon, authenticated;
comment on function private.validar_responsable_creador() is
  'S84: el responsable de un creador en una campaña es null o alguien del equipo (VR004 si no).';

create trigger campana_creadores_validar_responsable
  before insert or update of responsable on public.campana_creadores
  for each row execute function private.validar_responsable_creador();

-- =====================================================================================
-- 2. guardar_estado_creadores: el estado de muchos en un paso
-- =====================================================================================
create function public.guardar_estado_creadores(p_campana text, p_grupos jsonb, p_estado text)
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
  v_n integer;
  v_cambia boolean;
  v_otro boolean;
  v_antes text;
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
    -- un grupo: ["id", …] o {"ids": [...], "estado": "...", "si": "..."}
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
    else
      raise exception 'grupo no válido' using errcode = '22023';
    end if;
    if pg_catalog.cardinality(v_ids) = 0 then
      raise exception 'grupo vacío' using errcode = '22023';
    end if;

    -- Sus filas quedan tomadas hasta el final. El estado que se ve, como estadoDe del Radar: el guardado si es válido;
    -- si no, publicó cuando el export dice que publicó. El de antes es el de su primer id (la ficha base).
    with filas as (
      select case when cc.extra ->> 'estado' = any (v_estados) then cc.extra ->> 'estado'
                  when cc.activado then 'publico' else 'invitado' end as visto,
             pg_catalog.array_position(v_ids, cc.persona_id) as orden
        from public.campana_creadores cc
       where cc.campana_id = p_campana and cc.persona_id = any (v_ids)
         for update
    )
    select pg_catalog.count(*)::integer, coalesce(bool_or(f.visto <> v_estado), false),
           coalesce(bool_or(v_si is not null and f.visto <> v_si), false),
           (pg_catalog.array_agg(f.visto order by f.orden))[1]
      into v_n, v_cambia, v_otro, v_antes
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
       set extra = cc.extra || pg_catalog.jsonb_build_object('estado', v_estado)
     where cc.campana_id = p_campana and cc.persona_id = any (v_ids);

    v_out := v_out || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('ids', pg_catalog.to_jsonb(v_ids), 'antes', v_antes));
  end loop;
  return v_out;
end;
$$;
revoke execute on function public.guardar_estado_creadores(text, jsonb, text) from public, anon;
grant execute on function public.guardar_estado_creadores(text, jsonb, text) to authenticated;
comment on function public.guardar_estado_creadores(text, jsonb, text) is
  'S84: el estado (invitado | acepto | publico | rechazo) de muchos creadores de una campaña en un paso. p_grupos: [[ids de una persona fundida], …] (hasta 500; VR010) o {ids, estado, si} (Deshacer). Devuelve [{ids, antes}] de los que cambiaron. Atómica: un grupo que no está (VR011) deja todo igual. RLS de S81.';

-- =====================================================================================
-- 3. asignar_creadores: el responsable de muchos en un paso
-- =====================================================================================
create function public.asignar_creadores(p_campana text, p_personas text[], p_user uuid,
  p_revisar boolean default false, p_era uuid default null)
returns table (persona_id text, antes uuid)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_campana is null or p_personas is null or pg_catalog.cardinality(p_personas) = 0 then
    raise exception 'faltan la campaña o los creadores' using errcode = '22023';
  end if;
  if pg_catalog.cardinality(p_personas) > 2000 then
    raise exception 'demasiados' using errcode = 'VR010';
  end if;
  if p_user is not null and not (select private.es_del_equipo(p_user)) then
    raise exception 'esa persona no es del equipo' using errcode = 'VR004';
  end if;
  return query
  with tomadas as (
    select cc.campana_id, cc.persona_id, cc.responsable as antes
      from public.campana_creadores cc
     where cc.campana_id = p_campana and cc.persona_id = any (p_personas)
       and cc.responsable is distinct from p_user
       and (not coalesce(p_revisar, false) or cc.responsable is not distinct from p_era)
       for update
  )
  update public.campana_creadores cc
     set responsable = p_user
    from tomadas t
   where cc.campana_id = t.campana_id and cc.persona_id = t.persona_id
  returning cc.persona_id, t.antes;
end;
$$;
revoke execute on function public.asignar_creadores(text, text[], uuid, boolean, uuid) from public, anon;
grant execute on function public.asignar_creadores(text, text[], uuid, boolean, uuid) to authenticated;
comment on function public.asignar_creadores(text, text[], uuid, boolean, uuid) is
  'S84: pone p_user (null = sin responsable; si no, alguien del equipo: VR004) como responsable de las filas de esos persona_id en la campaña y devuelve (persona_id, antes) de las que cambiaron. Con p_revisar, solo las que todavía tienen p_era (Deshacer). Hasta 2000 ids (VR010). RLS de S81.';
