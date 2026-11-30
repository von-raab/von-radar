-- S91 · Favoritos (docs/PRD-v5-trabajo-diario.md, decisión U6; docs/historia/slices/S91-favoritos-y-recientes.md).
--
-- La estrella de un creador, una campaña o una propuesta: queda arriba en la barra de B y primero en ⌘K. Es de cada
-- persona y la sigue entre aparatos (los recientes, en cambio, son del aparato y no tocan la base).
--
--   * `favoritos`: el dueño (lo pone la base, auth.uid()), `tipo` (persona | campana | propuesta), `ref` (el id de la
--     ficha como texto) y `orden`; clave primaria (owner, tipo, ref). Sin FK a la ficha (son tres tablas): una ficha
--     borrada o que ya no se ve simplemente no se muestra, y private.limpiar_favoritos() borra los huérfanos cada
--     domingo (pg_cron `limpiar-favoritos`). La cuenta se lleva los suyos (on delete cascade).
--   * Quién ve qué: como filtros_guardados (S42), cada uno solo los suyos; ni un admin ve los de otro. Una política por
--     comando, todas `to authenticated`.
--   * El cliente escribe tipo, ref y orden al crear, y solo el orden al editar.
--   * Tope: 50 por persona (VR013; VR012 ya es el de recordatorios, S89). Un trigger con el rol de quien escribe (cuenta
--     solo lo que su RLS le deja ver, que son los suyos) y un candado por persona.
--   * Sin Realtime (son de una sola persona y solo cambian desde su Radar), sin Historial y sin security definer.
--
-- Lo existente no cambia: nadie tiene favoritos hasta que marca uno en el Radar.

-- =====================================================================================
-- 1. La tabla
-- =====================================================================================
create table public.favoritos (
  owner      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo       text not null,
  ref        text not null,
  orden      integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (owner, tipo, ref),
  constraint favoritos_tipo_valido check (tipo in ('persona', 'campana', 'propuesta')),
  constraint favoritos_ref_valida check (length(ref) between 1 and 200)
);
comment on table public.favoritos is
  'S91: la estrella de cada persona sobre un creador, una campaña o una propuesta. Cada uno ve solo los suyos.';
comment on column public.favoritos.owner is 'Dueño (lo pone la base con auth.uid()).';
comment on column public.favoritos.ref is 'El id de la ficha (personas.id, campanas.id o propuestas.id como texto). Sin FK.';
comment on column public.favoritos.orden is 'El orden en la barra (menor, antes).';
-- La clave primaria empieza por owner: sirve a la FK, a la RLS y a la carga ("los míos").

-- =====================================================================================
-- 2. El tope: 50 por persona
-- =====================================================================================
create or replace function private.tope_favoritos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('favoritos:' || new.owner::text, 0));
  if (select count(*) from public.favoritos f where f.owner = new.owner) >= 50 then
    raise exception 'demasiados favoritos' using errcode = 'VR013';
  end if;
  return new;
end;
$$;
comment on function private.tope_favoritos() is 'S91: no deja pasar de 50 favoritos por persona (VR013).';
revoke execute on function private.tope_favoritos() from public, anon, authenticated;

create trigger favoritos_tope
  before insert on public.favoritos
  for each row execute function private.tope_favoritos();

-- =====================================================================================
-- 3. RLS y GRANT: anon nada; cada miembro solo lo suyo; el importador (service_role) todo
-- =====================================================================================
alter table public.favoritos enable row level security;

revoke all on table public.favoritos from anon, authenticated, service_role;
grant select, insert, update, delete on table public.favoritos to service_role;
grant select, delete on table public.favoritos to authenticated;
grant insert (tipo, ref, orden) on table public.favoritos to authenticated;
grant update (orden) on table public.favoritos to authenticated;

create policy "favoritos: cada miembro lee los suyos"
  on public.favoritos for select to authenticated
  using (owner = (select auth.uid()) and (select private.es_miembro()));
create policy "favoritos: cada miembro marca los suyos"
  on public.favoritos for insert to authenticated
  with check (owner = (select auth.uid()) and (select private.es_miembro()));
create policy "favoritos: cada miembro ordena los suyos"
  on public.favoritos for update to authenticated
  using (owner = (select auth.uid()) and (select private.es_miembro()))
  with check (owner = (select auth.uid()) and (select private.es_miembro()));
create policy "favoritos: cada miembro quita los suyos"
  on public.favoritos for delete to authenticated
  using (owner = (select auth.uid()) and (select private.es_miembro()));

-- =====================================================================================
-- 4. La limpieza: los de fichas que ya no existen
-- =====================================================================================
create or replace function private.limpiar_favoritos()
returns integer
language sql
set search_path = ''
as $$
  with b as (
    delete from public.favoritos f
     where (f.tipo = 'persona' and not exists (select 1 from public.personas p where p.id = f.ref))
        or (f.tipo = 'campana' and not exists (select 1 from public.campanas c where c.id = f.ref))
        or (f.tipo = 'propuesta' and (f.ref !~ '^[0-9]{1,18}$'
            or not exists (select 1 from public.propuestas x where x.id::text = f.ref)))
    returning 1
  )
  select count(*)::integer from b;
$$;
comment on function private.limpiar_favoritos() is
  'S91: borra los favoritos de fichas que ya no existen. La corre pg_cron (limpiar-favoritos).';
revoke execute on function private.limpiar_favoritos() from public, anon, authenticated, service_role;

create extension if not exists pg_cron;
-- cron.schedule con nombre reemplaza el job si ya existe.
select cron.schedule('limpiar-favoritos', '30 4 * * 0', 'select private.limpiar_favoritos()');
