-- S48 · errores_cliente: el registro de errores de la app (PRD v2.1, fila 11 y §4).
--
-- El navegador de cada miembro manda en lote los errores que no se atraparon (window.onerror y
-- unhandledrejection), ya limpios (src/calculo/errores.js): mensaje recortado y sin correos, RUT, números
-- largos ni parámetros de URL; el archivo solo con su ruta. Nunca textos de la pantalla ni datos de creadores.
-- La pestaña Eficiencia (solo admin, solo en B) los muestra agrupados por mensaje.
--
-- Quién hace qué:
--   anon                    → nada (sin GRANT).
--   autenticado sin miembro → no inserta ni lee.
--   equipo y admin          → insertan a su nombre (user_id = auth.uid(), lo pone la base; creado también).
--   admin                   → lee todo.
--   nadie desde el navegador → edita ni borra (sin GRANT de UPDATE/DELETE).
-- Anti-spam: el cliente manda como máximo 20 distintos por sesión; además la base corta en 100 por persona y hora.

create table public.errores_cliente (
  id        bigint generated always as identity primary key,
  user_id   uuid default auth.uid() references auth.users (id) on delete set null,
  creado    timestamptz not null default now(),
  mensaje   text not null,
  archivo   text,
  linea     integer,
  vista     text,
  version   text,
  navegador text,
  constraint errores_cliente_mensaje_largo check (char_length(mensaje) between 1 and 500),
  constraint errores_cliente_archivo_largo check (char_length(archivo) <= 200),
  constraint errores_cliente_linea_valida check (linea between 0 and 10000000),
  constraint errores_cliente_vista_valida check (vista ~ '^[a-z][a-z-]{0,29}$'),
  constraint errores_cliente_version_valida check (version ~ '^[A-Za-z0-9_.-]{1,20}$'),
  constraint errores_cliente_navegador_largo check (char_length(navegador) <= 200)
);
comment on table public.errores_cliente is
  'S48: errores de la app que manda el navegador, ya limpios (sin datos personales). Inserta cualquier miembro a su nombre; lee solo un admin.';

-- Eficiencia lee los últimos 7 días; el tope de la base cuenta los de una persona en la última hora.
create index errores_cliente_creado_idx on public.errores_cliente (creado desc);
create index errores_cliente_user_id_creado_idx on public.errores_cliente (user_id, creado);

alter table public.errores_cliente enable row level security;

-- GRANT: anon nada; authenticated lee (la política decide quién) e inserta solo las columnas del error (id,
-- user_id y creado los pone la base); service_role todo.
revoke all on table public.errores_cliente from anon, authenticated, service_role;
grant select, insert, update, delete on table public.errores_cliente to service_role;
grant select on table public.errores_cliente to authenticated;
grant insert (mensaje, archivo, linea, vista, version, navegador) on table public.errores_cliente to authenticated;

create policy "errores_cliente: cada miembro registra los suyos"
  on public.errores_cliente for insert to authenticated
  with check ((select private.es_miembro()) and user_id = (select auth.uid()));

create policy "errores_cliente: solo admin lee"
  on public.errores_cliente for select to authenticated
  using ((select private.rol_actual()) = 'admin');

-- El tope de la base: más de 100 errores de una persona en la última hora es un bucle o un abuso, no información.
-- security definer porque quien inserta (equipo) no puede leer la tabla; search_path vacío.
create or replace function private.errores_cliente_tope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select count(*) from public.errores_cliente e
    where e.user_id = new.user_id and e.creado > now() - interval '1 hour'
  ) >= 100 then
    raise exception 'Demasiados errores registrados en la última hora' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function private.errores_cliente_tope() from public, anon, authenticated;

create trigger errores_cliente_tope
  before insert on public.errores_cliente
  for each row execute function private.errores_cliente_tope();
