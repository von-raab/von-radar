-- S42 · Filtros guardados por usuario (docs/PRD-v2-1-opcion-b.md §2 fila 5).
--
-- En la búsqueda de Creadores (versión B) cada miembro guarda la combinación de filtros que usa seguido
-- ("Micro de Providencia en TikTok") con un nombre, y la vuelve a aplicar con un clic. Son de cada uno:
-- nadie ve, edita ni borra los filtros de otro, ni siquiera un admin. `filtros` es el objeto que arma
-- src/calculo/filtros.js (texto, redes, tramos, comuna, contenido, orden y rango de seguidores); la base
-- solo exige que sea un objeto y que no sea enorme.
--
-- El dueño lo pone la base (default auth.uid()) y la RLS exige que sea quien escribe: no se puede guardar
-- a nombre de otro ni pasarle un filtro a otro. Solo `nombre` y `filtros` se pueden escribir.

-- =====================================================================================
-- 1. La tabla
-- =====================================================================================
create table public.filtros_guardados (
  id          bigint generated always as identity primary key,
  owner       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre      text not null,
  filtros     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint filtros_guardados_nombre_no_vacio check (length(btrim(nombre)) > 0),
  constraint filtros_guardados_nombre_largo check (length(nombre) <= 80),
  constraint filtros_guardados_filtros_objeto check (jsonb_typeof(filtros) = 'object'),
  constraint filtros_guardados_filtros_tamano check (octet_length(filtros::text) <= 8192),
  -- un nombre por persona
  constraint filtros_guardados_owner_nombre_key unique (owner, nombre)
);
comment on table public.filtros_guardados is
  'Filtros de la búsqueda de Creadores guardados por cada miembro (S42). Cada uno ve solo los suyos.';
comment on column public.filtros_guardados.owner is 'Dueño (lo pone la base con auth.uid()).';
comment on column public.filtros_guardados.filtros is
  'Los filtros serializados por src/calculo/filtros.js: q, red[], tramo[], comuna, nicho, orden, segDesde, segHasta.';

-- La RLS y la lectura "mis filtros" van por owner (también es la FK).
create index filtros_guardados_owner_idx on public.filtros_guardados (owner);

create trigger filtros_guardados_updated_at
  before update on public.filtros_guardados
  for each row execute function private.tocar_updated_at();

-- =====================================================================================
-- 2. RLS y GRANT: anon nada; cada miembro solo lo suyo; el importador (service_role) todo
-- =====================================================================================
alter table public.filtros_guardados enable row level security;

revoke all on table public.filtros_guardados from anon, authenticated, service_role;
grant select, insert, update, delete on table public.filtros_guardados to service_role;
grant select, delete on table public.filtros_guardados to authenticated;
grant insert (nombre, filtros) on table public.filtros_guardados to authenticated;
grant update (nombre, filtros) on table public.filtros_guardados to authenticated;

create policy "filtros_guardados: cada miembro lee los suyos"
  on public.filtros_guardados for select to authenticated
  using (owner = (select auth.uid()) and (select private.es_miembro()));
create policy "filtros_guardados: cada miembro crea los suyos"
  on public.filtros_guardados for insert to authenticated
  with check (owner = (select auth.uid()) and (select private.es_miembro()));
create policy "filtros_guardados: cada miembro edita los suyos"
  on public.filtros_guardados for update to authenticated
  using (owner = (select auth.uid()) and (select private.es_miembro()))
  with check (owner = (select auth.uid()) and (select private.es_miembro()));
create policy "filtros_guardados: cada miembro borra los suyos"
  on public.filtros_guardados for delete to authenticated
  using (owner = (select auth.uid()) and (select private.es_miembro()));
