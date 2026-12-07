-- S64 · H-seg 6: cuentas.red solo acepta las cuatro redes del Radar (migración cuentas_red_valida).
--
-- `red` se pinta en el ícono de cada cuenta (ui/redes.js). El front ya la escapa; la base además corta cualquier valor
-- que no sea una llave de RED: INSTA, TIK_TOK, YOUTUBE o TWEET (los únicos que hay en producción).
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
\ir _como.psql
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e6400000-0000-4000-8000-000000000001', 'prueba64.red@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba64.red@vonraab.com', 'equipo');
insert into public.personas (id, usuario, usuario_norm, origen) values ('prueba64:red', 'sintetica_64r', 'sintetica_64r', 'import');

select col_has_check('public', 'cuentas', 'red', 'cuentas.red tiene un check');

-- Como postgres (el importador): las cuatro redes entran, otra cosa no.
select lives_ok(
  $$insert into public.cuentas (persona_id, red, usuario, usuario_norm) values
      ('prueba64:red', 'INSTA', 'r64a', 'r64a'), ('prueba64:red', 'TIK_TOK', 'r64b', 'r64b'),
      ('prueba64:red', 'YOUTUBE', 'r64c', 'r64c'), ('prueba64:red', 'TWEET', 'r64d', 'r64d')$$,
  'INSTA, TIK_TOK, YOUTUBE y TWEET entran'
);
select throws_ok(
  $$insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('prueba64:red', 'FACEBOOK', 'r64e', 'r64e')$$,
  '23514', null::text, 'una red desconocida no entra'
);
select throws_ok(
  $$insert into public.cuentas (persona_id, red, usuario, usuario_norm) values ('prueba64:red', 'insta', 'r64f', 'r64f')$$,
  '23514', null::text, 'en minúsculas tampoco: son las llaves exactas'
);

-- Un miembro por la API: tampoco puede meter HTML en la red, ni al crear ni al editar.
set local role authenticated;
select pruebas.claims('{"sub":"e6400000-0000-4000-8000-000000000001","role":"authenticated"}');
select throws_ok(
  $$insert into public.cuentas (persona_id, red, usuario, usuario_norm)
    values ('prueba64:red', '"/><img src=x onerror=alert(1)>', 'r64g', 'r64g')$$,
  '23514', null::text, 'un miembro no crea una cuenta con HTML en la red'
);
reset role;
select throws_ok(
  $$update public.cuentas set red = '"/><img src=x>' where persona_id = 'prueba64:red' and red = 'INSTA'$$,
  '23514', null::text, 'tampoco se cambia una red existente por otra cosa'
);

select * from finish();
rollback;
