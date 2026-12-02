-- H-seg 10 (cierre) · siempre queda al menos un admin CON CUENTA.
--
-- El trigger de S64 (siempre_un_admin) miraba solo el rol: retornaba antes si new.rol = 'admin' y contaba las
-- filas admin aunque no tuvieran cuenta (user_id null). Pero cambiar el correo de una fila la desvincula
-- (completar_user_id, login_solo_miembros: user_id = null si el correo nuevo no tiene cuenta), y un admin puede
-- cambiar cualquier correo por la Data API (grant update (email, rol, nombre)). Quedaban tres rutas por REST para
-- dejar el Radar sin nadie que administre usuarios (la base y la Edge Function reconocen al admin por user_id, y el
-- registro está cerrado: nadie puede reclamar ese correo):
--   (1) el único admin se cambia su propio correo a uno sin cuenta;
--   (2) con dos admins, A le cambia el correo a B y después se baja el rol (el trigger contaba la fila de B);
--   (3) el único admin agrega una fila admin sin cuenta y se baja el rol.
-- Ahora el trigger protege a los admins con cuenta: si la fila era admin con cuenta y deja de serlo (pierde el rol,
-- pierde la cuenta o se borra), tiene que quedar otra fila admin con cuenta; si no, VR001. Una fila admin sin cuenta
-- no cuenta como respaldo, y a ella se la puede bajar, corregir o borrar sin más. completar_user_id corre antes
-- (los triggers BEFORE van por nombre: "completar_user_id" < "miembros_siempre_un_admin"), así que new.user_id ya
-- dice si el correo nuevo tiene cuenta. Candado, security definer, errcode y trigger iguales a S64: create or
-- replace de la función, el trigger miembros_siempre_un_admin no se toca.

create or replace function private.siempre_un_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- solo importa perder un admin con cuenta
  if old.rol <> 'admin' or old.user_id is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' and new.rol = 'admin' and new.user_id is not null then
    return new;
  end if;
  -- el número es solo la llave del candado (S64 · "siempre un admin")
  perform pg_catalog.pg_advisory_xact_lock(6410);
  if not exists (
    select 1 from public.miembros m
     where m.rol = 'admin' and m.user_id is not null and m.email <> old.email
  ) then
    raise exception 'Tiene que quedar al menos un admin.' using errcode = 'VR001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke execute on function private.siempre_un_admin() from public, anon, authenticated;
comment on function private.siempre_un_admin() is
  'S64, H-seg 10: falla (VR001) si un UPDATE o DELETE en miembros deja la tabla sin ningún admin con cuenta (user_id). Una fila admin sin cuenta no cuenta.';
