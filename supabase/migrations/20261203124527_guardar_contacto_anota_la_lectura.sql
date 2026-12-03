-- Revisión del 2026-12-02 · guardar_contacto pasa por la misma puerta que contacto_de (S119).
--
-- guardar_contacto (S112) devuelve la fila completa de contactos y lo de antes. Sin esto, una sesión robada podía
-- llamarlo con un cambio que no cambia nada (o cambiar y volver) para cada creador y bajar todos los contactos sin el
-- tope de S119 y sin quedar en "Contactos vistos" (Auditoría). Ahora, antes de guardar, llama a
-- private.contacto_de(array[persona]): anota la lectura en private.lecturas_contacto y aplica el mismo tope (sin tope
-- en las campañas que ve, 2000 personas por hora fuera de ellas, sin tope para un admin; VR016 pasado el tope). Al
-- editor no lo frena: abrió la ficha antes, así que esa persona ya está anotada en la hora y no suma.
--
-- Vuelta atrás: la definición de public.guardar_contacto de 20261201144956_contactos_fuera_de_ediciones.sql.

create or replace function public.guardar_contacto(p_persona_id text, p_campos jsonb, p_esperado jsonb default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform 1 from private.contacto_de(array[p_persona_id]);   -- 42501 sin membresía; VR016 pasado el tope
  return private.guardar_contacto(p_persona_id, p_campos, p_esperado);
end;
$$;
revoke execute on function public.guardar_contacto(text, jsonb, jsonb) from public, anon;
grant execute on function public.guardar_contacto(text, jsonb, jsonb) to authenticated;
comment on function public.guardar_contacto(text, jsonb, jsonb) is
  'S112 (SEG-1): el editor corrige RUT, teléfono, correo o dirección en contactos (nunca en ediciones). p_campos: {campo: texto | null}; p_esperado (Deshacer): cómo dejó esos campos el cambio que se deshace. Devuelve {fila: columnas de la ficha, antes: {campo: valor}} o {conflicto: [campos]}. Revisión 2026-12-02: pasa antes por contacto_de (queda en Contactos vistos, con el tope de S119). 42501 sin membresía; 22023 campo o valor no válido; 23503 persona que no existe; VR016 pasado el tope.';
