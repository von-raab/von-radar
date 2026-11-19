-- ESTO NO ES SUPABASE. Es lo mínimo de Supabase que necesitan las migraciones y los pgTAP del Radar para correr en
-- un Postgres pelado (el de Homebrew, con pgTAP), sin Docker ni GitHub Actions. Lo usa `bash scripts/base-local.sh
-- migrar` antes de aplicar supabase/migrations/*.sql. No trae Auth, Storage, Realtime ni la Data API: solo los roles,
-- los esquemas, las funciones y las tablas con las columnas que las migraciones y los tests tocan, copiados de cómo
-- los deja Supabase (Postgres 17). Lo que pase acá en verde se confirma igual en la CI con el Supabase de verdad
-- (.github/workflows/supabase.yml): eso no cambia.
--
-- Qué hay:
--   * roles anon, authenticated, service_role (bypassrls), authenticator, supabase_admin, supabase_auth_admin y
--     supabase_storage_admin;
--   * esquemas auth, storage y extensions, con pgcrypto y pgtap en extensions, y el search_path de Supabase;
--   * los privilegios por defecto de Supabase en public, con "exponer tablas nuevas" apagado como en config.toml
--     (auto_expose_new_tables = false) y en el proyecto real;
--   * auth.uid(), auth.role(), auth.email() y auth.jwt(), que leen request.jwt.claims como en Supabase;
--   * auth.users, sessions, refresh_tokens, mfa_factors e identities con sus columnas y sus FK en cascada;
--   * storage.buckets, storage.objects (con RLS) y storage.foldername();
--   * la publicación supabase_realtime, vacía;
--   * si pg_cron no está en este Postgres: un esquema cron de mentira (cron.job, cron.schedule, cron.unschedule) para
--     que `cron.schedule(...)` de las migraciones corra. El `create extension if not exists pg_cron` lo salta el
--     script. Los pgTAP que piden pg_cron instalada quedan en skip solo cuando pg_cron no está disponible.
--   * si pg_net no está: un esquema net con net.http_post de mentira, que anota el pedido en net.pedidos_imitados en
--     vez de mandarlo (S98, private.disparar_captura). El `create extension if not exists pg_net` también lo salta;
--   * si no hay Vault: vault.secrets_imitados, la vista vault.decrypted_secrets (name, decrypted_secret) y
--     vault.create_secret, sin cifrar y solo para los tests (S98).
--
-- Corre con psql (usa \gset e \if).

-- `npx supabase test db` corre con pg_prove todo lo que hay bajo supabase/tests, también este archivo. En un
-- Supabase de verdad ya existe `auth`: ahí no se toca nada y se avisa en TAP que el archivo no tiene pruebas.
select exists (select 1 from pg_namespace where nspname = 'auth') as ya_hay_auth \gset
\if :ya_hay_auth
select '1..0 # SKIP imitacion.sql es solo para scripts/base-local.sh: esta base ya tiene auth';
\quit
\endif

-- ---------------------------------------------------------------------------------------
-- Roles
-- ---------------------------------------------------------------------------------------
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit;
grant anon, authenticated, service_role to authenticator;
create role supabase_admin login superuser createdb createrole replication bypassrls;
create role supabase_auth_admin login noinherit createrole;
create role supabase_storage_admin login noinherit createrole;
grant anon, authenticated, service_role to postgres;

-- ---------------------------------------------------------------------------------------
-- extensions y el search_path de Supabase
-- ---------------------------------------------------------------------------------------
create schema extensions;
grant usage on schema extensions to postgres, anon, authenticated, service_role;
create extension pgcrypto with schema extensions;
create extension pgtap with schema extensions;
alter role postgres set search_path to "$user", public, extensions;

-- ---------------------------------------------------------------------------------------
-- public: lo que Supabase da por defecto, con "exponer tablas nuevas" apagado
-- ---------------------------------------------------------------------------------------
grant usage on schema public to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
-- auto_expose_new_tables = false (supabase/config.toml): Supabase quita lo que usa la Data API. Quedan TRUNCATE,
-- REFERENCES, TRIGGER y MAINTAIN en tablas, UPDATE en secuencias y el EXECUTE de PUBLIC en funciones.
alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke usage, select on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------
-- auth
-- ---------------------------------------------------------------------------------------
create schema auth authorization supabase_admin;
grant usage on schema auth to postgres, anon, authenticated, service_role;
-- Las tablas de auth son de supabase_auth_admin (las crea Auth); las FK revisan con los permisos del dueño.
grant all on schema auth to supabase_auth_admin;

create type auth.aal_level as enum ('aal1', 'aal2', 'aal3');
create type auth.factor_type as enum ('totp', 'webauthn', 'phone');
create type auth.factor_status as enum ('unverified', 'verified');

create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create function auth.role() returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

create function auth.email() returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.email', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')
  )::text
$$;

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

create table auth.users (
  instance_id uuid,
  id uuid primary key,
  aud varchar(255),
  role varchar(255),
  email varchar(255),
  encrypted_password varchar(255),
  email_confirmed_at timestamptz,
  invited_at timestamptz,
  confirmation_token varchar(255),
  confirmation_sent_at timestamptz,
  recovery_token varchar(255),
  recovery_sent_at timestamptz,
  email_change_token_new varchar(255),
  email_change varchar(255),
  email_change_sent_at timestamptz,
  last_sign_in_at timestamptz,
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  is_super_admin boolean,
  created_at timestamptz,
  updated_at timestamptz,
  phone text unique default null,
  phone_confirmed_at timestamptz,
  phone_change text default '',
  phone_change_token varchar(255) default '',
  phone_change_sent_at timestamptz,
  confirmed_at timestamptz generated always as (least(email_confirmed_at, phone_confirmed_at)) stored,
  email_change_token_current varchar(255) default '',
  email_change_confirm_status smallint default 0 check (email_change_confirm_status >= 0 and email_change_confirm_status <= 2),
  banned_until timestamptz,
  reauthentication_token varchar(255) default '',
  reauthentication_sent_at timestamptz,
  is_sso_user boolean not null default false,
  deleted_at timestamptz,
  is_anonymous boolean not null default false
);
create unique index users_email_partial_key on auth.users (email) where (is_sso_user = false);

create table auth.identities (
  provider_id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  identity_data jsonb not null,
  provider text not null,
  last_sign_in_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  email text generated always as (lower(identity_data ->> 'email')) stored,
  id uuid primary key default gen_random_uuid(),
  unique (provider_id, provider)
);

create table auth.mfa_factors (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  friendly_name text,
  factor_type auth.factor_type not null,
  status auth.factor_status not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  secret text,
  phone text,
  last_challenged_at timestamptz unique,
  web_authn_credential jsonb,
  web_authn_aaguid uuid
);

create table auth.sessions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz,
  updated_at timestamptz,
  factor_id uuid,
  aal auth.aal_level,
  not_after timestamptz,
  refreshed_at timestamp,           -- sin zona, como en Supabase
  user_agent text,
  ip inet,
  tag text
);

create table auth.refresh_tokens (
  instance_id uuid,
  id bigserial primary key,
  token varchar(255) unique,
  user_id varchar(255),             -- texto, como en Supabase
  revoked boolean,
  created_at timestamptz,
  updated_at timestamptz,
  parent varchar(255),
  session_id uuid references auth.sessions (id) on delete cascade
);

do $$
declare t text;
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'auth'::regnamespace and c.relkind = 'r' loop
    execute format('alter table auth.%I owner to supabase_auth_admin', t);
    execute format('grant all on table auth.%I to postgres', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------
-- storage
-- ---------------------------------------------------------------------------------------
create schema storage authorization supabase_admin;
grant usage on schema storage to postgres, anon, authenticated, service_role;
-- Las tablas de storage son de supabase_storage_admin (las crea Storage); las FK revisan con los permisos del dueño.
grant all on schema storage to supabase_storage_admin;

create table storage.buckets (
  id text primary key,
  name text not null,
  owner uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  public boolean default false,
  avif_autodetection boolean default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  owner_id text
);
create unique index bname on storage.buckets (name);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  last_accessed_at timestamptz default now(),
  metadata jsonb,
  path_tokens text[] generated always as (string_to_array(name, '/')) stored,
  version text,
  owner_id text,
  user_metadata jsonb
);
create unique index bucketid_objname on storage.objects (bucket_id, name);

alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
alter table storage.buckets owner to supabase_storage_admin;
alter table storage.objects owner to supabase_storage_admin;
grant all on table storage.buckets, storage.objects to postgres, anon, authenticated, service_role;

create function storage.foldername(name text) returns text[] language plpgsql as $$
declare
  _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end
$$;

-- ---------------------------------------------------------------------------------------
-- Realtime: la publicación que lee, vacía
-- ---------------------------------------------------------------------------------------
create publication supabase_realtime;

-- ---------------------------------------------------------------------------------------
-- pg_cron de mentira, solo si este Postgres no lo trae
-- ---------------------------------------------------------------------------------------
select not exists (select 1 from pg_available_extensions where name = 'pg_cron') as sin_pg_cron \gset
\if :sin_pg_cron
create schema cron;
comment on schema cron is 'pg_cron de mentira de supabase/tests/imitacion.sql: guarda los jobs, no corre nada.';

create table cron.job (
  jobid bigserial primary key,
  schedule text not null,
  command text not null,
  nodename text not null default 'localhost',
  -- inet_server_port() es null por un socket Unix (scripts/base-local.sh entra así): entonces, el puerto configurado
  nodeport integer not null default coalesce(inet_server_port(), current_setting('port')::integer),
  database text not null default current_database(),
  username text not null default current_user,
  active boolean not null default true,
  jobname text
);
create unique index jobname_username_uniq on cron.job (jobname, username);

-- Como pg_cron: con nombre, reemplaza el job de ese nombre si ya existe.
create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values ($1, $2, $3)
  on conflict (jobname, username) do update set schedule = excluded.schedule, command = excluded.command
  returning jobid
$$;

create function cron.schedule(schedule text, command text) returns bigint language sql as $$
  insert into cron.job (schedule, command) values ($1, $2) returning jobid
$$;

create function cron.unschedule(job_id bigint) returns boolean language sql as $$
  with borrado as (delete from cron.job where jobid = $1 returning 1) select exists (select 1 from borrado)
$$;

create function cron.unschedule(job_name text) returns boolean language sql as $$
  with borrado as (delete from cron.job where jobname = $1 and username = current_user returning 1)
  select exists (select 1 from borrado)
$$;
\endif

-- ---------------------------------------------------------------------------------------
-- pg_net de mentira, solo si este Postgres no lo trae (S98)
-- ---------------------------------------------------------------------------------------
-- La captura automática (private.disparar_captura) llama a su Edge Function con net.http_post. Acá no sale nada a la
-- red: el pedido queda anotado en net.pedidos_imitados, con las mismas columnas que net.http_request_queue del pg_net
-- de verdad (salvo body, que acá es jsonb para leerlo fácil). El `create extension if not exists pg_net` lo salta el
-- script.
select not exists (select 1 from pg_available_extensions where name = 'pg_net') as sin_pg_net \gset
\if :sin_pg_net
create schema net;
comment on schema net is 'pg_net de mentira de supabase/tests/imitacion.sql: anota los pedidos, no manda nada.';

create table net.pedidos_imitados (
  id bigint generated always as identity primary key,
  method text not null,
  url text not null,
  headers jsonb not null,
  body jsonb,
  timeout_milliseconds integer not null
);

-- La firma de pg_net: http_post(url, body, params, headers, timeout_milliseconds) → id del pedido.
create function net.http_post(
  url text,
  body jsonb default '{}'::jsonb,
  params jsonb default '{}'::jsonb,
  headers jsonb default '{"Content-Type": "application/json"}'::jsonb,
  timeout_milliseconds integer default 5000
) returns bigint language sql as $$
  insert into net.pedidos_imitados (method, url, headers, body, timeout_milliseconds)
  values ('POST', $1, $4, $2, $5)
  returning id
$$;
\endif

-- ---------------------------------------------------------------------------------------
-- Vault de mentira, solo si este Postgres no lo trae (S98)
-- ---------------------------------------------------------------------------------------
-- En Supabase, Vault viene de serie (supabase_vault). Acá los secretos quedan en una tabla sin cifrar: es una base de
-- usar y tirar y los tests solo guardan valores inventados. Las mismas dos cosas que usa el Radar: la vista
-- vault.decrypted_secrets (name, decrypted_secret) y vault.create_secret(secreto, nombre).
select not exists (select 1 from pg_namespace where nspname = 'vault') as sin_vault \gset
\if :sin_vault
create schema vault;
comment on schema vault is 'Vault de mentira de supabase/tests/imitacion.sql: secretos sin cifrar, solo para tests.';

create table vault.secrets_imitados (
  id uuid primary key default gen_random_uuid(),
  name text unique,
  description text not null default '',
  secret text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create view vault.decrypted_secrets as
  select id, name, description, secret, secret as decrypted_secret, created_at, updated_at
  from vault.secrets_imitados;

create function vault.create_secret(
  new_secret text,
  new_name text default null,
  new_description text default '',
  new_key_id uuid default null
) returns uuid language sql as $$
  insert into vault.secrets_imitados (secret, name, description) values ($1, $2, $3) returning id
$$;
\endif
