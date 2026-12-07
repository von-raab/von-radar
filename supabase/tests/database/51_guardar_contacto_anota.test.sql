-- Revisión del 2026-12-02 (migración guardar_contacto_anota_la_lectura): guardar_contacto devuelve la ficha, así que
-- pasa por la misma puerta que contacto_de (S119): queda anotado en "Contactos vistos" y con el tope.
--
--   * Guardar anota a la persona en private.lecturas_contacto (Auditoría), aunque el cambio no cambie nada.
--   * Pasado el tope (fuera de sus campañas), VR016: ni guarda ni devuelve la ficha.
--   * Quien ya abrió la ficha en la hora (el editor) guarda igual en el tope: esa persona ya está anotada.
--
-- Todo sintético: E equipo, sin campañas.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c5100000-0000-4000-8000-00000000000e', 'prueba51.equipo@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba51.equipo@vonraab.com', 'equipo');

\ir _como.psql
create function pruebas.como(p_quien text) returns void language sql as $$
  select pruebas.como_sub('c5100000-0000-4000-8000-00000000000e', 'aal1') $$;
grant execute on function pruebas.como(text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen)
select 'p51:' || g, 'sintetica_51_' || g, 'sintetica_51_' || g, 'import' from generate_series(1, 3) g;
insert into public.contactos (persona_id, telefono, email)
select 'p51:' || g, '+00 0 0000 05' || g, null from generate_series(1, 3) g;

-- =======================================================================================
-- 1. Guardar anota la lectura
-- =======================================================================================
set local role authenticated;
select pruebas.como('E');
select ok((public.guardar_contacto('p51:1', '{"email": null}')) ? 'fila',
  'un cambio que no cambia nada igual devuelve la fila');
reset role;
select is((select count(*)::int from private.lecturas_contacto
            where user_id = 'c5100000-0000-4000-8000-00000000000e' and persona_id = 'p51:1'), 1,
  'y queda anotado en Contactos vistos');

-- =======================================================================================
-- 2. El tope vale también para guardar
-- =======================================================================================
-- E ya leyó 1998 más fuera de sus campañas en la última hora: con p51:1, 1999; p51:2 es la 2000 y p51:3 la 2001
insert into private.lecturas_contacto (user_id, persona_id)
select 'c5100000-0000-4000-8000-00000000000e', 'relleno51:' || g from generate_series(1, 1998) g;
set local role authenticated;
select pruebas.como('E');
select ok((public.guardar_contacto('p51:2', '{"email": "ficticio512@example.com"}')) ? 'fila',
  'la persona 2000 de la hora se guarda');
select throws_ok($$select public.guardar_contacto('p51:3', '{"email": "ficticio513@example.com"}')$$, 'VR016', null::text,
  'la 2001: VR016, sin guardar ni devolver la ficha');
select ok((public.guardar_contacto('p51:1', '{"email": "ficticio511@example.com"}')) ? 'fila',
  'quien ya estaba anotado en la hora (abrió la ficha) guarda igual en el tope');
reset role;
select is((select email from public.contactos where persona_id = 'p51:3'), null::text, 'lo frenado no se guardó');

select * from finish();
rollback;
