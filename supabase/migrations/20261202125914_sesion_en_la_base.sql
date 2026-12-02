-- S118 · La sesión vive en la base: cerrada o vieja, no lee.
--
-- Hasta acá la base miraba solo el JWT: cerrar una sesión (eliminar a alguien, cambiarle la clave con
-- private.cerrar_sesiones, la limpieza diaria private.limpiar_sesiones_viejas) borraba su fila de auth.sessions, pero
-- el JWT seguía sirviendo hasta vencer (hasta 1 h); y un refresh token robado se renovaba para siempre, porque
-- inactividad_horas y sesion_dias los mide el navegador.
--
-- private.es_miembro() — lo que usan todas las políticas de miembros, Storage, Realtime, las RPC y, por dentro,
-- private.rol_actual() — exige además que la sesión del JWT (`session_id`):
--   * siga en auth.sessions y sea de ese usuario (cerrada = no lee, al tiro, con el mismo JWT);
--   * no haya pasado su not_after;
--   * no tenga más de config_equipo.sesion_dias días (Ajustes → Seguridad; 30 por defecto, 1 a 90) desde que se
--     creó, también para quien entró sin "Mantener sesión" (decisión del dueño, 2026-12-02). Es lo que el navegador
--     ya promete ("Pasaron 30 días: vuelve a entrar"), ahora también en la base.
-- Un session_id ausente, vacío o que no es uuid no tira error: no es miembro.
-- Lo demás igual que en 20261110154349_segundo_factor_admins.sql (fila en miembros y aal2 a quien tiene código).
-- Sigue stable, security definer (lee auth.sessions y auth.mfa_factors) y con search_path vacío; en las políticas va
-- como `(select private.es_miembro())`: una vez por consulta (initplan). auth.sessions se busca por su clave primaria.
-- Vuelta atrás: la definición de 20261110154349_segundo_factor_admins.sql (docs/salida-v5.md, S118).

create or replace function private.es_miembro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.miembros m
    where m.user_id = (select auth.uid())
  )
  and (
    coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
    or not exists (
      select 1
      from auth.mfa_factors f
      where f.user_id = (select auth.uid()) and f.status = 'verified'
    )
  )
  and exists (
    select 1
    from auth.sessions s
    where s.id = (
        select case when j.sid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then j.sid::uuid end
        from (select (select auth.jwt()) ->> 'session_id' as sid) j
      )
      and s.user_id = (select auth.uid())
      and (s.not_after is null or s.not_after > now())
      and s.created_at > now() - make_interval(days =>
        coalesce((select c.sesion_dias from public.config_equipo c where c.id), 30))
  );
$$;

comment on function private.es_miembro() is
  'true si el usuario de la sesión está en miembros. S76: con un código activo (factor verificado en '
  'auth.mfa_factors), solo con una sesión aal2; la clave sola no es miembro. S118: y solo si la sesión del JWT '
  '(session_id) sigue en auth.sessions, es suya, no pasó su not_after ni tiene más de sesion_dias días.';

revoke execute on function private.es_miembro() from public, anon;
grant execute on function private.es_miembro() to authenticated;
