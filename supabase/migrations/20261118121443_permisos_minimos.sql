-- Permisos mínimos en la base (paquete de mejoras después de la v4). Solo quita permisos que la app no usa.
--
--   A. Privilegios por defecto: una función nueva que crea postgres ya no nace con EXECUTE para anon ni authenticated
--      (antes lo heredaba por PUBLIC y quedaba llamable por /rpc sin login si alguien olvidaba el revoke). Las tablas y
--      secuencias nuevas de public tampoco nacen con nada para ellos, y las secuencias de hoy dejan de dar UPDATE
--      (setval). Todas las secuencias de public son de columnas `generated ... as identity`, y nextval de una identity
--      no pide permiso sobre la secuencia: los INSERT siguen funcionando.
--      Ojo: la revocación de funciones es global (sin `in schema`), así que también vale para `private`. Un helper
--      nuevo en private que use una política RLS necesita su `grant execute ... to authenticated` escrito.
--      Por qué global: los privilegios por esquema solo SUMAN a los globales; revocar solo `in schema public` deja a
--      anon con EXECUTE por PUBLIC.
--   B. contactos y despachos: el equipo deja de poder editarlos y borrarlos (y de agregar despachos). Ninguna pantalla
--      lo hace: src/datos solo inserta contactos en el alta (guardarAltas). Se quitan las políticas, no los GRANT: con
--      RLS una acción sin política afecta 0 filas, como en el resto de las tablas. Siguen igual: leer las dos, agregar
--      contactos, el `on delete cascade` al borrar una persona manual (las FK no pasan por los permisos de quien
--      borra), enviar_formulario (security definer) y el importador (service_role).
--   C. cuentas: una política por comando. "solo admin corrige el usuario" se sumaba con OR a la de miembros y no
--      frenaba nada: el único freno es el trigger cuentas_normalizar. Las dos de INSERT pasan a ser una sola, con la
--      misma regla (cifras solo en altas manuales). Limpia el aviso multiple_permissive_policies del advisor.

-- =====================================================================================
-- A. Privilegios por defecto
-- =====================================================================================
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- =====================================================================================
-- B. contactos y despachos: el equipo lee (y agrega contactos en el alta)
-- =====================================================================================
drop policy "contactos: miembros editan" on public.contactos;
drop policy "contactos: miembros borran" on public.contactos;
drop policy "despachos: miembros agregan" on public.despachos;
drop policy "despachos: miembros editan" on public.despachos;
drop policy "despachos: miembros borran" on public.despachos;

-- =====================================================================================
-- C. cuentas: una política por comando
-- =====================================================================================
drop policy "cuentas: solo admin corrige el usuario" on public.cuentas;
comment on function private.normalizar_cuenta() is
  'Calcula cuentas.usuario_norm desde usuario (regla normU0) y guarda en extra.alias los handles anteriores. '
  'Es el único freno al cambio de usuario de una cuenta (solo admin, 42501): ninguna política lo frena. No borrarlo.';

drop policy "cuentas: miembros agregan a personas manuales" on public.cuentas;
drop policy "cuentas: miembros agregan redes sin cifras" on public.cuentas;
create policy "cuentas: miembros agregan"
  on public.cuentas for insert to authenticated
  with check (
    (select private.es_miembro())
    and (
      exists (select 1 from public.personas p where p.id = cuentas.persona_id and p.origen = 'manual')
      or (seg = 0 and er is null and tramo is null and audiencia = '{}'::jsonb and extra = '{}'::jsonb)
    )
  );
comment on policy "cuentas: miembros agregan" on public.cuentas is
  'Una red a cualquier creador; con cifras (seg/er/tramo/audiencia/extra) solo en las altas manuales: son del importador.';
