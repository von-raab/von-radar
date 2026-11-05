-- S57 · El reporte final de una campaña como página pública de solo lectura: /p/reporte/<token>
-- (docs/PRD-v3-tipo-lefty.md §2 fila 3 y §3).
--
-- public.reporte_publico(token) es la única puerta de anon a los datos del reporte:
--   * security definer con search_path = '': valida el token con private.validar_enlace(token, 'reporte') (vigente,
--     sin revocar, del tipo reporte) y suma un uso (private.usar_enlace: el contador de visitas del enlace).
--   * Devuelve lo justo, escrito columna por columna (nada de select *): el brief de la campaña, una fila por creador
--     con sus cifras de la campaña y las piezas de la campaña. Nunca RUT, teléfono, dirección, correo ni tarifa: no
--     toca contactos ni despachos, y de los jsonb `extra` saca solo llaves con nombre (estado, piezas_por_formato,
--     origen, objetivo, plataformas, formatos, keywords, redes).
--   * No manda ids de la base: cada creador lleva un número (n) y cada pieza el número de su creador.
--   * Token inválido, vencido, revocado o de otro tipo: null, sin decir por qué (eso lo dice enlace_publico_estado).
--   * execute solo para anon y authenticated (y service_role); revocado de public.
-- La página (src/publico/reporte.js) arma el reporte con la misma lógica pura que el Radar (calculo/reporte-final.js),
-- así las cifras son las mismas.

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

  -- los creadores de la campaña, numerados por usuario (el número reemplaza al id de la base)
  with cre as (
    select cc.persona_id,
           row_number() over (order by p.usuario, p.id) as n,
           p.usuario, p.seg,
           coalesce(
             case when jsonb_typeof(p.extra -> 'redes') = 'array' then p.extra -> 'redes' end,
             (select jsonb_agg(distinct k.red) from public.cuentas k where k.persona_id = p.id),
             '[]'::jsonb) as redes,
           cc.activado, cc.piezas, cc.impresiones, cc.emv,
           cc.extra ->> 'estado' as estado,
           case when jsonb_typeof(cc.extra -> 'piezas_por_formato') = 'object' then cc.extra -> 'piezas_por_formato' end
             as piezas_por_formato
      from public.campana_creadores cc
      join public.personas p on p.id = cc.persona_id
     where cc.campana_id = e.campana_id
  ),
  pz as (
    select cre.n, p.usuario, x.red, x.tipo, x.fecha, x.link, x.impresiones, x.alcance, x.er, x.emv,
           x.extra ->> 'origen' as origen, x.id
      from public.piezas x
      join public.personas p on p.id = x.persona_id
      left join cre on cre.persona_id = x.persona_id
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
  'S57 (pública): el reporte final de la campaña de un enlace de tipo reporte (brief, creadores y piezas, columna por columna, sin contacto ni tarifas). null si el token no sirve. La ejecuta anon.';
