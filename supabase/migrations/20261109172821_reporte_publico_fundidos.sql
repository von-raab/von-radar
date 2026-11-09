-- S63 (H-bug 6) · reporte_publico junta a una persona fundida en un solo creador.
--
-- En una campaña importada la misma persona puede tener una fila por red: dos `personas` con el mismo usuario
-- normalizado, cada una con su fila en campana_creadores. El Radar las funde al cargar (fundirPersonas, en
-- src/calculo/personas.js: por normU0 del usuario) y cuenta un creador; la versión de 20261105183128_reporte_publico.sql
-- devolvía una fila por persona_id, así /p/reporte/<token> mostraba al creador dos veces y los conteos (invitados,
-- activos) no cuadraban con el reporte del Radar.
--
-- Ahora la RPC agrupa por el mismo criterio que fundirPersonas:
--   * la clave es private.clave_usuario(usuario, id): normU0 (sin espacios a los lados, minúsculas, sin @ adelante ni
--     / al final) o '#' || id si no hay usuario (sin usuario no se funde);
--   * entran todas las personas de la base con la clave de algún creador de la campaña (como en el Radar, una pieza de
--     la cuenta fundida que no tiene fila propia en campana_creadores es del creador fundido);
--   * la plantilla base es la medida (sin `sc` en extra) con más seguidores: su usuario es el que se muestra y su
--     fila manda el estado y las piezas por formato; activado es "alguna", piezas, impresiones y EMV se suman;
--   * fundido, los seguidores son la suma de sus cuentas y las redes, las de sus cuentas; sin fundir, lo de siempre.
-- Lo demás no cambia: security definer, search_path = '', valida el token, suma un uso, columnas una por una, sin ids
-- de la base ni contacto ni tarifas, mismos permisos. La firma es la misma: create or replace.

create or replace function private.clave_usuario(p_usuario text, p_id text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(regexp_replace(regexp_replace(lower(btrim(coalesce(p_usuario, ''), E' \t\r\n')), '^@+', ''), '/+$', ''), ''),
    '#' || p_id);
$$;
revoke execute on function private.clave_usuario(text, text) from public, anon, authenticated;
comment on function private.clave_usuario(text, text) is
  'S63: la clave con que el Radar funde personas (normU0 del usuario, o #id sin usuario). La usa reporte_publico.';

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
  'S57, S63 (pública): el reporte final de la campaña de un enlace de tipo reporte (brief, creadores y piezas, columna por columna, sin contacto ni tarifas), con una persona fundida como un solo creador. null si el token no sirve. La ejecuta anon.';
