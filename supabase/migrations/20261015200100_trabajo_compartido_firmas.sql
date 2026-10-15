-- S19 · Trabajo compartido: cada guardado queda con su autor y su fecha.
--
-- El equipo quiere saber qué hizo cada persona. La fecha ya estaba (`updated_at`, `creado`); faltaba el
-- autor en lo que no lo tenía:
--   * propuestas → `updated_by` (quién guardó por última vez; `owner` sigue siendo quien la creó).
--   * campanas, personas (altas manuales y personalidad) y cuentas (audiencia manual) → `created_by` y
--     `updated_by`.
--   * ediciones ya tenía `autor` (la política exige que sea quien guarda) y `creado`; ahora la fecha la pone
--     la base, no el cliente.
--
-- La firma la pone siempre un trigger con auth.uid(): el cliente no puede guardar a nombre de otro ni
-- cambiar quién creó algo. Lo que escribe el importador (service_role, sin auth.uid()) queda sin autor.
-- Como `tocar_version` y `tocar_updated_at`, solo firma cuando la fila cambió de verdad.
-- Los triggers BEFORE corren en orden alfabético: `<tabla>_firma` va antes de `_updated_at` y `_version`.

-- =====================================================================================
-- 1. Columnas e índices
-- =====================================================================================
alter table public.propuestas
  add column updated_by uuid references auth.users (id) on delete set null;

alter table public.campanas
  add column created_by uuid references auth.users (id) on delete set null,
  add column updated_by uuid references auth.users (id) on delete set null;

alter table public.personas
  add column created_by uuid references auth.users (id) on delete set null,
  add column updated_by uuid references auth.users (id) on delete set null;

alter table public.cuentas
  add column created_by uuid references auth.users (id) on delete set null,
  add column updated_by uuid references auth.users (id) on delete set null;

comment on column public.propuestas.updated_by is 'Quién la guardó por última vez (lo pone la base).';
comment on column public.campanas.created_by is 'Quién la creó en el Radar (lo pone la base; null = importador).';
comment on column public.campanas.updated_by is 'Quién la guardó por última vez (lo pone la base).';
comment on column public.personas.created_by is 'Quién la dio de alta a mano (lo pone la base; null = importador).';
comment on column public.personas.updated_by is 'Quién la cambió por última vez (lo pone la base).';
comment on column public.cuentas.created_by is 'Quién la dio de alta a mano (lo pone la base; null = importador).';
comment on column public.cuentas.updated_by is 'Quién la cambió por última vez (lo pone la base).';

-- "Seguir donde quedé" busca lo último que guardó cada persona.
create index propuestas_updated_by_idx on public.propuestas (updated_by, updated_at desc);
create index campanas_updated_by_idx on public.campanas (updated_by, updated_at desc);
create index campanas_created_by_idx on public.campanas (created_by);
create index personas_created_by_idx on public.personas (created_by);
create index personas_updated_by_idx on public.personas (updated_by);
create index cuentas_created_by_idx on public.cuentas (created_by);
create index cuentas_updated_by_idx on public.cuentas (updated_by);

-- =====================================================================================
-- 2. La firma
-- =====================================================================================
-- Una sola función para las cuatro tablas: jsonb_populate_record solo toca las columnas que la tabla
-- tiene (propuestas no tiene created_by: ahí `owner` ya cumple ese papel).
create or replace function private.firmar_cambio()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  quien uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    return jsonb_populate_record(new, jsonb_build_object('created_by', quien, 'updated_by', quien));
  end if;
  if new is not distinct from old then
    return new;
  end if;
  return jsonb_populate_record(new, jsonb_build_object(
    'created_by', to_jsonb(old) -> 'created_by',
    'updated_by', quien
  ));
end;
$$;

-- Las ediciones son el historial: la fecha de cada una la pone la base. El autor ya lo exige la política de
-- INSERT de S16 (autor = auth.uid(): firmar como otro se rechaza); acá solo se completa si vino vacío.
create or replace function private.firmar_edicion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.autor := coalesce(new.autor, (select auth.uid()));
  new.creado := now();
  return new;
end;
$$;

revoke execute on function private.firmar_cambio() from public, anon, authenticated;
revoke execute on function private.firmar_edicion() from public, anon, authenticated;

create trigger propuestas_firma
  before insert or update on public.propuestas
  for each row execute function private.firmar_cambio();
create trigger campanas_firma
  before insert or update on public.campanas
  for each row execute function private.firmar_cambio();
create trigger personas_firma
  before insert or update on public.personas
  for each row execute function private.firmar_cambio();
create trigger cuentas_firma
  before insert or update on public.cuentas
  for each row execute function private.firmar_cambio();
create trigger ediciones_firma
  before insert on public.ediciones
  for each row execute function private.firmar_edicion();
