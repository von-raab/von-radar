-- S92 · Avisos: la bandeja (docs/historia/slices/S92-avisos-bandeja.md; PRD v5, decisión U7 y §4.7).
--
-- Una bandeja mínima dentro del Radar, sin correo, solo con lo que te toca: el cliente respondió o confirmó una lista,
-- un creador respondió el formulario, te asignaron algo o te @mencionaron en una nota. Nunca por tus propias acciones.
--
--   * `avisos`: una fila por aviso y destinatario (`para`). `de` es quién lo provocó (null: el cliente o el creador);
--     la ficha (persona_id, campana_id, propuesta_id) y, en una mención, la nota. `detalle` es chico ({n, acepta?,
--     aceptan?, que?, paso_id?}) y NUNCA trae lo que escribió el cliente, el creador ni el texto de una nota.
--     `leido_en` y `archivado_en` los marca cada uno (la hora la pone la base); archivar lo deja leído.
--   * Agrupados: las respuestas del cliente (por propuesta), las del formulario (por campaña) y los creadores asignados
--     (por campaña) suman en UN aviso sin leer: detalle.n sube y `creado` pasa a la hora de lo último. Leído, lo
--     siguiente abre otro. Lo sostiene el índice único parcial avisos_agrupados_key (para, tipo, propuesta_id,
--     campana_id), con los null iguales (una propuesta no tiene campaña), solo sobre los sin leer. Una asignación de
--     la campaña, la propuesta o un paso no se agrupa: por eso el índice deja fuera las asignaciones que no son de
--     creadores (el slice ponía todas las `asignacion`; así una campaña y sus creadores se habrían juntado).
--   * Quién recibe (private.a_cargo): los responsables de la campaña o propuesta (S81) y quien la creó; el formulario,
--     el responsable del creador en esa campaña (S84) si tiene, si no los de la campaña; una asignación, el asignado;
--     una mención, cada mencionado nuevo (S85 ya dejó solo a quien ve la ficha). Siempre menos quien hizo la acción y
--     solo gente del equipo. Sin sesión (importador, SQL Editor) no hay asignaciones ni menciones.
--   * Nadie inserta por la API (sin GRANT de INSERT): solo los triggers, con private.avisar (security definer en
--     private, search_path vacío; nadie más la puede llamar). Cada uno lee, marca, archiva y borra los suyos; ni un
--     admin ve los de otro. Una política por comando, todas `to authenticated`.
--   * Realtime: `avisos` va en la publicación; la RLS de SELECT deja pasar solo los propios.
--   * Limpieza: private.limpiar_avisos() (pg_cron `limpiar-avisos`, domingos 04:45 UTC) borra los leídos de más de 90
--     días. Los sin leer no se borran.
--
-- El costo: cada trigger es `after ... for each row`, con `when (...)` donde se puede; lo que avisa es un insert (o un
-- update del agrupado) con su índice. Una importación no toca estas tablas salvo campana_creadores, y ahí solo entra
-- si cambia `responsable` (el importador no lo escribe).
--
-- Lo existente no cambia: nadie tiene avisos hasta que pase algo después de esta migración.

-- =====================================================================================
-- 1. La tabla
-- =====================================================================================
create table public.avisos (
  id           bigint generated always as identity primary key,
  para         uuid not null references auth.users (id) on delete cascade,
  tipo         text not null,
  de           uuid references auth.users (id) on delete set null,
  persona_id   text references public.personas (id) on delete cascade,
  campana_id   text references public.campanas (id) on delete cascade,
  propuesta_id bigint references public.propuestas (id) on delete cascade,
  nota_id      bigint references public.notas (id) on delete cascade,
  detalle      jsonb not null default '{}'::jsonb,
  leido_en     timestamptz,
  archivado_en timestamptz,
  creado       timestamptz not null default now(),
  constraint avisos_tipo_valido check (tipo in ('cliente_respondio', 'cliente_confirmo', 'creador_respondio',
    'asignacion', 'mencion')),
  constraint avisos_una_ficha check (num_nonnulls(persona_id, campana_id, propuesta_id) >= 1),
  constraint avisos_detalle_objeto check (jsonb_typeof(detalle) = 'object' and octet_length(detalle::text) <= 512)
);
comment on table public.avisos is
  'S92: la bandeja de cada persona (lo que le toca). Solo la escriben los triggers (private.avisar). Cada uno ve los suyos.';
comment on column public.avisos.para is 'A quién le llega.';
comment on column public.avisos.de is 'Quién lo provocó (null: el cliente o el creador desde su enlace).';
comment on column public.avisos.detalle is
  '{n, acepta?, aceptan?, que?, paso_id?}: conteos e ids. Nunca lo que escribió el cliente o el creador.';
comment on column public.avisos.leido_en is 'Cuándo se leyó (null: sin leer). La hora la pone la base.';
comment on column public.avisos.archivado_en is 'Cuándo se archivó (sale de la bandeja). Archivar lo deja leído.';

-- La bandeja y la carga: "los míos sin leer" y "los míos, más nuevos primero". Es además el índice de la FK `para`.
create index avisos_para_leido_creado_idx on public.avisos (para, leido_en, creado desc);
-- Agrupar: un solo aviso sin leer por persona, tipo y ficha (ver arriba).
create unique index avisos_agrupados_key on public.avisos (para, tipo, propuesta_id, campana_id) nulls not distinct
  where leido_en is null
    and (tipo in ('cliente_respondio', 'creador_respondio') or (tipo = 'asignacion' and detalle ->> 'que' = 'creadores'));
-- Las FK (on delete cascade / set null): solo las filas que la tienen.
create index avisos_de_idx on public.avisos (de) where de is not null;
create index avisos_persona_id_idx on public.avisos (persona_id) where persona_id is not null;
create index avisos_campana_id_idx on public.avisos (campana_id) where campana_id is not null;
create index avisos_propuesta_id_idx on public.avisos (propuesta_id) where propuesta_id is not null;
create index avisos_nota_id_idx on public.avisos (nota_id) where nota_id is not null;
-- La limpieza: los leídos por fecha.
create index avisos_leido_en_idx on public.avisos (leido_en) where leido_en is not null;

-- =====================================================================================
-- 2. Marcar: la hora la pone la base; archivar deja leído; volver a "sin leer" no choca con el agrupado nuevo
-- =====================================================================================
create or replace function private.marcar_aviso()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.archivado_en is not null then
    new.archivado_en := coalesce(old.archivado_en, now());
    new.leido_en := coalesce(new.leido_en, old.leido_en, now());
  end if;
  if new.leido_en is not null then
    new.leido_en := coalesce(old.leido_en, now());
  -- Deshacer "leído": si mientras tanto llegó otro del mismo grupo sin leer, este queda leído (el nuevo ya lo cuenta).
  -- Corre con el rol de quien marca: su RLS le deja ver justo los suyos.
  elsif old.leido_en is not null
     and (new.tipo in ('cliente_respondio', 'creador_respondio') or (new.tipo = 'asignacion' and new.detalle ->> 'que' = 'creadores'))
     and exists (select 1 from public.avisos a
                  where a.id <> new.id and a.para = new.para and a.tipo = new.tipo and a.leido_en is null
                    and a.propuesta_id is not distinct from new.propuesta_id
                    and a.campana_id is not distinct from new.campana_id
                    and (a.tipo <> 'asignacion' or a.detalle ->> 'que' = 'creadores')) then
    new.leido_en := old.leido_en;
  end if;
  return new;
end;
$$;
comment on function private.marcar_aviso() is
  'S92: la hora de leído y archivado la pone la base; archivar deja leído; Deshacer "leído" no choca con un agrupado nuevo.';
revoke execute on function private.marcar_aviso() from public, anon, authenticated, service_role;

create trigger avisos_marcar
  before update of leido_en, archivado_en on public.avisos
  for each row execute function private.marcar_aviso();

-- =====================================================================================
-- 3. private.avisar: la única que escribe en avisos
-- =====================================================================================
-- Quienes están a cargo de una campaña o una propuesta: sus responsables (S81) y quien la creó.
create or replace function private.a_cargo(p_campana_id text, p_propuesta_id bigint)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct x.u), '{}') from (
    select r.user_id as u from public.responsables r
     where (p_campana_id is not null and r.campana_id = p_campana_id)
        or (p_propuesta_id is not null and r.propuesta_id = p_propuesta_id)
    union all
    select c.created_by from public.campanas c where p_campana_id is not null and c.id = p_campana_id
    union all
    select p.owner from public.propuestas p where p_propuesta_id is not null and p.id = p_propuesta_id
  ) x
  where x.u is not null;
$$;
comment on function private.a_cargo(text, bigint) is
  'S92: los responsables de una campaña o propuesta y quien la creó (a quién le llegan sus avisos).';

-- Deja el aviso a cada destinatario: sin repetir, solo gente del equipo y nunca a quien hizo la acción. Un tipo
-- agrupado suma `p_suma` a detalle.n del aviso sin leer que ya tenga (y su hora pasa a ser la de ahora).
create or replace function private.avisar(
  p_para uuid[],
  p_tipo text,
  p_detalle jsonb,
  p_persona_id text,
  p_campana_id text,
  p_propuesta_id bigint,
  p_nota_id bigint default null,
  p_suma integer default 1
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quien uuid := (select auth.uid());
  v_de uuid := v_quien;
  v_detalle jsonb := coalesce(p_detalle, '{}'::jsonb) || jsonb_build_object('n', 1);
begin
  if p_para is null or cardinality(p_para) = 0 then
    return;
  end if;
  -- Lo que se está borrando (en cascada desde la ficha) no avisa: se iría con ella.
  if (p_persona_id is not null and not exists (select 1 from public.personas x where x.id = p_persona_id))
     or (p_campana_id is not null and not exists (select 1 from public.campanas x where x.id = p_campana_id))
     or (p_propuesta_id is not null and not exists (select 1 from public.propuestas x where x.id = p_propuesta_id)) then
    return;
  end if;
  -- Una sesión de una cuenta ya borrada (su token sigue vivo hasta que vence) no traba lo que hace.
  if v_de is not null and not exists (select 1 from auth.users u where u.id = v_de) then
    v_de := null;
  end if;
  -- Asignar y mencionar son cosas del equipo: sin sesión (importador, SQL Editor) no avisan.
  if p_tipo in ('asignacion', 'mencion') and v_de is null then
    return;
  end if;

  if p_tipo in ('cliente_respondio', 'creador_respondio') or (p_tipo = 'asignacion' and v_detalle ->> 'que' = 'creadores') then
    insert into public.avisos as a (para, tipo, de, persona_id, campana_id, propuesta_id, nota_id, detalle)
    select distinct d.u, p_tipo, v_de, p_persona_id, p_campana_id, p_propuesta_id, p_nota_id, v_detalle
      from unnest(p_para) d (u)
     where d.u is not null and d.u is distinct from v_quien and private.es_del_equipo(d.u)
    on conflict (para, tipo, propuesta_id, campana_id) where leido_en is null
      and (tipo in ('cliente_respondio', 'creador_respondio') or (tipo = 'asignacion' and detalle ->> 'que' = 'creadores'))
    do update set
      detalle = a.detalle || excluded.detalle
        || jsonb_build_object('n', coalesce((a.detalle ->> 'n')::integer, 1) + greatest(p_suma, 0))
        || case when excluded.detalle ? 'aceptan'
             then jsonb_build_object('aceptan',
               coalesce((a.detalle ->> 'aceptan')::integer, 0) + (excluded.detalle ->> 'aceptan')::integer)
             else '{}'::jsonb end,
      de = excluded.de,
      persona_id = excluded.persona_id,
      creado = now();
  else
    insert into public.avisos (para, tipo, de, persona_id, campana_id, propuesta_id, nota_id, detalle)
    select distinct d.u, p_tipo, v_de, p_persona_id, p_campana_id, p_propuesta_id, p_nota_id, v_detalle
      from unnest(p_para) d (u)
     where d.u is not null and d.u is distinct from v_quien and private.es_del_equipo(d.u);
  end if;
end;
$$;
comment on function private.avisar(uuid[], text, jsonb, text, text, bigint, bigint, integer) is
  'S92: deja un aviso a cada destinatario (del equipo, menos quien hizo la acción); los agrupados suman detalle.n.';

-- =====================================================================================
-- 4. Los triggers (security definer: escriben en avisos, que nadie más escribe)
-- =====================================================================================
-- El cliente respondió (agrupado por propuesta) o confirmó; el creador respondió el formulario (agrupado por campaña).
-- Cambiar una decisión con el aviso sin leer no suma otro creador (p_suma 0); si ya se leyó, abre uno con n = 1.
create or replace function private.avisos_publico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_para uuid[];
begin
  if tg_table_name = 'respuestas_cliente' then
    perform private.avisar(private.a_cargo(null, new.propuesta_id), 'cliente_respondio', '{}'::jsonb,
      new.persona_id, null, new.propuesta_id, null, case when tg_op = 'INSERT' then 1 else 0 end);
  elsif tg_table_name = 'confirmaciones_cliente' then
    perform private.avisar(private.a_cargo(null, new.propuesta_id), 'cliente_confirmo', '{}'::jsonb,
      null, null, new.propuesta_id);
  else
    select array_agg(cc.responsable) into v_para
      from public.campana_creadores cc
     where cc.campana_id = new.campana_id and cc.persona_id = new.persona_id and cc.responsable is not null
       and private.es_del_equipo(cc.responsable);
    if v_para is null then
      v_para := private.a_cargo(new.campana_id, null);
    end if;
    perform private.avisar(v_para, 'creador_respondio',
      jsonb_build_object('acepta', new.acepta, 'aceptan', case when new.acepta then 1 else 0 end),
      new.persona_id, new.campana_id, null);
  end if;
  return null;
end;
$$;
create trigger respuestas_cliente_avisos
  after insert on public.respuestas_cliente
  for each row execute function private.avisos_publico();
create trigger respuestas_cliente_avisos_cambio
  after update of decision on public.respuestas_cliente
  for each row
  when (old.decision is distinct from new.decision)
  execute function private.avisos_publico();
create trigger confirmaciones_cliente_avisos
  after insert on public.confirmaciones_cliente
  for each row execute function private.avisos_publico();
create trigger respuestas_formulario_avisos
  after insert on public.respuestas_formulario
  for each row execute function private.avisos_publico();

-- Te asignaron: a una campaña o propuesta (responsables), creadores en una campaña (agrupado) o un paso.
create or replace function private.avisos_asignacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'responsables' then
    perform private.avisar(array[new.user_id], 'asignacion',
      jsonb_build_object('que', case when new.campana_id is not null then 'campana' else 'propuesta' end),
      null, new.campana_id, new.propuesta_id);
  elsif tg_table_name = 'campana_creadores' then
    perform private.avisar(array[new.responsable], 'asignacion', '{"que": "creadores"}'::jsonb,
      new.persona_id, new.campana_id, null);
  else
    perform private.avisar(array[new.responsable], 'asignacion', jsonb_build_object('que', 'paso', 'paso_id', new.id),
      null, new.campana_id, null);
  end if;
  return null;
end;
$$;
create trigger responsables_avisos
  after insert on public.responsables
  for each row execute function private.avisos_asignacion();
create trigger campana_creadores_avisos
  after update of responsable on public.campana_creadores
  for each row
  when (new.responsable is not null and new.responsable is distinct from old.responsable)
  execute function private.avisos_asignacion();
create trigger campana_pasos_avisos_alta
  after insert on public.campana_pasos
  for each row
  when (new.responsable is not null)
  execute function private.avisos_asignacion();
create trigger campana_pasos_avisos
  after update of responsable on public.campana_pasos
  for each row
  when (new.responsable is not null and new.responsable is distinct from old.responsable)
  execute function private.avisos_asignacion();

-- Te mencionaron en una nota: los que se suman a `menciones` (al crearla o al editarla), en una nota no borrada.
create or replace function private.avisos_mencion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nuevos uuid[];
begin
  if new.borrada_en is not null then
    return null;
  end if;
  v_nuevos := array(select m from unnest(new.menciones) m
                     where tg_op = 'INSERT' or not (m = any (coalesce(old.menciones, '{}'))));
  perform private.avisar(v_nuevos, 'mencion', '{}'::jsonb, new.persona_id, new.campana_id, new.propuesta_id, new.id);
  return null;
end;
$$;
create trigger notas_avisos_alta
  after insert on public.notas
  for each row
  when (cardinality(new.menciones) > 0)
  execute function private.avisos_mencion();
create trigger notas_avisos
  after update of menciones on public.notas
  for each row
  when (new.menciones is distinct from old.menciones)
  execute function private.avisos_mencion();

revoke execute on function private.a_cargo(text, bigint),
  private.avisar(uuid[], text, jsonb, text, text, bigint, bigint, integer),
  private.avisos_publico(), private.avisos_asignacion(), private.avisos_mencion()
from public, anon, authenticated, service_role;

-- =====================================================================================
-- 5. RLS y GRANT: anon nada; cada miembro solo lo suyo; nadie inserta por la API
-- =====================================================================================
alter table public.avisos enable row level security;

revoke all on table public.avisos from anon, authenticated, service_role;
grant select, delete on table public.avisos to authenticated;
grant update (leido_en, archivado_en) on table public.avisos to authenticated;
-- Los respaldos y el soporte: leer y borrar (nunca crear avisos a mano).
grant select, delete on table public.avisos to service_role;

create policy "avisos: cada miembro lee los suyos"
  on public.avisos for select to authenticated
  using (para = (select auth.uid()) and (select private.es_miembro()));
create policy "avisos: cada miembro marca los suyos"
  on public.avisos for update to authenticated
  using (para = (select auth.uid()) and (select private.es_miembro()))
  with check (para = (select auth.uid()) and (select private.es_miembro()));
create policy "avisos: cada miembro borra los suyos"
  on public.avisos for delete to authenticated
  using (para = (select auth.uid()) and (select private.es_miembro()));

-- Realtime: el número de la campana sube en vivo. Un DELETE trae solo la clave (replica identity por defecto).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'avisos') then
    alter publication supabase_realtime add table public.avisos;
  end if;
end;
$$;

-- =====================================================================================
-- 6. La limpieza: los leídos de más de 90 días
-- =====================================================================================
create or replace function private.limpiar_avisos()
returns integer
language sql
set search_path = ''
as $$
  with b as (
    delete from public.avisos a
     where a.leido_en is not null and a.leido_en < now() - interval '90 days'
    returning 1
  )
  select count(*)::integer from b;
$$;
comment on function private.limpiar_avisos() is
  'S92: borra los avisos leídos de más de 90 días (los sin leer se quedan). La corre pg_cron (limpiar-avisos).';
revoke execute on function private.limpiar_avisos() from public, anon, authenticated, service_role;

create extension if not exists pg_cron;
-- cron.schedule con nombre reemplaza el job si ya existe.
select cron.schedule('limpiar-avisos', '45 4 * * 0', 'select private.limpiar_avisos()');
