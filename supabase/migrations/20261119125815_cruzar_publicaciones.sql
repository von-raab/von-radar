-- S94 · Cruce con el export al importar (docs/PRD-v5-trabajo-diario.md §4.9, docs/historia/slices/S94-cruce-al-importar.md).
--
-- Lo que hoy se revisa a mano al importar, ahora lo hace la base: marcar publicada la pieza comprometida cuando aparece
-- su post, contar las que vencieron sin post y señalar los posts sin #ad, sin el hashtag o sin la mención de la marca.
--
--   * public.cruzar_publicaciones(p_campana text default null) returns jsonb. SECURITY INVOKER: con la sesión de un
--     miembro ("Revisar publicaciones" en la campaña) la RLS de S81 limita lo que ve y cambia; el importador la llama
--     como service_role (no pasa por la RLS) al final de cada carga.
--       1. Asigna su campaña a una publicación SIN campaña cuando su creador (o una fila fundida con él:
--          private.familia, del pulido v5) está en esa campaña en "Aceptó" o "Publicó", la fecha es del período (desde a
--          hasta + cfg.dias_gracia_post) y su texto (piezas.extra.texto, lo escribe el importador) usa un hashtag de
--          la campaña (sus keywords) o menciona una de sus cuentas de la marca (campanas.extra.cuentas_marca). Solo si
--          calza con UNA campaña: con dos o más no asigna y la cuenta como "dudosa" en cada una. Al asignarla, el
--          trigger de S87 (private.vincular_pieza) la vincula con su pieza comprometida, que queda publicada.
--       2. Revisa cada pieza de campaña: extra.chequeo = {divulga, hashtag, mencion, revisado}. Cada dato es null
--          cuando no hay cómo saberlo (sin texto, campaña sin keywords o sin cuentas de la marca): nunca falso por
--          falta de datos. Solo escribe si cambió (revisado es el día en que cambió): correrla dos veces da lo mismo.
--       3. Devuelve {fecha, gracia, campanas: {id: {asignadas, publicadas, dudosas, vencidas_sin_post,
--          sin_divulgacion, sin_hashtag, sin_mencion, asignadas_ids}}}: con una campaña, esa; sin, las que tienen algo.
--          vencidas_sin_post = piezas comprometidas pendientes con fecha < hoy − dias_gracia_post (hoy de Chile).
--   * Helpers en private (sin security definer, search_path vacío): private.etiqueta (cómo se comparan hashtags y
--     keywords: sin #, tildes, mayúsculas ni espacios; la misma regla de src/calculo/cruce.js) y
--     private.chequeo_pieza (la revisión de una pieza, la misma cuenta de chequeoDe en src/calculo/cruce.js).
--   * Ajustes (config_equipo.cfg, lo escribe un admin desde el Radar): `dias_gracia_post` (entero de 0 a 90, por
--     defecto 1) y `divulgacion` (las palabras que declaran la publicidad; por defecto ad, publicidad, publi,
--     colaboracion, colab, patrocinado, sponsored). No hay columnas nuevas: son llaves de cfg.
--   * Un `equipo` solo ve las campañas que creó, que tiene a cargo o las importadas (S81): una publicación que calza
--     con una campaña suya y con otra que no ve se le asigna a la suya. El importador (service_role) ve todas, y es
--     el que corre el cruce de cada carga.
--
-- Lo existente no cambia: ninguna tabla ni política nueva. Las piezas sin campaña siguen así hasta que corre el cruce
-- (lo corre el importador o el botón), y solo se asignan las que calzan con una sola campaña.

-- =====================================================================================
-- 1. Helpers
-- =====================================================================================
create or replace function private.etiqueta(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    translate(lower(btrim(coalesce(p_texto, ''))), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'),
    '^#+|\s+', '', 'g');
$$;
comment on function private.etiqueta(text) is
  'S94: un hashtag o una keyword como se comparan (sin #, tildes, mayúsculas ni espacios). Igual que src/calculo/cruce.js.';

-- La revisión de una pieza: ¿declara la publicidad, usa un hashtag de la campaña, menciona la marca? Cada dato es null
-- si no hay cómo saberlo. `p_texto` es piezas.extra.texto; `p_campana` es campanas.extra; `p_divulgacion`, las palabras
-- de Ajustes ya normalizadas.
create or replace function private.chequeo_pieza(p_texto jsonb, p_campana jsonb, p_divulgacion text[])
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with t as (
    select
      case when jsonb_typeof(p_texto -> 'hashtags') = 'array'
        then array(select private.etiqueta(h) from jsonb_array_elements_text(p_texto -> 'hashtags') h) end as hashtags,
      case when jsonb_typeof(p_texto -> 'menciones') = 'array'
        then array(select rtrim(ltrim(lower(btrim(m)), '@'), '/') from jsonb_array_elements_text(p_texto -> 'menciones') m) end
        as menciones,
      case jsonb_typeof(p_texto -> 'divulga') when 'boolean' then (p_texto ->> 'divulga')::boolean end as divulga,
      array(select private.etiqueta(k) from jsonb_array_elements_text(
        case when jsonb_typeof(p_campana -> 'keywords') = 'array' then p_campana -> 'keywords' else '[]'::jsonb end) k
        where private.etiqueta(k) <> '') as keywords,
      array(select rtrim(ltrim(lower(btrim(m)), '@'), '/') from jsonb_array_elements_text(
        case when jsonb_typeof(p_campana -> 'cuentas_marca') = 'array' then p_campana -> 'cuentas_marca' else '[]'::jsonb end) m
        where rtrim(ltrim(lower(btrim(m)), '@'), '/') <> '') as marca
  )
  select case when jsonb_typeof(p_texto) is distinct from 'object'
    then jsonb_build_object('divulga', null, 'hashtag', null, 'mencion', null)
    else jsonb_build_object(
      'divulga', case when t.hashtags && coalesce(p_divulgacion, '{}') then true
                      when t.divulga is true then true
                      when t.divulga is false then false end,
      'hashtag', case when t.hashtags is null or cardinality(t.keywords) = 0 then null else t.hashtags && t.keywords end,
      'mencion', case when t.menciones is null or cardinality(t.marca) = 0 then null else t.menciones && t.marca end)
    end
  from t;
$$;
comment on function private.chequeo_pieza(jsonb, jsonb, text[]) is
  'S94: la revisión de una pieza de campaña ({divulga, hashtag, mencion}, null si no se sabe). Igual que chequeoDe.';

revoke execute on function private.etiqueta(text), private.chequeo_pieza(jsonb, jsonb, text[]) from public, anon;
-- cruzar_publicaciones es security invoker: corre con el rol de quien la llama, que necesita los helpers.
grant execute on function private.etiqueta(text), private.chequeo_pieza(jsonb, jsonb, text[]) to authenticated, service_role;

-- =====================================================================================
-- 2. El cruce
-- =====================================================================================
create or replace function public.cruzar_publicaciones(p_campana text default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cfg     jsonb;
  v_gracia  integer := 1;
  v_div     text[];
  v_hoy     date := (now() at time zone 'America/Santiago')::date;
  v_asig    bigint[];
  v_asig_c  text[];
  v_dud_c   text[];
  v_camps   jsonb;
begin
  -- Desde el navegador, solo el equipo (la RLS igual dejaría a cualquier otro sin ver nada). El importador entra como
  -- service_role.
  if current_user = 'authenticated' then
    if not (select private.es_miembro()) then
      raise exception 'Solo el equipo puede revisar publicaciones.' using errcode = '42501';
    end if;
  end if;

  -- Ajustes: los días de gracia (entero de 0 a 90) y las palabras que declaran la publicidad.
  select c.cfg into v_cfg from public.config_equipo c limit 1;
  if jsonb_typeof(v_cfg -> 'dias_gracia_post') = 'number' and (v_cfg ->> 'dias_gracia_post') ~ '^[0-9]{1,2}$'
     and (v_cfg ->> 'dias_gracia_post')::integer <= 90 then
    v_gracia := (v_cfg ->> 'dias_gracia_post')::integer;
  end if;
  if jsonb_typeof(v_cfg -> 'divulgacion') = 'array' then
    select array_agg(distinct private.etiqueta(d)) into v_div
    from jsonb_array_elements_text(v_cfg -> 'divulgacion') d
    where private.etiqueta(d) <> '';
  end if;
  if coalesce(cardinality(v_div), 0) = 0 then
    v_div := array['ad', 'publicidad', 'publi', 'colaboracion', 'colab', 'patrocinado', 'sponsored'];
  end if;

  -- 1. Las publicaciones sin campaña que calzan con una campaña (todas las que ve quien la llama, para saber si calza
  --    con más de una), y la asignación de las que calzan con una sola.
  with cand as (
    select distinct x.id as pieza_id, c.id as campana_id
    from public.piezas x
    -- la familia de la persona (las filas que el Radar funde con ella), una vez por publicación y con índice
    cross join lateral (select private.familia(x.persona_id) as ids) f
    join public.campana_creadores cc on cc.persona_id = any (f.ids)
    join public.campanas c on c.id = cc.campana_id
    where x.campana_id is null
      and x.fecha is not null
      and jsonb_typeof(x.extra -> 'texto') = 'object'
      and c.desde is not null and c.hasta is not null
      and x.fecha between c.desde and c.hasta + v_gracia
      and (case when cc.extra ->> 'estado' in ('invitado', 'acepto', 'publico', 'rechazo') then cc.extra ->> 'estado'
                when cc.activado then 'publico' else 'invitado' end) in ('acepto', 'publico')
      and (
        private.chequeo_pieza(x.extra -> 'texto', c.extra, v_div) ->> 'hashtag' = 'true'
        or private.chequeo_pieza(x.extra -> 'texto', c.extra, v_div) ->> 'mencion' = 'true'
      )
  ),
  n as (select pieza_id, count(*) as cuantas from cand group by pieza_id),
  asignar as (
    select cand.pieza_id, cand.campana_id from cand join n using (pieza_id)
    where n.cuantas = 1 and (p_campana is null or cand.campana_id = p_campana)
  ),
  hecho as (
    update public.piezas x set campana_id = a.campana_id
    from asignar a
    where x.id = a.pieza_id and x.campana_id is null
    returning x.id, x.campana_id
  ),
  dudosas as (
    select cand.campana_id from cand join n using (pieza_id)
    where n.cuantas > 1 and (p_campana is null or cand.campana_id = p_campana)
  )
  select (select array_agg(id order by id) from hecho), (select array_agg(campana_id order by id) from hecho),
         (select array_agg(campana_id) from dudosas)
  into v_asig, v_asig_c, v_dud_c;

  -- 2. La revisión de cada pieza de campaña. Solo se escribe lo que cambió.
  with q as (
    select x.id, private.chequeo_pieza(x.extra -> 'texto', c.extra, v_div) as ch, x.extra -> 'chequeo' as antes
    from public.piezas x
    join public.campanas c on c.id = x.campana_id
    where p_campana is null or x.campana_id = p_campana
  )
  update public.piezas x
  set extra = jsonb_set(coalesce(x.extra, '{}'::jsonb), '{chequeo}', q.ch || jsonb_build_object('revisado', v_hoy))
  from q
  where x.id = q.id
    and q.ch is distinct from coalesce(q.antes - 'revisado', '{"divulga": null, "hashtag": null, "mencion": null}'::jsonb);

  -- 3. El resumen por campaña.
  with ambito as (
    select c.id from public.campanas c where p_campana is null or c.id = p_campana
  ),
  m as (
    select a.id,
      (select count(*) from unnest(coalesce(v_asig_c, '{}')) z where z = a.id)::integer as asignadas,
      (select count(*) from public.piezas_plan pp where pp.campana_id = a.id and pp.pieza_id = any(coalesce(v_asig, '{}')))::integer
        as publicadas,
      (select count(*) from unnest(coalesce(v_dud_c, '{}')) z where z = a.id)::integer as dudosas,
      (select count(*) from public.piezas_plan pp
        where pp.campana_id = a.id and pp.pieza_id is null and pp.fecha < v_hoy - v_gracia)::integer as vencidas,
      x.sin_divulgacion, x.sin_hashtag, x.sin_mencion,
      (select coalesce(jsonb_agg(u.i order by u.i), '[]'::jsonb)
         from unnest(coalesce(v_asig, '{}')) with ordinality as u(i, k)
         where v_asig_c[u.k] = a.id) as asignadas_ids
    from ambito a
    cross join lateral (
      select count(*) filter (where p.extra -> 'chequeo' ->> 'divulga' = 'false')::integer as sin_divulgacion,
             count(*) filter (where p.extra -> 'chequeo' ->> 'hashtag' = 'false')::integer as sin_hashtag,
             count(*) filter (where p.extra -> 'chequeo' ->> 'mencion' = 'false')::integer as sin_mencion
      from public.piezas p where p.campana_id = a.id
    ) x
  )
  select coalesce(jsonb_object_agg(m.id, jsonb_build_object(
      'asignadas', m.asignadas, 'publicadas', m.publicadas, 'dudosas', m.dudosas, 'vencidas_sin_post', m.vencidas,
      'sin_divulgacion', m.sin_divulgacion, 'sin_hashtag', m.sin_hashtag, 'sin_mencion', m.sin_mencion,
      'asignadas_ids', m.asignadas_ids)), '{}'::jsonb)
  into v_camps
  from m
  where p_campana is not null
     or m.asignadas + m.publicadas + m.dudosas + m.vencidas + m.sin_divulgacion + m.sin_hashtag + m.sin_mencion > 0;

  return jsonb_build_object('fecha', v_hoy, 'gracia', v_gracia, 'campanas', v_camps);
end;
$$;
comment on function public.cruzar_publicaciones(text) is
  'S94: cruza las publicaciones con las campañas (asigna, revisa #ad, hashtag y mención) y resume por campaña. Security invoker.';

revoke execute on function public.cruzar_publicaciones(text) from public, anon;
grant execute on function public.cruzar_publicaciones(text) to authenticated, service_role;
