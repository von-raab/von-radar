-- S95 · Formulario del creador más completo (docs/PRD-v5-trabajo-diario.md, decisión U10;
-- docs/historia/slices/S95-formulario-mas-completo.md).
--
-- Las quejas de Aspire: el creador publica sin esperar la aprobación y los pedidos fallan por direcciones mal escritas.
-- Ahora el formulario pide la dirección por partes y validada, una opción de cada variante del producto y, si la
-- campaña lo pide, aceptar "no publico sin aprobación". Sin botón "Negociar" (el usuario lo descartó).
--
--   1. comunas_cl: las 346 comunas de Chile con su región, de la lista oficial de Códigos Únicos Territoriales (CUT)
--      de SUBDERE/INE (vigente desde la creación de la Región de Ñuble, ley 21.033 de 2018; revisada el 2026-11-19).
--      Es dato público, no personal. Solo lectura: la leen los miembros. anon NO la lee (la regla de la casa es que
--      anon no toca tablas de public: 01_estructura): la página pública trae la misma lista en
--      src/calculo/comunas-cl.js (comunas-cl.test.js revisa que las dos sean iguales) y la valida enviar_formulario.
--   2. respuestas_formulario: region (el nombre), comuna_cut (FK a comunas_cl), numero (dígitos o S/N), depto,
--      referencia (para el courier), variantes ({"Talla": "M"}) y acepta_aprobacion. `direccion` pasa a ser la calle
--      y `comuna` el nombre de la comuna de la lista. Un "no" no guarda ninguno de los datos nuevos.
--   3. formulario_publico devuelve además `aprobacion` (campanas.extra.aprobacion) y `variantes`
--      (campanas.extra.variantes, limpias: hasta 3, con nombre y hasta 20 opciones de hasta 40 caracteres). Nunca
--      el contacto.
--   4. enviar_formulario (create or replace, misma firma y misma respuesta {ok} / {ok:false, motivo, campos}): valida
--      nombre, región, comuna de esa región, calle, número, depto, referencia, celular chileno (+56 9 y 8 dígitos,
--      con o sin espacios y sin el +56), una opción de cada variante de la campaña y, si la campaña lo pide, la
--      casilla de aprobación (campos 'variantes' y 'aprobacion'). Guarda el teléfono y el número escritos siempre
--      igual. contactos se completa como antes, solo donde está vacío, con la dirección entera (calle y número,
--      depto, comuna y región). El estado y la persona fundida, como en no_acepto_y_quitar.
--
-- Compatibilidad en la ventana (la página pública vieja contra esta base, mientras Vercel publica): la página vieja
-- manda `direccion` y `comuna` escritas a mano, sin región ni número, y esta versión la rechaza con motivo 'datos'
-- (la página vieja muestra "Revisa los datos marcados"; el creador vuelve a abrir el enlace y ya ve la nueva). No
-- gasta usos ni guarda nada. Un "no" sigue entrando igual. private.campos_formulario_malos (la validación de S55)
-- queda sin uso; se deja para volver atrás sin recrearla.

-- =====================================================================================
-- 1. comunas_cl
-- =====================================================================================
create table public.comunas_cl (
  cut        text primary key,
  comuna     text not null,
  region     text not null,
  region_cut text not null,
  constraint comunas_cl_cut check (cut ~ '^[0-9]{5}$' and pg_catalog.left(cut, 2) = region_cut),
  constraint comunas_cl_largos check (char_length(comuna) between 2 and 60 and char_length(region) between 2 and 60)
);
comment on table public.comunas_cl is
  'S95: las 346 comunas de Chile con su región (CUT de SUBDERE/INE). Dato público y fijo; la misma lista está en src/calculo/comunas-cl.js.';
create index comunas_cl_region_cut_idx on public.comunas_cl (region_cut);

alter table public.comunas_cl enable row level security;
revoke all on table public.comunas_cl from anon, authenticated, service_role;
grant select on table public.comunas_cl to authenticated, service_role;
create policy "comunas_cl: los miembros leen"
  on public.comunas_cl for select to authenticated using ((select private.es_miembro()));

insert into public.comunas_cl (cut, comuna, region, region_cut) values
  ('15101', 'Arica', 'Arica y Parinacota', '15'),
  ('15102', 'Camarones', 'Arica y Parinacota', '15'),
  ('15201', 'Putre', 'Arica y Parinacota', '15'),
  ('15202', 'General Lagos', 'Arica y Parinacota', '15'),
  ('01101', 'Iquique', 'Tarapacá', '01'),
  ('01107', 'Alto Hospicio', 'Tarapacá', '01'),
  ('01401', 'Pozo Almonte', 'Tarapacá', '01'),
  ('01402', 'Camiña', 'Tarapacá', '01'),
  ('01403', 'Colchane', 'Tarapacá', '01'),
  ('01404', 'Huara', 'Tarapacá', '01'),
  ('01405', 'Pica', 'Tarapacá', '01'),
  ('02101', 'Antofagasta', 'Antofagasta', '02'),
  ('02102', 'Mejillones', 'Antofagasta', '02'),
  ('02103', 'Sierra Gorda', 'Antofagasta', '02'),
  ('02104', 'Taltal', 'Antofagasta', '02'),
  ('02201', 'Calama', 'Antofagasta', '02'),
  ('02202', 'Ollagüe', 'Antofagasta', '02'),
  ('02203', 'San Pedro de Atacama', 'Antofagasta', '02'),
  ('02301', 'Tocopilla', 'Antofagasta', '02'),
  ('02302', 'María Elena', 'Antofagasta', '02'),
  ('03101', 'Copiapó', 'Atacama', '03'),
  ('03102', 'Caldera', 'Atacama', '03'),
  ('03103', 'Tierra Amarilla', 'Atacama', '03'),
  ('03201', 'Chañaral', 'Atacama', '03'),
  ('03202', 'Diego de Almagro', 'Atacama', '03'),
  ('03301', 'Vallenar', 'Atacama', '03'),
  ('03302', 'Alto del Carmen', 'Atacama', '03'),
  ('03303', 'Freirina', 'Atacama', '03'),
  ('03304', 'Huasco', 'Atacama', '03'),
  ('04101', 'La Serena', 'Coquimbo', '04'),
  ('04102', 'Coquimbo', 'Coquimbo', '04'),
  ('04103', 'Andacollo', 'Coquimbo', '04'),
  ('04104', 'La Higuera', 'Coquimbo', '04'),
  ('04105', 'Paihuano', 'Coquimbo', '04'),
  ('04106', 'Vicuña', 'Coquimbo', '04'),
  ('04201', 'Illapel', 'Coquimbo', '04'),
  ('04202', 'Canela', 'Coquimbo', '04'),
  ('04203', 'Los Vilos', 'Coquimbo', '04'),
  ('04204', 'Salamanca', 'Coquimbo', '04'),
  ('04301', 'Ovalle', 'Coquimbo', '04'),
  ('04302', 'Combarbalá', 'Coquimbo', '04'),
  ('04303', 'Monte Patria', 'Coquimbo', '04'),
  ('04304', 'Punitaqui', 'Coquimbo', '04'),
  ('04305', 'Río Hurtado', 'Coquimbo', '04'),
  ('05101', 'Valparaíso', 'Valparaíso', '05'),
  ('05102', 'Casablanca', 'Valparaíso', '05'),
  ('05103', 'Concón', 'Valparaíso', '05'),
  ('05104', 'Juan Fernández', 'Valparaíso', '05'),
  ('05105', 'Puchuncaví', 'Valparaíso', '05'),
  ('05107', 'Quintero', 'Valparaíso', '05'),
  ('05109', 'Viña del Mar', 'Valparaíso', '05'),
  ('05201', 'Isla de Pascua', 'Valparaíso', '05'),
  ('05301', 'Los Andes', 'Valparaíso', '05'),
  ('05302', 'Calle Larga', 'Valparaíso', '05'),
  ('05303', 'Rinconada', 'Valparaíso', '05'),
  ('05304', 'San Esteban', 'Valparaíso', '05'),
  ('05401', 'La Ligua', 'Valparaíso', '05'),
  ('05402', 'Cabildo', 'Valparaíso', '05'),
  ('05403', 'Papudo', 'Valparaíso', '05'),
  ('05404', 'Petorca', 'Valparaíso', '05'),
  ('05405', 'Zapallar', 'Valparaíso', '05'),
  ('05501', 'Quillota', 'Valparaíso', '05'),
  ('05502', 'La Calera', 'Valparaíso', '05'),
  ('05503', 'Hijuelas', 'Valparaíso', '05'),
  ('05504', 'La Cruz', 'Valparaíso', '05'),
  ('05506', 'Nogales', 'Valparaíso', '05'),
  ('05601', 'San Antonio', 'Valparaíso', '05'),
  ('05602', 'Algarrobo', 'Valparaíso', '05'),
  ('05603', 'Cartagena', 'Valparaíso', '05'),
  ('05604', 'El Quisco', 'Valparaíso', '05'),
  ('05605', 'El Tabo', 'Valparaíso', '05'),
  ('05606', 'Santo Domingo', 'Valparaíso', '05'),
  ('05701', 'San Felipe', 'Valparaíso', '05'),
  ('05702', 'Catemu', 'Valparaíso', '05'),
  ('05703', 'Llaillay', 'Valparaíso', '05'),
  ('05704', 'Panquehue', 'Valparaíso', '05'),
  ('05705', 'Putaendo', 'Valparaíso', '05'),
  ('05706', 'Santa María', 'Valparaíso', '05'),
  ('05801', 'Quilpué', 'Valparaíso', '05'),
  ('05802', 'Limache', 'Valparaíso', '05'),
  ('05803', 'Olmué', 'Valparaíso', '05'),
  ('05804', 'Villa Alemana', 'Valparaíso', '05'),
  ('13101', 'Santiago', 'Metropolitana de Santiago', '13'),
  ('13102', 'Cerrillos', 'Metropolitana de Santiago', '13'),
  ('13103', 'Cerro Navia', 'Metropolitana de Santiago', '13'),
  ('13104', 'Conchalí', 'Metropolitana de Santiago', '13'),
  ('13105', 'El Bosque', 'Metropolitana de Santiago', '13'),
  ('13106', 'Estación Central', 'Metropolitana de Santiago', '13'),
  ('13107', 'Huechuraba', 'Metropolitana de Santiago', '13'),
  ('13108', 'Independencia', 'Metropolitana de Santiago', '13'),
  ('13109', 'La Cisterna', 'Metropolitana de Santiago', '13'),
  ('13110', 'La Florida', 'Metropolitana de Santiago', '13'),
  ('13111', 'La Granja', 'Metropolitana de Santiago', '13'),
  ('13112', 'La Pintana', 'Metropolitana de Santiago', '13'),
  ('13113', 'La Reina', 'Metropolitana de Santiago', '13'),
  ('13114', 'Las Condes', 'Metropolitana de Santiago', '13'),
  ('13115', 'Lo Barnechea', 'Metropolitana de Santiago', '13'),
  ('13116', 'Lo Espejo', 'Metropolitana de Santiago', '13'),
  ('13117', 'Lo Prado', 'Metropolitana de Santiago', '13'),
  ('13118', 'Macul', 'Metropolitana de Santiago', '13'),
  ('13119', 'Maipú', 'Metropolitana de Santiago', '13'),
  ('13120', 'Ñuñoa', 'Metropolitana de Santiago', '13'),
  ('13121', 'Pedro Aguirre Cerda', 'Metropolitana de Santiago', '13'),
  ('13122', 'Peñalolén', 'Metropolitana de Santiago', '13'),
  ('13123', 'Providencia', 'Metropolitana de Santiago', '13'),
  ('13124', 'Pudahuel', 'Metropolitana de Santiago', '13'),
  ('13125', 'Quilicura', 'Metropolitana de Santiago', '13'),
  ('13126', 'Quinta Normal', 'Metropolitana de Santiago', '13'),
  ('13127', 'Recoleta', 'Metropolitana de Santiago', '13'),
  ('13128', 'Renca', 'Metropolitana de Santiago', '13'),
  ('13129', 'San Joaquín', 'Metropolitana de Santiago', '13'),
  ('13130', 'San Miguel', 'Metropolitana de Santiago', '13'),
  ('13131', 'San Ramón', 'Metropolitana de Santiago', '13'),
  ('13132', 'Vitacura', 'Metropolitana de Santiago', '13'),
  ('13201', 'Puente Alto', 'Metropolitana de Santiago', '13'),
  ('13202', 'Pirque', 'Metropolitana de Santiago', '13'),
  ('13203', 'San José de Maipo', 'Metropolitana de Santiago', '13'),
  ('13301', 'Colina', 'Metropolitana de Santiago', '13'),
  ('13302', 'Lampa', 'Metropolitana de Santiago', '13'),
  ('13303', 'Tiltil', 'Metropolitana de Santiago', '13'),
  ('13401', 'San Bernardo', 'Metropolitana de Santiago', '13'),
  ('13402', 'Buin', 'Metropolitana de Santiago', '13'),
  ('13403', 'Calera de Tango', 'Metropolitana de Santiago', '13'),
  ('13404', 'Paine', 'Metropolitana de Santiago', '13'),
  ('13501', 'Melipilla', 'Metropolitana de Santiago', '13'),
  ('13502', 'Alhué', 'Metropolitana de Santiago', '13'),
  ('13503', 'Curacaví', 'Metropolitana de Santiago', '13'),
  ('13504', 'María Pinto', 'Metropolitana de Santiago', '13'),
  ('13505', 'San Pedro', 'Metropolitana de Santiago', '13'),
  ('13601', 'Talagante', 'Metropolitana de Santiago', '13'),
  ('13602', 'El Monte', 'Metropolitana de Santiago', '13'),
  ('13603', 'Isla de Maipo', 'Metropolitana de Santiago', '13'),
  ('13604', 'Padre Hurtado', 'Metropolitana de Santiago', '13'),
  ('13605', 'Peñaflor', 'Metropolitana de Santiago', '13'),
  ('06101', 'Rancagua', 'Libertador General Bernardo O''Higgins', '06'),
  ('06102', 'Codegua', 'Libertador General Bernardo O''Higgins', '06'),
  ('06103', 'Coinco', 'Libertador General Bernardo O''Higgins', '06'),
  ('06104', 'Coltauco', 'Libertador General Bernardo O''Higgins', '06'),
  ('06105', 'Doñihue', 'Libertador General Bernardo O''Higgins', '06'),
  ('06106', 'Graneros', 'Libertador General Bernardo O''Higgins', '06'),
  ('06107', 'Las Cabras', 'Libertador General Bernardo O''Higgins', '06'),
  ('06108', 'Machalí', 'Libertador General Bernardo O''Higgins', '06'),
  ('06109', 'Malloa', 'Libertador General Bernardo O''Higgins', '06'),
  ('06110', 'Mostazal', 'Libertador General Bernardo O''Higgins', '06'),
  ('06111', 'Olivar', 'Libertador General Bernardo O''Higgins', '06'),
  ('06112', 'Peumo', 'Libertador General Bernardo O''Higgins', '06'),
  ('06113', 'Pichidegua', 'Libertador General Bernardo O''Higgins', '06'),
  ('06114', 'Quinta de Tilcoco', 'Libertador General Bernardo O''Higgins', '06'),
  ('06115', 'Rengo', 'Libertador General Bernardo O''Higgins', '06'),
  ('06116', 'Requínoa', 'Libertador General Bernardo O''Higgins', '06'),
  ('06117', 'San Vicente', 'Libertador General Bernardo O''Higgins', '06'),
  ('06201', 'Pichilemu', 'Libertador General Bernardo O''Higgins', '06'),
  ('06202', 'La Estrella', 'Libertador General Bernardo O''Higgins', '06'),
  ('06203', 'Litueche', 'Libertador General Bernardo O''Higgins', '06'),
  ('06204', 'Marchigüe', 'Libertador General Bernardo O''Higgins', '06'),
  ('06205', 'Navidad', 'Libertador General Bernardo O''Higgins', '06'),
  ('06206', 'Paredones', 'Libertador General Bernardo O''Higgins', '06'),
  ('06301', 'San Fernando', 'Libertador General Bernardo O''Higgins', '06'),
  ('06302', 'Chépica', 'Libertador General Bernardo O''Higgins', '06'),
  ('06303', 'Chimbarongo', 'Libertador General Bernardo O''Higgins', '06'),
  ('06304', 'Lolol', 'Libertador General Bernardo O''Higgins', '06'),
  ('06305', 'Nancagua', 'Libertador General Bernardo O''Higgins', '06'),
  ('06306', 'Palmilla', 'Libertador General Bernardo O''Higgins', '06'),
  ('06307', 'Peralillo', 'Libertador General Bernardo O''Higgins', '06'),
  ('06308', 'Placilla', 'Libertador General Bernardo O''Higgins', '06'),
  ('06309', 'Pumanque', 'Libertador General Bernardo O''Higgins', '06'),
  ('06310', 'Santa Cruz', 'Libertador General Bernardo O''Higgins', '06'),
  ('07101', 'Talca', 'Maule', '07'),
  ('07102', 'Constitución', 'Maule', '07'),
  ('07103', 'Curepto', 'Maule', '07'),
  ('07104', 'Empedrado', 'Maule', '07'),
  ('07105', 'Maule', 'Maule', '07'),
  ('07106', 'Pelarco', 'Maule', '07'),
  ('07107', 'Pencahue', 'Maule', '07'),
  ('07108', 'Río Claro', 'Maule', '07'),
  ('07109', 'San Clemente', 'Maule', '07'),
  ('07110', 'San Rafael', 'Maule', '07'),
  ('07201', 'Cauquenes', 'Maule', '07'),
  ('07202', 'Chanco', 'Maule', '07'),
  ('07203', 'Pelluhue', 'Maule', '07'),
  ('07301', 'Curicó', 'Maule', '07'),
  ('07302', 'Hualañé', 'Maule', '07'),
  ('07303', 'Licantén', 'Maule', '07'),
  ('07304', 'Molina', 'Maule', '07'),
  ('07305', 'Rauco', 'Maule', '07'),
  ('07306', 'Romeral', 'Maule', '07'),
  ('07307', 'Sagrada Familia', 'Maule', '07'),
  ('07308', 'Teno', 'Maule', '07'),
  ('07309', 'Vichuquén', 'Maule', '07'),
  ('07401', 'Linares', 'Maule', '07'),
  ('07402', 'Colbún', 'Maule', '07'),
  ('07403', 'Longaví', 'Maule', '07'),
  ('07404', 'Parral', 'Maule', '07'),
  ('07405', 'Retiro', 'Maule', '07'),
  ('07406', 'San Javier', 'Maule', '07'),
  ('07407', 'Villa Alegre', 'Maule', '07'),
  ('07408', 'Yerbas Buenas', 'Maule', '07'),
  ('16101', 'Chillán', 'Ñuble', '16'),
  ('16102', 'Bulnes', 'Ñuble', '16'),
  ('16103', 'Chillán Viejo', 'Ñuble', '16'),
  ('16104', 'El Carmen', 'Ñuble', '16'),
  ('16105', 'Pemuco', 'Ñuble', '16'),
  ('16106', 'Pinto', 'Ñuble', '16'),
  ('16107', 'Quillón', 'Ñuble', '16'),
  ('16108', 'San Ignacio', 'Ñuble', '16'),
  ('16109', 'Yungay', 'Ñuble', '16'),
  ('16201', 'Quirihue', 'Ñuble', '16'),
  ('16202', 'Cobquecura', 'Ñuble', '16'),
  ('16203', 'Coelemu', 'Ñuble', '16'),
  ('16204', 'Ninhue', 'Ñuble', '16'),
  ('16205', 'Portezuelo', 'Ñuble', '16'),
  ('16206', 'Ránquil', 'Ñuble', '16'),
  ('16207', 'Treguaco', 'Ñuble', '16'),
  ('16301', 'San Carlos', 'Ñuble', '16'),
  ('16302', 'Coihueco', 'Ñuble', '16'),
  ('16303', 'Ñiquén', 'Ñuble', '16'),
  ('16304', 'San Fabián', 'Ñuble', '16'),
  ('16305', 'San Nicolás', 'Ñuble', '16'),
  ('08101', 'Concepción', 'Biobío', '08'),
  ('08102', 'Coronel', 'Biobío', '08'),
  ('08103', 'Chiguayante', 'Biobío', '08'),
  ('08104', 'Florida', 'Biobío', '08'),
  ('08105', 'Hualqui', 'Biobío', '08'),
  ('08106', 'Lota', 'Biobío', '08'),
  ('08107', 'Penco', 'Biobío', '08'),
  ('08108', 'San Pedro de la Paz', 'Biobío', '08'),
  ('08109', 'Santa Juana', 'Biobío', '08'),
  ('08110', 'Talcahuano', 'Biobío', '08'),
  ('08111', 'Tomé', 'Biobío', '08'),
  ('08112', 'Hualpén', 'Biobío', '08'),
  ('08201', 'Lebu', 'Biobío', '08'),
  ('08202', 'Arauco', 'Biobío', '08'),
  ('08203', 'Cañete', 'Biobío', '08'),
  ('08204', 'Contulmo', 'Biobío', '08'),
  ('08205', 'Curanilahue', 'Biobío', '08'),
  ('08206', 'Los Álamos', 'Biobío', '08'),
  ('08207', 'Tirúa', 'Biobío', '08'),
  ('08301', 'Los Ángeles', 'Biobío', '08'),
  ('08302', 'Antuco', 'Biobío', '08'),
  ('08303', 'Cabrero', 'Biobío', '08'),
  ('08304', 'Laja', 'Biobío', '08'),
  ('08305', 'Mulchén', 'Biobío', '08'),
  ('08306', 'Nacimiento', 'Biobío', '08'),
  ('08307', 'Negrete', 'Biobío', '08'),
  ('08308', 'Quilaco', 'Biobío', '08'),
  ('08309', 'Quilleco', 'Biobío', '08'),
  ('08310', 'San Rosendo', 'Biobío', '08'),
  ('08311', 'Santa Bárbara', 'Biobío', '08'),
  ('08312', 'Tucapel', 'Biobío', '08'),
  ('08313', 'Yumbel', 'Biobío', '08'),
  ('08314', 'Alto Biobío', 'Biobío', '08'),
  ('09101', 'Temuco', 'La Araucanía', '09'),
  ('09102', 'Carahue', 'La Araucanía', '09'),
  ('09103', 'Cunco', 'La Araucanía', '09'),
  ('09104', 'Curarrehue', 'La Araucanía', '09'),
  ('09105', 'Freire', 'La Araucanía', '09'),
  ('09106', 'Galvarino', 'La Araucanía', '09'),
  ('09107', 'Gorbea', 'La Araucanía', '09'),
  ('09108', 'Lautaro', 'La Araucanía', '09'),
  ('09109', 'Loncoche', 'La Araucanía', '09'),
  ('09110', 'Melipeuco', 'La Araucanía', '09'),
  ('09111', 'Nueva Imperial', 'La Araucanía', '09'),
  ('09112', 'Padre Las Casas', 'La Araucanía', '09'),
  ('09113', 'Perquenco', 'La Araucanía', '09'),
  ('09114', 'Pitrufquén', 'La Araucanía', '09'),
  ('09115', 'Pucón', 'La Araucanía', '09'),
  ('09116', 'Saavedra', 'La Araucanía', '09'),
  ('09117', 'Teodoro Schmidt', 'La Araucanía', '09'),
  ('09118', 'Toltén', 'La Araucanía', '09'),
  ('09119', 'Vilcún', 'La Araucanía', '09'),
  ('09120', 'Villarrica', 'La Araucanía', '09'),
  ('09121', 'Cholchol', 'La Araucanía', '09'),
  ('09201', 'Angol', 'La Araucanía', '09'),
  ('09202', 'Collipulli', 'La Araucanía', '09'),
  ('09203', 'Curacautín', 'La Araucanía', '09'),
  ('09204', 'Ercilla', 'La Araucanía', '09'),
  ('09205', 'Lonquimay', 'La Araucanía', '09'),
  ('09206', 'Los Sauces', 'La Araucanía', '09'),
  ('09207', 'Lumaco', 'La Araucanía', '09'),
  ('09208', 'Purén', 'La Araucanía', '09'),
  ('09209', 'Renaico', 'La Araucanía', '09'),
  ('09210', 'Traiguén', 'La Araucanía', '09'),
  ('09211', 'Victoria', 'La Araucanía', '09'),
  ('14101', 'Valdivia', 'Los Ríos', '14'),
  ('14102', 'Corral', 'Los Ríos', '14'),
  ('14103', 'Lanco', 'Los Ríos', '14'),
  ('14104', 'Los Lagos', 'Los Ríos', '14'),
  ('14105', 'Máfil', 'Los Ríos', '14'),
  ('14106', 'Mariquina', 'Los Ríos', '14'),
  ('14107', 'Paillaco', 'Los Ríos', '14'),
  ('14108', 'Panguipulli', 'Los Ríos', '14'),
  ('14201', 'La Unión', 'Los Ríos', '14'),
  ('14202', 'Futrono', 'Los Ríos', '14'),
  ('14203', 'Lago Ranco', 'Los Ríos', '14'),
  ('14204', 'Río Bueno', 'Los Ríos', '14'),
  ('10101', 'Puerto Montt', 'Los Lagos', '10'),
  ('10102', 'Calbuco', 'Los Lagos', '10'),
  ('10103', 'Cochamó', 'Los Lagos', '10'),
  ('10104', 'Fresia', 'Los Lagos', '10'),
  ('10105', 'Frutillar', 'Los Lagos', '10'),
  ('10106', 'Los Muermos', 'Los Lagos', '10'),
  ('10107', 'Llanquihue', 'Los Lagos', '10'),
  ('10108', 'Maullín', 'Los Lagos', '10'),
  ('10109', 'Puerto Varas', 'Los Lagos', '10'),
  ('10201', 'Castro', 'Los Lagos', '10'),
  ('10202', 'Ancud', 'Los Lagos', '10'),
  ('10203', 'Chonchi', 'Los Lagos', '10'),
  ('10204', 'Curaco de Vélez', 'Los Lagos', '10'),
  ('10205', 'Dalcahue', 'Los Lagos', '10'),
  ('10206', 'Puqueldón', 'Los Lagos', '10'),
  ('10207', 'Queilén', 'Los Lagos', '10'),
  ('10208', 'Quellón', 'Los Lagos', '10'),
  ('10209', 'Quemchi', 'Los Lagos', '10'),
  ('10210', 'Quinchao', 'Los Lagos', '10'),
  ('10301', 'Osorno', 'Los Lagos', '10'),
  ('10302', 'Puerto Octay', 'Los Lagos', '10'),
  ('10303', 'Purranque', 'Los Lagos', '10'),
  ('10304', 'Puyehue', 'Los Lagos', '10'),
  ('10305', 'Río Negro', 'Los Lagos', '10'),
  ('10306', 'San Juan de la Costa', 'Los Lagos', '10'),
  ('10307', 'San Pablo', 'Los Lagos', '10'),
  ('10401', 'Chaitén', 'Los Lagos', '10'),
  ('10402', 'Futaleufú', 'Los Lagos', '10'),
  ('10403', 'Hualaihué', 'Los Lagos', '10'),
  ('10404', 'Palena', 'Los Lagos', '10'),
  ('11101', 'Coyhaique', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('11102', 'Lago Verde', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('11201', 'Aysén', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('11202', 'Cisnes', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('11203', 'Guaitecas', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('11301', 'Cochrane', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('11302', 'O''Higgins', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('11303', 'Tortel', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('11401', 'Chile Chico', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('11402', 'Río Ibáñez', 'Aysén del General Carlos Ibáñez del Campo', '11'),
  ('12101', 'Punta Arenas', 'Magallanes y de la Antártica Chilena', '12'),
  ('12102', 'Laguna Blanca', 'Magallanes y de la Antártica Chilena', '12'),
  ('12103', 'Río Verde', 'Magallanes y de la Antártica Chilena', '12'),
  ('12104', 'San Gregorio', 'Magallanes y de la Antártica Chilena', '12'),
  ('12201', 'Cabo de Hornos', 'Magallanes y de la Antártica Chilena', '12'),
  ('12202', 'Antártica', 'Magallanes y de la Antártica Chilena', '12'),
  ('12301', 'Porvenir', 'Magallanes y de la Antártica Chilena', '12'),
  ('12302', 'Primavera', 'Magallanes y de la Antártica Chilena', '12'),
  ('12303', 'Timaukel', 'Magallanes y de la Antártica Chilena', '12'),
  ('12401', 'Natales', 'Magallanes y de la Antártica Chilena', '12'),
  ('12402', 'Torres del Paine', 'Magallanes y de la Antártica Chilena', '12');

-- =====================================================================================
-- 2. respuestas_formulario: la dirección por partes, las variantes y la aprobación
-- =====================================================================================
alter table public.respuestas_formulario
  add column region            text,
  add column comuna_cut        text references public.comunas_cl (cut),
  add column numero            text,
  add column depto             text,
  add column referencia        text,
  add column variantes         jsonb,
  add column acepta_aprobacion boolean;
create index respuestas_formulario_comuna_cut_idx on public.respuestas_formulario (comuna_cut);

alter table public.respuestas_formulario drop constraint respuestas_formulario_largos;
alter table public.respuestas_formulario add constraint respuestas_formulario_largos check (
  char_length(nombre) <= 120 and char_length(direccion) <= 200 and char_length(comuna) <= 80
  and char_length(telefono) <= 20 and char_length(nota) <= 300
  and char_length(region) <= 60 and char_length(depto) <= 40 and char_length(referencia) <= 120
  and numero ~ '^([0-9]{1,6}|S/N)$'
  and (variantes is null or (jsonb_typeof(variantes) = 'object' and octet_length(variantes::text) <= 1000))
);
alter table public.respuestas_formulario drop constraint respuestas_formulario_coherente;
-- si acepta: los datos obligatorios y el consentimiento; si no: ningún dato personal (ni los de S95)
alter table public.respuestas_formulario add constraint respuestas_formulario_coherente check (
  (acepta and nombre is not null and direccion is not null and comuna is not null and telefono is not null
     and consentimiento_en is not null)
  or (not acepta and nombre is null and direccion is null and comuna is null and telefono is null and nota is null
     and consentimiento_en is null and region is null and comuna_cut is null and numero is null and depto is null
     and referencia is null and variantes is null and acepta_aprobacion is null)
);

comment on column public.respuestas_formulario.direccion is 'La calle (desde S95; antes, la dirección entera escrita a mano).';
comment on column public.respuestas_formulario.comuna is 'El nombre de la comuna (desde S95, el de comunas_cl).';
comment on column public.respuestas_formulario.variantes is 'S95: la opción elegida de cada variante de la campaña, {"Talla": "M"}.';
comment on column public.respuestas_formulario.acepta_aprobacion is 'S95: aceptó no publicar sin la aprobación de la marca (null si la campaña no lo pedía).';

-- =====================================================================================
-- 3. Ayudantes privados
-- =====================================================================================
-- Las variantes de una campaña como las ve el creador: hasta 3 objetos con nombre (texto no vacío) y al menos una
-- opción; hasta 20 opciones de texto no vacías; nombres y opciones recortados a 40. Lo que no tiene forma, fuera.
create or replace function private.variantes_campana(p_lista jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(s.v order by s.n), '[]'::jsonb)
    from (
      select x.n, pg_catalog.jsonb_build_object('nombre', pg_catalog.left(pg_catalog.btrim(x.v ->> 'nombre'), 40),
                                                'opciones', o.opciones) as v
        from pg_catalog.jsonb_array_elements(
               case when pg_catalog.jsonb_typeof(p_lista) = 'array' then p_lista else '[]'::jsonb end
             ) with ordinality as x(v, n)
        cross join lateral (
          select pg_catalog.jsonb_agg(pg_catalog.left(pg_catalog.btrim(e.v #>> '{}'), 40) order by e.n) as opciones
            from (
              select y.v, y.n
                from pg_catalog.jsonb_array_elements(
                       case when pg_catalog.jsonb_typeof(x.v -> 'opciones') = 'array' then x.v -> 'opciones' else '[]'::jsonb end
                     ) with ordinality as y(v, n)
               where pg_catalog.jsonb_typeof(y.v) = 'string' and pg_catalog.btrim(y.v #>> '{}') <> ''
               order by y.n
               limit 20
            ) e
        ) o
       where pg_catalog.jsonb_typeof(x.v) = 'object'
         and pg_catalog.jsonb_typeof(x.v -> 'nombre') = 'string'
         and pg_catalog.btrim(x.v ->> 'nombre') <> ''
         and o.opciones is not null
       order by x.n
       limit 3
    ) s;
$$;

-- Los campos de envío que no pasan, en el orden del formulario. Los mismos límites que src/calculo/formulario.js.
-- p_variantes: las de la campaña (private.variantes_campana); p_aprobacion: si la campaña la pide.
create or replace function private.campos_formulario_v2(p_datos jsonb, p_variantes jsonb, p_aprobacion boolean)
returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_malos text[] := '{}';
  v_campo text;
  v_min integer;
  v_max integer;
  v_valor text;
  v_region text;
  v_elegidas jsonb;
  v_var jsonb;
begin
  for v_campo, v_min, v_max in
    select t.campo, t.minimo, t.maximo
      from (values (1, 'nombre', 2, 120), (2, 'region', 2, 2), (3, 'comuna', 5, 5), (4, 'calle', 3, 120),
                   (5, 'numero', 1, 10), (6, 'depto', 0, 40), (7, 'referencia', 0, 120), (8, 'telefono', 9, 20))
             as t(orden, campo, minimo, maximo)
     order by t.orden
  loop
    if p_datos ? v_campo and pg_catalog.jsonb_typeof(p_datos -> v_campo) not in ('string', 'null') then
      v_malos := v_malos || v_campo;
      continue;
    end if;
    v_valor := pg_catalog.btrim(coalesce(p_datos ->> v_campo, ''));
    if v_valor = '' then
      if v_campo not in ('depto', 'referencia') then v_malos := v_malos || v_campo; end if;
      continue;
    end if;
    if v_campo = 'region' then
      if not exists (select 1 from public.comunas_cl c where c.region_cut = v_valor) then v_malos := v_malos || v_campo; end if;
    elsif v_campo = 'comuna' then
      v_region := pg_catalog.btrim(coalesce(p_datos ->> 'region', ''));
      if not exists (select 1 from public.comunas_cl c where c.cut = v_valor and c.region_cut = v_region) then
        v_malos := v_malos || v_campo;
      end if;
    elsif v_campo = 'numero' then
      if pg_catalog.upper(pg_catalog.regexp_replace(v_valor, '[[:space:]]', '', 'g')) !~ '^([0-9]{1,6}|S/?N)$' then
        v_malos := v_malos || v_campo;
      end if;
    elsif v_campo = 'telefono' then
      if pg_catalog.regexp_replace(v_valor, '[[:space:].-]', '', 'g') !~ '^(\+?56)?9[0-9]{8}$' then
        v_malos := v_malos || v_campo;
      end if;
    elsif pg_catalog.char_length(v_valor) < v_min or pg_catalog.char_length(v_valor) > v_max or v_valor ~ '[[:cntrl:]]' then
      v_malos := v_malos || v_campo;
    end if;
  end loop;

  -- una opción de cada variante de la campaña, de su lista
  if pg_catalog.jsonb_array_length(p_variantes) > 0 then
    v_elegidas := p_datos -> 'variantes';
    if v_elegidas is null or pg_catalog.jsonb_typeof(v_elegidas) <> 'object' then
      v_malos := v_malos || 'variantes'::text;
    else
      for v_var in select x.v from pg_catalog.jsonb_array_elements(p_variantes) as x(v) loop
        if pg_catalog.jsonb_typeof(v_elegidas -> (v_var ->> 'nombre')) is distinct from 'string'
           or not ((v_var -> 'opciones') @> pg_catalog.jsonb_build_array(v_elegidas -> (v_var ->> 'nombre'))) then
          v_malos := v_malos || 'variantes'::text;
          exit;
        end if;
      end loop;
    end if;
  end if;

  if p_aprobacion and (p_datos -> 'aprobacion') is distinct from 'true'::jsonb then
    v_malos := v_malos || 'aprobacion'::text;
  end if;
  return v_malos;
end;
$$;

revoke execute on function private.variantes_campana(jsonb) from public, anon, authenticated;
revoke execute on function private.campos_formulario_v2(jsonb, jsonb, boolean) from public, anon, authenticated;

-- =====================================================================================
-- 4. formulario_publico: además, aprobación y variantes
-- =====================================================================================
create or replace function public.formulario_publico(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v jsonb;
begin
  select * into e from private.validar_enlace(p_token, 'formulario');
  if e.id is null then
    return null;
  end if;
  select pg_catalog.jsonb_build_object(
           'marca', c.cliente,
           'campana', c.nombre,
           'desde', c.desde,
           'hasta', c.hasta,
           'plataformas', private.textos_publicos(c.extra -> 'plataformas', 10, 40),
           'formatos', private.textos_publicos(c.extra -> 'formatos', 12, 40),
           'keywords', private.textos_publicos(c.extra -> 'keywords', 20, 60),
           'dos', private.textos_publicos(c.extra -> 'dos', 12, 200),
           'donts', private.textos_publicos(c.extra -> 'donts', 12, 200),
           'aprobacion', coalesce(c.extra -> 'aprobacion' = 'true'::jsonb, false),
           'variantes', private.variantes_campana(c.extra -> 'variantes'),
           'usuario', p.usuario)
    into v
    from public.campanas c
    join public.personas p on p.id = e.persona_id
   where c.id = e.campana_id;
  return v;
end;
$$;
revoke execute on function public.formulario_publico(text) from public, anon, authenticated, service_role;
grant execute on function public.formulario_publico(text) to anon, authenticated, service_role;
comment on function public.formulario_publico(text) is
  'S55, S95 (pública): marca, campaña, fechas, brief, si pide aprobación, las variantes y el usuario del creador de un enlace de formulario; null si no sirve. Sin datos de contacto.';

-- =====================================================================================
-- 5. enviar_formulario v2
-- =====================================================================================
create or replace function public.enviar_formulario(p_token text, p_acepta boolean, p_datos jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e public.enlaces_publicos;
  v_extra jsonb;
  v_variantes jsonb;
  v_pide_aprobacion boolean;
  v_malos text[];
  v_nombre text;
  v_calle text;
  v_numero text;
  v_depto text;
  v_referencia text;
  v_telefono text;
  v_digitos text;
  v_cut text;
  v_comuna text;
  v_region text;
  v_elegidas jsonb;
  v_ids text[];
begin
  select * into e from private.validar_enlace(p_token, 'formulario');
  if e.id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'enlace');
  end if;
  if p_acepta is null then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'datos', 'campos', '[]'::jsonb);
  end if;

  if p_acepta then
    if p_datos is null or pg_catalog.jsonb_typeof(p_datos) <> 'object' or pg_catalog.octet_length(p_datos::text) > 4000 then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'datos', 'campos', '[]'::jsonb);
    end if;
    select c.extra into v_extra from public.campanas c where c.id = e.campana_id;
    v_variantes := private.variantes_campana(v_extra -> 'variantes');
    v_pide_aprobacion := coalesce(v_extra -> 'aprobacion' = 'true'::jsonb, false);
    v_malos := private.campos_formulario_v2(p_datos, v_variantes, v_pide_aprobacion);
    if pg_catalog.cardinality(v_malos) > 0 then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'datos', 'campos', pg_catalog.to_jsonb(v_malos));
    end if;
    if (p_datos -> 'consiente') is distinct from 'true'::jsonb then
      return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'consentimiento');
    end if;
    v_nombre := pg_catalog.btrim(p_datos ->> 'nombre');
    v_calle := pg_catalog.btrim(p_datos ->> 'calle');
    v_numero := pg_catalog.upper(pg_catalog.regexp_replace(p_datos ->> 'numero', '[[:space:]]', '', 'g'));
    if v_numero !~ '^[0-9]+$' then v_numero := 'S/N'; end if;
    v_depto := nullif(pg_catalog.btrim(coalesce(p_datos ->> 'depto', '')), '');
    v_referencia := nullif(pg_catalog.btrim(coalesce(p_datos ->> 'referencia', '')), '');
    v_digitos := pg_catalog.right(pg_catalog.regexp_replace(p_datos ->> 'telefono', '[^0-9]', '', 'g'), 8);
    v_telefono := '+56 9 ' || pg_catalog.left(v_digitos, 4) || ' ' || pg_catalog.right(v_digitos, 4);
    v_cut := pg_catalog.btrim(p_datos ->> 'comuna');
    select c.comuna, c.region into v_comuna, v_region from public.comunas_cl c where c.cut = v_cut;
    -- solo las variantes de la campaña (lo demás que mande no se guarda)
    if pg_catalog.jsonb_array_length(v_variantes) > 0 then
      select pg_catalog.jsonb_object_agg(x.v ->> 'nombre', p_datos -> 'variantes' -> (x.v ->> 'nombre'))
        into v_elegidas
        from pg_catalog.jsonb_array_elements(v_variantes) as x(v);
    end if;
  end if;

  -- el uso se cuenta en la misma transacción: si dos envíos llegan a la vez, el que no alcanza cupo no guarda nada
  if not private.usar_enlace(e.id) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'enlace');
  end if;

  insert into public.respuestas_formulario
    (campana_id, persona_id, enlace_id, acepta, nombre, direccion, comuna, telefono, consentimiento_en,
     region, comuna_cut, numero, depto, referencia, variantes, acepta_aprobacion)
  values
    (e.campana_id, e.persona_id, e.id, p_acepta, v_nombre, v_calle, v_comuna, v_telefono,
     case when p_acepta then now() end,
     v_region, case when p_acepta then v_cut end, v_numero, v_depto, v_referencia, v_elegidas,
     case when p_acepta and v_pide_aprobacion then true end);

  -- Las filas: todas las de la campaña de las personas que el Radar funde con la del enlace (H-bug 7).
  v_ids := array(
    select p2.id
      from public.personas p1
      join public.personas p2 on private.clave_usuario(p2.usuario, p2.id) = private.clave_usuario(p1.usuario, p1.id)
     where p1.id = e.persona_id);

  -- El estado (2026-11-17): la última palabra del creador manda, salvo que ya haya publicado.
  update public.campana_creadores cc
     set extra = cc.extra
       || pg_catalog.jsonb_build_object('formulario',
            pg_catalog.jsonb_build_object('respuesta', case when p_acepta then 'si' else 'no' end, 'en', now()))
       || case when exists (
                   select 1 from public.campana_creadores o
                    where o.campana_id = e.campana_id and o.persona_id = any (v_ids)
                      and case when o.extra ->> 'estado' in ('invitado', 'acepto', 'publico', 'rechazo') then o.extra ->> 'estado'
                               when o.activado then 'publico' else 'invitado' end = 'publico')
            then '{}'::jsonb
            else pg_catalog.jsonb_build_object('estado', case when p_acepta then 'acepto' else 'rechazo' end) end
   where cc.campana_id = e.campana_id
     and cc.persona_id = any (v_ids);

  -- contactos: completa solo lo vacío, con la dirección entera
  if p_acepta then
    insert into public.contactos as k (persona_id, telefono, direccion)
    values (e.persona_id, v_telefono,
            v_calle || ' ' || v_numero || coalesce(', ' || v_depto, '') || ', ' || v_comuna || ', ' || v_region)
    on conflict (persona_id) do update
      set telefono = coalesce(nullif(pg_catalog.btrim(k.telefono), ''), excluded.telefono),
          direccion = coalesce(nullif(pg_catalog.btrim(k.direccion), ''), excluded.direccion)
    where nullif(pg_catalog.btrim(k.telefono), '') is null or nullif(pg_catalog.btrim(k.direccion), '') is null;
  end if;

  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.enviar_formulario(text, boolean, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.enviar_formulario(text, boolean, jsonb) to anon, authenticated, service_role;
comment on function public.enviar_formulario(text, boolean, jsonb) is
  'S55, H-bug 7, 2026-11-17, S95 (pública): guarda la respuesta del creador (acepta, la dirección validada por partes, las variantes, la aprobación si la campaña la pide, con consentimiento), cuenta un uso (máx. 3) y devuelve {ok} o {ok:false, motivo, campos}. Nunca devuelve lo enviado. El formulario va a todas las filas de la persona fundida en esa campaña; el estado pasa a acepto (sí) o rechazo (no) en todas, salvo que alguna ya esté en publico.';
