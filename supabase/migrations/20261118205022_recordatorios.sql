-- S89 · Recordatorios (docs/PRD-v5-trabajo-diario.md, decisión U5; docs/historia/slices/S89-recordatorios.md).
--
-- Un recordatorio personal sobre un creador, una campaña o una propuesta: "Recordarme mañana a las 9:00 · Escribirle
-- por el brief". Aparece en Mi día y en la ficha, y se ve cuántas veces se pospuso (para que nada quede escondido).
--
--   * `recordatorios`: el dueño (lo pone la base, auth.uid()), exactamente una ficha (persona_id, campana_id o
--     propuesta_id), el texto (opcional, hasta 280), cuándo aparece (`para`), cuántas veces se pospuso y cuándo se
--     marcó hecho. La ficha y la cuenta se llevan sus recordatorios (on delete cascade).
--   * Quién ve qué: como filtros_guardados (S42), cada uno solo los suyos; ni un admin ve los de otro. Crear exige
--     además ver la ficha: una campaña o propuesta, con la regla de S81 (un admin todas; el equipo, las suyas, las que
--     tiene a cargo y las importadas); un creador, cualquier miembro. Una política por comando, todas `to authenticated`.
--   * El cliente escribe al crear la ficha, el texto y `para`; al editar, texto, para, pospuesto y hecho_en. El dueño,
--     la ficha y las fechas de registro no se cambian.
--   * Tope: 200 sin hacer por persona (VR012). Un trigger con el rol de quien escribe (cuenta solo lo que su RLS le
--     deja ver, que son los suyos) y un candado por persona para que dos pestañas no pasen de 200 a la vez. VR011 ya
--     es "no está en la campaña" (S84) en el Radar (datos/trabajo.js traduce cada código a una frase).
--   * Sin Realtime (son de una sola persona y solo cambian desde su Radar) ni Historial (S85: no son de la ficha).
--   * Sin security definer.
--
-- Lo existente no cambia: nadie tiene recordatorios hasta que los crea en el Radar.

-- =====================================================================================
-- 1. La tabla
-- =====================================================================================
create table public.recordatorios (
  id           bigint generated always as identity primary key,
  owner        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  persona_id   text references public.personas (id) on delete cascade,
  campana_id   text references public.campanas (id) on delete cascade,
  propuesta_id bigint references public.propuestas (id) on delete cascade,
  texto        text,
  para         timestamptz not null,
  pospuesto    smallint not null default 0,
  hecho_en     timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint recordatorios_una_ficha check (num_nonnulls(persona_id, campana_id, propuesta_id) = 1),
  constraint recordatorios_texto_largo check (texto is null or length(texto) <= 280),
  constraint recordatorios_pospuesto_valido check (pospuesto >= 0)
);
comment on table public.recordatorios is
  'S89: recordatorios personales sobre un creador, una campaña o una propuesta. Cada uno ve solo los suyos.';
comment on column public.recordatorios.owner is 'Dueño (lo pone la base con auth.uid()).';
comment on column public.recordatorios.para is 'Cuándo aparece (en Mi día y en la ficha).';
comment on column public.recordatorios.pospuesto is 'Cuántas veces se pospuso (Mi día cuenta los pospuestos).';
comment on column public.recordatorios.hecho_en is 'Cuándo se marcó hecho (null: sin hacer).';

-- La carga y el tope leen "los míos sin hacer" (owner, hecho_en) por fecha; owner es además la FK. Las fichas, para
-- el on delete cascade (solo las filas que la tienen).
create index recordatorios_owner_hecho_para_idx on public.recordatorios (owner, hecho_en, para);
create index recordatorios_persona_id_idx on public.recordatorios (persona_id) where persona_id is not null;
create index recordatorios_campana_id_idx on public.recordatorios (campana_id) where campana_id is not null;
create index recordatorios_propuesta_id_idx on public.recordatorios (propuesta_id) where propuesta_id is not null;

create trigger recordatorios_updated_at
  before update on public.recordatorios
  for each row execute function private.tocar_updated_at();

-- =====================================================================================
-- 2. El tope: 200 sin hacer por persona
-- =====================================================================================
create or replace function private.tope_recordatorios()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- solo cuando suma uno sin hacer: crear uno, o volver a "sin hacer" uno hecho (Deshacer)
  if new.hecho_en is not null or (tg_op = 'UPDATE' and old.hecho_en is null) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('recordatorios:' || new.owner::text, 0));
  if (select count(*) from public.recordatorios r
       where r.owner = new.owner and r.hecho_en is null and r.id is distinct from new.id) >= 200 then
    raise exception 'demasiados recordatorios sin hacer' using errcode = 'VR012';
  end if;
  return new;
end;
$$;
comment on function private.tope_recordatorios() is
  'S89: no deja pasar de 200 recordatorios sin hacer por persona (VR012), al crear o al deshacer un hecho.';
revoke execute on function private.tope_recordatorios() from public, anon, authenticated;

create trigger recordatorios_tope
  before insert or update of hecho_en on public.recordatorios
  for each row execute function private.tope_recordatorios();

-- =====================================================================================
-- 3. RLS y GRANT: anon nada; cada miembro solo lo suyo; el importador (service_role) todo
-- =====================================================================================
alter table public.recordatorios enable row level security;

revoke all on table public.recordatorios from anon, authenticated, service_role;
grant select, insert, update, delete on table public.recordatorios to service_role;
grant select, delete on table public.recordatorios to authenticated;
grant insert (persona_id, campana_id, propuesta_id, texto, para) on table public.recordatorios to authenticated;
grant update (texto, para, pospuesto, hecho_en) on table public.recordatorios to authenticated;

create policy "recordatorios: cada miembro lee los suyos"
  on public.recordatorios for select to authenticated
  using (owner = (select auth.uid()) and (select private.es_miembro()));
create policy "recordatorios: cada miembro crea los suyos sobre lo que ve"
  on public.recordatorios for insert to authenticated
  with check (
    owner = (select auth.uid()) and (select private.es_miembro())
    and (persona_id is not null
         or (select private.rol_actual()) = 'admin'
         or campana_id in (select private.campanas_visibles())
         or propuesta_id in (select private.propuestas_visibles())));
create policy "recordatorios: cada miembro edita los suyos"
  on public.recordatorios for update to authenticated
  using (owner = (select auth.uid()) and (select private.es_miembro()))
  with check (owner = (select auth.uid()) and (select private.es_miembro()));
create policy "recordatorios: cada miembro borra los suyos"
  on public.recordatorios for delete to authenticated
  using (owner = (select auth.uid()) and (select private.es_miembro()));
