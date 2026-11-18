-- S88 · Mi día: las propuestas enviadas que esperan respuesta del cliente.
--
-- "Mi día" (vista de B) junta en un lugar lo que le toca a cada persona. Casi todo sale de lo que el Radar ya tiene en
-- memoria (pasos, piezas comprometidas, creadores con su responsable); lo único que no tiene es cuándo se envió cada
-- propuesta y si el cliente respondió: los enlaces de lista (enlaces_publicos) y las respuestas (respuestas_cliente)
-- no se cargan. Esta función lo trae en un solo pedido, sin el token ni lo que respondió:
--
--   esperando_cliente() → por cada propuesta en 'enviada' que la persona ve:
--     propuesta_id      la propuesta
--     enviada_en        el created_at más viejo de sus enlaces de lista ACTIVOS (sin revocar, sin vencer y con usos;
--                       la misma regla que private.validar_enlace). Sin enlaces activos, null
--     ultima_respuesta  la más nueva (updated_at) de respuestas_cliente de esos enlaces, o null
--     confirmada        si alguno de esos enlaces tiene su confirmación (confirmaciones_cliente)
--
-- La regla de "esperando" (≥ dias_sin_respuesta desde enviada_en, sin respuestas ni confirmación) es del Radar
-- (src/calculo/midia.js): el número de días es un ajuste del equipo (config_equipo.cfg).
--
-- Security invoker: la RLS de S81 decide qué propuestas (admin, dueño o responsable), enlaces y respuestas ve quien
-- llama. Nace sin EXECUTE (permisos mínimos): se le da solo a authenticated. Los índices que usa ya existen
-- (enlaces_publicos_propuesta_idx, la única de respuestas_cliente por enlace y la llave de confirmaciones_cliente).
--
-- Compatibilidad en la ventana: es una función nueva; nada existente cambia. El Radar de antes no la llama.

create function public.esperando_cliente()
returns table (propuesta_id bigint, enviada_en timestamptz, ultima_respuesta timestamptz, confirmada boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id,
         a.enviada_en,
         a.ultima_respuesta,
         coalesce(a.confirmada, false)
    from public.propuestas p
    left join lateral (
      select min(e.created_at) as enviada_en,
             max(r.ultima) as ultima_respuesta,
             bool_or(c.enlace_id is not null) as confirmada
        from public.enlaces_publicos e
        left join lateral (
          select max(rc.updated_at) as ultima from public.respuestas_cliente rc where rc.enlace_id = e.id
        ) r on true
        left join public.confirmaciones_cliente c on c.enlace_id = e.id
       where e.propuesta_id = p.id
         and e.tipo = 'lista'
         and e.revocado_en is null
         and e.expira_en > now()
         and (e.max_usos is null or e.usos < e.max_usos)
    ) a on true
   where p.estado = 'enviada'
   order by p.id;
$$;

revoke execute on function public.esperando_cliente() from public, anon;
grant execute on function public.esperando_cliente() to authenticated;
comment on function public.esperando_cliente() is
  'S88: por propuesta enviada que se ve, cuándo se envió (enlace de lista activo más viejo), la última respuesta del cliente y si confirmó. Security invoker.';
