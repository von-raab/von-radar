-- S110 · El formulario no copia a contactos (SB-06; docs/PRD-v5-2.md §2.1; docs/slices/S110-formulario-sin-copiar-contactos.md).
--
-- Decisión del dueño del 2026-12-01 (opción A): lo que el creador acepta dice "solo para enviarme el producto de esta
-- campaña", y `contactos` la lee todo el equipo y no se borra. Desde ahora enviar_formulario guarda la respuesta en
-- respuestas_formulario y nada más: ya no completa el teléfono ni la dirección de contactos. Lo que el equipo usa
-- para despachar a esa campaña ("Descargar envíos" y el diálogo "Formulario") ya lee respuestas_formulario.
--
--   * Lo ya copiado no se toca: esta migración no cambia datos.
--   * Las respuestas no se borran nunca: sin política de borrar (S104 la quitó) y sin job de pg_cron.
--   * enviar_formulario: create or replace, misma firma, mismos permisos y misma respuesta. El cuerpo es el de
--     20261119161348_formulario_v2.sql sin el bloque "contactos: completa solo lo vacío".
--
-- Vuelta atrás: docs/salida-v5.md, sección S110 (volver a aplicar el cuerpo de 20261119161348_formulario_v2.sql).

create or replace function public.enviar_formulario(p_token text, p_acepta boolean, p_datos jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_extra jsonb;
  v_variantes jsonb;
  v_pide_aprobacion boolean;
  v_malos text[];
  v_nombre text;
  v_calle text;
  v_numero text;
  v_depto text;
  v_referencia text;
  v_telefono text;
  v_digitos text;
  v_cut text;
  v_comuna text;
  v_region text;
  v_elegidas jsonb;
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
    select c.extra into v_extra from public.campanas c where c.id = e.campana_id;
    v_variantes := private.variantes_campana(v_extra -> 'variantes');
    v_pide_aprobacion := coalesce(v_extra -> 'aprobacion' = 'true'::jsonb, false);
    v_malos := private.campos_formulario_v2(p_datos, v_variantes, v_pide_aprobacion);
    if pg_catalog.cardinality(v_malos) > 0 then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'datos', 'campos', pg_catalog.to_jsonb(v_malos));
    end if;
    if (p_datos -> 'consiente') is distinct from 'true'::jsonb then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'consentimiento');
    end if;
    v_nombre := pg_catalog.btrim(p_datos ->> 'nombre');
    v_calle := pg_catalog.btrim(p_datos ->> 'calle');
    v_numero := pg_catalog.upper(pg_catalog.regexp_replace(p_datos ->> 'numero', '[[:space:]]', '', 'g'));
    if v_numero !~ '^[0-9]+$' then v_numero := 'S/N'; end if;
    v_depto := nullif(pg_catalog.btrim(coalesce(p_datos ->> 'depto', '')), '');
    v_referencia := nullif(pg_catalog.btrim(coalesce(p_datos ->> 'referencia', '')), '');
    v_digitos := pg_catalog.right(pg_catalog.regexp_replace(p_datos ->> 'telefono', '[^0-9]', '', 'g'), 8);
    v_telefono := '+56 9 ' || pg_catalog.left(v_digitos, 4) || ' ' || pg_catalog.right(v_digitos, 4);
    v_cut := pg_catalog.btrim(p_datos ->> 'comuna');
    select c.comuna, c.region into v_comuna, v_region from public.comunas_cl c where c.cut = v_cut;
    -- solo las variantes de la campaña (lo demás que mande no se guarda)
    if pg_catalog.jsonb_array_length(v_variantes) > 0 then
      select pg_catalog.jsonb_object_agg(x.v ->> 'nombre', p_datos -> 'variantes' -> (x.v ->> 'nombre'))
        into v_elegidas
        from pg_catalog.jsonb_array_elements(v_variantes) as x(v);
    end if;
  end if;

  -- el uso se cuenta en la misma transacción: si dos envíos llegan a la vez, el que no alcanza cupo no guarda nada
  if not private.usar_enlace(e.id) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'enlace');
  end if;

  insert into public.respuestas_formulario
    (campana_id, persona_id, enlace_id, acepta, nombre, direccion, comuna, telefono, consentimiento_en,
     region, comuna_cut, numero, depto, referencia, variantes, acepta_aprobacion)
  values
    (e.campana_id, e.persona_id, e.id, p_acepta, v_nombre, v_calle, v_comuna, v_telefono,
     case when p_acepta then now() end,
     v_region, case when p_acepta then v_cut end, v_numero, v_depto, v_referencia, v_elegidas,
     case when p_acepta and v_pide_aprobacion then true end);

  -- Las filas: todas las de la campaña de las personas que el Radar funde con la del enlace (H-bug 7).
  v_ids := array(
    select p2.id
      from public.personas p1
      join public.personas p2 on private.clave_usuario(p2.usuario, p2.id) = private.clave_usuario(p1.usuario, p1.id)
     where p1.id = e.persona_id);

  -- El estado (2026-11-17): la última palabra del creador manda, salvo que ya haya publicado.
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

  -- S110 (SB-06): contactos no se toca. El despacho de esta campaña lee esta respuesta.

  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.enviar_formulario(text, boolean, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.enviar_formulario(text, boolean, jsonb) to anon, authenticated, service_role;
comment on function public.enviar_formulario(text, boolean, jsonb) is
  'S55, H-bug 7, 2026-11-17, S95, S110 (pública): guarda la respuesta del creador (acepta, la dirección validada por partes, las variantes, la aprobación si la campaña la pide, con consentimiento), cuenta un uso (máx. 3) y devuelve {ok} o {ok:false, motivo, campos}. Nunca devuelve lo enviado. El formulario va a todas las filas de la persona fundida en esa campaña; el estado pasa a acepto (sí) o rechazo (no) en todas, salvo que alguna ya esté en publico. S110 (SB-06): no copia a contactos; el despacho de la campaña lee respuestas_formulario.';

comment on table public.respuestas_formulario is
  'S55, S110: lo que respondió un creador en el formulario público de una campaña (una fila por envío; la última manda). Datos personales: la lee quien ve la campaña (S81). Es lo único que guarda el formulario (S110: no copia a contactos) y de ahí lee el despacho de esa campaña. Las respuestas no se borran: decisión del dueño del 2026-12-01 (sin política de borrar ni job).';
