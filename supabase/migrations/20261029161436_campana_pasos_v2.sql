-- S32 · Los pasos "a mano" de cada campaña, con su fecha (docs/PRD-v2-opcion-b.md §3 fila 7 y §6).
--
-- El equipo quiere enterarse de lo manual que quedó sin hacer sin revisar campaña por campaña:
-- "si pasa el día y no lo hice, que salga una alerta". Cada paso manual del flujo de una campaña
-- (dejarla bajo seguimiento, despachar los productos…) queda acá con su fecha límite (`vence`) y, cuando
-- alguien lo marca, con quién y cuándo (`hecho_por`, `hecho_at`). Un paso vencido y sin marcar es una
-- alerta (src/calculo/alertas.js). Los pasos los crea S38 al poner en marcha la campaña
-- (`crearPasos` de src/datos/trabajo.js); S32 solo los lee y los marca.
--
-- Como el resto del trabajo del equipo: la leen y la escriben todos los miembros (misma RLS que
-- campana_creadores), y la firma la pone la base. El cliente marca el paso mandando cualquier `hecho_at`
-- (o lo desmarca con null): el trigger lo deja en now() y pone `hecho_por` = auth.uid(). Nadie puede
-- marcar a nombre de otro ni cambiar quién lo hizo.

-- =====================================================================================
-- 1. La tabla
-- =====================================================================================
create table public.campana_pasos (
  id          bigint generated always as identity primary key,
  campana_id  text not null references public.campanas (id) on delete cascade,
  paso        text not null,                                              -- qué hay que hacer, en una línea
  responsable uuid references auth.users (id) on delete set null,         -- a quién le toca (opcional)
  vence       date,                                                       -- fecha límite; sin fecha no vence
  hecho_at    timestamptz,                                                -- cuándo se marcó (lo pone la base)
  hecho_por   uuid references auth.users (id) on delete set null,         -- quién lo marcó (lo pone la base)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint campana_pasos_paso_no_vacio check (length(btrim(paso)) > 0),
  constraint campana_pasos_hecho_coherente check (hecho_at is not null or hecho_por is null)
);
comment on table public.campana_pasos is
  'Pasos manuales de cada campaña con su fecha límite (S32). Vencido y sin hecho_at = alerta.';
comment on column public.campana_pasos.hecho_at is 'Cuándo se marcó como hecho (lo pone la base; null = pendiente).';
comment on column public.campana_pasos.hecho_por is 'Quién lo marcó (lo pone la base).';

-- Las alertas leen los pasos de cada campaña; las FK llevan índice (regla de 01_estructura).
create index campana_pasos_campana_id_idx on public.campana_pasos (campana_id);
create index campana_pasos_responsable_idx on public.campana_pasos (responsable);
create index campana_pasos_hecho_por_idx on public.campana_pasos (hecho_por);
-- Lo que vence y no se hizo: es lo que se pregunta cada vez que se abre el Home.
create index campana_pasos_pendientes_idx on public.campana_pasos (vence) where hecho_at is null;

-- =====================================================================================
-- 2. La firma de "hecho": fecha y autor los pone la base
-- =====================================================================================
create or replace function private.firmar_paso_hecho()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.hecho_at is null then
    new.hecho_por := null;                                   -- desmarcado: queda pendiente, sin autor
  elsif tg_op = 'INSERT' or old.hecho_at is null then
    new.hecho_at := now();                                   -- recién marcado: ahora y por quien lo marca
    new.hecho_por := (select auth.uid());
  else
    new.hecho_at := old.hecho_at;                            -- ya estaba hecho: la marca no se cambia
    new.hecho_por := old.hecho_por;
  end if;
  return new;
end;
$$;
revoke execute on function private.firmar_paso_hecho() from public, anon, authenticated;

-- Los triggers BEFORE corren en orden alfabético: la firma va antes que updated_at.
create trigger campana_pasos_firma
  before insert or update on public.campana_pasos
  for each row execute function private.firmar_paso_hecho();
create trigger campana_pasos_updated_at
  before update on public.campana_pasos
  for each row execute function private.tocar_updated_at();

-- =====================================================================================
-- 3. RLS y GRANT: como campana_creadores (anon nada; miembros leen y escriben; el importador todo)
-- =====================================================================================
alter table public.campana_pasos enable row level security;

revoke all on table public.campana_pasos from anon, authenticated, service_role;
grant select, insert, update, delete on table public.campana_pasos to service_role;
grant select, insert, update, delete on table public.campana_pasos to authenticated;

create policy "campana_pasos: miembros leen"
  on public.campana_pasos for select to authenticated using ((select private.es_miembro()));
create policy "campana_pasos: miembros agregan"
  on public.campana_pasos for insert to authenticated with check ((select private.es_miembro()));
create policy "campana_pasos: miembros editan"
  on public.campana_pasos for update to authenticated
  using ((select private.es_miembro())) with check ((select private.es_miembro()));
create policy "campana_pasos: miembros borran"
  on public.campana_pasos for delete to authenticated using ((select private.es_miembro()));
