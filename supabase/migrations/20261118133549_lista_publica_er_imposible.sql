-- lista_publica: un engagement imposible (100 % o más) no le llega al cliente (mejoras, paquete er-imposible-a-revisar;
-- hallazgos datos-y-calculos-2 y hueco-entregables-al-cliente-3).
--
-- En producción 72 personas (y 72 cuentas) tienen guardado un ER de 1 o más, hasta 30,75: casi siempre un porcentaje
-- que se guardó sin dividir por 100. La versión vigente (20261118122449_lista_publica_fecha_chile.sql) lo devolvía tal
-- cual y la tarjeta del cliente decía "Engagement 3.075,0 %". Decisión del usuario: no se borra ningún dato; el Radar
-- lo marca "a revisar" y el cliente no lo ve.
--
-- Cambian dos cosas, nada más:
--   * 'er' es null cuando el ER que se iba a mandar (el de la fila o el ponderado de una fundida) es 1 o más. La página
--     (src/publico/lista.js, erTexto) ya escribe «—» con null. Un ER sobre el tope del Radar (25 %) pero bajo 100 %
--     es posible y sigue llegando.
--   * el ER ponderado de una persona fundida deja fuera las cuentas con ER de 1 o más, como fundirPersonas en el Radar
--     (src/calculo/personas.js): no se promedia un dato imposible. Si todas lo son, null.
--
-- Misma firma, mismas claves (la clave er sigue, con null), security definer, search_path = ''. Los enlaces ya enviados
-- siguen abriendo igual: el token, validar_enlace y el resto de la respuesta no cambian. create or replace conserva los
-- permisos; igual se vuelven a fijar como en lista_publica_fecha_chile (execute solo a anon y authenticated).
-- pgTAP: 21_lista_publica_er_imposible.test.sql (y 17_lista_publica_fundido.test.sql, que sigue igual).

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

  select pr.nombre, (pr.created_at at time zone 'America/Santiago')::date, pr.brief, pr.seleccion, pr.estado
    into v_nombre, v_fecha, v_brief, v_seleccion, v_estado
    from public.propuestas pr
   where pr.id = e.propuesta_id;
  -- S75: descartada, la selección ya no se muestra (ni su nombre)
  if v_estado = 'descartada' then
    return jsonb_build_object('disponible', false);
  end if;

  select c.created_at into v_confirmada from public.confirmaciones_cliente c where c.enlace_id = e.id;

  with sel as (
    -- la selección, en su orden, con la clave con que el Radar funde a cada persona
    select s.persona_id, s.orden, private.clave_usuario(p.usuario, p.id) as clave
      from jsonb_array_elements_text(
             case when jsonb_typeof(v_seleccion) = 'array' then v_seleccion else '[]'::jsonb end
           ) with ordinality as s (persona_id, orden)
      join public.personas p on p.id = s.persona_id
  ),
  elegidos as (
    -- una vez por persona: si la selección trae dos ids de la misma persona fundida, cuenta el primero
    select distinct on (sel.clave) sel.persona_id, sel.orden, sel.clave
      from sel
     order by sel.clave, sel.orden
  ),
  gente as (
    -- todas las personas que el Radar funde con alguien de la selección, en el orden de fundirPersonas: primero las
    -- medidas (sin `sc` en extra), después las de más seguidores
    select g.*,
           row_number() over (partition by g.clave order by g.ficha, g.seg desc nulls last, g.id) as orden,
           count(*) over (partition by g.clave) as cuantas
      from (select p.id, p.usuario, p.seg, p.er, p.tramo, p.extra, private.clave_usuario(p.usuario, p.id) as clave,
                   case when coalesce(p.extra ->> 'sc', '0') in ('0', 'false', '') then 0 else 1 end as ficha
              from public.personas p) g
     where g.clave in (select elegidos.clave from elegidos)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', el.persona_id,
           'usuario', b.usuario,
           'red', rd.redes ->> 0,
           'redes', rd.redes,
           'seguidores', sg.seg,
           -- un ER imposible (100 % o más) no se manda: la página escribe «—»
           'er', case when erv.er < 1 then erv.er end,
           'tramo', case when b.cuantas = 1 then b.tramo
                         when coalesce(sg.seg, 0) >= 1000000 then 'Celebrity'
                         when sg.seg >= 100000 then 'Macro'
                         when sg.seg >= 10000 then 'Micro'
                         else 'Nano' end,
           'audiencia', au.resumen,
           'porque', case when jsonb_typeof(v_brief -> 'porque' -> el.persona_id) = 'string'
                          then left(v_brief -> 'porque' ->> el.persona_id, 500) end,
           'decision', r.decision,
           'comentario', r.comentario
         ) order by el.orden), '[]'::jsonb)
    into v_creadores
    from elegidos el
    join gente b on b.clave = el.clave and b.orden = 1
    -- seguidores: sin fundir, los de su fila; fundido, la suma de sus cuentas
    cross join lateral (
      select case when b.cuantas = 1 then b.seg
                  else (select nullif(sum(k.seg), 0) from public.cuentas k join gente o on o.id = k.persona_id
                         where o.clave = b.clave) end as seg
    ) sg
    -- ER fundido: ponderado por seguidores, de las medidas (las de la misma `ficha` que la base: si la base es una
    -- ficha, ninguna está medida y cuentan todas), sin las imposibles (100 % o más), como fundirPersonas
    cross join lateral (
      select sum(o.er * o.seg) / nullif(sum(o.seg), 0) as er
        from gente o
       where o.clave = b.clave and o.ficha = b.ficha and o.er is not null and o.er < 1 and o.seg > 0
    ) erp
    -- el ER que se manda: sin fundir, el de su fila; fundido, el ponderado
    cross join lateral (
      select case when b.cuantas = 1 then b.er else erp.er end as er
    ) erv
    -- las redes: las de sus cuentas, en el orden de la fusión (la base primero) y por seguidores
    cross join lateral (
      select coalesce(
               (select jsonb_agg(x.red order by x.pos)
                  from (select y.red, min(y.pos) as pos
                          from (select k.red, row_number() over (order by o.orden, k.seg desc, k.id) as pos
                                  from public.cuentas k join gente o on o.id = k.persona_id
                                 where o.clave = b.clave) y
                         group by y.red) x),
               case when jsonb_typeof(b.extra -> 'redes') = 'array' then b.extra -> 'redes' end,
               '[]'::jsonb) as redes
    ) rd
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
        join gente o on o.id = c.persona_id
       where o.clave = b.clave and c.audiencia <> '{}'::jsonb
       order by o.ficha, c.seg desc, c.id
       limit 1
    ) au on true
    left join public.respuestas_cliente r on r.enlace_id = e.id and r.persona_id = el.persona_id;

  return jsonb_build_object(
    'disponible', true,
    'nombre', v_nombre,
    'fecha', v_fecha,
    'confirmada_en', v_confirmada,
    'creadores', v_creadores
  );
end;
$$;

revoke execute on function public.lista_publica(text) from public, anon, authenticated, service_role;
grant execute on function public.lista_publica(text) to anon, authenticated;
comment on function public.lista_publica(text) is
  'S54 (pública): la lista de una propuesta para el cliente, sin contacto, tarifas ni foto (S64). Una persona fundida sale como un solo creador, como en el Radar (2026-11-16). Un ER de 100 % o más sale null (2026-11-18). La ejecuta anon.';
