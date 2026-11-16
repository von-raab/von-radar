-- S81 · Responsables de campañas y propuestas (docs/PRD-v4-entrega.md §7).
--
-- "El administrador ve las responsabilidades de todas las personas; un usuario solo ve las suyas o donde está
-- etiquetado." Hasta acá, todo miembro veía y editaba todas las campañas y propuestas. Desde acá:
--
--   * `responsables`: una fila por recurso (campaña o propuesta) y persona. Una tabla y no un arreglo, para que la
--     RLS y Realtime funcionen por fila. Quien crea una campaña o una propuesta queda como responsable (trigger).
--   * admin: ve y edita todo.
--   * equipo: ve y edita las campañas y propuestas que creó (campanas.created_by, propuestas.owner) o donde es
--     responsable, y lo que cuelga de ellas: campana_creadores, campana_pasos, las piezas de esa campaña,
--     enlaces_publicos, respuestas_cliente, confirmaciones_cliente y respuestas_formulario.
--   * Las campañas importadas (origen = 'import') siguen como antes, a la vista y editables para todo el equipo:
--     son el historial de cada creador (alimentan fichas y cifras). Lo mismo las piezas sin campaña.
--   * Los responsables los cambia solo quien creó el recurso o un admin, y solo se asigna a gente del equipo.
--   * Las RPC públicas (security definer: lista_publica, responder_lista, confirmar_lista, formulario_publico,
--     enviar_formulario, reporte_publico, enlace_publico_estado) no cambian: el cliente abre su enlace aunque nadie
--     más del equipo vea esa propuesta. El importador (service_role) no pasa por la RLS. guardar_estado_creador es
--     security invoker: queda cubierta por la RLS nueva de campana_creadores.
--   * S76 sigue mandando: todo predicado empieza por private.es_miembro() (aal2 si hay un código activo), y "admin"
--     es private.rol_actual() (un admin sin aal2 con la exigencia encendida cuenta como equipo: ve lo suyo).
--
-- El costo: los helpers son stable y security definer (leen responsables y campanas sin volver a pasar por la RLS:
-- sin recursión) y en las políticas van como `(select …)` o `in (select …)`: Postgres los evalúa una vez por
-- consulta (initplan / subplan con hash), no una vez por fila. Los índices de responsables cubren las dos búsquedas
-- (por persona y por recurso). Realtime evalúa la política de SELECT por cada cambio y cada suscriptor: son las
-- mismas llamadas.
--
-- Lo existente: cada campaña y propuesta ya creada queda con su creador como responsable (al final).

-- =====================================================================================
-- 1. La tabla
-- =====================================================================================
create table public.responsables (
  id           bigint generated always as identity primary key,
  campana_id   text references public.campanas (id) on delete cascade,
  propuesta_id bigint references public.propuestas (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  agregado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  -- cada fila es de una campaña o de una propuesta, nunca de las dos ni de ninguna
  constraint responsables_un_recurso check ((campana_id is null) <> (propuesta_id is null))
);
comment on table public.responsables is
  'S81: quién es responsable de cada campaña o propuesta. Decide qué ve y edita un miembro equipo (RLS).';
comment on column public.responsables.agregado_por is 'Quién lo asignó (lo pone la base).';

-- Una persona, una vez por recurso. Estos dos índices son además los de las FK campana_id y propuesta_id.
create unique index responsables_campana_user_key on public.responsables (campana_id, user_id)
  where campana_id is not null;
create unique index responsables_propuesta_user_key on public.responsables (propuesta_id, user_id)
  where propuesta_id is not null;
-- "Lo mío": lo que preguntan los helpers en cada consulta.
create index responsables_user_id_idx on public.responsables (user_id);
create index responsables_agregado_por_idx on public.responsables (agregado_por);

-- Quién asignó: lo pone la base. Sin sesión (el trigger de abajo, el importador, el SQL Editor) queda lo que venga.
create or replace function private.firmar_responsable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.agregado_por := coalesce((select auth.uid()), new.agregado_por);
  new.created_at := now();
  return new;
end;
$$;
revoke execute on function private.firmar_responsable() from public, anon, authenticated;

create trigger responsables_firma
  before insert on public.responsables
  for each row execute function private.firmar_responsable();

-- =====================================================================================
-- 2. Los helpers de visibilidad (private: no se exponen en la Data API)
-- =====================================================================================
-- Las campañas donde quien llama es responsable. Para la política de campanas.
create or replace function private.campanas_a_cargo()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select r.campana_id
  from public.responsables r
  where r.user_id = (select auth.uid()) and r.campana_id is not null;
$$;

-- Todas las campañas que quien llama puede ver sin ser admin: las importadas, las que creó y las que tiene a cargo.
-- Para las políticas de lo que cuelga de una campaña. Vacío si no es miembro (S76 incluida).
create or replace function private.campanas_visibles()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.campanas c
  where (select private.es_miembro())
    and (c.origen = 'import' or c.created_by = (select auth.uid()))
  union
  select r.campana_id
  from public.responsables r
  where (select private.es_miembro())
    and r.user_id = (select auth.uid()) and r.campana_id is not null;
$$;

create or replace function private.propuestas_a_cargo()
returns setof bigint
language sql
stable
security definer
set search_path = ''
as $$
  select r.propuesta_id
  from public.responsables r
  where r.user_id = (select auth.uid()) and r.propuesta_id is not null;
$$;

create or replace function private.propuestas_visibles()
returns setof bigint
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.propuestas p
  where (select private.es_miembro()) and p.owner = (select auth.uid())
  union
  select r.propuesta_id
  from public.responsables r
  where (select private.es_miembro())
    and r.user_id = (select auth.uid()) and r.propuesta_id is not null;
$$;

-- ¿Esa persona es del equipo? Un miembro equipo no lee las filas ajenas de `miembros`: por eso security definer.
create or replace function private.es_del_equipo(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.miembros m where m.user_id = p_user_id);
$$;

-- Para las RPC security definer (que no pasan por la RLS): ¿quien llama ve este recurso?
create or replace function private.ve_campana(p_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.es_miembro())
     and ((select private.rol_actual()) = 'admin' or p_id in (select private.campanas_visibles()));
$$;

create or replace function private.ve_propuesta(p_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.es_miembro())
     and ((select private.rol_actual()) = 'admin' or p_id in (select private.propuestas_visibles()));
$$;

comment on function private.campanas_a_cargo() is 'S81: ids de las campañas donde quien llama es responsable.';
comment on function private.campanas_visibles() is
  'S81: ids de las campañas que un miembro ve sin ser admin: importadas, creadas por él o a su cargo.';
comment on function private.propuestas_a_cargo() is 'S81: ids de las propuestas donde quien llama es responsable.';
comment on function private.propuestas_visibles() is
  'S81: ids de las propuestas que un miembro ve sin ser admin: las suyas o a su cargo.';
comment on function private.es_del_equipo(uuid) is 'S81: true si esa persona está en miembros.';
comment on function private.ve_campana(text) is 'S81: true si quien llama (miembro) ve esa campaña. Para las RPC definer.';
comment on function private.ve_propuesta(bigint) is 'S81: true si quien llama (miembro) ve esa propuesta. Para las RPC definer.';

revoke execute on function
  private.campanas_a_cargo(), private.campanas_visibles(), private.propuestas_a_cargo(),
  private.propuestas_visibles(), private.es_del_equipo(uuid), private.ve_campana(text), private.ve_propuesta(bigint)
from public, anon;
grant execute on function
  private.campanas_a_cargo(), private.campanas_visibles(), private.propuestas_a_cargo(),
  private.propuestas_visibles(), private.es_del_equipo(uuid)
to authenticated;
-- ve_campana y ve_propuesta solo las usan las RPC definer (corren como su dueño).
revoke execute on function private.ve_campana(text), private.ve_propuesta(bigint) from authenticated;

-- =====================================================================================
-- 3. Quien crea queda como responsable
-- =====================================================================================
-- AFTER INSERT: la firma de S19 (campanas_firma, propuestas_firma) ya puso created_by / owner. Security definer
-- porque inserta en responsables antes de que la política de INSERT pueda ver la fila recién creada.
create or replace function private.responsable_al_crear()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'campanas' then
    if new.created_by is not null then
      insert into public.responsables (campana_id, user_id, agregado_por)
      values (new.id, new.created_by, new.created_by)
      on conflict do nothing;
    end if;
  elsif new.owner is not null then
    insert into public.responsables (propuesta_id, user_id, agregado_por)
    values (new.id, new.owner, new.owner)
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function private.responsable_al_crear() from public, anon, authenticated;

create trigger campanas_responsable
  after insert on public.campanas
  for each row execute function private.responsable_al_crear();
create trigger propuestas_responsable
  after insert on public.propuestas
  for each row execute function private.responsable_al_crear();

-- =====================================================================================
-- 4. RLS y GRANT de responsables
-- =====================================================================================
alter table public.responsables enable row level security;

revoke all on table public.responsables from anon, authenticated, service_role;
grant select, insert, update, delete on table public.responsables to service_role;
-- Se agregan y se quitan; no se editan. agregado_por y created_at los pone la base.
grant select, delete on table public.responsables to authenticated;
grant insert (campana_id, propuesta_id, user_id, agregado_por) on table public.responsables to authenticated;

-- Las ve el admin, la propia persona ("Te asignaron") y quien ve el recurso (para saber con quién lo comparte).
create policy "responsables: admin, asignado o quien ve el recurso"
  on public.responsables for select to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or user_id = (select auth.uid())
      or campana_id in (select private.campanas_visibles())
      or propuesta_id in (select private.propuestas_visibles())
    )
  );
-- Asigna y quita solo quien creó el recurso o un admin. Los subselect a campanas y propuestas pasan por su RLS
-- (quien creó la suya siempre la ve), que no vuelve a leer responsables con RLS: sin recursión.
create policy "responsables: asigna quien creó el recurso o un admin"
  on public.responsables for insert to authenticated
  with check (
    (select private.es_miembro())
    and private.es_del_equipo(user_id)
    and (
      (select private.rol_actual()) = 'admin'
      or exists (select 1 from public.campanas c
                  where c.id = responsables.campana_id and c.created_by = (select auth.uid()))
      or exists (select 1 from public.propuestas p
                  where p.id = responsables.propuesta_id and p.owner = (select auth.uid()))
    )
  );
create policy "responsables: quita quien creó el recurso o un admin"
  on public.responsables for delete to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or exists (select 1 from public.campanas c
                  where c.id = responsables.campana_id and c.created_by = (select auth.uid()))
      or exists (select 1 from public.propuestas p
                  where p.id = responsables.propuesta_id and p.owner = (select auth.uid()))
    )
  );

-- =====================================================================================
-- 5. campanas y propuestas: admin todo; equipo lo suyo, lo asignado y las importadas
-- =====================================================================================
drop policy "campanas: miembros leen" on public.campanas;
drop policy "campanas: miembros editan" on public.campanas;
drop policy "campanas: miembros borran" on public.campanas;

create policy "campanas: admin, creador, responsable o importada (leer)"
  on public.campanas for select to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or origen = 'import'
      or created_by = (select auth.uid())
      or id in (select private.campanas_a_cargo())
    )
  );
create policy "campanas: admin, creador, responsable o importada (editar)"
  on public.campanas for update to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or origen = 'import'
      or created_by = (select auth.uid())
      or id in (select private.campanas_a_cargo())
    )
  )
  with check (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or origen = 'import'
      or created_by = (select auth.uid())
      or id in (select private.campanas_a_cargo())
    )
  );
create policy "campanas: admin, creador, responsable o importada (borrar)"
  on public.campanas for delete to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or origen = 'import'
      or created_by = (select auth.uid())
      or id in (select private.campanas_a_cargo())
    )
  );
-- "campanas: miembros agregan" (S16) sigue igual: cualquier miembro crea; la firma pone created_by.

drop policy "propuestas: miembros leen" on public.propuestas;
drop policy "propuestas: miembros editan" on public.propuestas;
drop policy "propuestas: miembros borran" on public.propuestas;

create policy "propuestas: admin, dueño o responsable (leer)"
  on public.propuestas for select to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or owner = (select auth.uid())
      or id in (select private.propuestas_a_cargo())
    )
  );
create policy "propuestas: admin, dueño o responsable (editar)"
  on public.propuestas for update to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or owner = (select auth.uid())
      or id in (select private.propuestas_a_cargo())
    )
  )
  with check (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or owner = (select auth.uid())
      or id in (select private.propuestas_a_cargo())
    )
  );
create policy "propuestas: admin, dueño o responsable (borrar)"
  on public.propuestas for delete to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or owner = (select auth.uid())
      or id in (select private.propuestas_a_cargo())
    )
  );
-- "propuestas: miembros crean a su nombre" (S16) sigue igual.

-- =====================================================================================
-- 6. Lo que cuelga de una campaña
-- =====================================================================================
drop policy "campana_creadores: miembros leen" on public.campana_creadores;
drop policy "campana_creadores: miembros agregan" on public.campana_creadores;
drop policy "campana_creadores: miembros editan" on public.campana_creadores;
drop policy "campana_creadores: miembros borran" on public.campana_creadores;

create policy "campana_creadores: quien ve la campaña (leer)"
  on public.campana_creadores for select to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "campana_creadores: quien ve la campaña (agregar)"
  on public.campana_creadores for insert to authenticated
  with check ((select private.es_miembro())
              and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "campana_creadores: quien ve la campaña (editar)"
  on public.campana_creadores for update to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())))
  with check ((select private.es_miembro())
              and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "campana_creadores: quien ve la campaña (borrar)"
  on public.campana_creadores for delete to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));

drop policy "campana_pasos: miembros leen" on public.campana_pasos;
drop policy "campana_pasos: miembros agregan" on public.campana_pasos;
drop policy "campana_pasos: miembros editan" on public.campana_pasos;
drop policy "campana_pasos: miembros borran" on public.campana_pasos;

create policy "campana_pasos: quien ve la campaña (leer)"
  on public.campana_pasos for select to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "campana_pasos: quien ve la campaña (agregar)"
  on public.campana_pasos for insert to authenticated
  with check ((select private.es_miembro())
              and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "campana_pasos: quien ve la campaña (editar)"
  on public.campana_pasos for update to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())))
  with check ((select private.es_miembro())
              and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "campana_pasos: quien ve la campaña (borrar)"
  on public.campana_pasos for delete to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));

-- piezas: las sin campaña (el historial que trae el importador) siguen siendo de todo el equipo.
drop policy "piezas: miembros leen" on public.piezas;
drop policy "piezas: miembros agregan" on public.piezas;
drop policy "piezas: miembros editan" on public.piezas;
drop policy "piezas: miembros borran" on public.piezas;

create policy "piezas: sin campaña o de una campaña que ve (leer)"
  on public.piezas for select to authenticated
  using ((select private.es_miembro())
         and (campana_id is null or (select private.rol_actual()) = 'admin'
              or campana_id in (select private.campanas_visibles())));
create policy "piezas: sin campaña o de una campaña que ve (agregar)"
  on public.piezas for insert to authenticated
  with check ((select private.es_miembro())
              and (campana_id is null or (select private.rol_actual()) = 'admin'
                   or campana_id in (select private.campanas_visibles())));
create policy "piezas: sin campaña o de una campaña que ve (editar)"
  on public.piezas for update to authenticated
  using ((select private.es_miembro())
         and (campana_id is null or (select private.rol_actual()) = 'admin'
              or campana_id in (select private.campanas_visibles())))
  with check ((select private.es_miembro())
              and (campana_id is null or (select private.rol_actual()) = 'admin'
                   or campana_id in (select private.campanas_visibles())));
create policy "piezas: sin campaña o de una campaña que ve (borrar)"
  on public.piezas for delete to authenticated
  using ((select private.es_miembro())
         and (campana_id is null or (select private.rol_actual()) = 'admin'
              or campana_id in (select private.campanas_visibles())));

drop policy "respuestas_formulario: miembros leen" on public.respuestas_formulario;
drop policy "respuestas_formulario: miembros borran" on public.respuestas_formulario;

create policy "respuestas_formulario: quien ve la campaña (leer)"
  on public.respuestas_formulario for select to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));
create policy "respuestas_formulario: quien ve la campaña (borrar)"
  on public.respuestas_formulario for delete to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or campana_id in (select private.campanas_visibles())));

-- =====================================================================================
-- 7. Enlaces públicos y las respuestas del cliente
-- =====================================================================================
drop policy "enlaces_publicos: miembros leen" on public.enlaces_publicos;
drop policy "enlaces_publicos: revoca quien lo creó o un admin" on public.enlaces_publicos;

create policy "enlaces_publicos: quien ve su campaña o su propuesta (leer)"
  on public.enlaces_publicos for select to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or campana_id in (select private.campanas_visibles())
      or propuesta_id in (select private.propuestas_visibles())
    )
  );
-- Revocar sigue siendo de quien lo creó o de un admin; quien lo creó, además, tiene que seguir viendo el recurso.
create policy "enlaces_publicos: revoca su creador (si lo ve) o un admin"
  on public.enlaces_publicos for update to authenticated
  using (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or (created_by = (select auth.uid())
          and (campana_id in (select private.campanas_visibles())
               or propuesta_id in (select private.propuestas_visibles())))
    )
  )
  with check (
    (select private.es_miembro())
    and (
      (select private.rol_actual()) = 'admin'
      or (created_by = (select auth.uid())
          and (campana_id in (select private.campanas_visibles())
               or propuesta_id in (select private.propuestas_visibles())))
    )
  );

drop policy "respuestas_cliente: miembros leen" on public.respuestas_cliente;
drop policy "confirmaciones_cliente: miembros leen" on public.confirmaciones_cliente;

create policy "respuestas_cliente: quien ve la propuesta"
  on public.respuestas_cliente for select to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or propuesta_id in (select private.propuestas_visibles())));
create policy "confirmaciones_cliente: quien ve la propuesta"
  on public.confirmaciones_cliente for select to authenticated
  using ((select private.es_miembro())
         and ((select private.rol_actual()) = 'admin' or propuesta_id in (select private.propuestas_visibles())));

-- crear_enlace_publico y renovar_enlace son security definer (S64, S77): no pasan por la RLS, así que la regla va
-- escrita. Mismo cuerpo de S77, más "solo de lo que ves".
create or replace function public.crear_enlace_publico(
  p_tipo text,
  p_propuesta_id bigint default null,
  p_campana_id text default null,
  p_persona_id text default null,
  p_expira_en timestamptz default null,
  p_max_usos integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quien uuid := (select auth.uid());
  v_bytes bytea;
  v_token text;
  v_id bigint;
  v_expira timestamptz;
begin
  if v_quien is null or not (select private.es_miembro()) then
    raise exception 'solo los miembros del equipo crean enlaces' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('lista', 'formulario', 'reporte') then
    raise exception 'tipo de enlace desconocido' using errcode = '22023';
  end if;
  if p_expira_en is not null and p_expira_en <= now() then
    raise exception 'el enlace tiene que vencer en el futuro' using errcode = '22023';
  end if;
  -- S81: solo de una campaña o una propuesta que quien llama ve. Uno que no existe sigue cayendo en la FK.
  if (p_campana_id is not null and exists (select 1 from public.campanas c where c.id = p_campana_id)
        and not private.ve_campana(p_campana_id))
     or (p_propuesta_id is not null and exists (select 1 from public.propuestas p where p.id = p_propuesta_id)
        and not private.ve_propuesta(p_propuesta_id)) then
    raise exception 'solo quien ve la campaña o la propuesta crea sus enlaces' using errcode = '42501';
  end if;

  v_bytes := extensions.gen_random_bytes(32);
  v_token := pg_catalog.rtrim(pg_catalog.translate(pg_catalog.encode(v_bytes, 'base64'), '+/', '-_'), '=');
  insert into public.enlaces_publicos
    (tipo, token_hash, propuesta_id, campana_id, persona_id, expira_en, max_usos, created_by)
  values (p_tipo, pg_catalog.sha256(v_bytes), p_propuesta_id, p_campana_id, p_persona_id,
          least(coalesce(p_expira_en, now() + interval '14 days'), now() + interval '90 days'),
          case when p_tipo = 'reporte' then coalesce(p_max_usos, 200) else p_max_usos end,
          v_quien)
  returning id, expira_en into v_id, v_expira;
  return jsonb_build_object('id', v_id, 'token', v_token, 'expira_en', v_expira);
end;
$$;
comment on function public.crear_enlace_publico(text, bigint, text, text, timestamptz, integer) is
  'S53: crea un enlace público y devuelve {id, token, expira_en}. S64: security definer, solo miembros, vence en 90 días como máximo. S77: sin fecha, 14 días; el reporte, 200 usos. S81: solo de una campaña o propuesta que quien llama ve.';

create or replace function public.renovar_enlace(p_id bigint, p_dias integer default 14)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quien uuid := (select auth.uid());
  e public.enlaces_publicos;
  v_expira timestamptz;
begin
  if v_quien is null or not (select private.es_miembro()) then
    raise exception 'solo los miembros del equipo renuevan enlaces' using errcode = '42501';
  end if;
  if p_dias is null or p_dias < 1 then
    raise exception 'los días tienen que ser 1 o más' using errcode = '22023';
  end if;

  select * into e from public.enlaces_publicos x where x.id = p_id for update;
  -- S81: un enlace de algo que quien llama no ve, para él no existe.
  if not found
     or (e.campana_id is not null and not private.ve_campana(e.campana_id))
     or (e.propuesta_id is not null and not private.ve_propuesta(e.propuesta_id)) then
    raise exception 'el enlace no existe' using errcode = 'P0002';
  end if;
  if e.created_by is distinct from v_quien and (select private.rol_actual()) is distinct from 'admin' then
    raise exception 'solo quien lo creó o un admin puede renovarlo' using errcode = '42501';
  end if;
  if e.tipo = 'formulario' then
    raise exception 'el formulario vence con la campaña: no se renueva' using errcode = '22023';
  end if;
  if e.revocado_en is not null then
    raise exception 'un enlace desactivado no se renueva' using errcode = '22023';
  end if;

  v_expira := least(now() + least(p_dias, 90) * interval '1 day', e.created_at + interval '366 days');
  if v_expira <= now() then
    raise exception 'este enlace ya no se puede renovar: crea otro' using errcode = '22023';
  end if;

  update public.enlaces_publicos x set expira_en = v_expira where x.id = p_id;
  return jsonb_build_object('id', p_id, 'expira_en', v_expira);
end;
$$;
comment on function public.renovar_enlace(bigint, integer) is
  'S77: corre expira_en del enlace a now() + p_dias (máximo 90, y hasta 366 días desde created_at). Solo quien lo creó o un admin; solo lista y reporte; no un desactivado. S81: solo de algo que quien llama ve. Devuelve {id, expira_en}.';

-- =====================================================================================
-- 8. equipo_asignable: la lista para el selector "Responsables"
-- =====================================================================================
-- Un miembro equipo solo lee su fila de `miembros`, y para asignar necesita los nombres. Esta RPC devuelve lo
-- justo: el id y un nombre para mostrar (el nombre o, si no tiene, el usuario sin el dominio). Nunca el correo ni
-- el rol. Solo a miembros (S76 incluida); solo gente que ya entró alguna vez (con user_id).
create or replace function public.equipo_asignable()
returns table (user_id uuid, nombre text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id,
         coalesce(nullif(pg_catalog.btrim(m.nombre), ''), pg_catalog.split_part(m.email, '@', 1))
  from public.miembros m
  where m.user_id is not null and (select private.es_miembro())
  order by 2;
$$;
revoke execute on function public.equipo_asignable() from public, anon, authenticated, service_role;
grant execute on function public.equipo_asignable() to authenticated;
comment on function public.equipo_asignable() is
  'S81: id y nombre para mostrar de cada persona del equipo, para el selector de responsables. Solo miembros; sin correos ni roles.';

-- =====================================================================================
-- 9. Realtime: "Te asignaron a «X»"
-- =====================================================================================
-- La RLS de SELECT decide a quién le llega cada INSERT (al asignado, a quien ve el recurso y a los admins). Sin
-- `replica identity full`, como en S47: un DELETE trae solo el id.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'responsables'
  ) then
    alter publication supabase_realtime add table public.responsables;
  end if;
end;
$$;

-- =====================================================================================
-- 10. Lo existente: cada campaña y propuesta queda con su creador como responsable
-- =====================================================================================
-- Sin sesión (auth.uid() es null) la firma deja agregado_por como viene. Se puede volver a aplicar.
insert into public.responsables (campana_id, user_id, agregado_por)
select c.id, c.created_by, c.created_by
from public.campanas c
where c.created_by is not null
on conflict do nothing;

insert into public.responsables (propuesta_id, user_id, agregado_por)
select p.id, p.owner, p.owner
from public.propuestas p
where p.owner is not null
on conflict do nothing;
