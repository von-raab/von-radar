-- S64 · H-seg 8 + H-bug 12 (base): confirmar_lista (migración confirmar_lista_solo_abierta).
--
--   * El cliente aprueba solo una propuesta abierta (borrador o enviada): una descartada sigue descartada. Desde S75
--     confirmar una descartada falla con 'lista_no_disponible' y no queda registrada (13_propuesta_descartada).
--   * El cambio de estado que hace el cliente no sube `version`: el autoguardado del dueño, que guarda con la
--     versión que leyó, sigue funcionando después de la confirmación.
--   * Un cambio normal del equipo sigue subiendo la versión (y también un cambio de estado hecho por el equipo).
--
-- Todo sintético, con sus propios usuarios: no depende del seed.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('e6400000-0000-4000-8000-000000000011', 'prueba64.lista@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol) values ('prueba64.lista@vonraab.com', 'equipo');
insert into public.personas (id, usuario, usuario_norm) values ('prueba64:l1', 'sintetica_64l', 'sintetica_64l');
insert into public.propuestas (id, nombre, estado, seleccion) overriding system value values
  (990641, 'Prueba 64 enviada', 'enviada', '["prueba64:l1"]'),
  (990642, 'Prueba 64 descartada', 'descartada', '["prueba64:l1"]'),
  (990643, 'Prueba 64 borrador', 'borrador', '["prueba64:l1"]');

-- S81: un miembro equipo ve y edita solo donde es responsable (quién ve qué: 16_responsables.test.sql). Acá se
-- prueba otra cosa, así que el equipo de esta prueba queda a cargo de sus campañas y propuestas.
insert into public.responsables (propuesta_id, user_id)
  select p.id, m.user_id from public.propuestas p cross join public.miembros m
   where p.id in (990641, 990642, 990643) and m.email like 'prueba64.lista@%' and m.user_id is not null;

set local role authenticated;
set local request.jwt.claims to '{"sub":"e6400000-0000-4000-8000-000000000011","role":"authenticated"}';
do $$
begin
  perform set_config('prueba.enviada', public.crear_enlace_publico('lista', 990641)->>'token', true);
  perform set_config('prueba.descartada', public.crear_enlace_publico('lista', 990642)->>'token', true);
  perform set_config('prueba.borrador', public.crear_enlace_publico('lista', 990643)->>'token', true);
end $$;
-- El dueño guarda una vez: la propuesta queda firmada por él y en una versión conocida.
update public.propuestas set nombre = 'Prueba 64 enviada (v2)' where id = 990641;
reset role;
select is((select version from public.propuestas where id = 990641), 2, 'antes de confirmar: versión 2');

-- =======================================================================================
-- 1. El cliente confirma (anon)
-- =======================================================================================
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select isnt(public.confirmar_lista(current_setting('prueba.enviada'))->>'confirmada_en', null, 'confirma la enviada');
select throws_ok($$select public.confirmar_lista(current_setting('prueba.descartada'))$$, 'P0001', 'lista_no_disponible',
  'S75: confirmar una descartada se rechaza (su lista está cerrada)');
select isnt(public.confirmar_lista(current_setting('prueba.borrador'))->>'confirmada_en', null, 'confirma el borrador');
reset role;

select is((select estado from public.propuestas where id = 990641), 'aprobada', 'la enviada queda aprobada');
select is((select estado from public.propuestas where id = 990643), 'aprobada', 'el borrador queda aprobado');
select is((select estado from public.propuestas where id = 990642), 'descartada', 'la descartada sigue descartada');
select is((select count(*)::int from public.confirmaciones_cliente where propuesta_id = 990642), 0,
  'S75: la confirmación de la descartada no queda registrada');

select is((select version from public.propuestas where id = 990641), 2, 'la confirmación del cliente no sube la versión');
select is((select version from public.propuestas where id = 990643), 1, 'tampoco en el borrador');
select is(coalesce(current_setting('radar.cambio_del_cliente', true), ''), '', 'la marca del cambio del cliente no queda puesta');

-- =======================================================================================
-- 2. El autoguardado del dueño, con la versión que leyó antes de la confirmación
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e6400000-0000-4000-8000-000000000011","role":"authenticated"}';
select isnt_empty(
  $$update public.propuestas set nombre = 'Prueba 64 enviada (v3)', seleccion = '["prueba64:l1"]'
     where id = 990641 and version = 2 returning 1$$,
  'el autoguardado con la versión leída sigue guardando'
);
reset role;
select is((select version from public.propuestas where id = 990641), 3, 'y ese guardado sí sube la versión');
select is((select estado from public.propuestas where id = 990641), 'aprobada', 'sin pisar la aprobación del cliente');

-- =======================================================================================
-- 3. Un cambio de estado del equipo sigue siendo un cambio con versión
-- =======================================================================================
set local role authenticated;
set local request.jwt.claims to '{"sub":"e6400000-0000-4000-8000-000000000011","role":"authenticated"}';
update public.propuestas set estado = 'enviada' where id = 990643;
reset role;
select is((select version from public.propuestas where id = 990643), 2, 'el equipo cambia el estado: sube la versión');

select * from finish();
rollback;
