-- Remedo mínimo de lo que trae un proyecto de Supabase recién creado: los roles,
-- el esquema `auth` (con `auth.users` y `auth.uid()`) y el esquema `storage`.
--
-- Existe por una sola razón: en una máquina sin Docker no se puede levantar el
-- stack de verdad (`supabase start`), y las pruebas de RLS son justo lo que no
-- sirve de nada si no se corre. Con esto, `herramientas/rls-local/correr.sh`
-- arma una base igual de parecida sobre un Postgres normal y corre exactamente
-- el mismo `supabase test db` que corre la CI.
--
-- La verdad es la CI (`.github/workflows/rls.yml`), que usa el stack real.
-- Si alguna vez las dos no coinciden, el que está mal es este archivo.
--
-- Se aplica como superusuario sobre una base vacía.

set client_min_messages = warning;

-- ===== Roles =====
-- `postgres` queda SIN superusuario y SIN bypassrls a propósito: en Supabase
-- tampoco los tiene, y así el único motivo por el que los helpers `security
-- definer` pueden leer `miembros` es que son del dueño de la tabla. Si eso se
-- rompiera, acá se nota.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin nologin noinherit createrole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then
    create role supabase_storage_admin nologin noinherit createrole;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'postgres') then
    create role postgres login createdb createrole;
  end if;
end;
$$;

grant supabase_auth_admin, supabase_storage_admin to postgres;
grant anon, authenticated, service_role to postgres;

create schema if not exists extensions;
grant usage on schema extensions to postgres, anon, authenticated, service_role;
-- pgTAP va en `extensions`, igual que en Supabase, para no ensuciar `public`.
create extension if not exists pgtap with schema extensions;

alter schema public owner to postgres;
grant usage on schema public to anon, authenticated, service_role;

-- Lo mismo que hace la nube: todo lo que cree `postgres` en `public` queda
-- alcanzable por los roles de la Data API. Las migraciones del Radar revocan
-- después lo de `anon`, y las pruebas verifican que efectivamente lo revocan.
alter default privileges for role postgres in schema public
  grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on routines to postgres, anon, authenticated, service_role;

-- ===== auth =====

create schema if not exists auth authorization supabase_auth_admin;
grant usage on schema auth to postgres, anon, authenticated, service_role;

create table if not exists auth.users (
  instance_id                uuid,
  id                         uuid primary key,
  aud                        varchar(255),
  role                       varchar(255),
  email                      varchar(255),
  encrypted_password         varchar(255),
  email_confirmed_at         timestamptz,
  invited_at                 timestamptz,
  confirmation_token         varchar(255),
  confirmation_sent_at       timestamptz,
  recovery_token             varchar(255),
  recovery_sent_at           timestamptz,
  email_change_token_new     varchar(255),
  email_change               varchar(255),
  email_change_sent_at       timestamptz,
  last_sign_in_at            timestamptz,
  raw_app_meta_data          jsonb,
  raw_user_meta_data         jsonb,
  is_super_admin             boolean,
  created_at                 timestamptz,
  updated_at                 timestamptz,
  phone                      text unique default null,
  phone_confirmed_at         timestamptz,
  phone_change               text default '',
  phone_change_token         varchar(255) default '',
  phone_change_sent_at       timestamptz,
  email_change_token_current varchar(255) default '',
  email_change_confirm_status smallint default 0,
  banned_until               timestamptz,
  reauthentication_token     varchar(255) default '',
  reauthentication_sent_at   timestamptz,
  is_sso_user                boolean not null default false,
  deleted_at                 timestamptz,
  is_anonymous               boolean not null default false
);
alter table auth.users owner to supabase_auth_admin;
grant references, select, trigger on auth.users to postgres;

create or replace function auth.uid() returns uuid
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid;
$$;

create or replace function auth.jwt() returns jsonb
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), '')::jsonb,
    nullif(current_setting('request.jwt.claims', true), '')::jsonb
  );
$$;

create or replace function auth.role() returns text
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  );
$$;

create or replace function auth.email() returns text
language sql stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.email', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')
  );
$$;

-- ===== storage =====

create schema if not exists storage authorization supabase_storage_admin;
grant usage on schema storage to postgres, anon, authenticated, service_role;

create table if not exists storage.buckets (
  id                 text primary key,
  name               text not null,
  owner              uuid,
  created_at         timestamptz default now(),
  updated_at         timestamptz default now(),
  public             boolean default false,
  avif_autodetection boolean default false,
  file_size_limit    bigint,
  allowed_mime_types text[],
  owner_id           text,
  type               text not null default 'STANDARD'
);
alter table storage.buckets owner to supabase_storage_admin;

create table if not exists storage.objects (
  id             uuid primary key default gen_random_uuid(),
  bucket_id      text references storage.buckets (id),
  name           text,
  owner          uuid,
  created_at     timestamptz default now(),
  updated_at     timestamptz default now(),
  last_accessed_at timestamptz default now(),
  metadata       jsonb,
  path_tokens    text[] generated always as (string_to_array(name, '/')) stored,
  version        text,
  owner_id       text,
  user_metadata  jsonb
);
alter table storage.objects owner to supabase_storage_admin;
alter table storage.objects enable row level security;

create or replace function storage.foldername(name text) returns text[]
language plpgsql immutable
as $$
declare
  partes text[];
begin
  partes := string_to_array(name, '/');
  return partes[1 : array_length(partes, 1) - 1];
end;
$$;

grant select, insert, update, delete on storage.buckets, storage.objects
  to postgres, anon, authenticated, service_role;
