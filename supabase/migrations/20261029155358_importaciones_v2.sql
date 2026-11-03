-- S33 · importaciones: la bitácora de cada corrida del importador (y, en la fase 4, de cada scraping).
--
-- El administrador quiere ver cuánto se ha cargado o scrapeado y con qué recursos (PRD v2 §3 fila 8). Cada
-- corrida del importador (`npm run importar`, también `--fuente lefty-fotos`) deja una fila con su fuente,
-- cuándo empezó y terminó, cuántas filas procesó, cuántas cuentas tocó, si terminó bien y un detalle en
-- jsonb con SOLO conteos (nunca filas ni datos de personas). La pestaña Eficiencia (solo admin, solo en B)
-- la lee.
--
-- Quién escribe: únicamente el importador, con la clave secreta (service_role). Desde el navegador no se
-- escribe nunca: `authenticated` recibe solo SELECT, y la política lo deja solo para un admin
-- (private.rol_actual(), como `actividad`). Un `--dry-run` no deja fila: no escribe nada.
-- Las reglas de la migración base (RLS activa, GRANT explícitos, helpers en (select …)) siguen acá.

create table public.importaciones (
  id      bigint generated always as identity primary key,
  fuente  text not null,                                 -- 'json', 'lefty-fotos', y en la fase 4 'apify'
  inicio  timestamptz not null,                          -- cuándo empezó la corrida (reloj de quien la corre)
  fin     timestamptz not null,                          -- cuándo terminó; la duración es fin - inicio
  filas   integer not null default 0,                    -- filas procesadas (del archivo o del scraping)
  cuentas integer not null default 0,                    -- cuentas de redes tocadas por la corrida
  ok      boolean not null,                              -- si terminó bien (verificación cuadra / sin fallidas)
  detalle jsonb not null default '{}'::jsonb,            -- conteos por tabla, avisos, choques; sin filas
  constraint importaciones_fuente_valida check (fuente ~ '^[a-z0-9-]{1,40}$'),
  constraint importaciones_fin_despues_de_inicio check (fin >= inicio),
  constraint importaciones_filas_no_negativas check (filas >= 0 and cuentas >= 0),
  constraint importaciones_detalle_objeto check (jsonb_typeof(detalle) = 'object')
);
comment on table public.importaciones is
  'S33: una fila por corrida del importador (o scraping). La escribe solo el importador con la clave secreta; la lee solo un admin. Solo conteos.';

-- Eficiencia lista las cargas de un período, de la más reciente a la más vieja.
create index importaciones_inicio_idx on public.importaciones (inicio desc);

alter table public.importaciones enable row level security;

-- GRANT: anon nada; authenticated solo lee (la política decide quién); service_role (el importador) todo.
revoke all on table public.importaciones from anon, authenticated, service_role;
grant select, insert, update, delete on table public.importaciones to service_role;
grant select on table public.importaciones to authenticated;

-- Solo el admin la lee. Sin política de INSERT/UPDATE/DELETE: desde el navegador no se escribe.
create policy "importaciones: solo admin lee"
  on public.importaciones for select to authenticated
  using ((select private.rol_actual()) = 'admin');
