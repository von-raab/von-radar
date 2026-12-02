-- S119, ajuste del 2026-12-02 (docs/slices/S119-contactos-de-a-uno.md, "Ajuste 2026-12-02"). El dueño: quien trabaja
-- con los contactos no tiene que toparse con barreras; la protección es contra quien entra con una sesión robada o
-- intenta sacar la base entera. Redefine solo private.contacto_de (la de public la llama igual):
--
--   1. Los creadores de las campañas que quien llama ve (private.campanas_visibles(): importadas, creadas por él o a su
--      cargo; la misma regla de la RLS de campana_creadores, S81) se leen sin tope, de a uno o en grupo.
--   2. Fuera de esas campañas (recorrer la base general, lo que haría una sesión robada) el tope sube de 200 a 2000
--      personas distintas por hora. Por qué 2000: abrir una ficha con su contacto y cerrarla toma 137 ms en la pantalla
--      (medido con Playwright contra la base de mentira, 40 fichas: es lo que haría un script, ~26.000 por hora); una
--      persona que solo hace clic, mira y cierra (3 s por ficha, sin leer) llega a 1200 por hora y el trabajo intenso de
--      verdad (6 a 10 s por ficha en Creadores, Scouting o la ficha) a 360–600. 2000 es más de 3 veces el trabajo
--      intenso y queda sobre lo que una persona alcanza a abrir; la base entera (~6.500) toma más de 3 horas.
--   3. Un admin no tiene tope. Todo se sigue anotando en private.lecturas_contacto (Auditoría, "Contactos vistos"),
--      también lo de las campañas: si alguien arma una campaña con media base para leerla, queda a la vista.
--   4. Hasta 1000 ids por llamada (antes 20): una campaña entera de una vez. Es un límite del pedido, no un tope.
--
-- Vuelta atrás: la definición de private.contacto_de de 20261202125936_contactos_de_a_uno.sql.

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
  v_fuera integer;
begin
  if v_quien is null or not (select private.es_miembro()) then
    raise exception 'no_es_miembro' using errcode = '42501';
  end if;
  select coalesce(pg_catalog.array_agg(distinct x.id), '{}') into v_ids
    from unnest(p_ids) as x (id) where x.id is not null;
  if pg_catalog.cardinality(v_ids) > 1000 then
    raise exception 'hasta 1000 personas por pedido' using errcode = '22023';
  end if;
  if pg_catalog.cardinality(v_ids) = 0 then
    return;
  end if;
  if (select private.rol_actual()) is distinct from 'admin' then
    -- dos pedidos a la vez de la misma persona no se saltan el tope
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('lecturas_contacto:' || v_quien::text));
    -- personas distintas de la última hora (lo leído y lo pedido), sin las de sus campañas
    select count(*) into v_fuera from (
      select l.persona_id from private.lecturas_contacto l
       where l.user_id = v_quien and l.en > now() - interval '1 hour'
      union
      select unnest(v_ids)
      except
      select cc.persona_id from public.campana_creadores cc
       where cc.campana_id in (select private.campanas_visibles())
    ) as t;
    if v_fuera > 2000 then
      raise exception 'tope_contactos' using errcode = 'VR016';
    end if;
  end if;
  insert into private.lecturas_contacto (user_id, persona_id) select v_quien, unnest(v_ids);
  return query
    select c.persona_id, c.rut, c.telefono, c.direccion, c.email, c.tarifa, c.extra
      from public.contactos c where c.persona_id = any (v_ids);
end;
$$;
comment on function private.contacto_de(text[]) is
  'S119: la fila completa de contactos de hasta 1000 personas (solo miembros), anotada en lecturas_contacto. Sin tope para los creadores de las campañas que ve y para un admin; fuera de eso, más de 2000 personas distintas en la última hora: VR016 sin nada.';
comment on function public.contacto_de(text[]) is
  'S119: la ficha y el editor leen el contacto de una persona (las de una fundida, juntas; hasta 1000 ids). Queda en Auditoría. 42501 sin membresía; 22023 más de 1000 ids; VR016 pasadas 2000 personas por hora fuera de sus campañas.';
