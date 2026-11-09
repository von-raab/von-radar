-- S64 · H-seg 10: siempre queda al menos un admin, también en la base.
--
-- La regla vivía solo en la Edge Function admin-usuarios (contarAdmins antes de bajar o borrar). Un admin que
-- escribe directo en miembros por la Data API, o dos admins que se bajan uno al otro al mismo tiempo, podían dejar
-- el Radar sin nadie que administre usuarios. Ahora un trigger BEFORE UPDATE OR DELETE falla con SQLSTATE VR001 si
-- la fila era admin, deja de serlo (o se borra) y no queda otro admin.
--   * Toma un candado de transacción (pg_advisory_xact_lock) antes de contar: dos cambios a la vez se ordenan y el
--     segundo ya ve el primero (en READ COMMITTED, cada consulta del trigger toma una foto nueva).
--   * En un UPDATE de varias filas, cada fila ve lo que ya cambiaron las anteriores del mismo comando.
--   * security definer: cuenta todos los admins aunque quien escribe no vea todas las filas por la RLS.
--   * La Edge Function sigue dando su mensaje claro y traduce VR001 al mismo texto.

create or replace function private.siempre_un_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.rol <> 'admin' or (tg_op = 'UPDATE' and new.rol = 'admin') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  -- el número es solo la llave del candado (S64 · "siempre un admin")
  perform pg_catalog.pg_advisory_xact_lock(6410);
  if not exists (select 1 from public.miembros m where m.rol = 'admin' and m.email <> old.email) then
    raise exception 'Tiene que quedar al menos un admin.' using errcode = 'VR001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke execute on function private.siempre_un_admin() from public, anon, authenticated;
comment on function private.siempre_un_admin() is
  'S64: falla (VR001) si un UPDATE o DELETE en miembros deja la tabla sin ningún admin.';

create trigger miembros_siempre_un_admin
  before update or delete on public.miembros
  for each row execute function private.siempre_un_admin();
