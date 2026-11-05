-- S55 · Formulario para creadores (docs/PRD-v3-tipo-lefty.md §2 fila 4 y §3).
--
-- Desde la campaña (B) el equipo crea, por creador, un enlace /p/form/<token> (tipo 'formulario' de S53, con
-- max_usos = 3 y que vence con la campaña). El creador, sin cuenta, ve la marca, la campaña, las fechas y el brief, y
-- responde si acepta; si acepta, deja sus datos de envío con una casilla de consentimiento. Reglas:
--   * Dos RPC públicas (security definer, search_path = '', execute solo a anon y authenticated), que validan el
--     token con private.validar_enlace (S53):
--       - formulario_publico(token): solo marca, campaña, fechas, brief y el usuario del creador, columna por
--         columna. NUNCA datos de contacto ya guardados.
--       - enviar_formulario(token, acepta, datos): valida largo y forma de cada campo (los mismos límites que
--         src/calculo/formulario.js), exige el consentimiento si acepta, cuenta un uso (private.usar_enlace: máximo
--         3 envíos), guarda la respuesta y cambia el estado del creador. Devuelve {ok} o {ok:false, motivo,
--         campos}: nunca devuelve lo enviado.
--   * Las respuestas van a una tabla nueva, respuestas_formulario (despachos es la planilla de envíos importada y
--     contactos es una fila por persona: ninguna guarda "qué respondió en esta campaña"). Cada envío es una fila:
--     la última es la vigente. La leen los mismos que hoy leen contactos (los miembros); entran solo por la RPC.
--   * contactos se completa con el teléfono y la dirección SOLO donde está vacío: un link no pisa lo que el equipo
--     ya tenía.
--   * campana_creadores.extra guarda solo {estado: 'acepto'} (si estaba invitado) y {formulario: {respuesta, en}},
--     sin datos personales: es lo que el Radar muestra como "respondió" y viaja por Realtime y la copia local.
--   * Los do/don'ts salen de campanas.extra.dos y campanas.extra.donts (listas de textos), si la campaña los tiene.

-- =====================================================================================
-- 1. La tabla de respuestas
-- =====================================================================================
create table public.respuestas_formulario (
  id                bigint generated always as identity primary key,
  campana_id        text not null references public.campanas (id) on delete cascade,
  persona_id        text not null references public.personas (id) on delete cascade,
  enlace_id         bigint references public.enlaces_publicos (id) on delete set null,
  acepta            boolean not null,
  nombre            text,
  direccion         text,
  comuna            text,
  telefono          text,
  nota              text,
  consentimiento_en timestamptz,
  created_at        timestamptz not null default now(),
  constraint respuestas_formulario_largos check (
    char_length(nombre) <= 120 and char_length(direccion) <= 200 and char_length(comuna) <= 80
    and char_length(telefono) <= 20 and char_length(nota) <= 300
  ),
  -- si acepta: los datos obligatorios y el consentimiento; si no: ningún dato personal
  constraint respuestas_formulario_coherente check (
    (acepta and nombre is not null and direccion is not null and comuna is not null and telefono is not null
       and consentimiento_en is not null)
    or (not acepta and nombre is null and direccion is null and comuna is null and telefono is null and nota is null
       and consentimiento_en is null)
  )
);
comment on table public.respuestas_formulario is
  'S55: lo que respondió un creador en el formulario público de una campaña (una fila por envío; la última manda). Datos personales: la leen los miembros, como contactos.';

create index respuestas_formulario_campana_persona_idx on public.respuestas_formulario (campana_id, persona_id, created_at desc);
create index respuestas_formulario_persona_idx on public.respuestas_formulario (persona_id);
create index respuestas_formulario_enlace_idx on public.respuestas_formulario (enlace_id);

alter table public.respuestas_formulario enable row level security;

revoke all on table public.respuestas_formulario from anon, authenticated, service_role;
grant select, insert, update, delete on table public.respuestas_formulario to service_role;
-- authenticated lee y puede borrar (purgar datos personales, como en contactos); no inserta ni edita: solo entra
-- por enviar_formulario.
grant select, delete on table public.respuestas_formulario to authenticated;

create policy "respuestas_formulario: miembros leen"
  on public.respuestas_formulario for select to authenticated using ((select private.es_miembro()));
create policy "respuestas_formulario: miembros borran"
  on public.respuestas_formulario for delete to authenticated using ((select private.es_miembro()));

-- =====================================================================================
-- 2. Ayudantes privados
-- =====================================================================================
-- Una lista de textos de campanas.extra para mostrar afuera: solo strings, máximo p_max elementos de p_largo
-- caracteres. Si no es una lista, [].
create or replace function private.textos_publicos(p_lista jsonb, p_max integer, p_largo integer)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.left(x.v #>> '{}', p_largo) order by x.n), '[]'::jsonb)
    from (
      select e.v, e.n from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(p_lista) = 'array' then p_lista else '[]'::jsonb end
      ) with ordinality as e(v, n)
      where pg_catalog.jsonb_typeof(e.v) = 'string'
      order by e.n
      limit p_max
    ) x;
$$;

-- Los campos de envío que no pasan (en el orden del formulario): obligatorios, largo, caracteres de control y la
-- forma del teléfono. Los mismos límites que src/calculo/formulario.js.
create or replace function private.campos_formulario_malos(p_datos jsonb)
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_malos text[] := '{}';
  v_campo text;
  v_min integer;
  v_max integer;
  v_valor text;
  v_digitos integer;
begin
  for v_campo, v_min, v_max in
    select t.campo, t.minimo, t.maximo
      from (values (1, 'nombre', 2, 120), (2, 'direccion', 5, 200), (3, 'comuna', 2, 80), (4, 'telefono', 8, 20),
                   (5, 'nota', 0, 300)) as t(orden, campo, minimo, maximo)
     order by t.orden
  loop
    if p_datos ? v_campo and pg_catalog.jsonb_typeof(p_datos -> v_campo) not in ('string', 'null') then
      v_malos := v_malos || v_campo;
      continue;
    end if;
    v_valor := pg_catalog.btrim(coalesce(p_datos ->> v_campo, ''));
    if v_valor = '' then
      if v_campo <> 'nota' then v_malos := v_malos || v_campo; end if;
      continue;
    end if;
    if pg_catalog.char_length(v_valor) < v_min or pg_catalog.char_length(v_valor) > v_max
       or (v_campo <> 'nota' and v_valor ~ '[[:cntrl:]]')
       or (v_campo = 'nota' and v_valor ~ '[\x01-\x09\x0B-\x1F\x7F]') then
      v_malos := v_malos || v_campo;
      continue;
    end if;
    if v_campo = 'telefono' then
      v_digitos := pg_catalog.char_length(pg_catalog.regexp_replace(v_valor, '[^0-9]', '', 'g'));
      if v_valor !~ '^\+?[0-9 ()-]+$' or v_digitos < 8 or v_digitos > 15 then
        v_malos := v_malos || v_campo;
      end if;
    end if;
  end loop;
  return v_malos;
end;
$$;

revoke execute on function private.textos_publicos(jsonb, integer, integer) from public, anon, authenticated;
revoke execute on function private.campos_formulario_malos(jsonb) from public, anon, authenticated;

-- =====================================================================================
-- 3. formulario_publico: lo que ve el creador (sin datos de contacto)
-- =====================================================================================
-- null si el token no sirve (vencido, revocado, agotado, de otro tipo, inventado o mal formado): la página ya
-- explicó el motivo con enlace_publico_estado.
create or replace function public.formulario_publico(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v jsonb;
begin
  select * into e from private.validar_enlace(p_token, 'formulario');
  if e.id is null then
    return null;
  end if;
  select pg_catalog.jsonb_build_object(
           'marca', c.cliente,
           'campana', c.nombre,
           'desde', c.desde,
           'hasta', c.hasta,
           'plataformas', private.textos_publicos(c.extra -> 'plataformas', 10, 40),
           'formatos', private.textos_publicos(c.extra -> 'formatos', 12, 40),
           'keywords', private.textos_publicos(c.extra -> 'keywords', 20, 60),
           'dos', private.textos_publicos(c.extra -> 'dos', 12, 200),
           'donts', private.textos_publicos(c.extra -> 'donts', 12, 200),
           'usuario', p.usuario)
    into v
    from public.campanas c
    join public.personas p on p.id = e.persona_id
   where c.id = e.campana_id;
  return v;
end;
$$;
revoke execute on function public.formulario_publico(text) from public, anon, authenticated, service_role;
grant execute on function public.formulario_publico(text) to anon, authenticated, service_role;
comment on function public.formulario_publico(text) is
  'S55 (pública): marca, campaña, fechas, brief y usuario del creador de un enlace de formulario; null si no sirve. Sin datos de contacto.';

-- =====================================================================================
-- 4. enviar_formulario: la respuesta del creador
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

  -- el estado: aceptar deja al invitado en 'acepto' (si ya publicó, no retrocede); un "no" solo se registra
  update public.campana_creadores cc
     set extra = cc.extra
       || pg_catalog.jsonb_build_object('formulario',
            pg_catalog.jsonb_build_object('respuesta', case when p_acepta then 'si' else 'no' end, 'en', now()))
       || case when p_acepta and coalesce(cc.extra ->> 'estado', 'invitado') = 'invitado'
            then pg_catalog.jsonb_build_object('estado', 'acepto') else '{}'::jsonb end
   where cc.campana_id = e.campana_id and cc.persona_id = e.persona_id;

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
  'S55 (pública): guarda la respuesta del creador (acepta y datos de envío con consentimiento), cuenta un uso (máx. 3) y devuelve {ok} o {ok:false, motivo, campos}. Nunca devuelve lo enviado.';
