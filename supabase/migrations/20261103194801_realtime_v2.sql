-- S47 · Cambios en vivo: Supabase Realtime ("Postgres Changes") en el trabajo compartido de las campañas y las
-- propuestas (docs/PRD-v2-1-opcion-b.md, fila 10). La versión B del Radar se suscribe a estas cuatro tablas y lo
-- que cambia otro miembro aparece sin recargar (src/datos/vivo.js).
--
--   1. La publicación `supabase_realtime` (la que lee Realtime) suma campanas, campana_creadores, campana_pasos y
--      propuestas. Supabase la crea vacía en cada proyecto; si no existiera, se crea acá.
--   2. La RLS sigue mandando: Realtime revisa la política de SELECT de cada tabla con el JWT de quien escucha, así
--      que cada miembro recibe solo las filas que ya puede leer (y quien no es miembro, nada).
--   3. Sin `replica identity full`, a propósito: con la identidad por defecto un DELETE trae solo la clave
--      primaria, que es todo lo que la app necesita para sacar la fila. Realtime no puede aplicar la RLS a los
--      DELETE, así que con `full` mandaría la fila borrada entera a cualquiera que escuche.
--   4. campana_creadores y campana_pasos no decían quién las cambió: suman `updated_by`, firmado por la base con
--      la misma `private.firmar_cambio()` de S19 (el cliente no puede escribir a nombre de otro). Con eso la app
--      distingue lo propio (que ya se ve) de lo ajeno (que se avisa).

-- =====================================================================================
-- 1. Quién cambió cada participación y cada paso
-- =====================================================================================
alter table public.campana_creadores
  add column updated_by uuid references auth.users (id) on delete set null;
alter table public.campana_pasos
  add column updated_by uuid references auth.users (id) on delete set null;

comment on column public.campana_creadores.updated_by is 'Quién la cambió por última vez (lo pone la base; S47).';
comment on column public.campana_pasos.updated_by is 'Quién lo cambió por última vez (lo pone la base; S47).';

-- Las FK llevan índice (regla de 01_estructura).
create index campana_creadores_updated_by_idx on public.campana_creadores (updated_by);
create index campana_pasos_updated_by_idx on public.campana_pasos (updated_by);

-- firmar_cambio solo toca las columnas que la tabla tiene (aquí, updated_by). Los BEFORE corren en orden
-- alfabético: `campana_creadores_firma` va antes de `_updated_at`; en campana_pasos, `_autor` antes de `_firma`
-- (la de "hecho") y de `_updated_at`.
create trigger campana_creadores_firma
  before insert or update on public.campana_creadores
  for each row execute function private.firmar_cambio();
create trigger campana_pasos_autor
  before insert or update on public.campana_pasos
  for each row execute function private.firmar_cambio();

-- =====================================================================================
-- 2. La publicación de Realtime
-- =====================================================================================
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['campanas', 'campana_creadores', 'campana_pasos', 'propuestas'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
