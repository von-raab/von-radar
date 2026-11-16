-- H-bug 7 (cierre) · enviar_formulario escribe en todas las filas de una persona fundida.
--
-- S61 arregló guardar_estado_creador, pero la RPC pública de S55, enviar_formulario, seguía escribiendo
-- extra.estado = 'acepto' y extra.formulario en UNA fila de campana_creadores: la del persona_id del enlace. Una
-- persona fundida (src/calculo/personas.js, fundirPersonas: mismo usuario normalizado) tiene en una campaña
-- importada una fila por id, y el Radar lee estado y formulario de la fila base (la medida con más seguidores). Si
-- una importación cambia cuál es la base, el "acepto" del creador y su "Respondió: acepta" volvían a 'invitado' y
-- "Enviar formulario". Ahora el UPDATE va a todas las filas de esa campaña cuyas personas se funden con la del
-- enlace, con la misma clave que usa reporte_publico (private.clave_usuario, S63): normU0 del usuario, o solo ella
-- misma si no tiene usuario. Lo demás no cambia: misma firma, security definer, search_path = '', mismos permisos,
-- una sola fila en respuestas_formulario y contactos solo para la persona del enlace. create or replace.
-- La subconsulta recorre personas sin índice, como reporte_publico: son miles de filas, una vez por envío.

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

  -- el estado: aceptar deja al invitado en 'acepto' (si ya publicó, no retrocede); un "no" solo se registra.
  -- En todas las filas de la campaña de las personas que el Radar funde con la del enlace (H-bug 7): la misma
  -- clave que reporte_publico, private.clave_usuario (normU0 del usuario; sin usuario, solo ella misma).
  update public.campana_creadores cc
     set extra = cc.extra
       || pg_catalog.jsonb_build_object('formulario',
            pg_catalog.jsonb_build_object('respuesta', case when p_acepta then 'si' else 'no' end, 'en', now()))
       || case when p_acepta and coalesce(cc.extra ->> 'estado', 'invitado') = 'invitado'
            then pg_catalog.jsonb_build_object('estado', 'acepto') else '{}'::jsonb end
   where cc.campana_id = e.campana_id
     and cc.persona_id in (
       select p2.id
         from public.personas p1
         join public.personas p2 on private.clave_usuario(p2.usuario, p2.id) = private.clave_usuario(p1.usuario, p1.id)
        where p1.id = e.persona_id);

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
  'S55 (pública), H-bug 7: guarda la respuesta del creador (acepta y datos de envío con consentimiento), cuenta un uso (máx. 3) y devuelve {ok} o {ok:false, motivo, campos}. Nunca devuelve lo enviado. El estado y el formulario van a todas las filas de la persona fundida en esa campaña.';
