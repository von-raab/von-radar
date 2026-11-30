-- S85 · Historial: la base (docs/historia/slices/S85-historial-base.md; PRD v5 §4.4 y §4.5).
--
-- Cada ficha (creador, campaña, propuesta) cuenta quién cambió qué y cuándo, y es también el lugar de las notas
-- internas del equipo. Este archivo deja la base; la pantalla es S86.
--
--   * `historial`: una fila por cambio. La escriben solo los triggers de abajo, con una sola función
--     (private.anotar): nadie la toca desde la API. actor = auth.uid() (null = sistema: importador, cron);
--     origen = equipo, sistema, cliente (las RPC públicas de la lista) o creador (el formulario). `detalle` es un
--     objeto de 2 KB o menos ({campo, antes, despues}, ids, conteos) y NUNCA trae el valor de un RUT, teléfono,
--     dirección, correo, depto, código postal ni contacto del agente: solo "cambió la dirección".
--   * `notas`: las notas del equipo, de exactamente una ficha. Las de un creador las ve todo el equipo (como la
--     "Nota del equipo" de hoy); las de una campaña o propuesta, quien la ve (S81). Edita el autor; borrar es suave
--     (borrada_en, para el Deshacer de S86) y también lo hace un admin. Las menciones quedan solo con quien es del
--     equipo y puede ver la ficha (private.puede_ver). En Realtime.
--   * `linea_de_tiempo(...)`: las dos juntas, más nuevas primero, paginadas; security invoker (la RLS decide).
--   * Lo que hay se migra al final (private.recuperar_historial, repetible): la "Nota del equipo" del editor pasa a
--     ser la primera nota de su creador, y los eventos que ya se conocen entran marcados `recuperado`.
--     contactos.extra.nota_equipo (la de la planilla) no se mueve. Auditoría (`actividad`) no se migra.
--   * pg_cron `limpiar-historial` (domingos 04:15 UTC): lo del sistema a los 180 días y las notas borradas a los 30.
--
-- El costo: los triggers son `after ... for each row` y casi todos con `when (...)`: una importación que solo mueve
-- seguidores, ER, tramo, extra o cifras no llega a la función. Lo que sí se anota es un insert con su índice.
-- Las políticas usan los helpers de S81 como `(select …)` / `in (select …)` (una vez por consulta).

-- =====================================================================================
-- 1. Las tablas
-- =====================================================================================
create table public.historial (
  id           bigint generated always as identity primary key,
  persona_id   text references public.personas (id) on delete cascade,
  campana_id   text references public.campanas (id) on delete cascade,
  propuesta_id bigint references public.propuestas (id) on delete cascade,
  actor        uuid references auth.users (id) on delete set null,
  origen       text not null,
  accion       text not null,
  detalle      jsonb not null default '{}'::jsonb,
  recuperado   boolean not null default false,
  creado       timestamptz not null default now(),
  -- De qué fila salió un evento que la migración también recupera (p. ej. 'ediciones:123'): así no se duplica.
  fuente       text,
  constraint historial_una_ficha check (num_nonnulls(persona_id, campana_id, propuesta_id) >= 1),
  constraint historial_origen_valido check (origen in ('equipo', 'sistema', 'cliente', 'creador')),
  constraint historial_accion_valida check (accion in ('alta', 'edito', 'estado', 'agrego', 'quito', 'responsable',
    'paso', 'pieza', 'enlace', 'respuesta_cliente', 'confirmacion', 'formulario', 'brief', 'archivo')),
  constraint historial_detalle_objeto check (jsonb_typeof(detalle) = 'object' and octet_length(detalle::text) <= 2048)
);
comment on table public.historial is
  'S85: quién cambió qué y cuándo en cada ficha. Solo la escriben los triggers (private.anotar). Sin datos de contacto.';
comment on column public.historial.actor is 'Quién lo hizo. null = el sistema (o el cliente o el creador, ver origen).';
comment on column public.historial.recuperado is 'true: lo reconstruyó la migración desde lo que ya había.';
comment on column public.historial.fuente is 'La fila de origen de un evento recuperable; evita duplicados. No sale por la API.';

create index historial_persona_creado_idx on public.historial (persona_id, creado desc) where persona_id is not null;
create index historial_campana_creado_idx on public.historial (campana_id, creado desc) where campana_id is not null;
create index historial_propuesta_creado_idx on public.historial (propuesta_id, creado desc) where propuesta_id is not null;
create index historial_origen_creado_idx on public.historial (origen, creado);
create index historial_actor_idx on public.historial (actor);
create unique index historial_fuente_key on public.historial (fuente) where fuente is not null;

create table public.notas (
  id           bigint generated always as identity primary key,
  persona_id   text references public.personas (id) on delete cascade,
  campana_id   text references public.campanas (id) on delete cascade,
  propuesta_id bigint references public.propuestas (id) on delete cascade,
  autor        uuid default auth.uid() references auth.users (id) on delete set null,
  texto        text not null,
  menciones    uuid[] not null default '{}',
  editada_en   timestamptz,
  borrada_en   timestamptz,
  creado       timestamptz not null default now(),
  constraint notas_una_ficha check (num_nonnulls(persona_id, campana_id, propuesta_id) = 1),
  constraint notas_texto_largo check (char_length(btrim(texto)) between 1 and 4000),
  constraint notas_menciones_tope check (cardinality(menciones) <= 20)
);
comment on table public.notas is
  'S85: notas internas del equipo en una ficha. Borrado suave (borrada_en); la limpieza las borra a los 30 días.';
comment on column public.notas.menciones is 'A quién se menciona: solo gente del equipo que puede ver la ficha (trigger).';

create index notas_persona_creado_idx on public.notas (persona_id, creado desc) where persona_id is not null;
create index notas_campana_creado_idx on public.notas (campana_id, creado desc) where campana_id is not null;
create index notas_propuesta_creado_idx on public.notas (propuesta_id, creado desc) where propuesta_id is not null;
create index notas_autor_idx on public.notas (autor);
create index notas_borrada_idx on public.notas (borrada_en) where borrada_en is not null;

-- =====================================================================================
-- 2. Helpers
-- =====================================================================================
-- Los campos que nunca van con su valor al historial (datos de contacto y de envío, y la foto vieja en data URL).
create or replace function private.campo_sensible(p_campo text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_campo in ('rut', 'telefono', 'email', 'correo', 'direccion', 'depto', 'cp', 'codigo_postal',
                     'nombre_ficha', 'agente', 'agente_email', 'agente_tel', 'foto');
$$;

-- Un valor corto para el detalle: un texto largo se corta a 200 caracteres; algo grande que no es texto, null.
create or replace function private.recortar(p_valor jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_valor is null then 'null'::jsonb
    when jsonb_typeof(p_valor) = 'string' and char_length(p_valor #>> '{}') > 200
      then to_jsonb(left(p_valor #>> '{}', 200) || '…')
    when octet_length(p_valor::text) > 400 then 'null'::jsonb
    else p_valor
  end;
$$;

-- El detalle de una edición de la plantilla: el campo y lo nuevo; un campo sensible, sin el valor.
create or replace function private.detalle_edicion(p_campo text, p_valor jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when private.campo_sensible(p_campo) then jsonb_build_object('campo', p_campo)
              else jsonb_build_object('campo', p_campo, 'despues', private.recortar(p_valor)) end;
$$;

-- ¿Esa persona (otra, no quien llama) puede ver esta ficha? La misma regla que campanas_visibles() y
-- propuestas_visibles() (S81): admin, quien la creó, un responsable o, en campañas, una importada. Un creador lo ve
-- todo el equipo. Para las menciones.
create or replace function private.puede_ver(p_user_id uuid, p_persona_id text, p_campana_id text, p_propuesta_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.miembros m where m.user_id = p_user_id)
     and (
       exists (select 1 from public.miembros m where m.user_id = p_user_id and m.rol = 'admin')
       or (p_campana_id is null and p_propuesta_id is null and p_persona_id is not null)
       or (p_campana_id is not null and (
             exists (select 1 from public.campanas c
                      where c.id = p_campana_id and (c.origen = 'import' or c.created_by = p_user_id))
             or exists (select 1 from public.responsables r where r.campana_id = p_campana_id and r.user_id = p_user_id)))
       or (p_propuesta_id is not null and (
             exists (select 1 from public.propuestas p where p.id = p_propuesta_id and p.owner = p_user_id)
             or exists (select 1 from public.responsables r
                         where r.propuesta_id = p_propuesta_id and r.user_id = p_user_id)))
     );
$$;
comment on function private.puede_ver(uuid, text, text, bigint) is
  'S85: true si esa persona del equipo puede ver la ficha (admin, creó, responsable, importada; un creador, todos).';

revoke execute on function private.campo_sensible(text), private.recortar(jsonb), private.detalle_edicion(text, jsonb),
  private.puede_ver(uuid, text, text, bigint)
from public, anon, authenticated, service_role;
-- limpiar_menciones (security invoker) la usa con el permiso de quien escribe la nota.
grant execute on function private.puede_ver(uuid, text, text, bigint) to authenticated;

-- =====================================================================================
-- 3. private.anotar: la única que escribe en historial
-- =====================================================================================
create or replace function private.anotar(
  p_accion text,
  p_detalle jsonb,
  p_persona_id text,
  p_campana_id text,
  p_propuesta_id bigint,
  p_origen text default null,
  p_fuente text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_origen text;
  v_detalle jsonb := coalesce(p_detalle, '{}'::jsonb);
begin
  if num_nonnulls(p_persona_id, p_campana_id, p_propuesta_id) = 0 then
    return;
  end if;
  -- Lo que se está borrando (un delete en cascada desde la persona, la campaña o la propuesta) no deja historial:
  -- se iría con ella.
  if (p_persona_id is not null and not exists (select 1 from public.personas x where x.id = p_persona_id))
     or (p_campana_id is not null and not exists (select 1 from public.campanas x where x.id = p_campana_id))
     or (p_propuesta_id is not null and not exists (select 1 from public.propuestas x where x.id = p_propuesta_id)) then
    return;
  end if;
  -- Una sesión de una cuenta ya borrada (su token sigue vivo hasta que vence) no traba lo que hace.
  if v_actor is not null and not exists (select 1 from auth.users u where u.id = v_actor) then
    v_actor := null;
  end if;

  v_origen := case
    when coalesce(pg_catalog.current_setting('radar.cambio_del_cliente', true), '') = 'si' then 'cliente'
    when p_origen is not null then p_origen
    when v_actor is not null then 'equipo'
    -- Sin sesión, desde una página pública: lo que no es del cliente (marcado arriba) es el formulario del creador.
    when coalesce((select auth.jwt()) ->> 'role', '') = 'anon' then 'creador'
    else 'sistema'
  end;
  if v_origen in ('cliente', 'creador') then
    v_actor := null;
  end if;

  if octet_length(v_detalle::text) > 2048 then
    v_detalle := (v_detalle - 'antes' - 'despues' - 'agregados' - 'quitados') || '{"recortado": true}'::jsonb;
    if octet_length(v_detalle::text) > 2048 then
      v_detalle := '{"recortado": true}'::jsonb;
    end if;
  end if;

  insert into public.historial (persona_id, campana_id, propuesta_id, actor, origen, accion, detalle, fuente)
  values (p_persona_id, p_campana_id, p_propuesta_id, v_actor, v_origen, p_accion, v_detalle, p_fuente)
  on conflict (fuente) where fuente is not null do nothing;
end;
$$;
comment on function private.anotar(text, jsonb, text, text, bigint, text, text) is
  'S85: escribe una fila de historial (actor, origen). Solo la llaman los triggers de historial.';
revoke execute on function private.anotar(text, jsonb, text, text, bigint, text, text)
from public, anon, authenticated, service_role;

-- =====================================================================================
-- 4. Los triggers (security definer: escriben en historial, que nadie más escribe)
-- =====================================================================================
-- personas: usuario, nombre, comuna, nicho, personalidad (puestas / quitadas) y foto (sin la ruta). No seg, er,
-- tramo ni extra: los mueve cada importación.
create or replace function private.historial_personas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_campo text;
begin
  foreach v_campo in array array['usuario', 'nombre', 'comuna', 'nicho'] loop
    if (v_old -> v_campo) is distinct from (v_new -> v_campo) then
      perform private.anotar('edito', jsonb_build_object('campo', v_campo,
        'antes', private.recortar(v_old -> v_campo), 'despues', private.recortar(v_new -> v_campo)), new.id, null, null);
    end if;
  end loop;
  if old.personalidad is distinct from new.personalidad then
    perform private.anotar('edito', jsonb_build_object('campo', 'personalidad',
      'puestas', coalesce((select jsonb_agg(e.v order by e.o) from jsonb_array_elements(new.personalidad) with ordinality e (v, o)
                            where not (old.personalidad @> jsonb_build_array(e.v))), '[]'::jsonb),
      'quitadas', coalesce((select jsonb_agg(e.v order by e.o) from jsonb_array_elements(old.personalidad) with ordinality e (v, o)
                             where not (new.personalidad @> jsonb_build_array(e.v))), '[]'::jsonb)),
      new.id, null, null);
  end if;
  if old.foto is distinct from new.foto then
    perform private.anotar('edito', '{"campo": "foto"}'::jsonb, new.id, null, null);
  end if;
  return null;
end;
$$;
create trigger personas_historial
  after update on public.personas
  for each row
  when (old.usuario is distinct from new.usuario or old.nombre is distinct from new.nombre
        or old.comuna is distinct from new.comuna or old.nicho is distinct from new.nicho
        or old.personalidad is distinct from new.personalidad or old.foto is distinct from new.foto)
  execute function private.historial_personas();

-- ediciones (la plantilla del editor): edito {campo, despues}; un campo sensible, sin despues. La nota no: pasa a
-- notas.
create or replace function private.historial_ediciones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.anotar('edito', private.detalle_edicion(new.campo, new.valor), new.persona_id, null, null,
    null, 'ediciones:' || new.id);
  return null;
end;
$$;
create trigger ediciones_historial
  after insert on public.ediciones
  for each row
  when (new.campo <> 'nota')
  execute function private.historial_ediciones();

-- cuentas: alta y baja de una red, cambio de usuario.
create or replace function private.historial_cuentas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.anotar('agrego', jsonb_build_object('que', 'cuenta', 'red', new.red, 'usuario', new.usuario),
      new.persona_id, null, null);
  elsif tg_op = 'DELETE' then
    perform private.anotar('quito', jsonb_build_object('que', 'cuenta', 'red', old.red, 'usuario', old.usuario),
      old.persona_id, null, null);
  else
    perform private.anotar('edito', jsonb_build_object('campo', 'usuario', 'red', new.red,
      'antes', old.usuario, 'despues', new.usuario), new.persona_id, null, null);
  end if;
  return null;
end;
$$;
create trigger cuentas_historial
  after insert or delete on public.cuentas
  for each row execute function private.historial_cuentas();
create trigger cuentas_historial_usuario
  after update of usuario on public.cuentas
  for each row
  when (old.usuario is distinct from new.usuario)
  execute function private.historial_cuentas();

-- campanas: alta, nombre, cliente, fechas y archivada; el brief (extra, redes) sin detalle. No las cifras.
create or replace function private.historial_campanas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_campo text;
begin
  if tg_op = 'INSERT' then
    perform private.anotar('alta', jsonb_build_object('nombre', new.nombre), null, new.id, null,
      null, 'campanas:' || new.id);
    return null;
  end if;
  v_old := to_jsonb(old);
  v_new := to_jsonb(new);
  foreach v_campo in array array['nombre', 'cliente', 'desde', 'hasta'] loop
    if (v_old -> v_campo) is distinct from (v_new -> v_campo) then
      perform private.anotar('edito', jsonb_build_object('campo', v_campo,
        'antes', private.recortar(v_old -> v_campo), 'despues', private.recortar(v_new -> v_campo)), null, new.id, null);
    end if;
  end loop;
  if old.extra is distinct from new.extra or old.redes is distinct from new.redes then
    perform private.anotar('brief', '{}'::jsonb, null, new.id, null);
  end if;
  if (old.archivada_en is null) <> (new.archivada_en is null) then
    perform private.anotar('estado', jsonb_build_object('campo', 'archivada',
      'antes', old.archivada_en is not null, 'despues', new.archivada_en is not null), null, new.id, null);
  end if;
  return null;
end;
$$;
create trigger campanas_historial_alta
  after insert on public.campanas
  for each row execute function private.historial_campanas();
create trigger campanas_historial
  after update on public.campanas
  for each row
  when (old.nombre is distinct from new.nombre or old.cliente is distinct from new.cliente
        or old.desde is distinct from new.desde or old.hasta is distinct from new.hasta
        or old.extra is distinct from new.extra or old.redes is distinct from new.redes
        or (old.archivada_en is null) <> (new.archivada_en is null))
  execute function private.historial_campanas();

-- campana_creadores: agrego y quito (en la campaña y en la persona: una fila con los dos ids), el estado y, si la
-- columna existe (S84), el responsable del creador en la campaña. Se lee con to_jsonb para no depender de S84.
create or replace function private.historial_campana_creadores()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.anotar('agrego', '{}'::jsonb, new.persona_id, new.campana_id, null);
  elsif tg_op = 'DELETE' then
    perform private.anotar('quito', '{}'::jsonb, old.persona_id, old.campana_id, null);
  else
    if (old.extra ->> 'estado') is distinct from (new.extra ->> 'estado') then
      perform private.anotar('estado', jsonb_build_object('antes', old.extra -> 'estado', 'despues', new.extra -> 'estado'),
        new.persona_id, new.campana_id, null);
    end if;
    if (to_jsonb(old) -> 'responsable') is distinct from (to_jsonb(new) -> 'responsable') then
      perform private.anotar('responsable', jsonb_build_object('antes', to_jsonb(old) -> 'responsable',
        'despues', to_jsonb(new) -> 'responsable'), new.persona_id, new.campana_id, null);
    end if;
  end if;
  return null;
end;
$$;
create trigger campana_creadores_historial
  after insert or delete on public.campana_creadores
  for each row execute function private.historial_campana_creadores();
create trigger campana_creadores_historial_cambio
  after update on public.campana_creadores
  for each row
  when ((old.extra ->> 'estado') is distinct from (new.extra ->> 'estado')
        or (to_jsonb(old) -> 'responsable') is distinct from (to_jsonb(new) -> 'responsable'))
  execute function private.historial_campana_creadores();

-- campana_pasos: alta, hecho / deshecho, responsable y fecha.
create or replace function private.historial_campana_pasos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base jsonb := jsonb_build_object('paso_id', new.id, 'paso', private.recortar(to_jsonb(new.paso)));
begin
  if tg_op = 'INSERT' then
    perform private.anotar('paso', v_base || '{"cambio": "alta"}'::jsonb, null, new.campana_id, null);
    return null;
  end if;
  if old.hecho_at is null and new.hecho_at is not null then
    perform private.anotar('paso', v_base || '{"cambio": "hecho"}'::jsonb, null, new.campana_id, null,
      null, 'campana_pasos:' || new.id || ':hecho:' || extract(epoch from new.hecho_at));
  end if;
  if old.responsable is distinct from new.responsable then
    perform private.anotar('paso', v_base || jsonb_build_object('cambio', 'responsable',
      'antes', old.responsable, 'despues', new.responsable), null, new.campana_id, null);
  end if;
  if old.vence is distinct from new.vence then
    perform private.anotar('paso', v_base || jsonb_build_object('cambio', 'vence',
      'antes', old.vence, 'despues', new.vence), null, new.campana_id, null);
  end if;
  if old.hecho_at is not null and new.hecho_at is null then
    perform private.anotar('paso', v_base || '{"cambio": "deshecho"}'::jsonb, null, new.campana_id, null);
  end if;
  return null;
end;
$$;
create trigger campana_pasos_historial_alta
  after insert on public.campana_pasos
  for each row execute function private.historial_campana_pasos();
create trigger campana_pasos_historial
  after update on public.campana_pasos
  for each row
  when ((old.hecho_at is null) <> (new.hecho_at is null) or old.responsable is distinct from new.responsable
        or old.vence is distinct from new.vence)
  execute function private.historial_campana_pasos();

-- piezas: al registrarla o asignarla a una campaña. No las cifras (las mueve la captura).
create or replace function private.historial_piezas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.anotar('pieza', jsonb_build_object('pieza_id', new.id, 'red', new.red, 'tipo', new.tipo,
      'cambio', case when tg_op = 'INSERT' then 'registrada' else 'asignada' end),
    new.persona_id, new.campana_id, null, null, case when tg_op = 'INSERT' then 'piezas:' || new.id end);
  return null;
end;
$$;
create trigger piezas_historial_alta
  after insert on public.piezas
  for each row execute function private.historial_piezas();
create trigger piezas_historial
  after update of campana_id on public.piezas
  for each row
  when (new.campana_id is not null and old.campana_id is distinct from new.campana_id)
  execute function private.historial_piezas();

-- propuestas: alta, estado (si fue el cliente, lo marca confirmar_lista) y creadores agregados o quitados de la
-- selección (hasta 50 ids de cada lado, más los conteos).
create or replace function private.historial_propuestas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agregados jsonb;
  v_quitados jsonb;
  v_na integer;
  v_nq integer;
begin
  if tg_op = 'INSERT' then
    perform private.anotar('alta', jsonb_build_object('nombre', private.recortar(to_jsonb(new.nombre))), null, null, new.id,
      null, 'propuestas:' || new.id);
    return null;
  end if;
  if old.estado is distinct from new.estado then
    perform private.anotar('estado', jsonb_build_object('antes', old.estado, 'despues', new.estado), null, null, new.id);
  end if;
  if old.seleccion is distinct from new.seleccion then
    select coalesce(jsonb_agg(x.v order by x.o) filter (where x.o <= 50), '[]'::jsonb), count(*)
      into v_agregados, v_na
      from (select e.v, row_number() over (order by e.o) o
              from jsonb_array_elements(new.seleccion) with ordinality e (v, o)
             where not (old.seleccion @> jsonb_build_array(e.v))) x;
    select coalesce(jsonb_agg(x.v order by x.o) filter (where x.o <= 50), '[]'::jsonb), count(*)
      into v_quitados, v_nq
      from (select e.v, row_number() over (order by e.o) o
              from jsonb_array_elements(old.seleccion) with ordinality e (v, o)
             where not (new.seleccion @> jsonb_build_array(e.v))) x;
    if v_na + v_nq > 0 then
      perform private.anotar(case when v_na > 0 then 'agrego' else 'quito' end,
        jsonb_build_object('agregados', v_agregados, 'quitados', v_quitados, 'n_agregados', v_na, 'n_quitados', v_nq),
        null, null, new.id);
    end if;
  end if;
  return null;
end;
$$;
create trigger propuestas_historial_alta
  after insert on public.propuestas
  for each row execute function private.historial_propuestas();
create trigger propuestas_historial
  after update on public.propuestas
  for each row
  when (old.estado is distinct from new.estado or old.seleccion is distinct from new.seleccion)
  execute function private.historial_propuestas();

-- responsables: se sumó / salió alguien. Quien crea queda como responsable solo (S81): eso ya lo dice el alta.
create or replace function private.historial_responsables()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from public.campanas c where c.id = new.campana_id and c.created_by = new.user_id)
       or exists (select 1 from public.propuestas p where p.id = new.propuesta_id and p.owner = new.user_id) then
      return null;
    end if;
    perform private.anotar('responsable', jsonb_build_object('cambio', 'sumo', 'user_id', new.user_id),
      null, new.campana_id, new.propuesta_id, null, 'responsables:' || new.id);
  else
    perform private.anotar('responsable', jsonb_build_object('cambio', 'salio', 'user_id', old.user_id),
      null, old.campana_id, old.propuesta_id);
  end if;
  return null;
end;
$$;
create trigger responsables_historial
  after insert or delete on public.responsables
  for each row execute function private.historial_responsables();

-- enlaces_publicos: se creó, se renovó o se revocó (el tipo, nunca el token).
create or replace function private.historial_enlaces()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base jsonb := jsonb_build_object('enlace_id', new.id, 'tipo', new.tipo);
begin
  if tg_op = 'INSERT' then
    perform private.anotar('enlace', v_base || '{"cambio": "creado"}'::jsonb, new.persona_id, new.campana_id, new.propuesta_id);
    return null;
  end if;
  if old.expira_en is distinct from new.expira_en then
    perform private.anotar('enlace', v_base || '{"cambio": "renovado"}'::jsonb, new.persona_id, new.campana_id, new.propuesta_id);
  end if;
  if old.revocado_en is null and new.revocado_en is not null then
    perform private.anotar('enlace', v_base || '{"cambio": "revocado"}'::jsonb, new.persona_id, new.campana_id, new.propuesta_id);
  end if;
  return null;
end;
$$;
create trigger enlaces_publicos_historial_alta
  after insert on public.enlaces_publicos
  for each row execute function private.historial_enlaces();
create trigger enlaces_publicos_historial
  after update on public.enlaces_publicos
  for each row
  when (old.expira_en is distinct from new.expira_en or (old.revocado_en is null and new.revocado_en is not null))
  execute function private.historial_enlaces();

-- El cliente respondió (sí / no / duda, sin el comentario) o confirmó; el creador respondió el formulario (acepta o
-- no, sin ningún dato del formulario).
create or replace function private.historial_publico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'respuestas_cliente' then
    perform private.anotar('respuesta_cliente', jsonb_build_object('decision', new.decision),
      new.persona_id, null, new.propuesta_id, 'cliente',
      'respuestas_cliente:' || new.id || ':' || extract(epoch from new.updated_at));
  elsif tg_table_name = 'confirmaciones_cliente' then
    perform private.anotar('confirmacion', '{}'::jsonb, null, null, new.propuesta_id, 'cliente',
      'confirmaciones_cliente:' || new.enlace_id);
  else
    perform private.anotar('formulario', jsonb_build_object('acepta', new.acepta), new.persona_id, new.campana_id, null,
      'creador', 'respuestas_formulario:' || new.id);
  end if;
  return null;
end;
$$;
create trigger respuestas_cliente_historial
  after insert on public.respuestas_cliente
  for each row execute function private.historial_publico();
create trigger respuestas_cliente_historial_cambio
  after update of decision on public.respuestas_cliente
  for each row
  when (old.decision is distinct from new.decision)
  execute function private.historial_publico();
create trigger confirmaciones_cliente_historial
  after insert on public.confirmaciones_cliente
  for each row execute function private.historial_publico();
create trigger respuestas_formulario_historial
  after insert on public.respuestas_formulario
  for each row execute function private.historial_publico();

revoke execute on function private.historial_personas(), private.historial_ediciones(), private.historial_cuentas(),
  private.historial_campanas(), private.historial_campana_creadores(), private.historial_campana_pasos(),
  private.historial_piezas(), private.historial_propuestas(), private.historial_responsables(),
  private.historial_enlaces(), private.historial_publico()
from public, anon, authenticated, service_role;

-- =====================================================================================
-- 5. Las notas: menciones y firma
-- =====================================================================================
-- Deja en `menciones` solo a quien es del equipo y puede ver la ficha, sin repetir, en el orden en que vinieron.
create or replace function private.limpiar_menciones()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.menciones := coalesce(array(
    select u.m
      from unnest(new.menciones) with ordinality u (m, o)
     where u.m is not null
       and private.es_del_equipo(u.m)
       and private.puede_ver(u.m, new.persona_id, new.campana_id, new.propuesta_id)
     group by u.m
     order by min(u.o)), '{}');
  return new;
end;
$$;
revoke execute on function private.limpiar_menciones() from public, anon, authenticated, service_role;
create trigger notas_menciones
  before insert or update of menciones on public.notas
  for each row execute function private.limpiar_menciones();

-- El texto y las menciones los cambia solo su autor (un admin también pasa la RLS de UPDATE, pero solo para borrar).
-- La base pone editada_en y la hora del borrado. Sin sesión (la FK al borrar una cuenta, el SQL Editor) pasa.
create or replace function private.firmar_nota()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and old.autor is distinct from (select auth.uid())
     and (new.texto is distinct from old.texto or new.menciones is distinct from old.menciones) then
    raise exception 'solo quien escribió la nota puede cambiarla' using errcode = '42501';
  end if;
  if new.texto is distinct from old.texto then
    new.editada_en := now();
  end if;
  if new.borrada_en is not null then
    new.borrada_en := coalesce(old.borrada_en, now());
  end if;
  return new;
end;
$$;
revoke execute on function private.firmar_nota() from public, anon, authenticated, service_role;
create trigger notas_firma
  before update on public.notas
  for each row execute function private.firmar_nota();

-- =====================================================================================
-- 6. RLS y GRANT
-- =====================================================================================
alter table public.historial enable row level security;
alter table public.notas enable row level security;

revoke all on table public.historial from anon, authenticated, service_role;
grant select (id, persona_id, campana_id, propuesta_id, actor, origen, accion, detalle, recuperado, creado)
  on table public.historial to authenticated;
-- El importador y los respaldos: solo leer. Nadie escribe historial desde la API.
grant select on table public.historial to service_role;

-- Un cambio se ve si se ve su ficha: lo de un creador fuera de campañas y propuestas lo ve todo el equipo; lo de una
-- campaña o propuesta (también en la ficha del creador), quien la ve. Admin, todo.
create policy "historial: quien ve la ficha (leer)"
  on public.historial for select to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or (persona_id is not null
          and (campana_id is null or campana_id in (select private.campanas_visibles()))
          and (propuesta_id is null or propuesta_id in (select private.propuestas_visibles())))
      or campana_id in (select private.campanas_visibles())
      or propuesta_id in (select private.propuestas_visibles())
    )
  );

revoke all on table public.notas from anon, authenticated, service_role;
grant select on table public.notas to authenticated;
grant insert (persona_id, campana_id, propuesta_id, texto, menciones) on table public.notas to authenticated;
grant update (texto, menciones, borrada_en) on table public.notas to authenticated;
grant select, insert, update, delete on table public.notas to service_role;

create policy "notas: quien ve la ficha (leer)"
  on public.notas for select to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or persona_id is not null
      or campana_id in (select private.campanas_visibles())
      or propuesta_id in (select private.propuestas_visibles())
    )
  );
create policy "notas: a su nombre, en una ficha que ve (agregar)"
  on public.notas for insert to authenticated
  with check (
    (select private.es_miembro())
    and autor = (select auth.uid())
    and (
      (select private.rol_actual()) = 'admin'
      or persona_id is not null
      or campana_id in (select private.campanas_visibles())
      or propuesta_id in (select private.propuestas_visibles())
    )
  );
-- Edita su autor; un admin también, pero solo para borrar o devolver (private.firmar_nota).
create policy "notas: su autor o un admin (editar)"
  on public.notas for update to authenticated
  using (
    (select private.es_miembro())
    and (autor = (select auth.uid()) or (select private.rol_actual()) = 'admin')
    and (
      (select private.rol_actual()) = 'admin'
      or persona_id is not null
      or campana_id in (select private.campanas_visibles())
      or propuesta_id in (select private.propuestas_visibles())
    )
  )
  with check (
    (select private.es_miembro())
    and (autor = (select auth.uid()) or (select private.rol_actual()) = 'admin')
    and (
      (select private.rol_actual()) = 'admin'
      or persona_id is not null
      or campana_id in (select private.campanas_visibles())
      or propuesta_id in (select private.propuestas_visibles())
    )
  );

-- La ficha abierta ve la nota nueva de otro.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notas') then
    alter publication supabase_realtime add table public.notas;
  end if;
end $$;

-- =====================================================================================
-- 7. La línea de tiempo de una ficha
-- =====================================================================================
create or replace function public.linea_de_tiempo(
  p_tipo text,
  p_id text,
  p_antes timestamptz default null,
  p_limite integer default 50,
  p_sistema boolean default false
)
returns table (clase text, id bigint, actor uuid, origen text, accion text, detalle jsonb, texto text,
               menciones uuid[], creado timestamptz, editada_en timestamptz, recuperado boolean, borrada_en timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_persona text;
  v_campana text;
  v_propuesta bigint;
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_yo uuid := (select auth.uid());
begin
  case p_tipo
    when 'persona' then v_persona := p_id;
    when 'campana' then v_campana := p_id;
    when 'propuesta' then v_propuesta := p_id::bigint;
    else raise exception 'tipo de ficha desconocido (persona, campana o propuesta)' using errcode = '22023';
  end case;

  return query
  select t.* from (
    (select 'cambio'::text as clase, h.id, h.actor, h.origen, h.accion, h.detalle, null::text as texto,
            null::uuid[] as menciones, h.creado, null::timestamptz as editada_en, h.recuperado,
            null::timestamptz as borrada_en
       from public.historial h
      where (h.persona_id = v_persona or h.campana_id = v_campana or h.propuesta_id = v_propuesta)
        and (p_sistema or h.origen <> 'sistema')
        and (p_antes is null or h.creado < p_antes)
      order by h.creado desc, h.id desc
      limit v_limite)
    union all
    (select 'nota'::text, n.id, n.autor, 'equipo'::text, 'nota'::text, '{}'::jsonb, n.texto, n.menciones, n.creado,
            n.editada_en, false, n.borrada_en
       from public.notas n
      where (n.persona_id = v_persona or n.campana_id = v_campana or n.propuesta_id = v_propuesta)
        and (n.borrada_en is null or n.autor = v_yo)
        and (p_antes is null or n.creado < p_antes)
      order by n.creado desc, n.id desc
      limit v_limite)
  ) t
  order by t.creado desc, t.clase, t.id desc
  limit v_limite;
end;
$$;
comment on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean) is
  'S85: notas y cambios de una ficha (persona, campana o propuesta), más nuevos primero, paginado por creado. '
  'Sin el sistema salvo p_sistema; sin las notas borradas de otros. Security invoker: la RLS decide.';
revoke execute on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean) from public, anon;
grant execute on function public.linea_de_tiempo(text, text, timestamptz, integer, boolean) to authenticated;

-- =====================================================================================
-- 8. La migración de lo que hay (repetible: no duplica)
-- =====================================================================================
create or replace function private.recuperar_historial()
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_notas integer;
  v_cambios integer := 0;
  v_n integer;
begin
  -- La "Nota del equipo" del editor: por persona, la ÚLTIMA fila de ediciones con campo 'nota' (las anteriores eran
  -- la misma nota corregida). Si quedó vacía (alguien la borró), no hay nota. Con su autor y su fecha.
  insert into public.notas (persona_id, autor, texto, creado)
  select u.persona_id, u.autor, left(btrim(u.valor #>> '{}'), 4000), u.creado
    from (select distinct on (e.persona_id) e.persona_id, e.autor, e.valor, e.creado
            from public.ediciones e
           where e.campo = 'nota'
           order by e.persona_id, e.id desc) u
   where u.valor is not null and jsonb_typeof(u.valor) in ('string', 'number')
     and btrim(u.valor #>> '{}') <> ''
     and not exists (select 1 from public.notas n
                      where n.persona_id = u.persona_id and n.creado = u.creado and n.autor is not distinct from u.autor);
  get diagnostics v_notas = row_count;

  -- Los eventos que ya se conocen, marcados recuperado. `fuente` es la misma que pone el trigger en vivo.
  insert into public.historial (persona_id, actor, origen, accion, detalle, recuperado, creado, fuente)
  select e.persona_id, e.autor, 'equipo', 'edito', private.detalle_edicion(e.campo, e.valor), true, e.creado,
         'ediciones:' || e.id
    from public.ediciones e
   where e.campo <> 'nota'
  on conflict (fuente) where fuente is not null do nothing;
  get diagnostics v_n = row_count; v_cambios := v_cambios + v_n;

  -- Las campañas del Radar (las importadas son del sistema: no se recuperan).
  insert into public.historial (campana_id, actor, origen, accion, detalle, recuperado, creado, fuente)
  select c.id, c.created_by, 'equipo', 'alta', jsonb_build_object('nombre', private.recortar(to_jsonb(c.nombre))), true,
         c.created_at, 'campanas:' || c.id
    from public.campanas c
   where c.origen <> 'import'
  on conflict (fuente) where fuente is not null do nothing;
  get diagnostics v_n = row_count; v_cambios := v_cambios + v_n;

  insert into public.historial (propuesta_id, actor, origen, accion, detalle, recuperado, creado, fuente)
  select p.id, p.owner, 'equipo', 'alta', jsonb_build_object('nombre', private.recortar(to_jsonb(p.nombre))), true,
         p.created_at, 'propuestas:' || p.id
    from public.propuestas p
  on conflict (fuente) where fuente is not null do nothing;
  get diagnostics v_n = row_count; v_cambios := v_cambios + v_n;

  insert into public.historial (campana_id, actor, origen, accion, detalle, recuperado, creado, fuente)
  select s.campana_id, s.hecho_por, 'equipo', 'paso',
         jsonb_build_object('paso_id', s.id, 'paso', private.recortar(to_jsonb(s.paso)), 'cambio', 'hecho'), true,
         s.hecho_at, 'campana_pasos:' || s.id || ':hecho:' || extract(epoch from s.hecho_at)
    from public.campana_pasos s
   where s.hecho_at is not null
  on conflict (fuente) where fuente is not null do nothing;
  get diagnostics v_n = row_count; v_cambios := v_cambios + v_n;

  -- Los responsables que sumó alguien (no quien creó, que ya cuenta el alta).
  insert into public.historial (campana_id, propuesta_id, actor, origen, accion, detalle, recuperado, creado, fuente)
  select r.campana_id, r.propuesta_id, r.agregado_por, 'equipo', 'responsable',
         jsonb_build_object('cambio', 'sumo', 'user_id', r.user_id), true, r.created_at, 'responsables:' || r.id
    from public.responsables r
   where not exists (select 1 from public.campanas c where c.id = r.campana_id and c.created_by = r.user_id)
     and not exists (select 1 from public.propuestas p where p.id = r.propuesta_id and p.owner = r.user_id)
  on conflict (fuente) where fuente is not null do nothing;
  get diagnostics v_n = row_count; v_cambios := v_cambios + v_n;

  insert into public.historial (persona_id, propuesta_id, actor, origen, accion, detalle, recuperado, creado, fuente)
  select r.persona_id, r.propuesta_id, null, 'cliente', 'respuesta_cliente', jsonb_build_object('decision', r.decision),
         true, r.updated_at, 'respuestas_cliente:' || r.id || ':' || extract(epoch from r.updated_at)
    from public.respuestas_cliente r
  on conflict (fuente) where fuente is not null do nothing;
  get diagnostics v_n = row_count; v_cambios := v_cambios + v_n;

  insert into public.historial (persona_id, campana_id, actor, origen, accion, detalle, recuperado, creado, fuente)
  select f.persona_id, f.campana_id, null, 'creador', 'formulario', jsonb_build_object('acepta', f.acepta), true,
         f.created_at, 'respuestas_formulario:' || f.id
    from public.respuestas_formulario f
  on conflict (fuente) where fuente is not null do nothing;
  get diagnostics v_n = row_count; v_cambios := v_cambios + v_n;

  -- Las publicaciones que registró el equipo en el Radar (sin autor: "Alguien del equipo").
  insert into public.historial (persona_id, campana_id, actor, origen, accion, detalle, recuperado, creado, fuente)
  select p.persona_id, p.campana_id, null, 'equipo', 'pieza',
         jsonb_build_object('pieza_id', p.id, 'red', p.red, 'tipo', p.tipo, 'cambio', 'registrada'), true,
         p.created_at, 'piezas:' || p.id
    from public.piezas p
   where p.extra ->> 'origen' = 'radar'
  on conflict (fuente) where fuente is not null do nothing;
  get diagnostics v_n = row_count; v_cambios := v_cambios + v_n;

  return jsonb_build_object('notas', v_notas, 'cambios', v_cambios);
end;
$$;
comment on function private.recuperar_historial() is
  'S85: migra la "Nota del equipo" del editor a notas y recupera los eventos conocidos (recuperado). Repetible.';
revoke execute on function private.recuperar_historial() from public, anon, authenticated, service_role;

select private.recuperar_historial();

-- =====================================================================================
-- 9. La limpieza
-- =====================================================================================
create or replace function private.limpiar_historial()
returns integer
language sql
set search_path = ''
as $$
  with h as (
    delete from public.historial where origen = 'sistema' and creado < now() - interval '180 days' returning 1
  ), n as (
    delete from public.notas where borrada_en < now() - interval '30 days' returning 1
  )
  select ((select count(*) from h) + (select count(*) from n))::integer;
$$;
comment on function private.limpiar_historial() is
  'S85: borra lo del sistema de más de 180 días y las notas borradas hace más de 30. La corre pg_cron (limpiar-historial).';
revoke execute on function private.limpiar_historial() from public, anon, authenticated, service_role;

create extension if not exists pg_cron;
-- cron.schedule con nombre reemplaza el job si ya existe.
select cron.schedule('limpiar-historial', '15 4 * * 0', 'select private.limpiar_historial()');
