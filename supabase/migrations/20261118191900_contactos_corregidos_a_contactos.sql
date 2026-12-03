-- Revisión del 2026-12-02 · Antes de la v5: lo corregido de contacto pasa de `ediciones` a `contactos`.
--
-- Hasta la v5, el editor (v4 y `mejoras`) guarda el RUT, el teléfono, el correo, la dirección, el envío y el agente
-- como filas de `ediciones`, y la app las pone encima de `contactos` (la última de cada campo; un valor null es
-- "volver a la base"). La v5 (20261201144956_contactos_fuera_de_ediciones.sql, S112) agrega el check
-- `ediciones_sin_contacto`, que revisa las filas existentes: con una sola de esas filas el push se cortaba en la
-- migración 27 de 30, con las anteriores ya aplicadas (el CLI confirma cada archivo por separado).
--
-- Esta va primera en la v5: si falla, no se aplicó nada. Por cada persona y campo, la última corrección (si no es un
-- "volver a la base") se escribe donde la lee la v5 (adaptador.js, contactoDe): rut, telefono, email y direccion en
-- su columna; los demás (depto, cp, agente…) en `extra`, con la misma clave. El campo queda en extra.corregido (el
-- importador no lo pisa, como guardar_contacto). Después se borran esas filas de `ediciones`. Nada sale de la base.
-- La foto vieja (data URL de antes de S21) no tiene adónde ir: si hay alguna, se detiene antes de cambiar nada.
--
-- Vuelta atrás: no hace falta. Lo movido ya está en `contactos`, donde la v4 y `mejoras` también lo leen (debajo de
-- las ediciones, que ya no están). El respaldo del paso 3 de docs/salida-v5.md tiene las filas originales.

create or replace function private.mover_contactos_de_ediciones()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  -- la lista de private.campos_sensibles() (S112), sin la foto
  c_campos constant text[] := array['agente', 'agente_email', 'agente_tel', 'codigo_postal', 'correo', 'cp', 'depto',
    'direccion', 'email', 'nombre_ficha', 'rut', 'telefono'];
  r record;
  v_corregido jsonb;
  n integer := 0;
begin
  if exists (select 1 from public.ediciones e where e.campo = 'foto') then
    raise exception 'ediciones tiene fotos viejas (data URL): súbelas a Storage antes de la v5 ("Importar mis datos")';
  end if;

  for r in
    select distinct on (e.persona_id, e.campo) e.persona_id, e.campo, e.valor
    from public.ediciones e
    where e.campo = any (c_campos)
    order by e.persona_id, e.campo, e.id desc
  loop
    continue when r.valor is null or r.valor = 'null'::jsonb;   -- "volver a la base": queda lo de contactos
    insert into public.contactos (persona_id) values (r.persona_id) on conflict (persona_id) do nothing;
    select coalesce(c.extra -> 'corregido', '[]'::jsonb) into v_corregido
      from public.contactos c where c.persona_id = r.persona_id;
    if pg_catalog.jsonb_typeof(v_corregido) <> 'array' then
      v_corregido := '[]'::jsonb;
    end if;
    if not v_corregido ? r.campo then
      v_corregido := v_corregido || pg_catalog.to_jsonb(r.campo);
    end if;
    update public.contactos c set
      rut       = case when r.campo = 'rut' then r.valor #>> '{}' else c.rut end,
      telefono  = case when r.campo = 'telefono' then r.valor #>> '{}' else c.telefono end,
      email     = case when r.campo = 'email' then r.valor #>> '{}' else c.email end,
      direccion = case when r.campo = 'direccion' then r.valor #>> '{}' else c.direccion end,
      extra     = case when r.campo in ('rut', 'telefono', 'email', 'direccion') then c.extra
                       else c.extra || pg_catalog.jsonb_build_object(r.campo, r.valor) end
                  || pg_catalog.jsonb_build_object('corregido', v_corregido)
    where c.persona_id = r.persona_id;
    n := n + 1;
  end loop;

  delete from public.ediciones e where e.campo = any (c_campos);
  return n;
end;
$$;
revoke execute on function private.mover_contactos_de_ediciones() from public, anon, authenticated, service_role;
comment on function private.mover_contactos_de_ediciones() is
  'Antes de la v5 (revisión 2026-12-02): pasa la última corrección de contacto de cada persona de ediciones a contactos (columna o extra, y extra.corregido) y borra esas filas de ediciones. Devuelve cuántos campos movió. Se detiene si hay fotos viejas.';

select private.mover_contactos_de_ediciones();
