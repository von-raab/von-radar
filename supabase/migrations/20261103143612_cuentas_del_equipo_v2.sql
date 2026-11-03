-- Revisión de la versión B · las cuentas del equipo por rol, la llave del importador y el estado de creadores
-- atómico. Reemplaza a `20261029120000_cuentas_del_equipo.sql` (S35), que nunca se aplicó a la base real y
-- daba INSERT de todas las columnas a cualquier miembro.
--
--   1. cuentas · INSERT: el equipo agrega una red a cualquier creador, pero sin cifras (seg, er, tramo, audiencia y
--      extra quedan en sus valores por defecto: son del importador). En sus altas manuales sigue escribiendo
--      seguidores, como desde S16. El INSERT pasa a ser por columnas: nada de lo que pone la base (autor, fechas).
--   2. cuentas · UPDATE: miembros editan `link` (y `audiencia_manual`, como antes); corregir `usuario` es solo de
--      un admin. Una política no ve la fila anterior (y leer `cuentas` desde una política de `cuentas` es
--      recursión), así que el freno por columna está en el trigger del punto 3: si quien escribe es
--      `authenticated` y no es admin (`private.rol_actual()`), cambiar `usuario` falla con 42501. La política
--      "solo admin corrige el usuario" deja escrita la regla del lado de la RLS.
--   3. Trigger `private.normalizar_cuenta` (invoker, no security definer): calcula `usuario_norm` desde `usuario`
--      con la regla de normU0 (src/calculo/personas.js) y, cuando el usuario cambia, guarda el handle anterior en
--      `extra.alias`. El importador (importador/alias.js) reconoce por ese alias la cuenta corregida y no crea una
--      duplicada. El alias lo pone solo la base: si el navegador lo manda al crear una cuenta, se descarta.
--   4. `public.guardar_estado_creador`: cambia `campana_creadores.extra.estado` en un solo UPDATE
--      (`extra || jsonb_build_object(...)`) sobre la fila exacta (campaña + persona). Security invoker: aplica la
--      RLS de miembros de campana_creadores.

-- =====================================================================================
-- 1. usuario_norm y alias los pone la base
-- =====================================================================================
create or replace function private.normalizar_cuenta()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  previos jsonb;
  -- los espacios que quita String.trim() de JS: los de [:space:] más NBSP, U+1680, U+2000-U+200A, U+2028,
  -- U+2029, U+202F, U+205F, U+3000 y el BOM
  blancos constant text := '[[:space:]' || chr(160) || chr(5760) || chr(8192) || '-' || chr(8202) || chr(8232)
    || chr(8233) || chr(8239) || chr(8287) || chr(12288) || chr(65279) || ']';
begin
  -- normU0: String(s).trim().toLowerCase().replace(/^@+/, '').replace(/\/+$/, '')
  new.usuario_norm := regexp_replace(regexp_replace(lower(regexp_replace(coalesce(new.usuario, ''),
    '^' || blancos || '+|' || blancos || '+$', '', 'g')), '^@+', ''), '/+$', '');
  new.extra := coalesce(new.extra, '{}'::jsonb);

  -- corregir el usuario de una cuenta es solo de un admin. Va anidado: el importador (service_role) no tiene
  -- USAGE en `private` y la expresión con rol_actual() solo se prepara si se llega a ella.
  if tg_op = 'UPDATE' and current_user = 'authenticated' then
    if new.usuario is distinct from old.usuario then
      if (select private.rol_actual()) is distinct from 'admin' then
        raise exception 'solo un admin corrige el usuario de una cuenta' using errcode = '42501';
      end if;
    end if;
  end if;

  if tg_op = 'INSERT' then
    -- el alias es memoria de la base: desde el navegador no se inventa
    if current_user = 'authenticated' then
      new.extra := new.extra - 'alias';
    end if;
    return new;
  end if;

  previos := coalesce(old.extra -> 'alias', '[]'::jsonb);
  if jsonb_typeof(previos) <> 'array' then
    previos := '[]'::jsonb;
  end if;
  if new.usuario_norm is distinct from old.usuario_norm then
    if not previos @> jsonb_build_array(old.usuario_norm) then
      previos := previos || jsonb_build_array(old.usuario_norm);
    end if;
    previos := previos - new.usuario_norm;                   -- volver a un handle viejo lo saca de la lista
  elsif new.extra ? 'alias' then
    return new;                                              -- quien escribe (el importador) ya trae la lista
  end if;
  if jsonb_array_length(previos) > 0 then
    new.extra := new.extra || jsonb_build_object('alias', previos);
  else
    new.extra := new.extra - 'alias';
  end if;
  return new;
end;
$$;
revoke execute on function private.normalizar_cuenta() from public, anon, authenticated;
comment on function private.normalizar_cuenta() is
  'Calcula cuentas.usuario_norm desde usuario (regla normU0) y guarda en extra.alias los handles anteriores.';

-- Los BEFORE corren en orden alfabético: cuentas_firma, cuentas_normalizar, cuentas_updated_at.
create trigger cuentas_normalizar
  before insert or update on public.cuentas
  for each row execute function private.normalizar_cuenta();

-- =====================================================================================
-- 2. INSERT por columnas y por persona
-- =====================================================================================
revoke insert on table public.cuentas from authenticated;
-- seg, er, tramo, audiencia y extra solo valen en las altas manuales (lo exigen las políticas de abajo).
grant insert (persona_id, red, usuario, usuario_norm, link, seg, er, tramo, audiencia, extra)
  on table public.cuentas to authenticated;

-- La de S16 ("cuentas: miembros agregan a personas manuales", con cifras) sigue igual.
create policy "cuentas: miembros agregan redes sin cifras"
  on public.cuentas for insert to authenticated
  with check (
    (select private.es_miembro())
    and seg = 0 and er is null and tramo is null
    and audiencia = '{}'::jsonb and extra = '{}'::jsonb
  );
comment on policy "cuentas: miembros agregan redes sin cifras" on public.cuentas is
  'Revisión de B: el equipo agrega una red a cualquier creador; seg/er/tramo/audiencia/extra son del importador.';

-- =====================================================================================
-- 3. UPDATE: link para miembros; usuario solo admin
-- =====================================================================================
grant update (usuario, usuario_norm, link) on table public.cuentas to authenticated;

drop policy "cuentas: miembros editan la audiencia manual" on public.cuentas;
create policy "cuentas: miembros editan audiencia manual y link"
  on public.cuentas for update to authenticated
  using ((select private.es_miembro()))
  with check ((select private.es_miembro()));
comment on policy "cuentas: miembros editan audiencia manual y link" on public.cuentas is
  'Las columnas las limita el GRANT; cambiar usuario lo frena el trigger cuentas_normalizar si no es admin.';
create policy "cuentas: solo admin corrige el usuario"
  on public.cuentas for update to authenticated
  using ((select private.rol_actual()) = 'admin')
  with check ((select private.rol_actual()) = 'admin');

-- =====================================================================================
-- 4. El estado de un creador en una campaña, atómico
-- =====================================================================================
create or replace function public.guardar_estado_creador(p_campana_id text, p_persona_ids text[], p_estado text)
returns table (campana_id text, persona_id text, extra jsonb)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_estado is null or p_estado not in ('invitado', 'acepto', 'publico') then
    raise exception 'estado no válido' using errcode = '22023';
  end if;
  -- Una persona fundida tiene varios ids: se cambia la fila del primero (en el orden dado) que esté en la campaña.
  return query
  update public.campana_creadores cc
     set extra = cc.extra || jsonb_build_object('estado', p_estado)
   where cc.campana_id = p_campana_id
     and cc.persona_id = (
       select x.persona_id from public.campana_creadores x
        where x.campana_id = p_campana_id and x.persona_id = any (p_persona_ids)
        order by array_position(p_persona_ids, x.persona_id)
        limit 1)
  returning cc.campana_id, cc.persona_id, cc.extra;
end;
$$;
revoke execute on function public.guardar_estado_creador(text, text[], text) from public, anon;
grant execute on function public.guardar_estado_creador(text, text[], text) to authenticated, service_role;
comment on function public.guardar_estado_creador(text, text[], text) is
  'S38/B: cambia solo extra.estado (invitado | acepto | publico) de un creador en una campaña. RLS de miembros.';
