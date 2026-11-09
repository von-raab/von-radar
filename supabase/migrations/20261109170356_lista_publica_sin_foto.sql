-- S64 · H-seg 11: lista_publica ya no entrega la foto; la lista del cliente muestra iniciales.
--
-- Antes devolvía personas.foto si era una URL https. El bucket de fotos es privado, así que solo salían URLs
-- externas: un pixel de rastreo hacia un tercero en el navegador del cliente, que además la CSP de producción
-- bloqueaba. Decisión del PRD v4 (§2): la lista pública pinta iniciales (src/publico/lista.js). El resto de la
-- RPC queda igual que en listas_cliente: mismas columnas, permisos y validación del enlace.
--
-- {nombre, fecha, confirmada_en, creadores: [{id, usuario, red, seguidores, er, tramo, audiencia, porque,
--  decision, comentario}]}, en el orden de la selección. Lanza 'enlace_no_valido' (P0001) si el token no sirve.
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
begin
  select * into e from private.validar_enlace(p_token, 'lista');
  if e.id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;

  select pr.nombre, pr.created_at::date, pr.brief, pr.seleccion
    into v_nombre, v_fecha, v_brief, v_seleccion
    from public.propuestas pr
   where pr.id = e.propuesta_id;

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
  'S54 (pública): la lista de una propuesta para el cliente, sin contacto, tarifas ni foto (S64). La ejecuta anon.';
