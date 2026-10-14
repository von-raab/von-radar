-- S16 · Esquema base del Radar: tablas, índices, GRANT y RLS.
--
-- Reglas que sigue todo este archivo (PRD fase 2, §4 y §7):
--   * RLS activa en todas las tablas de `public`.
--   * GRANT explícitos: `authenticated` recibe solo lo que usa la app; `service_role` (la clave
--     secreta del importador de S17) recibe lectura y escritura; `anon` no recibe nada.
--   * Toda política es `to authenticated` + un predicado de rol leído de `miembros`.
--   * Los helpers de autorización viven en `private`, que no se expone en la Data API.
--     Son `security definer` solo para leer `miembros` sin recursión de RLS.
--   * UPDATE siempre con `using` + `with check`, y cada tabla editable con su política de SELECT.
--   * El ER se guarda en fracción (0,05 = 5 %), nunca en porcentaje.

-- =====================================================================================
-- 0. Nada nuevo en `public` queda expuesto sin un GRANT escrito
-- =====================================================================================
-- Es el comportamiento por defecto de los proyectos nuevos de Supabase desde 2026 y se aplica a
-- todos el 2026-10-30. Lo dejamos explícito para no depender de cómo se creó el proyecto.
alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke usage, select on sequences from anon, authenticated, service_role;

-- =====================================================================================
-- 1. Esquema privado y funciones de apoyo
-- =====================================================================================
create schema if not exists private;
comment on schema private is
  'Helpers de autorización y triggers del Radar. No se expone en la Data API.';
revoke all on schema private from public;
-- `authenticated` necesita USAGE para que las políticas puedan llamar a los helpers.
grant usage on schema private to authenticated;

-- Al editar: `updated_at` se mueve solo si la fila cambió de verdad. Así un upsert idempotente
-- del importador (S17) que no cambia nada tampoco toca la fila.
create or replace function private.tocar_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new is not distinct from old then
    return new;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Concurrencia optimista (S19): cada cambio real sube `version` en 1. El cliente guarda con
-- `where version = <la leída>`; 0 filas afectadas = alguien guardó antes. El cliente no puede
-- fijar `version` a mano: el trigger la recalcula siempre desde la fila anterior.
create or replace function private.tocar_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new is not distinct from old then
    return new;
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.tocar_updated_at() from public, anon, authenticated;
revoke execute on function private.tocar_version() from public, anon, authenticated;

-- =====================================================================================
-- 2. miembros: quién puede entrar y con qué rol
-- =====================================================================================
-- El rol vive acá, nunca en `user_metadata` (lo puede editar el propio usuario).
create table public.miembros (
  email      text primary key,
  user_id    uuid unique references auth.users (id) on delete set null,
  rol        text not null default 'equipo',
  nombre     text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint miembros_email_vonraab check (email = lower(email) and email ~ '^[^@[:space:]]+@vonraab\.com$'),
  constraint miembros_rol_valido check (rol in ('equipo', 'admin'))
);
comment on table public.miembros is
  'Lista blanca del Radar. user_id se completa solo cuando la persona entra por primera vez.';

create trigger miembros_updated_at
  before update on public.miembros
  for each row execute function private.tocar_updated_at();

-- Helpers de autorización. `security definer` porque las políticas de `miembros` también los
-- usan: con `security invoker` la lectura de `miembros` volvería a evaluar esas políticas
-- (recursión). Por eso viven en `private`, con `search_path` vacío y filtrando por `auth.uid()`.
create or replace function private.rol_actual()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.rol
  from public.miembros m
  where m.user_id = (select auth.uid());
$$;

create or replace function private.es_miembro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.miembros m
    where m.user_id = (select auth.uid())
  );
$$;

comment on function private.rol_actual() is
  'Rol (equipo|admin) del usuario de la sesión según miembros; null si no es miembro.';
comment on function private.es_miembro() is
  'true si el usuario de la sesión está en miembros.';

revoke execute on function private.rol_actual() from public, anon;
revoke execute on function private.es_miembro() from public, anon;
grant execute on function private.rol_actual() to authenticated;
grant execute on function private.es_miembro() to authenticated;

-- =====================================================================================
-- 3. Creadores: personas, cuentas y contactos
-- =====================================================================================
create table public.personas (
  id           text primary key,                 -- el mismo id de hoy (p. ej. 'ig:usuario')
  usuario      text not null,
  usuario_norm text not null,                    -- normU0: minúsculas, sin @ ni acentos
  nombre       text,
  tramo        text,                             -- Nano | Micro | Macro | Celebrity
  seg          integer not null default 0,
  er           numeric,                          -- fracción
  comuna       text,
  nicho        text,
  origen       text not null default 'import',
  personalidad jsonb not null default '[]'::jsonb, -- radar_pers (S19)
  foto         text,                             -- ruta en Storage: personas/<id>.webp (S21)
  extra        jsonb not null default '{}'::jsonb, -- lo que trae el import sin columna propia
  version      integer not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint personas_origen_valido check (origen in ('import', 'manual')),
  constraint personas_seg_no_negativo check (seg >= 0),
  constraint personas_er_no_negativo check (er >= 0),
  constraint personas_personalidad_lista check (jsonb_typeof(personalidad) = 'array'),
  constraint personas_extra_objeto check (jsonb_typeof(extra) = 'object')
);
create index personas_usuario_norm_idx on public.personas (usuario_norm);

create trigger personas_version
  before update on public.personas
  for each row execute function private.tocar_version();

create table public.cuentas (
  id               bigint generated always as identity primary key,
  persona_id       text not null references public.personas (id) on delete cascade,
  red              text not null,                -- INSTA | TIK_TOK | YOUTUBE | …
  usuario          text not null,
  usuario_norm     text not null,
  link             text,
  seg              integer not null default 0,
  er               numeric,                      -- fracción
  tramo            text,
  audiencia        jsonb not null default '{}'::jsonb, -- la escribe el importador
  audiencia_manual jsonb not null default '{}'::jsonb, -- la escribe el equipo (radar_aud_*)
  extra            jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint cuentas_red_usuario_unica unique (red, usuario_norm),
  constraint cuentas_seg_no_negativo check (seg >= 0),
  constraint cuentas_er_no_negativo check (er >= 0),
  constraint cuentas_audiencia_objeto check (jsonb_typeof(audiencia) = 'object'),
  constraint cuentas_audiencia_manual_objeto check (jsonb_typeof(audiencia_manual) = 'object'),
  constraint cuentas_extra_objeto check (jsonb_typeof(extra) = 'object')
);
create index cuentas_persona_id_idx on public.cuentas (persona_id);
create index cuentas_usuario_norm_idx on public.cuentas (usuario_norm);

create trigger cuentas_updated_at
  before update on public.cuentas
  for each row execute function private.tocar_updated_at();

-- Datos personales: tabla aparte para que nunca viajen en una consulta de personas.
create table public.contactos (
  persona_id text primary key references public.personas (id) on delete cascade,
  rut        text,
  telefono   text,
  direccion  text,
  email      text,
  tarifa     numeric,                            -- CLP
  extra      jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contactos_tarifa_no_negativa check (tarifa >= 0),
  constraint contactos_extra_objeto check (jsonb_typeof(extra) = 'object')
);

create trigger contactos_updated_at
  before update on public.contactos
  for each row execute function private.tocar_updated_at();

-- =====================================================================================
-- 4. Campañas, participación y piezas
-- =====================================================================================
create table public.campanas (
  id          text primary key default gen_random_uuid()::text,
  nombre      text not null,
  tipo        text not null default 'campana',   -- campana | pool_scouting | …
  cliente     text,
  desde       date,
  hasta       date,
  redes       text,
  origen      text not null default 'radar',
  influencers integer,
  perfiles    integer,
  activos     integer,
  piezas      integer,
  impresiones numeric,
  emv         numeric,                           -- CLP
  archivo     text,
  carga       date,
  extra       jsonb not null default '{}'::jsonb,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint campanas_origen_valido check (origen in ('import', 'radar')),
  constraint campanas_periodo_valido check (hasta is null or desde is null or hasta >= desde),
  constraint campanas_extra_objeto check (jsonb_typeof(extra) = 'object')
);

create trigger campanas_version
  before update on public.campanas
  for each row execute function private.tocar_version();

create table public.campana_creadores (
  campana_id  text not null references public.campanas (id) on delete cascade,
  persona_id  text not null references public.personas (id) on delete cascade,
  piezas      integer,                           -- piezas comprometidas
  activado    boolean,
  publico     boolean,
  impresiones numeric,
  emv         numeric,
  extra       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (campana_id, persona_id),
  constraint campana_creadores_piezas_no_negativas check (piezas >= 0),
  constraint campana_creadores_extra_objeto check (jsonb_typeof(extra) = 'object')
);
create index campana_creadores_persona_id_idx on public.campana_creadores (persona_id);

create trigger campana_creadores_updated_at
  before update on public.campana_creadores
  for each row execute function private.tocar_updated_at();

create table public.piezas (
  id          bigint generated always as identity primary key,
  persona_id  text not null references public.personas (id) on delete cascade,
  campana_id  text references public.campanas (id) on delete set null,
  red         text,
  tipo        text,
  fecha       date,
  link        text,
  impresiones numeric,
  alcance     numeric,
  likes       numeric,
  comentarios numeric,
  compartidos numeric,
  er          numeric,                           -- fracción
  emv         numeric,                           -- CLP
  extra       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint piezas_persona_link_unica unique (persona_id, link),
  constraint piezas_extra_objeto check (jsonb_typeof(extra) = 'object')
);
create index piezas_campana_id_idx on public.piezas (campana_id);

create trigger piezas_updated_at
  before update on public.piezas
  for each row execute function private.tocar_updated_at();

-- =====================================================================================
-- 5. Trabajo del equipo: propuestas, ediciones y despachos
-- =====================================================================================
create table public.propuestas (
  id         bigint generated always as identity primary key,
  owner      uuid default auth.uid() references auth.users (id) on delete set null,
  nombre     text,
  estado     text not null default 'borrador',
  brief      jsonb not null default '{}'::jsonb,
  seleccion  jsonb not null default '[]'::jsonb, -- ids elegidos, en orden
  version    integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint propuestas_estado_valido check (estado in ('borrador', 'enviada', 'aprobada', 'descartada')),
  constraint propuestas_brief_objeto check (jsonb_typeof(brief) = 'object'),
  constraint propuestas_seleccion_lista check (jsonb_typeof(seleccion) = 'array')
);
create index propuestas_owner_idx on public.propuestas (owner);

create trigger propuestas_version
  before update on public.propuestas
  for each row execute function private.tocar_version();

-- Historial de cambios a mano sobre una persona (radar_edits). Solo se agrega: el valor vigente
-- de un campo es la última edición. Deshacer = agregar otra edición.
create table public.ediciones (
  id         bigint generated always as identity primary key,
  persona_id text not null references public.personas (id) on delete cascade,
  campo      text not null,
  valor      jsonb,
  autor      uuid default auth.uid() references auth.users (id) on delete set null,
  creado     timestamptz not null default now()
);
create index ediciones_persona_campo_idx on public.ediciones (persona_id, campo, creado desc);
create index ediciones_autor_idx on public.ediciones (autor);

-- Envíos de producto. Datos personales: los ve todo el equipo, nadie sin membresía.
create table public.despachos (
  id         bigint generated always as identity primary key,
  persona_id text references public.personas (id) on delete set null,
  archivo    text,
  hoja       text,
  lote       text,
  nombre     text,
  rut        text,
  telefono   text,
  comuna     text,
  producto   text,
  bultos     numeric,
  fecha      date,
  extra      jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint despachos_bultos_no_negativos check (bultos >= 0),
  constraint despachos_extra_objeto check (jsonb_typeof(extra) = 'object')
);
create index despachos_persona_id_idx on public.despachos (persona_id);

create trigger despachos_updated_at
  before update on public.despachos
  for each row execute function private.tocar_updated_at();

-- =====================================================================================
-- 6. Configuración del equipo (fila única) y actividad
-- =====================================================================================
create table public.config_equipo (
  id         boolean primary key default true,
  cfg        jsonb not null default '{}'::jsonb, -- radar_cfg
  formulas   jsonb not null default '{}'::jsonb, -- radar_form
  noticias   jsonb not null default '[]'::jsonb, -- radar_noti
  equipo     jsonb not null default '[]'::jsonb, -- radar_equipo: texto descriptivo, NO da acceso
  bench      jsonb not null default '{}'::jsonb, -- meta.bench (lo carga S17)
  version    integer not null default 1,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint config_equipo_fila_unica check (id)
);
create index config_equipo_updated_by_idx on public.config_equipo (updated_by);

-- Quién guardó la configuración por última vez: lo pone la base, no el cliente.
create or replace function private.firmar_config_equipo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new is distinct from old then
    new.updated_by := coalesce((select auth.uid()), new.updated_by);
  end if;
  return new;
end;
$$;
revoke execute on function private.firmar_config_equipo() from public, anon, authenticated;

-- Los triggers BEFORE corren en orden alfabético: primero la firma, después la versión.
create trigger config_equipo_firma
  before update on public.config_equipo
  for each row execute function private.firmar_config_equipo();
create trigger config_equipo_version
  before update on public.config_equipo
  for each row execute function private.tocar_version();

insert into public.config_equipo (id, updated_by) values (true, null);

-- Reemplaza a radar_uso: mide a una persona, no a un navegador (S20). Sin datos personales.
create table public.actividad (
  id      bigint generated always as identity primary key,
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  tipo    text not null,
  detalle jsonb not null default '{}'::jsonb,
  creado  timestamptz not null default now(),
  constraint actividad_detalle_objeto check (jsonb_typeof(detalle) = 'object')
);
create index actividad_user_id_creado_idx on public.actividad (user_id, creado);

-- =====================================================================================
-- 7. RLS activa en todas las tablas
-- =====================================================================================
alter table public.miembros          enable row level security;
alter table public.personas          enable row level security;
alter table public.cuentas           enable row level security;
alter table public.contactos         enable row level security;
alter table public.campanas          enable row level security;
alter table public.campana_creadores enable row level security;
alter table public.piezas            enable row level security;
alter table public.propuestas        enable row level security;
alter table public.ediciones         enable row level security;
alter table public.despachos         enable row level security;
alter table public.config_equipo     enable row level security;
alter table public.actividad         enable row level security;

-- =====================================================================================
-- 8. GRANT: anon nada; authenticated lo justo; service_role para el importador
-- =====================================================================================
revoke all on table
  public.miembros, public.personas, public.cuentas, public.contactos, public.campanas,
  public.campana_creadores, public.piezas, public.propuestas, public.ediciones,
  public.despachos, public.config_equipo, public.actividad
from anon, authenticated, service_role;

grant select, insert, update, delete on table
  public.miembros, public.personas, public.cuentas, public.contactos, public.campanas,
  public.campana_creadores, public.piezas, public.propuestas, public.ediciones,
  public.despachos, public.config_equipo, public.actividad
to service_role;

-- Tablas de trabajo: CRUD completo (RLS decide quién).
grant select, insert, update, delete on table
  public.contactos, public.campanas, public.campana_creadores, public.piezas, public.despachos
to authenticated;

-- personas y cuentas las escribe el importador. El equipo da de alta manuales, borra sus
-- manuales y edita solo sus columnas propias; el resto de los cambios va por `ediciones`.
grant select, insert, delete on table public.personas, public.cuentas to authenticated;
grant update (personalidad, foto) on table public.personas to authenticated;
grant update (audiencia_manual) on table public.cuentas to authenticated;

-- propuestas: el dueño no se puede reasignar.
grant select, insert, delete on table public.propuestas to authenticated;
grant update (nombre, estado, brief, seleccion) on table public.propuestas to authenticated;

-- ediciones: historial, sin UPDATE.
grant select, insert, delete on table public.ediciones to authenticated;

-- config_equipo: fila única, sin INSERT ni DELETE; la firma y la versión las pone la base.
grant select on table public.config_equipo to authenticated;
grant update (cfg, formulas, noticias, equipo, bench) on table public.config_equipo to authenticated;

-- actividad: se agrega y la lee el admin.
grant select, insert on table public.actividad to authenticated;

-- miembros: user_id lo maneja la base (ver la migración del login), nunca el cliente.
grant select, delete on table public.miembros to authenticated;
grant insert (email, rol, nombre), update (email, rol, nombre) on table public.miembros to authenticated;

-- =====================================================================================
-- 9. Políticas
-- =====================================================================================
-- Los helpers van envueltos en (select …) para que Postgres los evalúe una vez por consulta.

-- miembros: cada uno ve su fila; el admin ve y gestiona todas.
create policy "miembros: cada uno ve la suya y el admin todas"
  on public.miembros for select to authenticated
  using (user_id = (select auth.uid()) or (select private.rol_actual()) = 'admin');
create policy "miembros: solo admin agrega"
  on public.miembros for insert to authenticated
  with check ((select private.rol_actual()) = 'admin');
create policy "miembros: solo admin edita"
  on public.miembros for update to authenticated
  using ((select private.rol_actual()) = 'admin')
  with check ((select private.rol_actual()) = 'admin');
create policy "miembros: solo admin borra"
  on public.miembros for delete to authenticated
  using ((select private.rol_actual()) = 'admin');

-- personas
create policy "personas: miembros leen"
  on public.personas for select to authenticated
  using ((select private.es_miembro()));
create policy "personas: miembros dan de alta manuales"
  on public.personas for insert to authenticated
  with check ((select private.es_miembro()) and origen = 'manual');
create policy "personas: miembros editan sus columnas"
  on public.personas for update to authenticated
  using ((select private.es_miembro()))
  with check ((select private.es_miembro()));
create policy "personas: miembros borran manuales"
  on public.personas for delete to authenticated
  using ((select private.es_miembro()) and origen = 'manual');

-- cuentas
create policy "cuentas: miembros leen"
  on public.cuentas for select to authenticated
  using ((select private.es_miembro()));
create policy "cuentas: miembros agregan a personas manuales"
  on public.cuentas for insert to authenticated
  with check (
    (select private.es_miembro())
    and exists (select 1 from public.personas p where p.id = cuentas.persona_id and p.origen = 'manual')
  );
create policy "cuentas: miembros editan la audiencia manual"
  on public.cuentas for update to authenticated
  using ((select private.es_miembro()))
  with check ((select private.es_miembro()));
create policy "cuentas: miembros borran las de personas manuales"
  on public.cuentas for delete to authenticated
  using (
    (select private.es_miembro())
    and exists (select 1 from public.personas p where p.id = cuentas.persona_id and p.origen = 'manual')
  );

-- Tablas de trabajo con CRUD completo para miembros.
create policy "contactos: miembros leen"
  on public.contactos for select to authenticated using ((select private.es_miembro()));
create policy "contactos: miembros agregan"
  on public.contactos for insert to authenticated with check ((select private.es_miembro()));
create policy "contactos: miembros editan"
  on public.contactos for update to authenticated
  using ((select private.es_miembro())) with check ((select private.es_miembro()));
create policy "contactos: miembros borran"
  on public.contactos for delete to authenticated using ((select private.es_miembro()));

create policy "campanas: miembros leen"
  on public.campanas for select to authenticated using ((select private.es_miembro()));
create policy "campanas: miembros agregan"
  on public.campanas for insert to authenticated with check ((select private.es_miembro()));
create policy "campanas: miembros editan"
  on public.campanas for update to authenticated
  using ((select private.es_miembro())) with check ((select private.es_miembro()));
create policy "campanas: miembros borran"
  on public.campanas for delete to authenticated using ((select private.es_miembro()));

create policy "campana_creadores: miembros leen"
  on public.campana_creadores for select to authenticated using ((select private.es_miembro()));
create policy "campana_creadores: miembros agregan"
  on public.campana_creadores for insert to authenticated with check ((select private.es_miembro()));
create policy "campana_creadores: miembros editan"
  on public.campana_creadores for update to authenticated
  using ((select private.es_miembro())) with check ((select private.es_miembro()));
create policy "campana_creadores: miembros borran"
  on public.campana_creadores for delete to authenticated using ((select private.es_miembro()));

create policy "piezas: miembros leen"
  on public.piezas for select to authenticated using ((select private.es_miembro()));
create policy "piezas: miembros agregan"
  on public.piezas for insert to authenticated with check ((select private.es_miembro()));
create policy "piezas: miembros editan"
  on public.piezas for update to authenticated
  using ((select private.es_miembro())) with check ((select private.es_miembro()));
create policy "piezas: miembros borran"
  on public.piezas for delete to authenticated using ((select private.es_miembro()));

create policy "despachos: miembros leen"
  on public.despachos for select to authenticated using ((select private.es_miembro()));
create policy "despachos: miembros agregan"
  on public.despachos for insert to authenticated with check ((select private.es_miembro()));
create policy "despachos: miembros editan"
  on public.despachos for update to authenticated
  using ((select private.es_miembro())) with check ((select private.es_miembro()));
create policy "despachos: miembros borran"
  on public.despachos for delete to authenticated using ((select private.es_miembro()));

-- propuestas: las ve y edita todo el equipo; al crearla, el dueño es quien la crea.
create policy "propuestas: miembros leen"
  on public.propuestas for select to authenticated using ((select private.es_miembro()));
create policy "propuestas: miembros crean a su nombre"
  on public.propuestas for insert to authenticated
  with check ((select private.es_miembro()) and owner = (select auth.uid()));
create policy "propuestas: miembros editan"
  on public.propuestas for update to authenticated
  using ((select private.es_miembro())) with check ((select private.es_miembro()));
create policy "propuestas: miembros borran"
  on public.propuestas for delete to authenticated using ((select private.es_miembro()));

-- ediciones: cada edición queda firmada por quien la hizo; solo el admin limpia el historial.
create policy "ediciones: miembros leen"
  on public.ediciones for select to authenticated using ((select private.es_miembro()));
create policy "ediciones: miembros agregan a su nombre"
  on public.ediciones for insert to authenticated
  with check ((select private.es_miembro()) and autor = (select auth.uid()));
create policy "ediciones: solo admin borra"
  on public.ediciones for delete to authenticated
  using ((select private.rol_actual()) = 'admin');

-- config_equipo: la leen todos los miembros; la cambia solo un admin.
create policy "config_equipo: miembros leen"
  on public.config_equipo for select to authenticated using ((select private.es_miembro()));
create policy "config_equipo: solo admin edita"
  on public.config_equipo for update to authenticated
  using ((select private.rol_actual()) = 'admin')
  with check ((select private.rol_actual()) = 'admin');

-- actividad: cada uno registra solo lo suyo; solo el admin la lee.
create policy "actividad: cada miembro registra lo suyo"
  on public.actividad for insert to authenticated
  with check ((select private.es_miembro()) and user_id = (select auth.uid()));
create policy "actividad: solo admin lee"
  on public.actividad for select to authenticated
  using ((select private.rol_actual()) = 'admin');
