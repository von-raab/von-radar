-- Revisión v5.1 de S103 (migración borrador_y_papelera; docs/historia/slices/S103-deshacer-que-restaura.md, Notas de ejecución).
--
--   Vaciar el link   una pieza Por revisar o Aprobada (o publicada desde una de esas) no se queda sin borrador: vaciar
--                    el link responde VR014 falta_borrador. Antes, en una aprobada, la regla de C4 la pasaba a Por
--                    revisar sin link y el cliente la veía en su enlace para aprobar nada.
--   C4 limpia        un link nuevo en una aprobada la vuelve a Por revisar y borra quién la aprobó y cuándo (era el
--                    visto bueno del link de antes).
--   Restaurar        una pieza que vuelve de la papelera sin publicación y se vincula a una que llegó mientras tanto
--                    anota "publicada" en el Historial (con sin_aprobar si corresponde), como cualquier pieza que se
--                    vincula. La que vuelve con la publicación que ya tenía no anota nada (ya está en el Historial).
--
-- Todo sintético: C crea la campaña (equipo).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, aud, role) values
  ('c1110000-0000-4000-8000-00000000000c', 'prueba111.crea@vonraab.com', 'authenticated', 'authenticated');
insert into public.miembros (email, rol, nombre) values ('prueba111.crea@vonraab.com', 'equipo', 'Crea Cientoonce');
update public.config_equipo set exigir_codigo_admins = false where id;

\ir _como.psql
create function pruebas.como(p_quien text) returns void language sql as $$
  select pruebas.como_sub('c1110000-0000-4000-8000-00000000000c') $$;
grant execute on function pruebas.como(text) to authenticated, anon;
create table pruebas.fichas (clave text primary key, valor text);
grant select, insert, update on pruebas.fichas to authenticated, anon;
create function pruebas.id(p_clave text) returns bigint language sql stable as $$
  select valor::bigint from pruebas.fichas where clave = p_clave $$;
create function pruebas.ids(p_clave text) returns bigint[] language sql stable as $$
  select valor::bigint[] from pruebas.fichas where clave = p_clave $$;
grant execute on function pruebas.id(text), pruebas.ids(text) to authenticated, anon;

insert into public.personas (id, usuario, usuario_norm, origen) values
  ('p111:p1', 'sintetica_1111', 'sintetica_1111', 'manual'),
  ('p111:p2', 'sintetica_1112', 'sintetica_1112', 'manual');

set local role authenticated;
select pruebas.como('C');
insert into public.campanas (id, nombre, origen, extra) values ('p111:camp', 'Campaña 111', 'radar', '{"aprobacion": true}');
insert into public.campana_creadores (campana_id, persona_id) values ('p111:camp', 'p111:p1'), ('p111:camp', 'p111:p2');
insert into public.piezas_plan (campana_id, persona_id, red, formato, fecha, orden) values
  ('p111:camp', 'p111:p1', 'INSTA', 'Post', '2027-06-01', 0),
  ('p111:camp', 'p111:p2', 'INSTA', 'Reel', '2027-06-02', 0);
insert into pruebas.fichas select 'post', id::text from public.piezas_plan where persona_id = 'p111:p1';
insert into pruebas.fichas select 'reel', id::text from public.piezas_plan where persona_id = 'p111:p2';

-- =======================================================================================
-- 1. Vaciar el link de una pieza que lo necesita
-- =======================================================================================
update public.piezas_plan set borrador_link = 'https://example.com/111/a' where id = pruebas.id('post');
select lives_ok($$update public.piezas_plan set borrador_link = null where id = pruebas.id('post')$$,
  'en Pendiente el link se puede vaciar');
update public.piezas_plan set borrador_link = 'https://example.com/111/a' where id = pruebas.id('post');
select public.cambiar_estado_pieza(pruebas.id('post'), 'por_revisar');
select throws_ok($$update public.piezas_plan set borrador_link = null where id = pruebas.id('post')$$,
  'VR014', 'falta_borrador', 'en Por revisar no se vacía: falta_borrador');
select public.cambiar_estado_pieza(pruebas.id('post'), 'aprobada');
select throws_ok($$update public.piezas_plan set borrador_link = null where id = pruebas.id('post')$$,
  'VR014', 'falta_borrador', 'en Aprobada tampoco (antes la pasaba a Por revisar sin link)');
select results_eq($$select estado, borrador_link from public.piezas_plan where id = pruebas.id('post')$$,
  $$values ('aprobada'::text, 'https://example.com/111/a'::text)$$, 'y queda aprobada con su link');

-- =======================================================================================
-- 2. C4: el link nuevo en una aprobada la vuelve a Por revisar sin quién la aprobó
-- =======================================================================================
select isnt((select revisado_por from public.piezas_plan where id = pruebas.id('post')), null::uuid,
  'aprobada: la base anotó quién la aprobó');
update public.piezas_plan set borrador_link = 'https://example.com/111/b' where id = pruebas.id('post');
select results_eq(
  $$select estado, revisado_por, revisado_en from public.piezas_plan where id = pruebas.id('post')$$,
  $$values ('por_revisar'::text, null::uuid, null::timestamptz)$$,
  'un link nuevo la vuelve a Por revisar y borra quién la aprobó y cuándo');
select public.cambiar_estado_pieza(pruebas.id('post'), 'cambios', 'Más corto');
select lives_ok($$update public.piezas_plan set borrador_link = null where id = pruebas.id('post')$$,
  'en Cambios pedidos el link se puede vaciar (pasar a Por revisar pide uno)');
select results_eq($$select estado, borrador_link from public.piezas_plan where id = pruebas.id('post')$$,
  $$values ('cambios'::text, null::text)$$, 'y sigue en Cambios pedidos');

-- =======================================================================================
-- 3. Restaurar: la que se vincula al volver anota "publicada"
-- =======================================================================================
insert into pruebas.fichas select 'papelera_reel', array_agg(q.papelera)::text
  from public.quitar_piezas_plan(array[pruebas.id('reel')]) q;
-- mientras está en la papelera llega su publicación (queda libre: no hay pieza a la cual vincularse)
reset role;
insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link)
  values ('p111:p2', 'p111:camp', 'INSTA', 'reel', '2027-06-02', 'https://example.com/111/pub-reel');
set local role authenticated;
select pruebas.como('C');
select public.restaurar_piezas_plan(pruebas.ids('papelera_reel'));
select results_eq(
  $$select estado, extra -> 'sin_aprobar' from public.piezas_plan where id = pruebas.id('reel')$$,
  $$values ('publicada'::text, 'true'::jsonb)$$, 'vuelve vinculada y sin aprobar');
reset role;
select results_eq(
  $$select h.detalle ->> 'cambio', h.detalle -> 'sin_aprobar' from public.historial h
     where h.campana_id = 'p111:camp' and h.accion = 'pieza' and (h.detalle ->> 'plan_id')::bigint = pruebas.id('reel')
     order by h.id$$,
  $$values ('comprometida'::text, null::jsonb), ('publicada'::text, 'true'::jsonb)$$,
  'el Historial anota que se publicó (sin aprobar), sin repetir "comprometida"');
select is((select h.detalle ->> 'pieza_id' from public.historial h
            where h.campana_id = 'p111:camp' and h.detalle ->> 'cambio' = 'publicada'
              and (h.detalle ->> 'plan_id')::bigint = pruebas.id('reel')),
  (select pieza_id::text from public.piezas_plan where id = pruebas.id('reel')), 'con su publicación');

-- La que vuelve con la publicación que ya tenía no anota nada nuevo.
set local role authenticated;
select pruebas.como('C');
insert into pruebas.fichas select 'papelera_reel2', array_agg(q.papelera)::text
  from public.quitar_piezas_plan(array[pruebas.id('reel')]) q;
select public.restaurar_piezas_plan(pruebas.ids('papelera_reel2'));
reset role;
select is((select count(*)::int from public.historial h
            where h.campana_id = 'p111:camp' and (h.detalle ->> 'plan_id')::bigint = pruebas.id('reel')), 2,
  'volver con su misma publicación no repite "publicada"');

select * from finish();
rollback;
