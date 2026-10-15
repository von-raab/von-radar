-- Supabase crea public.rls_auto_enable() (SECURITY DEFINER) en los proyectos nuevos. Expuesta en la Data API,
-- anon y authenticated podían ejecutarla. No la usa el Radar: se le quita el EXECUTE si existe.
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'rls_auto_enable') then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
