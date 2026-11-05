-- S53 · Base de las páginas públicas: enlaces con token (docs/PRD-v3-tipo-lefty.md §2 fila 0 y §3).
--
-- Un enlace público (/p/<tipo>/<token>) deja que alguien sin cuenta (un cliente, un creador) vea o responda UNA cosa:
-- la lista de una propuesta (S54), el formulario de un creador en una campaña (S55) o el reporte final de una campaña
-- (S57). Reglas:
--   * El token son 32 bytes aleatorios. La base guarda solo su sha256: el token se muestra una vez, al crearlo
--     (crear_enlace_publico). Si se pierde, se crea otro y se revoca el viejo.
--   * Cada enlace es de un tipo y apunta a su recurso, con un check de coherencia tipo ↔ recurso.
--   * Vence a los 30 días por defecto; se puede revocar (sin vuelta atrás) y limitar los usos (max_usos).
--   * anon NO lee la tabla: las páginas públicas solo ejecutan RPC `security definer` con `search_path = ''`, que
--     validan el token con private.validar_enlace y devuelven lo justo, columna por columna.
--   * Los miembros leen los enlaces (sin el hash) y los crean a su nombre; revoca quien lo creó o un admin.

create extension if not exists pgcrypto with schema extensions;

-- =====================================================================================
-- 1. La tabla
-- =====================================================================================
create table public.enlaces_publicos (
  id           bigint generated always as identity primary key,
  tipo         text not null,
  token_hash   bytea not null,
  propuesta_id bigint references public.propuestas (id) on delete cascade,
  campana_id   text references public.campanas (id) on delete cascade,
  persona_id   text references public.personas (id) on delete cascade,
  expira_en    timestamptz not null default now() + interval '30 days',
  revocado_en  timestamptz,
  usos         integer not null default 0,
  max_usos     integer,
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint enlaces_publicos_token_hash_key unique (token_hash),
  constraint enlaces_publicos_tipo_valido check (tipo in ('lista', 'formulario', 'reporte')),
  -- cada tipo apunta a su recurso y a nada más
  constraint enlaces_publicos_recurso check (
    (tipo = 'lista' and propuesta_id is not null and campana_id is null and persona_id is null)
    or (tipo = 'formulario' and propuesta_id is null and campana_id is not null and persona_id is not null)
    or (tipo = 'reporte' and propuesta_id is null and campana_id is not null and persona_id is null)
  ),
  constraint enlaces_publicos_vigencia check (expira_en > created_at and expira_en <= created_at + interval '366 days'),
  constraint enlaces_publicos_usos check (usos >= 0 and (max_usos is null or max_usos > 0))
);
comment on table public.enlaces_publicos is
  'Enlaces de las páginas públicas (S53): el sha256 del token, el tipo, su recurso, vencimiento, revocación y usos.';
comment on column public.enlaces_publicos.token_hash is 'sha256 del token (32 bytes aleatorios). El token no se guarda.';
comment on column public.enlaces_publicos.revocado_en is 'Cuándo se revocó (lo pone la base). Revocado no se reactiva.';

-- las FK con su índice (los enlaces de una propuesta o campaña salen por acá)
create index enlaces_publicos_propuesta_idx on public.enlaces_publicos (propuesta_id);
create index enlaces_publicos_campana_idx on public.enlaces_publicos (campana_id);
create index enlaces_publicos_persona_idx on public.enlaces_publicos (persona_id);
create index enlaces_publicos_created_by_idx on public.enlaces_publicos (created_by);

-- Revocar: la fecha la pone la base, y un enlace revocado no vuelve.
create or replace function private.firmar_revocacion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.revocado_en is not null then
    if new.revocado_en is distinct from old.revocado_en then
      raise exception 'un enlace revocado no se reactiva' using errcode = '22023';
    end if;
  elsif new.revocado_en is not null then
    new.revocado_en := now();
  end if;
  return new;
end;
$$;
revoke execute on function private.firmar_revocacion() from public, anon, authenticated;

create trigger enlaces_publicos_revocacion
  before update on public.enlaces_publicos
  for each row execute function private.firmar_revocacion();

-- =====================================================================================
-- 2. RLS y GRANT: anon nada; miembros leen (sin el hash), crean a su nombre y revocan lo suyo; admin, cualquiera
-- =====================================================================================
alter table public.enlaces_publicos enable row level security;

revoke all on table public.enlaces_publicos from anon, authenticated, service_role;
grant select, insert, update, delete on table public.enlaces_publicos to service_role;
grant select (id, tipo, propuesta_id, campana_id, persona_id, expira_en, revocado_en, usos, max_usos, created_by, created_at)
  on table public.enlaces_publicos to authenticated;
grant insert (tipo, token_hash, propuesta_id, campana_id, persona_id, expira_en, max_usos)
  on table public.enlaces_publicos to authenticated;
grant update (revocado_en) on table public.enlaces_publicos to authenticated;

create policy "enlaces_publicos: miembros leen"
  on public.enlaces_publicos for select to authenticated
  using ((select private.es_miembro()));
create policy "enlaces_publicos: miembros crean a su nombre"
  on public.enlaces_publicos for insert to authenticated
  with check (created_by = (select auth.uid()) and (select private.es_miembro()));
create policy "enlaces_publicos: revoca quien lo creó o un admin"
  on public.enlaces_publicos for update to authenticated
  using ((select private.es_miembro())
         and (created_by = (select auth.uid()) or (select private.rol_actual()) = 'admin'))
  with check ((select private.es_miembro())
              and (created_by = (select auth.uid()) or (select private.rol_actual()) = 'admin'));

-- =====================================================================================
-- 3. El token: hash, validación y uso (en private: solo los llaman las RPC públicas)
-- =====================================================================================
-- sha256 del token en base64url (43 caracteres, sin relleno); null si no tiene esa forma, sin lanzar.
create or replace function private.hash_token(p_token text)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select case when p_token ~ '^[A-Za-z0-9_-]{43}$'
    then pg_catalog.sha256(pg_catalog.decode(pg_catalog.translate(p_token, '-_', '+/') || '=', 'base64'))
  end;
$$;

-- La fila del enlace si el token es de ese tipo, no venció, no está revocado y le quedan usos; si no, null
-- (todos los campos null). La usan las RPC públicas de S54, S55 y S57:
--   select * into e from private.validar_enlace(p_token, 'lista'); if e.id is null then … end if;
create or replace function private.validar_enlace(p_token text, p_tipo text)
returns public.enlaces_publicos
language sql
stable
security definer
set search_path = ''
as $$
  select e.*
    from public.enlaces_publicos e
   where e.token_hash = private.hash_token(p_token)
     and e.tipo = p_tipo
     and e.revocado_en is null
     and e.expira_en > now()
     and (e.max_usos is null or e.usos < e.max_usos);
$$;

-- Suma un uso si el enlace sigue vigente y le quedan; true si lo sumó (para S55: máximo 3 envíos).
create or replace function private.usar_enlace(p_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.enlaces_publicos e
     set usos = e.usos + 1
   where e.id = p_id
     and e.revocado_en is null
     and e.expira_en > now()
     and (e.max_usos is null or e.usos < e.max_usos);
  return found;
end;
$$;

revoke execute on function private.hash_token(text) from public, anon, authenticated;
revoke execute on function private.validar_enlace(text, text) from public, anon, authenticated;
revoke execute on function private.usar_enlace(bigint) from public, anon, authenticated;
comment on function private.validar_enlace(text, text) is
  'S53: la fila de enlaces_publicos si el token es válido para ese tipo (vigente, sin revocar, con usos); si no, null.';

-- =====================================================================================
-- 4. Crear un enlace (desde el Radar): el token se devuelve una sola vez
-- =====================================================================================
-- security invoker: el insert pasa por la RLS de quien lo pide (miembro, a su nombre).
create or replace function public.crear_enlace_publico(
  p_tipo text,
  p_propuesta_id bigint default null,
  p_campana_id text default null,
  p_persona_id text default null,
  p_expira_en timestamptz default null,
  p_max_usos integer default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bytes bytea := extensions.gen_random_bytes(32);
  v_token text := pg_catalog.rtrim(pg_catalog.translate(pg_catalog.encode(v_bytes, 'base64'), '+/', '-_'), '=');
  v_id bigint;
  v_expira timestamptz;
begin
  insert into public.enlaces_publicos (tipo, token_hash, propuesta_id, campana_id, persona_id, expira_en, max_usos)
  values (p_tipo, pg_catalog.sha256(v_bytes), p_propuesta_id, p_campana_id, p_persona_id,
          coalesce(p_expira_en, now() + interval '30 days'), p_max_usos)
  returning id, expira_en into v_id, v_expira;
  return jsonb_build_object('id', v_id, 'token', v_token, 'expira_en', v_expira);
end;
$$;
revoke execute on function public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer)
  to authenticated, service_role;
comment on function public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer) is
  'S53: crea un enlace público y devuelve {id, token, expira_en}. El token no se guarda: se muestra esta vez.';

-- =====================================================================================
-- 5. La RPC pública de ejemplo: ¿sirve este enlace? Sin datos del recurso
-- =====================================================================================
-- Devuelve {tipo, valido, vence, motivo}. motivo: null (válido), 'vencido', 'revocado', 'agotado' o 'no_existe'
-- (token inventado, mal formado o de otro tipo: en ese caso tampoco dice el tipo). La página base de publico.html
-- la usa para mostrar "cargando / no válido / venció".
create or replace function public.enlace_publico_estado(p_token text, p_tipo text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_expira timestamptz;
  v_revocado timestamptz;
  v_usos integer;
  v_max integer;
  v_motivo text;
begin
  select e.tipo, e.expira_en, e.revocado_en, e.usos, e.max_usos
    into v_tipo, v_expira, v_revocado, v_usos, v_max
    from public.enlaces_publicos e
   where e.token_hash = private.hash_token(p_token);
  if not found or (p_tipo is not null and v_tipo <> p_tipo) then
    return jsonb_build_object('tipo', null, 'valido', false, 'vence', null, 'motivo', 'no_existe');
  end if;
  v_motivo := case
    when v_revocado is not null then 'revocado'
    when v_expira <= now() then 'vencido'
    when v_max is not null and v_usos >= v_max then 'agotado'
  end;
  return jsonb_build_object('tipo', v_tipo, 'valido', v_motivo is null,
    'vence', case when v_motivo is null then v_expira end, 'motivo', v_motivo);
end;
$$;
revoke execute on function public.enlace_publico_estado(text, text) from public, anon, authenticated, service_role;
grant execute on function public.enlace_publico_estado(text, text) to anon, authenticated, service_role;
comment on function public.enlace_publico_estado(text, text) is
  'S53 (pública): {tipo, valido, vence, motivo} de un token, sin datos del recurso. La ejecuta anon.';
