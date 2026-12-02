-- S119 · Contactos de a uno, con tope y registro (SB-07: sí del dueño, 2026-12-02; docs/slices/S119-…;
-- docs/PRD-seguridad.md §2, puntos 4, 6 y 16).
--
-- Hasta acá la política "contactos: miembros leen" y el grant de la tabla dejaban que cualquier sesión de miembro
-- pidiera por la Data API el RUT, el teléfono, la dirección, el correo y `extra` de todos (~6.500 filas en 7 pedidos),
-- aunque la app los pide de a una persona al abrir la ficha. Desde acá:
--
--   1. Grants por columna: `authenticated` lee de contactos solo persona_id, tarifa y las fechas (la carga trae la
--      tarifa). Lo demás (las columnas de private.campos_sensibles() y `extra`, que trae el resto de la planilla) da
--      42501, también para filtrar. Insertar en el alta sigue igual (sin pedir la fila de vuelta). Ni anon ni la clave
--      secreta (el importador) cambian.
--   2. private.lecturas_contacto: una fila por persona leída (quién, a quién, cuándo; nunca el dato). Con RLS y sin
--      grants: solo escriben y leen las funciones de abajo. pg_cron la limpia a los 90 días (limpiar-lecturas-contacto).
--   3. contacto_de(ids): la ficha y el editor. Hasta 20 ids por llamada (una ficha fundida trae varias), solo miembros;
--      anota la lectura y, si con estos ids pasaría de 200 personas distintas en la última hora, VR016 sin devolver ni
--      anotar nada. Volver a abrir a alguien ya leído en la hora no suma.
--   4. contar_con_dato(campo, fuera): el conteo de Auditoría y Kal.AI (count sin filas), que sin el grant de la columna
--      ya no se podía filtrar. Solo rut, telefono, direccion y email (las columnas de campos_sensibles()). Sin tope.
--   5. contactos_vistos(user, desde): Más → Auditoría, solo admin: personas distintas leídas por día (y en el período).
--
-- Las de public son security invoker y llaman a las de private (security definer, search_path vacío, con el chequeo de
-- miembro o de admin adentro).
--
-- Vuelta atrás (docs/salida-v5.md): grant select on public.contactos to authenticated; select
-- cron.unschedule('limpiar-lecturas-contacto'); drop de las tres funciones de public y las cuatro de private
-- (contacto_de, contar_con_dato, contactos_vistos, limpiar_lecturas_contacto) y drop table private.lecturas_contacto.

-- =====================================================================================
-- 1. Grants por columna
-- =====================================================================================
revoke select on table public.contactos from authenticated;
grant select (persona_id, tarifa, created_at, updated_at) on table public.contactos to authenticated;

-- =====================================================================================
-- 2. El registro de lecturas
-- =====================================================================================
create table private.lecturas_contacto (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,         -- sin FK: el registro queda aunque la cuenta se borre
  persona_id text not null,         -- sin FK: ídem si se borra la persona
  en         timestamptz not null default now()
);
create index lecturas_contacto_user_en_idx on private.lecturas_contacto (user_id, en);
alter table private.lecturas_contacto enable row level security;
revoke all on table private.lecturas_contacto from public, anon, authenticated;
comment on table private.lecturas_contacto is
  'S119: quién leyó el contacto de quién y cuándo (sin el dato). Escribe contacto_de; lee contactos_vistos (Auditoría). 90 días.';

-- =====================================================================================
-- 3. contacto_de
-- =====================================================================================
create or replace function private.contacto_de(p_ids text[])
returns table (persona_id text, rut text, telefono text, direccion text, email text, tarifa numeric, extra jsonb)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_quien uuid := (select auth.uid());
  v_ids text[];
  v_personas integer;
begin
  if v_quien is null or not (select private.es_miembro()) then
    raise exception 'no_es_miembro' using errcode = '42501';
  end if;
  select coalesce(pg_catalog.array_agg(distinct x.id), '{}') into v_ids
    from unnest(p_ids) as x (id) where x.id is not null;
  if pg_catalog.cardinality(v_ids) > 20 then
    raise exception 'hasta 20 personas por pedido' using errcode = '22023';
  end if;
  if pg_catalog.cardinality(v_ids) = 0 then
    return;
  end if;
  -- dos pedidos a la vez de la misma persona no se saltan el tope
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('lecturas_contacto:' || v_quien::text));
  select count(*) into v_personas from (
    select l.persona_id from private.lecturas_contacto l
     where l.user_id = v_quien and l.en > now() - interval '1 hour'
    union
    select unnest(v_ids)
  ) as t;
  if v_personas > 200 then
    raise exception 'tope_contactos' using errcode = 'VR016';
  end if;
  insert into private.lecturas_contacto (user_id, persona_id) select v_quien, unnest(v_ids);
  return query
    select c.persona_id, c.rut, c.telefono, c.direccion, c.email, c.tarifa, c.extra
      from public.contactos c where c.persona_id = any (v_ids);
end;
$$;
revoke execute on function private.contacto_de(text[]) from public, anon, service_role;
grant execute on function private.contacto_de(text[]) to authenticated;
comment on function private.contacto_de(text[]) is
  'S119: la fila completa de contactos de hasta 20 personas (solo miembros). Anota cada persona en lecturas_contacto; con más de 200 personas distintas en la última hora, VR016 sin nada.';

create or replace function public.contacto_de(p_ids text[])
returns table (persona_id text, rut text, telefono text, direccion text, email text, tarifa numeric, extra jsonb)
language sql
volatile
security invoker
set search_path = ''
as $$
  select * from private.contacto_de(p_ids);
$$;
revoke execute on function public.contacto_de(text[]) from public, anon;
grant execute on function public.contacto_de(text[]) to authenticated;
comment on function public.contacto_de(text[]) is
  'S119: la ficha y el editor leen el contacto de una persona (las de una fundida, juntas; hasta 20 ids). Queda en Auditoría. 42501 sin membresía; 22023 más de 20 ids; VR016 pasado el tope de 200 personas por hora.';

-- =====================================================================================
-- 4. contar_con_dato
-- =====================================================================================
create or replace function private.contar_con_dato(p_campo text, p_fuera text[])
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not (select private.es_miembro()) then
    raise exception 'no_es_miembro' using errcode = '42501';
  end if;
  -- las columnas de contactos que están en private.campos_sensibles()
  if p_campo is null or not (p_campo = any (array['rut', 'telefono', 'direccion', 'email'])) then
    raise exception 'campo no válido' using errcode = '22023';
  end if;
  return (
    select count(*) from public.contactos c
     where case p_campo when 'rut' then c.rut when 'telefono' then c.telefono when 'direccion' then c.direccion
             else c.email end is not null
       and not (c.persona_id = any (coalesce(p_fuera, '{}')))
  );
end;
$$;
revoke execute on function private.contar_con_dato(text, text[]) from public, anon, service_role;
grant execute on function private.contar_con_dato(text, text[]) to authenticated;
comment on function private.contar_con_dato(text, text[]) is
  'S119: cuántas filas de contactos tienen ese campo (rut, telefono, direccion o email), sin las de p_fuera. Solo miembros.';

create or replace function public.contar_con_dato(p_campo text, p_fuera text[] default '{}')
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select private.contar_con_dato(p_campo, p_fuera);
$$;
revoke execute on function public.contar_con_dato(text, text[]) from public, anon;
grant execute on function public.contar_con_dato(text, text[]) to authenticated;
comment on function public.contar_con_dato(text, text[]) is
  'S119: Auditoría y Kal.AI cuentan cuántos tienen teléfono, RUT, dirección o correo, sin bajar filas. p_fuera: ids que no se cuentan (lo editado se suma aparte). 42501 sin membresía; 22023 otro campo.';

-- =====================================================================================
-- 5. contactos_vistos (Auditoría)
-- =====================================================================================
create or replace function private.contactos_vistos(p_user_id uuid, p_desde timestamptz)
returns table (dia date, personas bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select private.rol_actual()) is distinct from 'admin' then
    raise exception 'solo_admin' using errcode = '42501';
  end if;
  -- una fila por día (hora de Chile) y la del período entero (dia null): una persona leída dos días cuenta una vez
  return query
    select (l.en at time zone 'America/Santiago')::date, count(distinct l.persona_id)
      from private.lecturas_contacto l
     where l.user_id = p_user_id and (p_desde is null or l.en >= p_desde)
     group by grouping sets (((l.en at time zone 'America/Santiago')::date), ())
     order by 1 desc nulls first;
end;
$$;
revoke execute on function private.contactos_vistos(uuid, timestamptz) from public, anon, service_role;
grant execute on function private.contactos_vistos(uuid, timestamptz) to authenticated;
comment on function private.contactos_vistos(uuid, timestamptz) is
  'S119: personas distintas cuyo contacto leyó p_user_id desde p_desde, por día y en total (dia null). Solo admin.';

create or replace function public.contactos_vistos(p_user_id uuid, p_desde timestamptz default null)
returns table (dia date, personas bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.contactos_vistos(p_user_id, p_desde);
$$;
revoke execute on function public.contactos_vistos(uuid, timestamptz) from public, anon;
grant execute on function public.contactos_vistos(uuid, timestamptz) to authenticated;
comment on function public.contactos_vistos(uuid, timestamptz) is
  'S119: Más → Auditoría: cuántos contactos vio alguien, por día (sin el dato). La fila con dia null es el período. 42501 si no es admin.';

-- =====================================================================================
-- 6. Retención
-- =====================================================================================
create or replace function private.limpiar_lecturas_contacto()
returns integer
language sql
set search_path = ''
as $$
  with b as (delete from private.lecturas_contacto where en < now() - interval '90 days' returning 1)
  select count(*)::integer from b;
$$;
revoke execute on function private.limpiar_lecturas_contacto() from public, anon, authenticated, service_role;
comment on function private.limpiar_lecturas_contacto() is
  'S119: borra las lecturas de contactos de más de 90 días. La corre pg_cron (limpiar-lecturas-contacto).';

create extension if not exists pg_cron;
select cron.schedule('limpiar-lecturas-contacto', '50 4 * * *', 'select private.limpiar_lecturas_contacto()');
