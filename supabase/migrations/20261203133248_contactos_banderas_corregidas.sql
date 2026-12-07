-- Revisión del 2026-12-03 · `contactos` calcula las banderas de envío y de correo de quien tiene algo corregido.
--
-- Las listas del Radar (Scouting, Creadores, el lote, los reportes) usan `ficha_envio` y `tiene_email` de la planilla
-- (personas.extra, del importador). Desde S112 el editor corrige el RUT, el teléfono, el correo y la dirección en
-- `contactos`, y esas banderas no cambiaban: el creador corregido seguía "sin ficha" y fuera de los conteos. La carga no
-- puede leer los datos (S119: authenticated lee solo persona_id, tarifa y las fechas), así que la base calcula las dos
-- banderas sola, sin datos personales:
--
--   * null mientras nadie corrigió nada (extra.corregido vacío o ausente): la app deja la de la planilla, que sale de
--     los mismos datos. Así nadie cambia de estado por esta migración.
--   * Con algo corregido: ficha_envio = RUT, dirección y teléfono con dato (la regla del editor y del alta manual);
--     tiene_email = correo con dato. Lo vacío ('') cuenta como sin dato, como en la app.
--
-- authenticated las lee (se suman al grant por columna de S119); rut, telefono, direccion, email y extra siguen sin
-- leerse por la API. La app (datos/cargar.js, datos/adaptador.js) las pone encima de las de la planilla.
-- pgTAP: 52_contactos_banderas.
--
-- Vuelta atrás (docs/salida-v5.md): alter table public.contactos drop column ficha_envio, drop column tiene_email;

alter table public.contactos
  add column ficha_envio boolean generated always as (
    case when coalesce(extra -> 'corregido', '[]'::jsonb) <> '[]'::jsonb
         then nullif(rut, '') is not null and nullif(direccion, '') is not null and nullif(telefono, '') is not null
    end) stored,
  add column tiene_email boolean generated always as (
    case when coalesce(extra -> 'corregido', '[]'::jsonb) <> '[]'::jsonb then nullif(email, '') is not null end) stored;

grant select (ficha_envio, tiene_email) on table public.contactos to authenticated;

comment on column public.contactos.ficha_envio is
  'Revisión 2026-12-03: con algo corregido (extra.corregido), si tiene RUT, dirección y teléfono; null si nadie corrigió (manda la bandera de la planilla, en personas.extra). La carga la lee.';
comment on column public.contactos.tiene_email is
  'Revisión 2026-12-03: con algo corregido (extra.corregido), si tiene correo; null si nadie corrigió (manda personas.extra). La carga la lee.';
