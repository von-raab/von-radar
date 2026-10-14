-- ===== ESQUEMA DE REFERENCIA (NO ES LA MIGRACIÓN) =====
--
-- La migración de verdad la escribe S16 con la CLI (`supabase migration new`), y ahí van las
-- políticas de RLS, los GRANT, los triggers de `version`/`updated_at` y las tablas del equipo
-- (`ediciones`, `propuestas`, `actividad`, `miembros`), que el importador no toca.
--
-- Esto es solo la forma de las ocho tablas que escribe el importador, tal como la declara
-- `esquema.js`, para poder probar la carga contra una base local mientras S16 no esté:
--
--     supabase start
--     psql "$(supabase status -o env | grep DB_URL | cut -d= -f2-)" -f esquema-referencia.sql
--     node importar.js --dry-run && node importar.js
--
-- Cuando S16 mergee, este archivo se borra y `esquema.js` se ajusta a las columnas reales.

create table if not exists personas (
  id            text primary key,
  usuario_norm  text not null,
  nombre        text,
  tramo         text,
  seg           bigint,
  er            numeric,
  medida        boolean not null default false,
  metricas      jsonb   not null default '{}'::jsonb,
  origen        text    not null default 'import',
  version       integer not null default 1,
  updated_at    timestamptz not null default now()
);
create index if not exists personas_usuario_norm_idx on personas (usuario_norm);
create index if not exists personas_origen_idx on personas (origen);

create table if not exists cuentas (
  id            bigint generated always as identity primary key,
  persona_id    text not null references personas (id) on delete cascade,
  red           text not null,
  usuario       text,
  usuario_norm  text not null,
  link          text,
  seg           bigint,
  er            numeric,
  audiencia     jsonb,
  origen        text not null default 'import',
  updated_at    timestamptz not null default now(),
  unique (red, usuario_norm)
);
create index if not exists cuentas_persona_idx on cuentas (persona_id);
create index if not exists cuentas_usuario_norm_idx on cuentas (usuario_norm);

-- Datos personales: tabla aparte, para que la lean solo admin y editor.
create table if not exists contactos (
  persona_id  text primary key references personas (id) on delete cascade,
  rut         text,
  telefono    text,
  direccion   text,
  email       text,
  tarifa      numeric,
  datos       jsonb,
  origen      text not null default 'import',
  updated_at  timestamptz not null default now()
);

create table if not exists campanas (
  id        text primary key,
  nombre    text,
  tipo      text,
  cliente   text,
  desde     date,
  hasta     date,
  redes     jsonb not null default '[]'::jsonb,
  resumen   jsonb not null default '{}'::jsonb,
  origen    text not null default 'import',
  updated_at timestamptz not null default now()
);

create table if not exists campana_creadores (
  campana_id     text not null references campanas (id) on delete cascade,
  persona_id     text not null references personas (id) on delete cascade,
  activo         boolean not null default false,
  publicaciones  integer not null default 0,
  impresiones    bigint  not null default 0,
  emv            numeric not null default 0,
  redes          jsonb   not null default '[]'::jsonb,
  desde          date,
  origen         text not null default 'import',
  updated_at     timestamptz not null default now(),
  primary key (campana_id, persona_id)
);
create index if not exists campana_creadores_persona_idx on campana_creadores (persona_id);

create table if not exists piezas (
  id           text primary key,
  persona_id   text references personas (id) on delete cascade,
  campana_id   text references campanas (id) on delete set null,
  red          text,
  tipo         text,
  fecha        date,
  link         text,
  impresiones  bigint,
  reach        bigint,
  likes        bigint,
  comentarios  bigint,
  shares       bigint,
  er           numeric,
  emv_clp      numeric,
  datos        jsonb,
  origen       text not null default 'import',
  updated_at   timestamptz not null default now()
);
create index if not exists piezas_persona_idx on piezas (persona_id);
create index if not exists piezas_campana_idx on piezas (campana_id);

-- Datos personales.
create table if not exists despachos (
  id          text primary key,
  persona_id  text references personas (id) on delete set null,
  archivo     text,
  hoja        text,
  lote        text,
  nombre      text,
  comuna      text,
  producto    text,
  bultos      integer,
  rut         text,
  rut_ok      boolean not null default false,
  metaid      text,
  handle      text,
  telefono    text,
  origen      text not null default 'import',
  updated_at  timestamptz not null default now()
);
create index if not exists despachos_persona_idx on despachos (persona_id);

create table if not exists config_equipo (
  id          text primary key,
  bench       jsonb not null default '{}'::jsonb,
  meta        jsonb not null default '{}'::jsonb,
  origen      text not null default 'import',
  updated_at  timestamptz not null default now()
);
