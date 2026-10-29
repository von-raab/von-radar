-- S35 · Ficha y editor v2: desde el editor (versión B) el equipo agrega una red a cualquier creador y corrige
-- el usuario de una que ya tiene. Hasta acá `cuentas` solo admitía altas en personas manuales y editar
-- `audiencia_manual`. Las cifras (seg, er, tramo, audiencia) siguen siendo del importador: no se abren.
--
-- Aditiva: un GRANT de columnas y la política de INSERT, que pasa a ser para cualquier persona. Las políticas
-- de UPDATE y DELETE no cambian (la de UPDATE ya es general: las columnas las limita el GRANT).

grant update (usuario, usuario_norm, link) on table public.cuentas to authenticated;

drop policy "cuentas: miembros agregan a personas manuales" on public.cuentas;
create policy "cuentas: miembros agregan"
  on public.cuentas for insert to authenticated
  with check ((select private.es_miembro()));

comment on policy "cuentas: miembros agregan" on public.cuentas is
  'S35: el equipo agrega redes a cualquier creador desde el editor; seg/er/audiencia siguen siendo del importador.';
