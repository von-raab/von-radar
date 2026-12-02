-- S64 · H-seg 11: lista_publica ya no entrega la foto (migración lista_publica_sin_foto).
--
-- Antes devolvía personas.foto si era una URL https: un pixel de rastreo hacia un tercero en el navegador del
-- cliente (y la CSP de producción la bloqueaba igual). Decisión del PRD v4: la lista pública muestra iniciales.
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e6400000-0000-4000-8000-000000000031', 'prueba64.foto@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba64.foto@vonraab.com', 'equipo');
insert into public.personas (id, usuario, usuario_norm, seg, foto) values
  ('prueba64:f1', 'sintetica_64f1', 'sintetica_64f1', 1000, 'https://example.com/pixel-64.webp'),
  ('prueba64:f2', 'sintetica_64f2', 'sintetica_64f2', 2000, 'personas/prueba64:f2.webp');
insert into public.propuestas (id, nombre, seleccion) overriding system value values
  (990645, 'Prueba 64 fotos', '["prueba64:f1","prueba64:f2"]');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990645) and m.email like 'prueba64.foto@%' and m.user_id is not null;

set local role authenticated;
select pruebas.claims('{"sub":"e6400000-0000-4000-8000-000000000031","role":"authenticated"}');
do $$
begin
  perform set_config('prueba.lista', public.crear_enlace_publico('lista', 990645)->>'token', true);
end $$;
reset role;

set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is(
  (select array(select jsonb_object_keys(public.lista_publica(current_setting('prueba.lista'))->'creadores'->0) order by 1)),
  -- 2026-11-16 (lista_publica_fundidos): más `redes`
  array['audiencia', 'comentario', 'decision', 'er', 'id', 'porque', 'red', 'redes', 'seguidores', 'tramo', 'usuario'],
  'cada creador trae lo de siempre, sin foto'
);
select is(
  (select count(*)::int from jsonb_array_elements(public.lista_publica(current_setting('prueba.lista'))->'creadores') x
    where x ? 'foto'),
  0, 'ningún creador trae foto'
);
select is(position('example.com' in public.lista_publica(current_setting('prueba.lista'))::text), 0,
  'una foto con URL externa no sale');
select is(position('personas/' in public.lista_publica(current_setting('prueba.lista'))::text), 0,
  'tampoco la ruta del bucket privado');
select is(public.lista_publica(current_setting('prueba.lista'))->'creadores'->0->>'usuario', 'sintetica_64f1',
  'el usuario sigue (de ahí salen las iniciales)');
reset role;

select * from finish();
rollback;
