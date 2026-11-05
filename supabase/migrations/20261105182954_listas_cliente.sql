-- S54 · Listas para el cliente (docs/PRD-v3-tipo-lefty.md §2 fila 2 y §3).
--
-- Desde una propuesta (B), "Compartir con el cliente" crea un enlace /p/lista/<token> (S53: enlaces_publicos, tipo
-- 'lista'). El cliente ve los creadores elegidos SIN datos de contacto ni tarifas, marca Sí / No / Duda con un
-- comentario por creador y confirma la selección: la propuesta pasa a 'aprobada'.
--
--   * respuestas_cliente: una fila por enlace y creador (la última decisión y el comentario).
--   * confirmaciones_cliente: cuándo se confirmó la lista de un enlace (una vez; después no se responde más).
--   * anon NO lee ninguna de las dos: solo ejecuta las tres RPC públicas (security definer, search_path = '',
--     validan el token con private.validar_enlace). Los miembros leen las dos (el panel de la propuesta) y
--     escuchan respuestas_cliente por Realtime; nadie las escribe directo.
--   * lista_publica devuelve columna por columna lo justo: foto (solo si es una URL pública), usuario, red,
--     seguidores, ER, tramo, un resumen de audiencia y el porqué del equipo. NUNCA RUT, teléfono, dirección,
--     correo ni tarifa (están en contactos, que acá no se lee).

-- =====================================================================================
-- 1. Las tablas
-- =====================================================================================
create table public.respuestas_cliente (
  id           bigint generated always as identity primary key,
  enlace_id    bigint not null references public.enlaces_publicos (id) on delete cascade,
  propuesta_id bigint not null references public.propuestas (id) on delete cascade,
  persona_id   text not null references public.personas (id) on delete cascade,
  decision     text,
  comentario   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint respuestas_cliente_enlace_persona_key unique (enlace_id, persona_id),
  constraint respuestas_cliente_decision_valida check (decision in ('si', 'no', 'duda')),
  constraint respuestas_cliente_comentario_largo check (char_length(comentario) <= 500)
);
comment on table public.respuestas_cliente is
  'S54: lo que respondió el cliente por creador en una lista pública (Sí / No / Duda y un comentario).';
-- la FK enlace_id va cubierta por la única (enlace_id, persona_id)
create index respuestas_cliente_propuesta_idx on public.respuestas_cliente (propuesta_id);
create index respuestas_cliente_persona_idx on public.respuestas_cliente (persona_id);

create trigger respuestas_cliente_updated_at
  before update on public.respuestas_cliente
  for each row execute function private.tocar_updated_at();

create table public.confirmaciones_cliente (
  enlace_id    bigint primary key references public.enlaces_publicos (id) on delete cascade,
  propuesta_id bigint not null references public.propuestas (id) on delete cascade,
  created_at   timestamptz not null default now()
);
comment on table public.confirmaciones_cliente is
  'S54: cuándo confirmó el cliente la lista de un enlace. Una por enlace; después ese enlace ya no responde.';
create index confirmaciones_cliente_propuesta_idx on public.confirmaciones_cliente (propuesta_id);

-- =====================================================================================
-- 2. RLS y GRANT: anon nada; miembros leen; nadie escribe directo (solo las RPC)
-- =====================================================================================
alter table public.respuestas_cliente enable row level security;
alter table public.confirmaciones_cliente enable row level security;

revoke all on table public.respuestas_cliente from anon, authenticated, service_role;
revoke all on table public.confirmaciones_cliente from anon, authenticated, service_role;
grant select on table public.respuestas_cliente to authenticated;
grant select on table public.confirmaciones_cliente to authenticated;
grant select, insert, update, delete on table public.respuestas_cliente to service_role;
grant select, insert, update, delete on table public.confirmaciones_cliente to service_role;

create policy "respuestas_cliente: miembros leen"
  on public.respuestas_cliente for select to authenticated
  using ((select private.es_miembro()));
create policy "confirmaciones_cliente: miembros leen"
  on public.confirmaciones_cliente for select to authenticated
  using ((select private.es_miembro()));

-- Realtime: el panel de la propuesta ve llegar las respuestas (Realtime aplica la RLS de SELECT de arriba).
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'respuestas_cliente'
  ) then
    alter publication supabase_realtime add table public.respuestas_cliente;
  end if;
end;
$$;

-- =====================================================================================
-- 3. lista_publica(token): lo que ve el cliente
-- =====================================================================================
-- {nombre, fecha, confirmada_en, creadores: [{id, usuario, foto, red, seguidores, er, tramo, audiencia, porque,
--  decision, comentario}]}, en el orden de la selección. Lanza 'enlace_no_valido' (P0001) si el token no sirve.
-- El porqué del equipo sale de propuestas.brief.porque[<persona_id>] (texto), si existe.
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
           -- el bucket de fotos es privado: solo se entrega una foto que ya sea una URL pública
           'foto', case when p.foto ~ '^https://' then p.foto end,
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

-- =====================================================================================
-- 4. responder_lista(token, persona, decision, comentario): guarda una respuesta
-- =====================================================================================
-- Solo creadores de esa propuesta y solo mientras la lista no esté confirmada. decision null = todavía nada
-- (deja escribir el comentario antes de elegir). Devuelve {persona_id, decision, comentario, updated_at}.
create or replace function public.responder_lista(
  p_token text,
  p_persona_id text,
  p_decision text default null,
  p_comentario text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_comentario text := nullif(btrim(p_comentario), '');
  r public.respuestas_cliente;
begin
  select * into e from private.validar_enlace(p_token, 'lista');
  if e.id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.confirmaciones_cliente c where c.enlace_id = e.id) then
    raise exception 'lista_confirmada' using errcode = 'P0001';
  end if;
  if p_persona_id is null or not exists (
    select 1 from public.propuestas pr
     where pr.id = e.propuesta_id
       and jsonb_typeof(pr.seleccion) = 'array'
       and pr.seleccion ? p_persona_id
  ) then
    raise exception 'persona_ajena' using errcode = 'P0001';
  end if;

  insert into public.respuestas_cliente (enlace_id, propuesta_id, persona_id, decision, comentario)
  values (e.id, e.propuesta_id, p_persona_id, p_decision, v_comentario)
  on conflict (enlace_id, persona_id)
  do update set decision = excluded.decision, comentario = excluded.comentario
  returning * into r;

  return jsonb_build_object('persona_id', r.persona_id, 'decision', r.decision,
    'comentario', r.comentario, 'updated_at', r.updated_at);
end;
$$;

-- =====================================================================================
-- 5. confirmar_lista(token): el cliente cierra la selección
-- =====================================================================================
-- Registra la confirmación (una por enlace: confirmar dos veces devuelve la primera), suma un uso al enlace y deja
-- la propuesta en 'aprobada'. Devuelve {confirmada_en}.
create or replace function public.confirmar_lista(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_en timestamptz;
begin
  select * into e from private.validar_enlace(p_token, 'lista');
  if e.id is null then
    raise exception 'enlace_no_valido' using errcode = 'P0001';
  end if;

  insert into public.confirmaciones_cliente (enlace_id, propuesta_id)
  values (e.id, e.propuesta_id)
  on conflict (enlace_id) do nothing
  returning created_at into v_en;

  if v_en is null then
    select c.created_at into v_en from public.confirmaciones_cliente c where c.enlace_id = e.id;
    return jsonb_build_object('confirmada_en', v_en);
  end if;

  perform private.usar_enlace(e.id);
  update public.propuestas set estado = 'aprobada' where id = e.propuesta_id and estado <> 'aprobada';
  return jsonb_build_object('confirmada_en', v_en);
end;
$$;

-- =====================================================================================
-- 6. Permisos de las RPC: solo anon y authenticated
-- =====================================================================================
revoke execute on function public.lista_publica(text) from public, anon, authenticated, service_role;
revoke execute on function public.responder_lista(text, text, text, text) from public, anon, authenticated, service_role;
revoke execute on function public.confirmar_lista(text) from public, anon, authenticated, service_role;
grant execute on function public.lista_publica(text) to anon, authenticated;
grant execute on function public.responder_lista(text, text, text, text) to anon, authenticated;
grant execute on function public.confirmar_lista(text) to anon, authenticated;

comment on function public.lista_publica(text) is
  'S54 (pública): la lista de una propuesta para el cliente, sin contacto ni tarifas. La ejecuta anon.';
comment on function public.responder_lista(text, text, text, text) is
  'S54 (pública): guarda Sí / No / Duda y el comentario del cliente sobre un creador de la propuesta.';
comment on function public.confirmar_lista(text) is
  'S54 (pública): el cliente confirma la selección; la propuesta pasa a aprobada.';
