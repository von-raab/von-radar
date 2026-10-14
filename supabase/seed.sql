-- Datos SINTÉTICOS para desarrollo y para la CI. Cero datos reales: los nombres,
-- los correos, los RUT y los teléfonos están inventados con una fórmula, y los
-- dominios son `.test` (reservado por la RFC 2606, nunca va a existir).
--
-- Se carga con `supabase db reset`. Corre como `postgres`, que es el dueño de
-- las tablas, así que no pasa por la RLS: eso es justo lo que permite después
-- probar la RLS desde cada rol.

-- ===== El equipo =====
-- Primero la lista blanca y después los usuarios: así el trigger
-- `enlazar_miembro_al_crear_usuario` hace su trabajo, igual que en producción.

insert into public.miembros (email, nombre, rol) values
  ('admin@ejemplo.test',  'Admin de prueba',  'admin'),
  ('editor@ejemplo.test', 'Editor de prueba', 'editor'),
  ('lector@ejemplo.test', 'Lector de prueba', 'lector');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000',
  u.id,
  'authenticated',
  'authenticated',
  u.email,
  '',
  '2026-01-01 00:00:00+00',
  '{"provider": "email", "providers": ["email"]}'::jsonb,
  '{}'::jsonb,
  '2026-01-01 00:00:00+00',
  '2026-01-01 00:00:00+00'
from (values
  ('00000000-0000-4000-a000-000000000001'::uuid, 'admin@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000002'::uuid, 'editor@ejemplo.test'),
  ('00000000-0000-4000-a000-000000000003'::uuid, 'lector@ejemplo.test'),
  -- El cuarto no está en `miembros` a propósito: es la quinta identidad que
  -- prueban los tests de RLS, la de alguien con sesión pero sin permiso.
  ('00000000-0000-4000-a000-000000000004'::uuid, 'fuera@ejemplo.test')
) as u(id, email);

-- ===== 50 creadores inventados =====

insert into public.personas (id, usuario_norm, nombre, tramo, origen)
select
  'per-' || lpad(i::text, 3, '0'),
  'creador' || lpad(i::text, 3, '0'),
  'Creador de prueba ' || lpad(i::text, 3, '0'),
  (array['Nano', 'Micro', 'Macro', 'Celebrity'])[1 + (i % 4)],
  case when i % 10 = 0 then 'manual' else 'import' end
from generate_series(1, 50) as i;

-- Una cuenta de Instagram para cada uno y una de TikTok para los pares.
insert into public.cuentas (persona_id, red, usuario, usuario_norm, link, seg, er, audiencia)
select
  p.id,
  r.red,
  '@' || p.usuario_norm,
  p.usuario_norm,
  'https://ejemplo.test/' || lower(r.red) || '/' || p.usuario_norm,
  r.base + (right(p.id, 3)::int * 137),
  round((0.01 + (right(p.id, 3)::int % 40) * 0.0015)::numeric, 4),
  jsonb_build_object(
    'edades',   jsonb_build_array(0.08, 0.49, 0.25, 0.12, 0.06),
    'paises',   jsonb_build_array(
                  jsonb_build_array('CL', 0.88),
                  jsonb_build_array('AR', 0.07),
                  jsonb_build_array('PE', 0.05)),
    'ciudades', jsonb_build_array(
                  jsonb_build_array('Santiago', 0.41),
                  jsonb_build_array('Valparaíso', 0.12))
  )
from public.personas p
cross join (values ('INSTA', 5000), ('TIK_TOK', 12000)) as r(red, base)
where r.red = 'INSTA' or right(p.id, 3)::int % 2 = 0;

-- Datos "personales" igual de inventados (solo los ven admin y editor).
insert into public.contactos (persona_id, rut, telefono, direccion, comuna, email, tarifa)
select
  p.id,
  '11.111.' || lpad(right(p.id, 3), 3, '0') || '-1',
  '+56 9 0000 ' || lpad(right(p.id, 3), 4, '0'),
  'Calle Inventada ' || right(p.id, 3),
  (array['Providencia', 'Ñuñoa', 'Maipú', 'Viña del Mar'])[1 + (right(p.id, 3)::int % 4)],
  p.usuario_norm || '@ejemplo.test',
  150000 + right(p.id, 3)::int * 5000
from public.personas p;

-- ===== Dos campañas =====

insert into public.campanas (id, nombre, cliente, tipo, desde, hasta) values
  ('camp-001', 'Lanzamiento Sartenes', 'Von Raab', 'Seeding',  '2026-03-01', '2026-04-15'),
  ('camp-002', 'Navidad Ollas',        'Von Raab', 'Campaña',  '2026-11-01', '2026-12-24');

insert into public.campana_creadores (campana_id, persona_id, activo, piezas, impresiones, emv)
select
  c.id,
  p.id,
  (right(p.id, 3)::int % 3) <> 0,
  1 + (right(p.id, 3)::int % 4),
  (right(p.id, 3)::int + 10) * 1500,
  (right(p.id, 3)::int + 10) * 9000
from public.campanas c
join public.personas p
  on (c.id = 'camp-001' and right(p.id, 3)::int <= 12)
  or (c.id = 'camp-002' and right(p.id, 3)::int between 20 and 28);

insert into public.piezas (
  campana_id, persona_id, red, tipo, fecha, link,
  impresiones, alcance, likes, comentarios, compartidos, er, emv
)
select
  cc.campana_id,
  cc.persona_id,
  'INSTA',
  'Reel',
  date '2026-03-05' + (right(cc.persona_id, 3)::int % 20),
  'https://ejemplo.test/pieza/' || cc.campana_id || '-' || cc.persona_id,
  cc.impresiones,
  cc.impresiones * 0.8,
  cc.impresiones * 0.04,
  cc.impresiones * 0.004,
  cc.impresiones * 0.001,
  0.0432,
  cc.emv
from public.campana_creadores cc;

-- ===== Scouting =====

insert into public.propuestas (id, nombre, owner, estado, brief, seleccion) values
  ('00000000-0000-4000-b000-000000000001',
   'Scouting cocina primavera',
   '00000000-0000-4000-a000-000000000002',
   'borrador',
   '{"objetivo": "Seeding de prueba", "tramos": ["Micro", "Macro"], "presupuesto": 2000000}'::jsonb,
   '["per-001", "per-002", "per-003"]'::jsonb),
  ('00000000-0000-4000-b000-000000000002',
   'Scouting regalos de fin de año',
   '00000000-0000-4000-a000-000000000001',
   'enviada',
   '{"objetivo": "Campaña de prueba", "tramos": ["Nano"], "presupuesto": 800000}'::jsonb,
   '["per-010", "per-020"]'::jsonb);

-- ===== Historial de ediciones a mano =====

insert into public.ediciones (persona_id, campo, valor, autor) values
  ('per-001', 'nombre', '"Creador de prueba 001 (corregido)"'::jsonb,
   '00000000-0000-4000-a000-000000000002'),
  ('per-002', 'tramo',  '"Macro"'::jsonb,
   '00000000-0000-4000-a000-000000000002');

-- ===== Despachos =====

insert into public.despachos (persona_id, producto, bultos, comuna, direccion, planilla, estado, fecha)
select
  p.id,
  'Sartén de prueba 24 cm',
  1 + (right(p.id, 3)::int % 3),
  'Providencia',
  'Calle Inventada ' || right(p.id, 3),
  'planilla-demo.xlsx',
  'entregado',
  date '2026-03-10'
from public.personas p
where right(p.id, 3)::int <= 8;

-- ===== Configuración y actividad =====

update public.config_equipo
   set cfg      = '{"moneda": "CLP", "tema_por_defecto": "claro"}'::jsonb,
       formulas = '{"emv_por_impresion": 9}'::jsonb,
       noticias = '[{"fecha": "2026-01-02", "texto": "Datos de prueba cargados."}]'::jsonb
 where id;

insert into public.actividad (user_id, accion, detalle) values
  ('00000000-0000-4000-a000-000000000002', 'abrir_ficha', '{"persona_id": "per-001"}'::jsonb),
  ('00000000-0000-4000-a000-000000000003', 'buscar',      '{"texto": "cocina"}'::jsonb);
