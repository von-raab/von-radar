-- S104 (v5.1) · La base cierra lo que la app no usa. Solo políticas y permisos: no cambia datos.
--
--   SB-01  campanas: solo un admin borra. La app nunca borra campañas (archiva: archivada_en), y el borrado se lleva
--          en cascada creadores, piezas comprometidas, notas, pasos, enlaces, respuestas del formulario e historial.
--          Revierte S81 en ese punto ("importada o a cargo: también borra, como antes").
--          respuestas_formulario: nadie la borra por la API (ninguna pantalla lo hace). Se quitan la política y el
--          DELETE de authenticated; el `on delete cascade` al borrar una campaña o una persona sigue (las FK no pasan
--          por los permisos de quien borra).
--   SB-05  despachos: solo un admin lee (Despacho es solo de admin; cargaDespachos de calculo/permisos.js), y el
--          permiso de leer va por columna: las que pide la carga (src/datos/cargar.js), sin `telefono`.
--   SB-08  campanas: editar va por columna, solo las que escribe la app (editarCampana de src/datos/trabajo.js:
--          editar, cerrar, el tope de la captura y archivar). `version`, `updated_at` y `updated_by` los ponen los
--          triggers (no necesitan permiso de quien edita). Crear desde la API solo con origen = 'radar': las
--          importadas las crea el importador con la clave secreta (service_role, sin RLS).
--
-- Una política por comando (modelo S81). Vuelta atrás: docs/salida-v5.md, sección S104.

-- =====================================================================================
-- SB-01 · Borrar campañas: solo admin. respuestas_formulario: nadie por la API
-- =====================================================================================
drop policy "campanas: admin, creador, responsable o importada (borrar)" on public.campanas;
create policy "campanas: solo admin borra"
  on public.campanas for delete to authenticated
  using ((select private.es_miembro()) and (select private.rol_actual()) = 'admin');
comment on policy "campanas: solo admin borra" on public.campanas is
  'S104 (SB-01): la app archiva, nunca borra; un borrado se lleva en cascada el trabajo y el historial de la campaña.';

drop policy "respuestas_formulario: quien ve la campaña (borrar)" on public.respuestas_formulario;
revoke delete on table public.respuestas_formulario from authenticated;

-- =====================================================================================
-- SB-05 · despachos: solo admin lee, sin el teléfono
-- =====================================================================================
drop policy "despachos: miembros leen" on public.despachos;
create policy "despachos: solo admin lee"
  on public.despachos for select to authenticated
  using ((select private.es_miembro()) and (select private.rol_actual()) = 'admin');
comment on policy "despachos: solo admin lee" on public.despachos is
  'S104 (SB-05): nombre, RUT y comuna de quien recibe; solo Despacho los usa y es solo de admin.';

revoke select on table public.despachos from authenticated;
grant select (id, persona_id, archivo, hoja, lote, nombre, rut, comuna, producto, bultos, fecha, extra)
  on table public.despachos to authenticated;

-- =====================================================================================
-- SB-08 · campanas: editar por columna y crear solo del Radar
-- =====================================================================================
revoke update on table public.campanas from authenticated;
grant update (nombre, cliente, desde, hasta, redes, extra, archivada_en) on table public.campanas to authenticated;

drop policy "campanas: miembros agregan" on public.campanas;
create policy "campanas: miembros crean del Radar"
  on public.campanas for insert to authenticated
  with check ((select private.es_miembro()) and origen = 'radar');
comment on policy "campanas: miembros crean del Radar" on public.campanas is
  'S104 (SB-08): las importadas (origen import) las crea solo el importador, con la clave secreta.';
