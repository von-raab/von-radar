-- S69 · errores_cliente: que alguien la mire y que no crezca para siempre (P10).
--
--   public.errores_recientes()        cuántos errores llegaron en las últimas 24 h. Solo un número: ni mensajes, ni
--                                     usuarios, ni vistas. La ejecuta cualquier miembro (la vigía diaria entra como
--                                     `equipo`, que no lee la tabla) y avisa en un issue si pasan de 20.
--                                     security definer porque `equipo` no lee errores_cliente (la RLS deja solo a
--                                     admin); valida la membresía adentro y devuelve solo el conteo. search_path vacío.
--   private.limpiar_errores_cliente() borra los de más de 90 días y devuelve cuántos. No se llama desde la API.
--   pg_cron                           la corre cada día a las 03:30 UTC (job `limpiar-errores-cliente`).

create or replace function public.errores_recientes()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.es_miembro()) then
    raise exception 'Solo para miembros del equipo' using errcode = '42501';
  end if;
  return (
    select count(*)::integer from public.errores_cliente e
    where e.creado > now() - interval '24 hours'
  );
end;
$$;
comment on function public.errores_recientes() is
  'S69: cuántos errores de la app llegaron en las últimas 24 h (solo el número). Para miembros; la usa la vigía diaria.';
revoke execute on function public.errores_recientes() from public, anon, authenticated;
grant execute on function public.errores_recientes() to authenticated, service_role;

create or replace function private.limpiar_errores_cliente()
returns integer
language sql
security invoker
set search_path = ''
as $$
  with borrados as (
    delete from public.errores_cliente e
    where e.creado < now() - interval '90 days'
    returning 1
  )
  select count(*)::integer from borrados;
$$;
comment on function private.limpiar_errores_cliente() is
  'S69: borra los errores_cliente de más de 90 días. La corre pg_cron cada día (limpiar-errores-cliente).';
revoke execute on function private.limpiar_errores_cliente() from public, anon, authenticated;

create extension if not exists pg_cron;

-- cron.schedule con nombre reemplaza el job si ya existe: la migración se puede volver a aplicar.
select cron.schedule('limpiar-errores-cliente', '30 3 * * *', 'select private.limpiar_errores_cliente()');
