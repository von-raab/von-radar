-- Eliminar a un usuario que firmó cosas (Ajustes → Usuarios → Eliminar).
--
-- Las firmas que apuntan a auth.users son `on delete set null`: al borrar una cuenta, Postgres hace un UPDATE que las
-- deja en null. Pero los triggers de firma reponían el valor anterior en ese UPDATE:
--   * private.firmar_cambio (S19, S47: campanas, personas, cuentas, propuestas, campana_creadores, campana_pasos)
--     repone siempre `created_by`;
--   * private.firmar_paso_hecho (S32: campana_pasos) repone `hecho_por` de una tarea ya hecha.
-- Resultado: la Edge Function admin-usuarios no podía eliminar a quien había creado una campaña, dado de alta a un
-- creador o marcado una tarea ("No se pudo eliminar la cuenta": Auth recibía 23503 "violates foreign key constraint
-- …_created_by_fkey"). Y si la fila llevaba una sola firma de esa persona (por ejemplo, un alta manual que después
-- editó otro), el borrado pasaba y `created_by` quedaba apuntando a una cuenta que ya no existe: la FK solo revisa una
-- clave que cambió, y el trigger la dejaba igual.
--
-- Ahora los dos triggers dejan pasar el null cuando la cuenta de la firma ya no está en auth.users (eso solo pasa al
-- borrarla: un cliente no puede borrar cuentas), y siguen reponiendo la firma en cualquier otro caso: un cliente (o el
-- importador) no puede borrar ni cambiar quién creó algo ni quién marcó una tarea. Lo demás de cada firma no cambia.
--
-- Revisadas todas las FK de public a auth.users (pgTAP 17_eliminar_usuario recorre las 21): las de miembros, ediciones,
-- config_equipo, actividad, errores_cliente, enlaces_publicos y responsables.agregado_por no tienen un trigger que
-- reponga el valor en un UPDATE; propuestas.owner, campana_pasos.responsable y los updated_by tampoco (firmar_cambio
-- firma updated_by con quien guarda: en el borrado, sin sesión, null); filtros_guardados.owner y responsables.user_id
-- son `on delete cascade`.
--
-- Efecto del borrado (como cualquier cambio de la base): las filas que tenían la firma de esa persona suben su versión
-- y quedan con updated_by null. Quien tenga el Radar abierto puede ver el aviso "Alguien cambió…" por ellas.
--
-- Al final se limpian las firmas que ya hubieran quedado apuntando a una cuenta borrada (normalmente ninguna).

-- =====================================================================================
-- 1. ¿La cuenta de esta firma ya no existe?
-- =====================================================================================
-- security definer: un trigger corre con el rol de quien escribe (authenticated desde el Radar, service_role desde el
-- importador; en el `set null` de un borrado, Postgres corre el UPDATE como el dueño de la tabla) y esos roles no leen
-- auth.users. Solo dice si un id existe; no se expone en la Data API (private) y anon no la ejecuta.
create or replace function private.cuenta_borrada(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null
     and not exists (select 1 from auth.users u where u.id = p_user_id);
$$;
comment on function private.cuenta_borrada(uuid) is
  'true si p_user_id no es null y ya no está en auth.users. Para que las firmas dejen pasar el on delete set null.';
revoke execute on function private.cuenta_borrada(uuid) from public, anon;
grant execute on function private.cuenta_borrada(uuid) to authenticated, service_role;

-- =====================================================================================
-- 2. firmar_cambio: created_by se repone, salvo el null de una cuenta borrada
-- =====================================================================================
create or replace function private.firmar_cambio()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  quien uuid := (select auth.uid());
  autor uuid;
begin
  if tg_op = 'INSERT' then
    return jsonb_populate_record(new, jsonb_build_object('created_by', quien, 'updated_by', quien));
  end if;
  if new is not distinct from old then
    return new;
  end if;
  -- Quién creó no cambia (en las tablas sin created_by queda null y jsonb_populate_record no lo usa). Si la cuenta
  -- se borró, la FK `on delete set null` lo deja en null: eso pasa. La cuenta solo se consulta en ese caso.
  autor := (to_jsonb(old) ->> 'created_by')::uuid;
  if autor is not null and (to_jsonb(new) ->> 'created_by') is null then
    if (select private.cuenta_borrada(autor)) then
      autor := null;
    end if;
  end if;
  return jsonb_populate_record(new, jsonb_build_object('created_by', autor, 'updated_by', quien));
end;
$$;
revoke execute on function private.firmar_cambio() from public, anon, authenticated;

-- =====================================================================================
-- 3. firmar_paso_hecho: quién marcó una tarea hecha se repone, salvo el null de una cuenta borrada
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
    if new.hecho_por is null and old.hecho_por is not null and (select private.cuenta_borrada(old.hecho_por)) then
      return new;                                            -- la cuenta de quien la marcó se borró: sigue hecha, sin autor
    end if;
    new.hecho_por := old.hecho_por;
  end if;
  return new;
end;
$$;
revoke execute on function private.firmar_paso_hecho() from public, anon, authenticated;

-- =====================================================================================
-- 4. Las firmas que ya quedaron apuntando a una cuenta borrada
-- =====================================================================================
-- Toda FK `on delete set null` de public a auth.users: lo que apunte a una cuenta que no existe queda en null (con los
-- triggers de arriba, eso pasa). Se puede volver a aplicar: sin huérfanas no cambia nada.
do $$
declare
  r record;
begin
  for r in
    select c.conrelid::regclass as tabla, a.attname as col
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and c.confdeltype = 'n'
      and c.connamespace = 'public'::regnamespace and pg_catalog.cardinality(c.conkey) = 1
  loop
    execute pg_catalog.format(
      'update %s t set %I = null where t.%I is not null and not exists (select 1 from auth.users u where u.id = t.%I)',
      r.tabla, r.col, r.col, r.col);
  end loop;
end;
$$;
