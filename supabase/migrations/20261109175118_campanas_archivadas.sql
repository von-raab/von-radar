-- S68 · Archivar campañas (decisión P5 del PRD v4: se editan y se archivan, nunca se borran desde la UI).
--
-- `campanas.archivada_en`: null = a la vista; con fecha = archivada. Una archivada no sale en el Home, las
-- alertas, el calendario, Clientes ni el buscador; la lista de Campañas la muestra con el filtro "Archivadas".
-- La fecha la pone la base, como `updated_at` o la marca de `campana_pasos`: el cliente manda cualquier valor
-- (no null) para archivar y null para desarchivar. Archivar es un UPDATE como cualquier edición: la RLS de
-- siempre ("campanas: miembros editan"), sube `version` y lo firma `firmar_cambio`. El importador no manda esta
-- columna, así que no la toca.

alter table public.campanas add column archivada_en timestamptz;

comment on column public.campanas.archivada_en is
  'Cuándo se archivó (S68; lo pone la base). null = no archivada. Nunca se borra una campaña desde la UI.';

create or replace function private.firmar_archivada()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.archivada_en is null then
    return new;                                              -- a la vista (o desarchivada)
  elsif tg_op = 'INSERT' or old.archivada_en is null then
    new.archivada_en := now();                               -- recién archivada: la hora de la base
  else
    new.archivada_en := old.archivada_en;                    -- ya estaba archivada: la fecha no cambia
  end if;
  return new;
end;
$$;
revoke execute on function private.firmar_archivada() from public, anon, authenticated;

-- Los triggers BEFORE corren en orden alfabético: `campanas_archivada` va antes que `_firma` y `_version`.
create trigger campanas_archivada
  before insert or update on public.campanas
  for each row execute function private.firmar_archivada();
