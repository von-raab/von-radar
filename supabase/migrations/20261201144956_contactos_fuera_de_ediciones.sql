-- S112 · SEG-1 (auditoría 2026-12-01): los datos de contacto salen de `ediciones` (docs/slices/S112-…; PRD v5.2 §5.5).
--
-- Hasta acá, corregir el RUT, el teléfono, el correo o la dirección en el editor agregaba filas a `ediciones`: el valor
-- viejo y el nuevo quedaban para siempre, la carga los bajaba enteros a cada miembro (y a su copia local) y nadie los
-- borraba. Hoy hay 0 filas así en producción (el prevuelo de docs/salida-v5.md lo confirma antes de aplicar).
--
--   1. Una sola lista de campos sensibles: private.campos_sensibles() (la misma de private.campo_sensible de
--      20261118191946_historial.sql, que pasa a leerla). La app la repite en CAMPOS_PERSONALES (src/calculo/cache.js)
--      y un Vitest compara las dos.
--   2. `ediciones` rechaza esos campos (check `ediciones_sin_contacto`, 23514), para todos: equipo, admin y la clave
--      secreta. La foto vieja (data URL de antes de S21) también: "Importar mis datos" ya la sube a Storage.
--   3. guardar_contacto(persona, campos, esperado): el camino del editor. Escribe solo rut, telefono, email y
--      direccion en `contactos` (cualquier miembro: admin o equipo, como el editor), devuelve la fila y lo de antes
--      (para Deshacer) y, con `esperado`, no pisa lo que otro cambió después ({conflicto: [campos]}). Anota en el
--      historial solo qué campo cambió (private.detalle_edicion lo deja sin valor). Marca los campos en
--      extra.corregido: el importador (importador/tablas.js) no los vuelve a pisar con lo de la planilla.
--      Security definer en private, con el chequeo de miembro adentro; el equipo sigue sin poder editar ni borrar
--      `contactos` por la API (permisos_minimos), y la tarifa y `extra` no se tocan por acá.
--
-- Vuelta atrás (docs/salida-v5.md): drop function public.guardar_contacto(text, jsonb, jsonb),
-- private.guardar_contacto(text, jsonb, jsonb); alter table public.ediciones drop constraint ediciones_sin_contacto;
-- y campo_sensible con su lista literal (la de 20261118191946_historial.sql).

-- =====================================================================================
-- 1. Una sola lista
-- =====================================================================================
create or replace function private.campos_sensibles()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['agente', 'agente_email', 'agente_tel', 'codigo_postal', 'correo', 'cp', 'depto', 'direccion', 'email',
               'foto', 'nombre_ficha', 'rut', 'telefono']::text[];
$$;
comment on function private.campos_sensibles() is
  'S112 (SEG-1): los campos que nunca van con su valor al historial ni a ediciones. La misma lista que CAMPOS_PERSONALES (src/calculo/cache.js).';

create or replace function private.campo_sensible(p_campo text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_campo = any (private.campos_sensibles());
$$;

-- El check de ediciones corre con el rol de quien escribe: necesita EXECUTE (son funciones puras, sin datos).
revoke execute on function private.campos_sensibles() from public, anon;
grant execute on function private.campos_sensibles(), private.campo_sensible(text) to authenticated, service_role;

-- =====================================================================================
-- 2. ediciones rechaza los campos sensibles
-- =====================================================================================
alter table public.ediciones
  add constraint ediciones_sin_contacto check (not private.campo_sensible(campo));
comment on constraint ediciones_sin_contacto on public.ediciones is
  'S112 (SEG-1): RUT, teléfono, correo, dirección y demás datos de contacto van a contactos (guardar_contacto), nunca al historial de ediciones.';

-- =====================================================================================
-- 3. guardar_contacto
-- =====================================================================================
create or replace function private.guardar_contacto(p_persona_id text, p_campos jsonb, p_esperado jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c_columnas constant text[] := array['rut', 'telefono', 'email', 'direccion'];
  v_quien uuid := (select auth.uid());
  v_campos text[];
  v_nuevo jsonb := '{}'::jsonb;
  v_actual jsonb;
  v_antes jsonb := '{}'::jsonb;
  v_conflicto text[] := '{}';
  v_corregido jsonb;
  v_fila public.contactos;
  k text;
  v jsonb;
begin
  if v_quien is null or not (select private.es_miembro()) then
    raise exception 'no_es_miembro' using errcode = '42501';
  end if;
  if p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object' or p_campos = '{}'::jsonb
     or (p_esperado is not null and pg_catalog.jsonb_typeof(p_esperado) <> 'object') then
    raise exception 'campos no válidos' using errcode = '22023';
  end if;
  if exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) as j (k) where not (j.k = any (c_columnas))) then
    raise exception 'campo no válido' using errcode = '22023';
  end if;
  -- en un orden fijo (el del historial y el de corregido)
  select pg_catalog.array_agg(x.c order by x.o) into v_campos
    from unnest(c_columnas) with ordinality as x (c, o) where p_campos ? x.c;
  foreach k in array v_campos loop
    v := p_campos -> k;
    if pg_catalog.jsonb_typeof(v) not in ('string', 'null') then
      raise exception 'valor no válido' using errcode = '22023';
    end if;
    v := pg_catalog.to_jsonb(nullif(pg_catalog.btrim(v #>> '{}'), ''));
    if pg_catalog.char_length(v #>> '{}') > 300 then
      raise exception 'valor demasiado largo' using errcode = '22023';
    end if;
    v_nuevo := v_nuevo || pg_catalog.jsonb_build_object(k, v);
  end loop;

  select pg_catalog.to_jsonb(x) into v_actual from public.contactos x where x.persona_id = p_persona_id for update;
  foreach k in array v_campos loop
    v_antes := v_antes || pg_catalog.jsonb_build_object(k, coalesce(v_actual -> k, 'null'::jsonb));
    -- Deshacer: si el campo ya no está como lo dejó el cambio, no se pisa
    if p_esperado is not null
       and (v_actual ->> k) is distinct from nullif(pg_catalog.btrim(p_esperado ->> k), '') then
      v_conflicto := v_conflicto || k;
    end if;
  end loop;
  if pg_catalog.cardinality(v_conflicto) > 0 then
    return pg_catalog.jsonb_build_object('conflicto', pg_catalog.to_jsonb(v_conflicto));
  end if;

  v_corregido := coalesce(v_actual -> 'extra' -> 'corregido', '[]'::jsonb);
  if pg_catalog.jsonb_typeof(v_corregido) <> 'array' then
    v_corregido := '[]'::jsonb;
  end if;
  foreach k in array v_campos loop
    if not v_corregido ? k then
      v_corregido := v_corregido || pg_catalog.to_jsonb(k);
    end if;
  end loop;

  insert into public.contactos as c (persona_id, rut, telefono, email, direccion, extra)
  values (p_persona_id, v_nuevo ->> 'rut', v_nuevo ->> 'telefono', v_nuevo ->> 'email', v_nuevo ->> 'direccion',
          pg_catalog.jsonb_build_object('corregido', v_corregido))
  on conflict (persona_id) do update set
    rut       = case when v_nuevo ? 'rut' then excluded.rut else c.rut end,
    telefono  = case when v_nuevo ? 'telefono' then excluded.telefono else c.telefono end,
    email     = case when v_nuevo ? 'email' then excluded.email else c.email end,
    direccion = case when v_nuevo ? 'direccion' then excluded.direccion else c.direccion end,
    extra     = c.extra || pg_catalog.jsonb_build_object('corregido', v_corregido)
  returning c.* into v_fila;

  -- el historial: qué campo cambió, sin el valor (detalle_edicion deja solo {campo} en los sensibles)
  foreach k in array v_campos loop
    if (v_actual ->> k) is distinct from (v_nuevo ->> k) then
      perform private.anotar('edito', private.detalle_edicion(k, v_nuevo -> k), p_persona_id, null, null);
    end if;
  end loop;

  return pg_catalog.jsonb_build_object(
    'fila', pg_catalog.jsonb_build_object('persona_id', v_fila.persona_id, 'rut', v_fila.rut, 'telefono', v_fila.telefono,
      'direccion', v_fila.direccion, 'email', v_fila.email, 'tarifa', v_fila.tarifa, 'extra', v_fila.extra),
    'antes', v_antes);
end;
$$;
revoke execute on function private.guardar_contacto(text, jsonb, jsonb) from public, anon, authenticated, service_role;
comment on function private.guardar_contacto(text, jsonb, jsonb) is
  'S112 (SEG-1): escribe rut, telefono, email o direccion de un creador en contactos (solo miembros). Devuelve {fila, antes} o, si p_esperado ya no calza, {conflicto: [campos]} sin cambiar nada. Historial sin valores; marca extra.corregido.';

create or replace function public.guardar_contacto(p_persona_id text, p_campos jsonb, p_esperado jsonb default null)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select private.guardar_contacto(p_persona_id, p_campos, p_esperado);
$$;
revoke execute on function public.guardar_contacto(text, jsonb, jsonb) from public, anon;
grant execute on function public.guardar_contacto(text, jsonb, jsonb) to authenticated;
comment on function public.guardar_contacto(text, jsonb, jsonb) is
  'S112 (SEG-1): el editor corrige RUT, teléfono, correo o dirección en contactos (nunca en ediciones). p_campos: {campo: texto | null}; p_esperado (Deshacer): cómo dejó esos campos el cambio que se deshace. Devuelve {fila: columnas de la ficha, antes: {campo: valor}} o {conflicto: [campos]}. 42501 sin membresía; 22023 campo o valor no válido; 23503 persona que no existe.';
