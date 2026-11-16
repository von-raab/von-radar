-- seed.sql · Datos SINTÉTICOS para desarrollo local y CI.
--
-- Nada de esto es real: nombres inventados, contactos con dominios de ejemplo (`example.com`),
-- RUT con el texto FICTICIO y links a `example.com`. Nunca copies datos reales acá.
--
-- Lo aplica `supabase db reset` en local y en la CI. Nunca se aplica al proyecto real: no uses
-- `db push --include-seed` (ver docs/supabase.md).

-- =====================================================================================
-- 1. Usuarios: uno `equipo`, uno `admin`, uno sin membresía y uno `equipo` solo para la actividad (S20)
-- =====================================================================================
-- Con email y contraseña (S18), los tres con la misma contraseña sintética, que solo existe en el
-- Supabase local y en la CI: los E2E entran con ella (pruebas/sesiones.mjs). Se insertan directo en
-- auth.users, así que no pasan por el hook de registro: por eso puede existir el usuario sin membresía,
-- que representa a alguien que el admin sacó de `miembros`.
-- Los tokens van en '' y no en null: Supabase Auth no acepta null en esas columnas al leer el usuario.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select
  '00000000-0000-0000-0000-000000000000', u.id::uuid, 'authenticated', 'authenticated', u.email,
  extensions.crypt('Semilla-Radar-2026', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.nombre), now(), now(),
  '', '', '', '', '', '', '', ''
from (values
  ('5eed0000-0000-4000-8000-000000000001', 'ficticio.equipo@vonraab.com', 'Equipo Ficticio'),
  ('5eed0000-0000-4000-8000-000000000002', 'ficticio.admin@vonraab.com', 'Admin Ficticio'),
  ('5eed0000-0000-4000-8000-000000000003', 'ficticio.sinacceso@vonraab.com', 'Sin Acceso Ficticio'),
  ('5eed0000-0000-4000-8000-000000000004', 'ficticio.actividad@vonraab.com', 'Actividad Ficticia'),
  ('5eed0000-0000-4000-8000-000000000005', 'ficticio.equipo2@vonraab.com', 'Equipo Dos Ficticio')
) as u (id, email, nombre);

-- La identidad "email" de cada uno, como la crea Supabase Auth al dar de alta un usuario con contraseña.
insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id::text, u.id,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users u
where u.id::text like '5eed0000-%';

-- El trigger `completar_user_id` vincula cada fila con su usuario por el correo.
-- `ficticio.actividad` lo usa un solo E2E (S20): cuenta su actividad en Auditoría sin que otros tests le sumen.
insert into public.miembros (email, rol, nombre) values
  ('ficticio.equipo@vonraab.com', 'equipo', 'Equipo Ficticio'),
  ('ficticio.admin@vonraab.com', 'admin', 'Admin Ficticio'),
  ('ficticio.actividad@vonraab.com', 'equipo', 'Actividad Ficticia'),
  -- S81: un segundo `equipo`, para los E2E de responsables (quién ve qué: el ajeno y el asignado).
  ('ficticio.equipo2@vonraab.com', 'equipo', 'Equipo Dos Ficticio');

-- =====================================================================================
-- 2. 50 personas inventadas, con sus cuentas y algunos contactos
-- =====================================================================================
insert into public.personas (id, usuario, usuario_norm, nombre, tramo, seg, er, comuna, nicho, origen, personalidad, extra)
select
  case when n % 3 = 0 then 'tt:' else 'ig:' end || 'sintetica_' || lpad(n::text, 2, '0'),
  'sintetica_' || lpad(n::text, 2, '0'),
  'sintetica_' || lpad(n::text, 2, '0'),
  (array['Ana', 'Bruno', 'Carla', 'Diego', 'Elena', 'Facundo', 'Gala', 'Hugo', 'Inés', 'Julián'])[1 + n % 10]
    || ' Ficticia ' || lpad(n::text, 2, '0'),
  case
    when seg < 10000 then 'Nano'
    when seg < 100000 then 'Micro'
    when seg < 1000000 then 'Macro'
    else 'Celebrity'
  end,
  seg,
  round((5 + (n * 37) % 90) / 1000.0, 4),
  (array['Providencia', 'Ñuñoa', 'Las Condes', 'Santiago', 'Valparaíso'])[1 + n % 5],
  (array['moda', 'belleza', 'gastronomía', 'deporte', 'viajes', 'humor'])[1 + n % 6],
  case when n in (49, 50) then 'manual' else 'import' end,
  case when n % 7 = 0 then '["cercana","humor"]'::jsonb else '[]'::jsonb end,
  jsonb_build_object('sc', n % 2, 'ficha_envio', (n % 4 = 0)::int)
from (
  select n, case when n > 46 then 1000000 + n * 25000 else 1500 + (n * 7919) % 300000 end as seg
  from generate_series(1, 50) as n
) as g;

-- Una cuenta por persona, en la red de su id.
insert into public.cuentas (persona_id, red, usuario, usuario_norm, link, seg, er, tramo, audiencia)
select
  p.id,
  case when p.id like 'tt:%' then 'TIK_TOK' else 'INSTA' end,
  p.usuario,
  p.usuario_norm,
  'https://example.com/' || case when p.id like 'tt:%' then 'tiktok/' else 'instagram/' end || p.usuario,
  p.seg,
  p.er,
  p.tramo,
  case when right(p.usuario, 1) in ('0', '5') then
    jsonb_build_object(
      'edades', jsonb_build_array(0.10, 0.35, 0.30, 0.15, 0.10),
      'paises', jsonb_build_array(jsonb_build_array('Chile', 0.82), jsonb_build_array('Argentina', 0.06)),
      'ciudades', jsonb_build_array(jsonb_build_array('Santiago', 0.55)),
      'muj', 0.64)
  else '{}'::jsonb end
from public.personas p;

-- Cada quinta persona tiene además una cuenta de TikTok (o de Instagram, si su id es de TikTok).
insert into public.cuentas (persona_id, red, usuario, usuario_norm, link, seg, er, tramo, audiencia_manual)
select
  p.id,
  case when p.id like 'tt:%' then 'INSTA' else 'TIK_TOK' end,
  p.usuario || '.dos',
  p.usuario_norm || '.dos',
  'https://example.com/otra-red/' || p.usuario,
  p.seg / 3,
  p.er,
  p.tramo,
  case when p.usuario like '%10' then '{"muj":"60","paises":"Chile 80, Perú 10"}'::jsonb else '{}'::jsonb end
from public.personas p
where right(p.usuario, 1) in ('0', '5');

insert into public.contactos (persona_id, rut, telefono, direccion, email, tarifa, extra)
select
  p.id,
  'FICTICIO-' || right(p.usuario, 2),
  '+00 0 0000 00' || right(p.usuario, 2),
  'Calle Ficticia ' || right(p.usuario, 2) || ', Comuna de Prueba',
  p.usuario || '@example.com',
  case when right(p.usuario, 1)::int % 4 = 0 then 150000 else null end,
  '{"nombre_ficha":"Ficha sintética"}'::jsonb
from public.personas p
where right(p.usuario, 1)::int % 2 = 0;

-- =====================================================================================
-- 3. Dos campañas, sus creadores y algunas piezas
-- =====================================================================================
-- Nombres propios del seed: los E2E (S18) cargan además el fixture del importador, que trae su
-- "Campaña Sintética Uno", y la app une cada participación con su campaña por el nombre.
insert into public.campanas (id, nombre, tipo, cliente, desde, hasta, redes, origen, influencers, perfiles, activos, piezas, impresiones, emv, carga)
values
  ('camp-sintetica-1', 'Campaña Semilla Uno', 'campana', 'Cliente Ficticio A',
   '2026-08-01', '2026-08-31', 'Instagram, TikTok', 'import', 10, 11, 8, 6, 420000, 1850000, '2026-09-01'),
  ('camp-sintetica-2', 'Pool Semilla', 'pool_scouting', 'Cliente Ficticio B',
   null, null, 'Instagram', 'radar', 5, 5, null, null, null, null, '2026-10-01');

insert into public.campana_creadores (campana_id, persona_id, piezas, activado, publico, impresiones, emv)
select 'camp-sintetica-1', p.id, 2, true, right(p.usuario, 2)::int <= 8, 40000, 180000
from public.personas p
where right(p.usuario, 2)::int between 1 and 10;

insert into public.campana_creadores (campana_id, persona_id, piezas)
select 'camp-sintetica-2', p.id, 1
from public.personas p
where right(p.usuario, 2)::int between 11 and 15;

insert into public.piezas (persona_id, campana_id, red, tipo, fecha, link, impresiones, alcance, likes, comentarios, compartidos, er, emv)
select
  p.id, 'camp-sintetica-1',
  case when p.id like 'tt:%' then 'TIK_TOK' else 'INSTA' end,
  'reel', date '2026-08-10' + right(p.usuario, 2)::int,
  'https://example.com/pieza/' || p.usuario,
  70000, 52000, 3100, 85, 40, 0.045, 300000
from public.personas p
where right(p.usuario, 2)::int between 1 and 6;

-- =====================================================================================
-- 4. Trabajo del equipo: propuestas, ediciones, despachos y actividad
-- =====================================================================================
insert into public.propuestas (owner, nombre, estado, brief, seleccion)
values
  ('5eed0000-0000-4000-8000-000000000001', 'Propuesta sintética de moda', 'borrador',
   '{"cli":"Cliente Ficticio A","camp":"Primavera","comuna":"","nicho":"moda","red":"","min":5000,"pres":0,"pz":2,"soloDesp":false,"tramos":["Micro"]}',
   '["ig:sintetica_01","ig:sintetica_02","tt:sintetica_03"]'),
  ('5eed0000-0000-4000-8000-000000000002', 'Propuesta sintética de deporte', 'enviada',
   '{"cli":"Cliente Ficticio B","camp":"Verano","comuna":"","nicho":"deporte","red":"INSTA","min":0,"pres":2000000,"pz":1,"soloDesp":true,"tramos":[]}',
   '["ig:sintetica_04","ig:sintetica_05"]');

insert into public.ediciones (persona_id, campo, valor, autor)
values
  ('ig:sintetica_01', 'nombre', '"Ana Ficticia Uno"', '5eed0000-0000-4000-8000-000000000001'),
  ('ig:sintetica_02', 'nicho', '"belleza"', '5eed0000-0000-4000-8000-000000000001'),
  ('tt:sintetica_03', 'seg', '25000', '5eed0000-0000-4000-8000-000000000002');

insert into public.despachos (persona_id, archivo, hoja, nombre, rut, telefono, comuna, producto, bultos, fecha)
values
  ('ig:sintetica_02', 'despachos-sinteticos.xlsx', 'Hoja 1', 'Bruno Ficticio', 'FICTICIO-02', '+00 0 0000 0002', 'Ñuñoa', 'Kit de prueba', 1, '2026-09-10'),
  ('ig:sintetica_04', 'despachos-sinteticos.xlsx', 'Hoja 1', 'Diego Ficticio', 'FICTICIO-04', '+00 0 0000 0004', 'Santiago', 'Kit de prueba', 2, '2026-09-11'),
  (null, 'despachos-sinteticos.xlsx', 'Hoja 2', 'Persona Ficticia Sin Cruce', 'FICTICIO-99', '+00 0 0000 0099', 'Valparaíso', 'Muestra de prueba', 1, '2026-09-12');

insert into public.actividad (user_id, tipo, detalle)
values
  ('5eed0000-0000-4000-8000-000000000001', 'sesion', '{}'),
  ('5eed0000-0000-4000-8000-000000000001', 'ficha', '{"persona_id":"ig:sintetica_01"}'),
  ('5eed0000-0000-4000-8000-000000000001', 'busqueda', '{}'),
  ('5eed0000-0000-4000-8000-000000000002', 'sesion', '{}');

-- =====================================================================================
-- 5. Configuración del equipo (la fila única la crea la migración)
-- =====================================================================================
-- Desde S20 la app lee `cfg` de acá: sin cambios sobre los valores medidos (los E2E cuentan con ellos, por ejemplo
-- el costo por creador en cero de scouting). Las noticias, con la forma que pinta el Home.
update public.config_equipo
   set cfg      = '{}',
       noticias = '[{"tipo":"dato","tit":"Noticia sintética de prueba","txt":"Texto inventado.","fecha":"1-10-2026"}]',
       equipo   = '[{"n":"Equipo Ficticio","rol":"Análisis","acceso":"Todo"}]',
       bench    = '{"er_INSTA":0.031,"er_TIK_TOK":0.052,"emv_imp":4.2,"campana_base":"camp-sintetica-1"}',
       -- S76: las sesiones de prueba del globalSetup entran solo con la clave (aal1). En el Supabase local la exigencia
       -- del código para admins queda apagada, para que los E2E de siempre sigan entrando como admin; la enciende y la
       -- vuelve a apagar solo pruebas/s76-segundo-factor-compartida.spec.mjs (proyecto aparte, al final y solo). La
       -- migración también deja apagada la fila existente (en producción la enciende un admin en Ajustes → Seguridad
       -- cuando todos tengan su código): esto solo lo deja explícito.
       exigir_codigo_admins = false
 where id;

-- =====================================================================================
-- 6. Casos borde para los E2E (S18)
-- =====================================================================================
-- Al final, porque las secciones de arriba sacan números del usuario (right(usuario, 2)::int) de todas las
-- personas. Los E2E corrían sobre los datos reales, que traen estos casos; acá van inventados:
--   · cuentas medidas con engagement alto, entre el tope por defecto (25 %) y el de 50 % (Estadística);
--   · engagement entre 12 % y 25 % (el editor y el tope bajo);
--   · una persona fusionada "dudosa": una de sus redes tuvo engagement viral, pero el total queda bajo el tope;
--   · dos usuarios donde uno es el comienzo del otro (el buscador de Scouting).
insert into public.personas (id, usuario, usuario_norm, nombre, tramo, seg, er, comuna, nicho, origen, extra)
values
  ('ig:borde_alto_1', 'borde_alto_1', 'borde_alto_1', 'Borde Alto Uno', 'Micro', 21000, 0.31, null, 'humor', 'import', '{"sc":0}'),
  ('ig:borde_alto_2', 'borde_alto_2', 'borde_alto_2', 'Borde Alto Dos', 'Micro', 34000, 0.38, null, 'moda', 'import', '{"sc":0}'),
  ('ig:borde_alto_3', 'borde_alto_3', 'borde_alto_3', 'Borde Alto Tres', 'Nano', 8000, 0.44, null, 'viajes', 'import', '{"sc":0}'),
  ('ig:borde_medio_1', 'borde_medio_1', 'borde_medio_1', 'Borde Medio Uno', 'Micro', 45000, 0.15, null, 'deporte', 'import', '{"sc":0}'),
  ('ig:borde_medio_2', 'borde_medio_2', 'borde_medio_2', 'Borde Medio Dos', 'Nano', 6000, 0.21, null, 'belleza', 'import', '{"sc":0}'),
  ('ig:borde_dudosa', 'borde_dudosa', 'borde_dudosa', 'Borde Dudosa', 'Micro', 60000, 0.09, null, 'humor', 'import',
   '{"sc":0,"fundida":1,"er_dudoso":1,"ids":["ig:borde_dudosa","tt:borde_dudosa"]}'),
  ('ig:prefijo', 'prefijo', 'prefijo', 'Prefijo Corto', 'Nano', 4000, 0.05, null, 'moda', 'import', '{"sc":1}'),
  ('ig:prefijo_largo', 'prefijo_largo', 'prefijo_largo', 'Prefijo Largo', 'Nano', 4500, 0.06, null, 'moda', 'import', '{"sc":1}');

insert into public.cuentas (persona_id, red, usuario, usuario_norm, link, seg, er, tramo)
select p.id, 'INSTA', p.usuario, p.usuario_norm, 'https://example.com/instagram/' || p.usuario, p.seg, p.er, p.tramo
from public.personas p
where p.id like 'ig:borde_%' or p.id like 'ig:prefijo%';
-- la red viral de la persona dudosa
insert into public.cuentas (persona_id, red, usuario, usuario_norm, link, seg, er, tramo)
values ('ig:borde_dudosa', 'TIK_TOK', 'borde_dudosa.tt', 'borde_dudosa.tt', 'https://example.com/tiktok/borde_dudosa', 3000, 0.62, 'Nano');
