-- Esquema base del Radar: personas, cuentas, contactos, campañas, propuestas y
-- el resto de las tablas de trabajo. Las políticas de acceso van en la
-- migración siguiente (autorizacion_rls); acá solo están las tablas.
--
-- Convenciones:
--   * los ids de personas y campañas son los mismos que ya usa el JSON de hoy
--     (texto), para que el importador de S17 pueda hacer upsert sin inventar ids;
--   * `er` siempre va en fracción (0,043), nunca en porcentaje: la UI formatea;
--   * los datos personales viven aparte, en `contactos` y `despachos`.

create schema if not exists private;

-- Helpers de escritura. Van en `private` porque no son parte de la API.
create or replace function private.tocar_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Igual que el anterior, pero además sube `version`: es el control de
-- concurrencia. Quien guarda tiene que mandar la versión que leyó.
create or replace function private.tocar_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  new.version = old.version + 1;
  return new;
end;
$$;

-- ===== Quién entra =====

create table public.miembros (
  email    text primary key check (email = lower(email) and position('@' in email) > 1),
  user_id  uuid unique references auth.users (id) on delete set null,
  nombre   text,
  rol      text not null default 'lector' check (rol in ('admin', 'editor', 'lector')),
  creado   timestamptz not null default now()
);

comment on table public.miembros is
  'Lista blanca del equipo. La PK es el correo porque un admin tiene que poder '
  'autorizar a alguien antes de que exista su usuario en auth.users: el magic '
  'link lo crea recién en el primer ingreso, y ahí se enlaza user_id.';

create index miembros_user_id_idx on public.miembros (user_id);

-- ===== Creadores =====

create table public.personas (
  id           text primary key,
  usuario_norm text not null,
  nombre       text,
  tramo        text check (tramo in ('Nano', 'Micro', 'Macro', 'Celebrity')),
  origen       text not null default 'import' check (origen in ('import', 'manual')),
  version      integer not null default 1,
  creado       timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index personas_usuario_norm_idx on public.personas (usuario_norm);
create index personas_tramo_idx on public.personas (tramo);

create trigger personas_tocar before update on public.personas
  for each row execute function private.tocar_version();

create table public.cuentas (
  id           uuid primary key default gen_random_uuid(),
  persona_id   text not null references public.personas (id) on delete cascade,
  red          text not null check (red in ('INSTA', 'TIK_TOK', 'TWEET', 'YOUTUBE')),
  usuario      text not null,
  usuario_norm text not null,
  link         text,
  seg          integer not null default 0 check (seg >= 0),
  er           numeric check (er >= 0 and er <= 1),
  audiencia    jsonb not null default '{}'::jsonb,
  creado       timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (red, usuario_norm)
);

comment on column public.cuentas.er is 'Engagement rate en fracción (0,043 = 4,3 %).';
comment on column public.cuentas.audiencia is
  'Audiencia de la cuenta: {"edades": [...], "paises": [["CL", 0.89], ...], "ciudades": [...]}.';

create index cuentas_persona_id_idx on public.cuentas (persona_id);
create index cuentas_usuario_norm_idx on public.cuentas (usuario_norm);

create trigger cuentas_tocar before update on public.cuentas
  for each row execute function private.tocar_updated_at();

-- Datos personales: tabla aparte para que la lea menos gente (ver RLS).
create table public.contactos (
  persona_id text primary key references public.personas (id) on delete cascade,
  rut        text,
  telefono   text,
  direccion  text,
  comuna     text,
  email      text,
  tarifa     numeric check (tarifa >= 0),
  updated_at timestamptz not null default now()
);

comment on table public.contactos is 'DATOS PERSONALES. Solo admin y editor.';
comment on column public.contactos.tarifa is 'Tarifa en pesos chilenos.';

create trigger contactos_tocar before update on public.contactos
  for each row execute function private.tocar_updated_at();

-- Cambios hechos a mano sobre una persona. Es historial: se agrega, no se pisa.
create table public.ediciones (
  id         uuid primary key default gen_random_uuid(),
  persona_id text not null references public.personas (id) on delete cascade,
  campo      text not null,
  valor      jsonb,
  autor      uuid references auth.users (id) on delete set null,
  creado     timestamptz not null default now()
);

create index ediciones_persona_id_idx on public.ediciones (persona_id);
create index ediciones_autor_idx on public.ediciones (autor);
create index ediciones_creado_idx on public.ediciones (creado desc);

-- ===== Campañas =====

create table public.campanas (
  id         text primary key,
  nombre     text not null,
  cliente    text,
  tipo       text,
  desde      date,
  hasta      date,
  creado     timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index campanas_cliente_idx on public.campanas (cliente);

create trigger campanas_tocar before update on public.campanas
  for each row execute function private.tocar_updated_at();

create table public.campana_creadores (
  campana_id  text not null references public.campanas (id) on delete cascade,
  persona_id  text not null references public.personas (id) on delete cascade,
  activo      boolean not null default false,
  piezas      integer not null default 0 check (piezas >= 0),
  impresiones numeric check (impresiones >= 0),
  emv         numeric check (emv >= 0),
  creado      timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (campana_id, persona_id)
);

comment on column public.campana_creadores.emv is 'EMV en pesos chilenos.';

create index campana_creadores_campana_id_idx on public.campana_creadores (campana_id);
create index campana_creadores_persona_id_idx on public.campana_creadores (persona_id);

create trigger campana_creadores_tocar before update on public.campana_creadores
  for each row execute function private.tocar_updated_at();

create table public.piezas (
  id           uuid primary key default gen_random_uuid(),
  campana_id   text references public.campanas (id) on delete set null,
  persona_id   text references public.personas (id) on delete cascade,
  red          text check (red in ('INSTA', 'TIK_TOK', 'TWEET', 'YOUTUBE')),
  tipo         text,
  fecha        date,
  link         text,
  impresiones  numeric check (impresiones >= 0),
  alcance      numeric check (alcance >= 0),
  likes        numeric check (likes >= 0),
  comentarios  numeric check (comentarios >= 0),
  compartidos  numeric check (compartidos >= 0),
  er           numeric check (er >= 0 and er <= 1),
  emv          numeric check (emv >= 0),
  creado       timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index piezas_campana_id_idx on public.piezas (campana_id);
create index piezas_persona_id_idx on public.piezas (persona_id);

create trigger piezas_tocar before update on public.piezas
  for each row execute function private.tocar_updated_at();

-- ===== Scouting =====

create table public.propuestas (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null,
  owner      uuid not null references auth.users (id) on delete restrict,
  estado     text not null default 'borrador'
             check (estado in ('borrador', 'enviada', 'aprobada', 'descartada')),
  brief      jsonb not null default '{}'::jsonb,
  seleccion  jsonb not null default '[]'::jsonb,
  version    integer not null default 1,
  creado     timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index propuestas_owner_idx on public.propuestas (owner);
create index propuestas_estado_idx on public.propuestas (estado);

create trigger propuestas_tocar before update on public.propuestas
  for each row execute function private.tocar_version();

-- ===== Despachos =====

create table public.despachos (
  id         uuid primary key default gen_random_uuid(),
  persona_id text references public.personas (id) on delete set null,
  producto   text,
  bultos     integer check (bultos >= 0),
  comuna     text,
  direccion  text,
  planilla   text,
  estado     text,
  fecha      date,
  creado     timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.despachos is 'DATOS PERSONALES (dirección). Solo admin y editor.';

create index despachos_persona_id_idx on public.despachos (persona_id);

create trigger despachos_tocar before update on public.despachos
  for each row execute function private.tocar_updated_at();

-- ===== Configuración del equipo (una sola fila) =====

create table public.config_equipo (
  id         boolean primary key default true check (id),
  cfg        jsonb not null default '{}'::jsonb,
  formulas   jsonb not null default '{}'::jsonb,
  noticias   jsonb not null default '[]'::jsonb,
  version    integer not null default 1,
  updated_at timestamptz not null default now()
);

comment on table public.config_equipo is
  'Una sola fila: el check sobre `id` impide que haya una segunda.';

create trigger config_equipo_tocar before update on public.config_equipo
  for each row execute function private.tocar_version();

insert into public.config_equipo (id) values (true);

-- ===== Actividad (reemplaza radar_uso) =====

create table public.actividad (
  id      bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  accion  text not null,
  detalle jsonb not null default '{}'::jsonb,
  creado  timestamptz not null default now()
);

create index actividad_user_id_idx on public.actividad (user_id);
create index actividad_creado_idx on public.actividad (creado desc);
